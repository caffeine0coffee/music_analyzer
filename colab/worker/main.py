"""Main worker polling loop, FLAC export, metadata generation, and auto-disconnect."""

from datetime import datetime, timezone
import json
from pathlib import Path
import shutil
import subprocess
import time
from typing import Any, Callable
import uuid

from .analyzer import analyze_structure
from .config import STEM_DEFINITIONS, STEM_ORDER, WorkerConfig
from .downloader import acquire_audio
from .separator import separate_stems

CommandRunner = Callable[..., subprocess.CompletedProcess]


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _write_json_atomic(path: Path, data: dict[str, Any]) -> None:
    tmp_path = path.with_suffix(path.suffix + ".tmp")
    tmp_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp_path.replace(path)


def encode_wav_to_flac(
    wav_path: Path,
    flac_path: Path,
    compression_level: int = 5,
    runner: CommandRunner = subprocess.run,
) -> Path:
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(wav_path),
        "-c:a",
        "flac",
        "-compression_level",
        str(compression_level),
        str(flac_path),
    ]
    runner(cmd, check=True, capture_output=True, text=True)
    return flac_path


def _generate_track_id() -> str:
    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    suffix = uuid.uuid4().hex[:4]
    return f"trk_{ts}_{suffix}"


def _format_exception(exc: Exception, max_chars: int = 1200) -> str:
    """Format an exception with subprocess stderr/stdout details when available."""
    base = str(exc)
    if isinstance(exc, subprocess.CalledProcessError):
        raw_detail = exc.stderr or exc.output or ""
        if isinstance(raw_detail, bytes):
            raw_detail = raw_detail.decode("utf-8", errors="replace")
        detail = raw_detail.strip()
        if detail:
            if len(detail) > max_chars:
                detail = "...\n" + detail[-max_chars:]
            return f"{base}\n{detail}"
    return base


def update_job_status(
    job_path: Path,
    job: dict[str, Any],
    *,
    status: str | None = None,
    progress: int | None = None,
    progress_message: str | None = None,
    track_id: str | None = None,
    error: str | None = None,
) -> dict[str, Any]:
    if status is not None:
        job["status"] = status
    if progress is not None:
        job["progress"] = progress
    if progress_message is not None:
        job["progressMessage"] = progress_message
    if track_id is not None:
        job["trackId"] = track_id
    if error is not None:
        job["error"] = error
    job["updatedAt"] = _utc_now_iso()
    _write_json_atomic(job_path, job)
    if progress_message is not None:
        pct = job.get("progress", 0)
        print(f"[JOB {job.get('id', job_path.stem)}] {pct}% - {progress_message}", flush=True)
    return job


def process_job(
    job_path: Path,
    config: WorkerConfig,
    runner: CommandRunner = subprocess.run,
) -> dict[str, Any]:
    """Execute the full processing pipeline for a single job JSON file."""
    job: dict[str, Any] = json.loads(job_path.read_text(encoding="utf-8"))
    job_id = job["id"]
    preset = job.get("preset", "standard")
    job_work_dir = config.work_dir / job_id

    try:
        update_job_status(
            job_path,
            job,
            status="processing",
            progress=10,
            progress_message="音声を取得しています...",
            error=None,
        )
        audio = acquire_audio(job, config, job_work_dir, runner=runner)

        update_job_status(
            job_path,
            job,
            progress=30,
            progress_message=f"音源分離を実行中 ({preset})...",
        )
        stems = separate_stems(
            audio.wav_path,
            preset,
            job_work_dir / "stems",
            config,
            runner=runner,
        )

        update_job_status(
            job_path,
            job,
            progress=70,
            progress_message="楽曲構造 (BPM・セクション) を解析中...",
        )
        analysis = analyze_structure(
            audio.wav_path,
            job_work_dir,
            audio.duration,
            runner=runner,
        )

        update_job_status(
            job_path,
            job,
            progress=85,
            progress_message="FLAC へ変換して Google Drive へ保存中...",
        )
        track_id = _generate_track_id()
        track_dir = config.tracks_dir / track_id
        track_dir.mkdir(parents=True, exist_ok=True)

        # Save original audio as FLAC for reference
        encode_wav_to_flac(
            audio.wav_path,
            track_dir / "original.flac",
            config.flac_compression_level,
            runner=runner,
        )

        stem_metadata_list: list[dict[str, str]] = []
        ordered_names = [n for n in STEM_ORDER if n in stems] + [
            n for n in stems if n not in STEM_ORDER
        ]
        for stem_name in ordered_names:
            wav_path = stems[stem_name]
            flac_name = f"{stem_name}.flac"
            encode_wav_to_flac(
                wav_path,
                track_dir / flac_name,
                config.flac_compression_level,
                runner=runner,
            )
            definition = STEM_DEFINITIONS.get(
                stem_name, {"label": stem_name.title(), "color": "#64748b"}
            )
            stem_metadata_list.append(
                {
                    "name": stem_name,
                    "label": definition["label"],
                    "fileName": flac_name,
                    "color": definition["color"],
                }
            )

        now = _utc_now_iso()
        metadata = {
            "id": track_id,
            "jobId": job_id,
            "title": audio.title,
            "artist": audio.artist,
            "sourceType": job.get("sourceType", "youtube"),
            "sourceUrl": job.get("youtubeUrl"),
            "thumbnailUrl": audio.thumbnail_url,
            "duration": audio.duration,
            "sampleRate": audio.sample_rate,
            "preset": preset,
            "bpm": analysis.bpm,
            "stems": stem_metadata_list,
            "sections": analysis.sections,
            "createdAt": now,
            "updatedAt": now,
        }
        _write_json_atomic(track_dir / "metadata.json", metadata)

        update_job_status(
            job_path,
            job,
            status="completed",
            progress=100,
            progress_message="完了",
            track_id=track_id,
        )

        if config.cleanup_uploads and job.get("sourceType") == "upload":
            for uploaded in config.uploads_dir.glob(f"{job_id}.*"):
                uploaded.unlink(missing_ok=True)

        return metadata
    except Exception as exc:
        update_job_status(
            job_path,
            job,
            status="failed",
            progress_message="エラー発生",
            error=_format_exception(exc),
        )
        raise
    finally:
        if job_work_dir.exists():
            shutil.rmtree(job_work_dir, ignore_errors=True)


def list_pending_jobs(config: WorkerConfig) -> list[Path]:
    """Return pending job JSON paths sorted by createdAt ascending."""
    pending: list[tuple[str, Path]] = []
    for path in sorted(config.jobs_dir.glob("*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if data.get("status") == "pending":
                pending.append((str(data.get("createdAt", "")), path))
        except Exception:
            continue
    pending.sort(key=lambda item: item[0])
    return [item[1] for item in pending]


def default_colab_unassign() -> None:
    try:
        from google.colab import runtime  # type: ignore

        print("アイドル時間が上限に達したため、Colab ランタイムを自動切断します...")
        runtime.unassign()
    except ImportError:
        print("Colab 環境外のため自動切断をスキップします。")


def run_worker_loop(
    config: WorkerConfig,
    *,
    runner: CommandRunner = subprocess.run,
    unassign_fn: Callable[[], None] = default_colab_unassign,
    sleep_fn: Callable[[float], None] = time.sleep,
    clock_fn: Callable[[], float] = time.monotonic,
    once: bool = False,
) -> int:
    """Poll Google Drive jobs/ directory and process pending jobs until idle timeout.

    Returns the number of jobs processed.
    """
    config.ensure_dirs()
    processed_count = 0
    idle_started_at: float | None = None
    max_idle_seconds = config.auto_disconnect_minutes * 60

    while True:
        pending_paths = list_pending_jobs(config)
        if pending_paths:
            idle_started_at = None
            for job_path in pending_paths:
                try:
                    process_job(job_path, config, runner=runner)
                    processed_count += 1
                except Exception as exc:
                    print(f"[ERROR] Job {job_path.name} failed: {_format_exception(exc)}", flush=True)
            if once:
                return processed_count
            continue

        if once:
            return processed_count

        now = clock_fn()
        if idle_started_at is None:
            idle_started_at = now

        if max_idle_seconds > 0 and (now - idle_started_at) >= max_idle_seconds:
            unassign_fn()
            return processed_count

        sleep_fn(config.poll_interval_seconds)


if __name__ == "__main__":
    run_worker_loop(WorkerConfig.from_env())
