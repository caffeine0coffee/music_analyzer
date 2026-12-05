"""Unit tests for the Colab GPU worker pipeline using mock audio and mocked CLIs."""

import json
import math
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import wave

COLAB_DIR = Path(__file__).resolve().parents[1]
if str(COLAB_DIR) not in sys.path:
    sys.path.insert(0, str(COLAB_DIR))

from worker.analyzer import parse_allin1_json
from worker.config import WorkerConfig
from worker.main import list_pending_jobs, process_job, run_worker_loop


def write_sine_wav(path: Path, duration: float = 1.0, sample_rate: int = 44100, freq: float = 440.0) -> None:
    """Create a valid stereo 16-bit PCM WAV file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    num_frames = int(duration * sample_rate)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for i in range(num_frames):
            val = int(0.3 * 32767 * math.sin(2.0 * math.pi * freq * i / sample_rate))
            frames.extend(struct.pack("<hh", val, val))
        wf.writeframes(bytes(frames))


class MockCliRunner:
    """Simulates yt-dlp, ffmpeg, demucs, audio-separator, and allin1 CLI calls."""

    def __init__(self, *, fail_on: str | None = None, use_real_ffmpeg: bool = False):
        self.commands: list[list[str]] = []
        self.fail_on = fail_on
        self.use_real_ffmpeg = use_real_ffmpeg

    def __call__(self, cmd: list[str], **kwargs) -> subprocess.CompletedProcess:
        self.commands.append(list(cmd))
        exe = cmd[0]

        if self.fail_on == exe:
            raise subprocess.CalledProcessError(1, cmd, stderr=f"Simulated {exe} failure")

        if exe == "yt-dlp":
            out_idx = cmd.index("-o") + 1
            template = cmd[out_idx]
            out_dir = Path(template).parent
            write_sine_wav(out_dir / "yt_source.wav", duration=2.0)
            (out_dir / "yt_source.info.json").write_text(
                json.dumps(
                    {
                        "title": "Mocked YouTube Song",
                        "artist": "Mock Artist",
                        "thumbnail": "https://example.com/thumb.jpg",
                    }
                ),
                encoding="utf-8",
            )
        elif exe == "ffmpeg":
            out_path = Path(cmd[-1])
            if self.use_real_ffmpeg:
                return subprocess.run(cmd, **kwargs)
            if out_path.suffix == ".wav":
                write_sine_wav(out_path, duration=2.0)
            else:
                out_path.parent.mkdir(parents=True, exist_ok=True)
                out_path.write_bytes(b"fLaC_MOCK_AUDIO_BYTES")
        elif exe == "demucs":
            out_dir = Path(cmd[cmd.index("-o") + 1])
            input_wav = Path(cmd[-1])
            stem_dir = out_dir / "htdemucs_6s" / input_wav.stem
            for stem in ("vocals", "drums", "bass", "guitar", "piano", "other"):
                write_sine_wav(stem_dir / f"{stem}.wav", duration=2.0)
        elif exe == "audio-separator":
            out_dir = Path(cmd[cmd.index("--output_dir") + 1])
            write_sine_wav(out_dir / "other_(Brass).wav", duration=2.0)
            write_sine_wav(out_dir / "other_(Strings).wav", duration=2.0)
            write_sine_wav(out_dir / "other_(Residual).wav", duration=2.0)
        elif exe == "allin1":
            out_dir = Path(cmd[cmd.index("--out-dir") + 1])
            (out_dir / "input.json").write_text(
                json.dumps(
                    {
                        "bpm": 124.5,
                        "segments": [
                            {"label": "intro", "start": 0.0, "end": 0.8},
                            {"label": "chorus", "start": 0.8, "end": 2.0},
                        ],
                    }
                ),
                encoding="utf-8",
            )

        return subprocess.CompletedProcess(cmd, 0, stdout="ok", stderr="")


class TestColabWorker(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.config = WorkerConfig(
            drive_root=root / "drive" / "MusicAnalyzer",
            work_dir=root / "work",
            poll_interval_seconds=1,
            auto_disconnect_minutes=5,
        )
        self.config.ensure_dirs()

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def _write_job(self, job: dict) -> Path:
        path = self.config.jobs_dir / f"{job['id']}.json"
        path.write_text(json.dumps(job, indent=2), encoding="utf-8")
        return path

    def test_youtube_standard_pipeline_with_cookies(self) -> None:
        self.config.cookies_path.write_text("# Netscape HTTP Cookie File\n", encoding="utf-8")
        job_path = self._write_job(
            {
                "id": "job_yt_001",
                "sourceType": "youtube",
                "youtubeUrl": "https://www.youtube.com/watch?v=test123",
                "uploadFileId": None,
                "title": "",
                "preset": "standard",
                "status": "pending",
                "progress": 0,
                "progressMessage": "待機中",
                "trackId": None,
                "error": None,
                "createdAt": "2026-12-06T01:00:00Z",
                "updatedAt": "2026-12-06T01:00:00Z",
            }
        )

        runner = MockCliRunner(use_real_ffmpeg=True)
        metadata = process_job(job_path, self.config, runner=runner)

        # Verify cookies flag was passed to yt-dlp
        yt_cmd = next(c for c in runner.commands if c[0] == "yt-dlp")
        self.assertIn("--cookies", yt_cmd)
        self.assertIn(str(self.config.cookies_path), yt_cmd)

        # Verify metadata schema & FLAC outputs
        self.assertEqual(metadata["title"], "Mocked YouTube Song")
        self.assertEqual(metadata["artist"], "Mock Artist")
        self.assertEqual(metadata["bpm"], 124.5)
        self.assertEqual(len(metadata["stems"]), 6)
        self.assertEqual(len(metadata["sections"]), 2)

        track_dir = self.config.tracks_dir / metadata["id"]
        self.assertTrue((track_dir / "metadata.json").exists())
        self.assertTrue((track_dir / "original.flac").exists())
        for stem in metadata["stems"]:
            flac = track_dir / stem["fileName"]
            self.assertTrue(flac.exists())
            self.assertGreater(flac.stat().st_size, 0)

        # Verify job marked completed
        updated_job = json.loads(job_path.read_text(encoding="utf-8"))
        self.assertEqual(updated_job["status"], "completed")
        self.assertEqual(updated_job["progress"], 100)
        self.assertEqual(updated_job["trackId"], metadata["id"])

    def test_upload_detailed_pipeline_extracts_brass_and_strings(self) -> None:
        upload_wav = self.config.uploads_dir / "job_up_002.wav"
        write_sine_wav(upload_wav, duration=1.5)

        job_path = self._write_job(
            {
                "id": "job_up_002",
                "sourceType": "upload",
                "youtubeUrl": None,
                "uploadFileId": "file_123",
                "uploadFileName": "job_up_002.wav",
                "title": "My Studio Recording",
                "preset": "detailed",
                "status": "pending",
                "progress": 0,
                "progressMessage": "待機中",
                "trackId": None,
                "error": None,
                "createdAt": "2026-12-06T01:05:00Z",
                "updatedAt": "2026-12-06T01:05:00Z",
            }
        )

        runner = MockCliRunner()
        metadata = process_job(job_path, self.config, runner=runner)

        stem_names = [s["name"] for s in metadata["stems"]]
        self.assertEqual(
            stem_names,
            ["vocals", "drums", "bass", "guitar", "piano", "brass", "strings", "other"],
        )
        sep_cmd = next(c for c in runner.commands if c[0] == "audio-separator")
        self.assertIn("--model_file_dir", sep_cmd)

    def test_failed_job_updates_status_and_error(self) -> None:
        job_path = self._write_job(
            {
                "id": "job_fail_003",
                "sourceType": "youtube",
                "youtubeUrl": "https://www.youtube.com/watch?v=broken",
                "uploadFileId": None,
                "title": "Broken",
                "preset": "standard",
                "status": "pending",
                "progress": 0,
                "progressMessage": "待機中",
                "trackId": None,
                "error": None,
                "createdAt": "2026-12-06T01:10:00Z",
                "updatedAt": "2026-12-06T01:10:00Z",
            }
        )

        runner = MockCliRunner(fail_on="yt-dlp")
        with self.assertRaises(subprocess.CalledProcessError):
            process_job(job_path, self.config, runner=runner)

        updated = json.loads(job_path.read_text(encoding="utf-8"))
        self.assertEqual(updated["status"], "failed")
        self.assertIsNotNone(updated["error"])
        self.assertIn("Simulated yt-dlp failure", updated["error"])

    def test_yt_dlp_passes_detected_js_runtime(self) -> None:
        job_path = self._write_job(
            {
                "id": "job_js_004",
                "sourceType": "youtube",
                "youtubeUrl": "https://www.youtube.com/watch?v=jstest",
                "uploadFileId": None,
                "title": "",
                "preset": "standard",
                "status": "pending",
                "progress": 0,
                "progressMessage": "待機中",
                "trackId": None,
                "error": None,
                "createdAt": "2026-12-06T01:15:00Z",
                "updatedAt": "2026-12-06T01:15:00Z",
            }
        )

        runner = MockCliRunner()
        with patch(
            "worker.downloader.shutil.which",
            side_effect=lambda name: "/usr/bin/node" if name == "node" else None,
        ):
            process_job(job_path, self.config, runner=runner)

        yt_cmd = next(c for c in runner.commands if c[0] == "yt-dlp")
        self.assertIn("--js-runtimes", yt_cmd)
        runtime_idx = yt_cmd.index("--js-runtimes") + 1
        self.assertEqual(yt_cmd[runtime_idx], "node")

    def test_polling_order_and_idle_auto_disconnect(self) -> None:
        self._write_job(
            {
                "id": "job_b",
                "sourceType": "youtube",
                "youtubeUrl": "https://www.youtube.com/watch?v=b",
                "title": "Second",
                "preset": "standard",
                "status": "pending",
                "progress": 0,
                "progressMessage": "待機中",
                "createdAt": "2026-12-06T02:00:00Z",
                "updatedAt": "2026-12-06T02:00:00Z",
            }
        )
        self._write_job(
            {
                "id": "job_a",
                "sourceType": "youtube",
                "youtubeUrl": "https://www.youtube.com/watch?v=a",
                "title": "First",
                "preset": "standard",
                "status": "pending",
                "progress": 0,
                "progressMessage": "待機中",
                "createdAt": "2026-12-06T01:00:00Z",
                "updatedAt": "2026-12-06T01:00:00Z",
            }
        )

        pending = list_pending_jobs(self.config)
        self.assertEqual([p.stem for p in pending], ["job_a", "job_b"])

        # Simulate clock advancing past 5 minutes idle after jobs finish
        fake_time = [0.0]
        unassigned = [False]

        def fake_clock() -> float:
            return fake_time[0]

        def fake_sleep(sec: float) -> None:
            fake_time[0] += 301.0

        def fake_unassign() -> None:
            unassigned[0] = True

        runner = MockCliRunner()
        processed = run_worker_loop(
            self.config,
            runner=runner,
            unassign_fn=fake_unassign,
            sleep_fn=fake_sleep,
            clock_fn=fake_clock,
        )

        self.assertEqual(processed, 2)
        self.assertTrue(unassigned[0])

    def test_allin1_fallback_when_empty(self) -> None:
        res = parse_allin1_json({}, duration=180.0)
        self.assertEqual(res.bpm, 120.0)
        self.assertEqual(len(res.sections), 1)
        self.assertEqual(res.sections[0]["label"], "full")
        self.assertEqual(res.sections[0]["end"], 180.0)


if __name__ == "__main__":
    unittest.main()
