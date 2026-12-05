"""Configuration constants and runtime settings for the Colab worker."""

from dataclasses import dataclass
from pathlib import Path
import os

STEM_DEFINITIONS: dict[str, dict[str, str]] = {
    "vocals": {"label": "Vocals", "color": "#f43f5e"},
    "drums": {"label": "Drums", "color": "#f59e0b"},
    "bass": {"label": "Bass", "color": "#10b981"},
    "guitar": {"label": "Guitar", "color": "#3b82f6"},
    "piano": {"label": "Piano", "color": "#8b5cf6"},
    "brass": {"label": "Brass", "color": "#eab308"},
    "strings": {"label": "Strings", "color": "#ec4899"},
    "other": {"label": "Other", "color": "#64748b"},
}

STEM_ORDER = ["vocals", "drums", "bass", "guitar", "piano", "brass", "strings", "other"]


@dataclass
class WorkerConfig:
    drive_root: Path = Path("/content/drive/MyDrive/MusicAnalyzer")
    work_dir: Path = Path("/content/music_analyzer_work")
    poll_interval_seconds: int = 10
    auto_disconnect_minutes: int = 5
    sample_rate: int = 44100
    flac_compression_level: int = 5
    cleanup_uploads: bool = False

    @property
    def jobs_dir(self) -> Path:
        return self.drive_root / "jobs"

    @property
    def tracks_dir(self) -> Path:
        return self.drive_root / "tracks"

    @property
    def uploads_dir(self) -> Path:
        return self.drive_root / "uploads"

    @property
    def config_dir(self) -> Path:
        return self.drive_root / "config"

    @property
    def cookies_path(self) -> Path:
        return self.config_dir / "cookies.txt"

    @property
    def model_cache_dir(self) -> Path:
        return self.drive_root / ".model_cache"

    def ensure_dirs(self) -> None:
        for path in (
            self.drive_root,
            self.jobs_dir,
            self.tracks_dir,
            self.uploads_dir,
            self.config_dir,
            self.model_cache_dir,
            self.work_dir,
        ):
            path.mkdir(parents=True, exist_ok=True)

    @classmethod
    def from_env(cls) -> "WorkerConfig":
        return cls(
            drive_root=Path(
                os.environ.get("MUSIC_ANALYZER_DRIVE_ROOT", "/content/drive/MyDrive/MusicAnalyzer")
            ),
            work_dir=Path(
                os.environ.get("MUSIC_ANALYZER_WORK_DIR", "/content/music_analyzer_work")
            ),
            poll_interval_seconds=int(os.environ.get("POLL_INTERVAL_SECONDS", "10")),
            auto_disconnect_minutes=int(os.environ.get("AUTO_DISCONNECT_MINUTES", "5")),
            cleanup_uploads=os.environ.get("CLEANUP_UPLOADS", "false").lower() == "true",
        )
