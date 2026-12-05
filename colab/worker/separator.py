"""Source separation module (Demucs 6-stem & multi-stage audio-separator)."""

import os
from pathlib import Path
import shutil
import subprocess
from typing import Callable

from .config import WorkerConfig

CommandRunner = Callable[..., subprocess.CompletedProcess]

STANDARD_STEMS = ("vocals", "drums", "bass", "guitar", "piano", "other")
DEFAULT_BRASS_STRINGS_MODEL = "model_bs_roformer_ep_317_sdr_12.9755.ckpt"


def separate_stems(
    input_wav: Path,
    preset: str,
    output_dir: Path,
    config: WorkerConfig,
    runner: CommandRunner = subprocess.run,
) -> dict[str, Path]:
    """Separate input WAV into stems according to the requested preset.

    Returns a mapping of stem_name -> wav Path.
    """
    output_dir.mkdir(parents=True, exist_ok=True)
    demucs_out = output_dir / "demucs"
    demucs_out.mkdir(parents=True, exist_ok=True)

    env = os.environ.copy()
    env["TORCH_HOME"] = str(config.model_cache_dir / "torch")
    env["XDG_CACHE_HOME"] = str(config.model_cache_dir / "xdg")

    # Stage 1: Demucs 6-stem separation
    demucs_cmd = [
        "demucs",
        "-n",
        "htdemucs_6s",
        "-o",
        str(demucs_out),
        str(input_wav),
    ]
    runner(demucs_cmd, check=True, capture_output=True, text=True, env=env)

    track_stem_dir = demucs_out / "htdemucs_6s" / input_wav.stem
    stems: dict[str, Path] = {}
    for name in STANDARD_STEMS:
        candidate = track_stem_dir / f"{name}.wav"
        if candidate.exists():
            stems[name] = candidate

    if not stems:
        raise RuntimeError(f"Demucs produced no stem files in {track_stem_dir}")

    if preset != "detailed" or "other" not in stems:
        return stems

    # Stage 2: Extract brass & strings from the residual 'other' stem using audio-separator
    stage2_dir = output_dir / "stage2"
    stage2_dir.mkdir(parents=True, exist_ok=True)
    other_wav = stems["other"]

    brass_model = os.environ.get("BRASS_SEPARATOR_MODEL", DEFAULT_BRASS_STRINGS_MODEL)
    sep_cmd = [
        "audio-separator",
        str(other_wav),
        "--model_filename",
        brass_model,
        "--model_file_dir",
        str(config.model_cache_dir / "audio_separator"),
        "--output_dir",
        str(stage2_dir),
        "--output_format",
        "WAV",
    ]
    try:
        runner(sep_cmd, check=True, capture_output=True, text=True, env=env)
        stage2_wavs = sorted(stage2_dir.glob("*.wav"))
        brass_path = _match_stem_file(stage2_wavs, ("brass", "horn", "wind", "instrumental"))
        strings_path = _match_stem_file(stage2_wavs, ("strings", "string", "orchestra"))
        residual_path = _match_stem_file(stage2_wavs, ("other", "residual", "no_"))

        if brass_path:
            stems["brass"] = brass_path
        if strings_path:
            stems["strings"] = strings_path
        if residual_path:
            stems["other"] = residual_path
        elif brass_path or strings_path:
            # Keep original other copy if no dedicated residual was produced
            kept_other = stage2_dir / "other_fallback.wav"
            shutil.copy2(other_wav, kept_other)
            stems["other"] = kept_other
    except Exception:
        # Fallback cleanly to 6-stem output if stage 2 model is unavailable
        pass

    return stems


def _match_stem_file(files: list[Path], keywords: tuple[str, ...]) -> Path | None:
    for f in files:
        lower = f.name.lower()
        if any(k in lower for k in keywords):
            return f
    return None
