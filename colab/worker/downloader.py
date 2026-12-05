"""Audio acquisition module (YouTube via yt-dlp and local uploaded files)."""

from dataclasses import dataclass
import json
from pathlib import Path
import shutil
import subprocess
from typing import Any, Callable
import wave

from .config import WorkerConfig

CommandRunner = Callable[..., subprocess.CompletedProcess]


@dataclass
class DownloadedAudio:
    wav_path: Path
    title: str
    artist: str
    thumbnail_url: str | None
    duration: float
    sample_rate: int


def probe_wav_info(wav_path: Path) -> tuple[float, int]:
    """Read duration (seconds) and sample rate from a WAV file."""
    with wave.open(str(wav_path), "rb") as wf:
        frames = wf.getnframes()
        rate = wf.getframerate()
        duration = frames / float(rate) if rate > 0 else 0.0
        return round(duration, 3), rate


def normalize_to_wav(
    input_path: Path,
    output_wav: Path,
    sample_rate: int = 44100,
    runner: CommandRunner = subprocess.run,
) -> Path:
    """Convert any audio file into 44.1kHz stereo 16-bit PCM WAV via ffmpeg."""
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(input_path),
        "-ac",
        "2",
        "-ar",
        str(sample_rate),
        "-sample_fmt",
        "s16",
        str(output_wav),
    ]
    runner(cmd, check=True, capture_output=True, text=True)
    return output_wav


def _detect_js_runtime() -> str | None:
    """Detect an installed JavaScript runtime supported by yt-dlp."""
    for runtime in ("deno", "node", "bun"):
        if shutil.which(runtime):
            return runtime
    return None


def _find_uploaded_file(job: dict[str, Any], config: WorkerConfig) -> Path:
    upload_name = job.get("uploadFileName")
    if upload_name:
        candidate = config.uploads_dir / upload_name
        if candidate.exists():
            return candidate

    job_id = job["id"]
    matches = sorted(config.uploads_dir.glob(f"{job_id}.*"))
    if matches:
        return matches[0]
    raise FileNotFoundError(f"Uploaded audio file not found for job {job_id} in {config.uploads_dir}")


def acquire_audio(
    job: dict[str, Any],
    config: WorkerConfig,
    job_work_dir: Path,
    runner: CommandRunner = subprocess.run,
) -> DownloadedAudio:
    """Acquire and normalize audio to 44.1kHz stereo WAV from YouTube or Drive uploads."""
    job_work_dir.mkdir(parents=True, exist_ok=True)
    normalized_wav = job_work_dir / "input.wav"
    source_type = job.get("sourceType", "youtube")

    if source_type == "upload":
        src_path = _find_uploaded_file(job, config)
        normalize_to_wav(src_path, normalized_wav, config.sample_rate, runner=runner)
        duration, rate = probe_wav_info(normalized_wav)
        title = (job.get("title") or "").strip() or src_path.stem
        return DownloadedAudio(
            wav_path=normalized_wav,
            title=title,
            artist="Local Upload",
            thumbnail_url=None,
            duration=duration,
            sample_rate=rate,
        )

    youtube_url = (job.get("youtubeUrl") or "").strip()
    if not youtube_url:
        raise ValueError("youtubeUrl is required when sourceType is 'youtube'")

    raw_template = str(job_work_dir / "yt_source.%(ext)s")
    cmd = [
        "yt-dlp",
        "--no-playlist",
        "--extract-audio",
        "--audio-format",
        "wav",
        "--audio-quality",
        "0",
        "--write-info-json",
        "-o",
        raw_template,
    ]
    if config.cookies_path.exists():
        cmd.extend(["--cookies", str(config.cookies_path)])
    js_runtime = _detect_js_runtime()
    if js_runtime:
        cmd.extend(["--js-runtimes", js_runtime])
    cmd.append(youtube_url)

    runner(cmd, check=True, capture_output=True, text=True)

    # Read metadata from .info.json if written
    info: dict[str, Any] = {}
    info_files = sorted(job_work_dir.glob("yt_source*.info.json"))
    if info_files:
        try:
            info = json.loads(info_files[0].read_text(encoding="utf-8"))
        except Exception:
            info = {}

    raw_wav = job_work_dir / "yt_source.wav"
    if not raw_wav.exists():
        audio_candidates = [
            p
            for p in job_work_dir.glob("yt_source.*")
            if not p.name.endswith(".info.json")
        ]
        if not audio_candidates:
            raise FileNotFoundError("yt-dlp did not produce an audio file")
        raw_wav = audio_candidates[0]

    normalize_to_wav(raw_wav, normalized_wav, config.sample_rate, runner=runner)
    duration, rate = probe_wav_info(normalized_wav)

    user_title = (job.get("title") or "").strip()
    if user_title and user_title != "YouTube 楽曲（取得待ち）":
        title = user_title
    else:
        title = info.get("title") or user_title or "Untitled YouTube Track"

    artist = info.get("artist") or info.get("uploader") or info.get("channel") or "Unknown Artist"
    thumbnail_url = info.get("thumbnail")

    return DownloadedAudio(
        wav_path=normalized_wav,
        title=title,
        artist=artist,
        thumbnail_url=thumbnail_url,
        duration=duration,
        sample_rate=rate,
    )
