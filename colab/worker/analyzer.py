"""Music structure analysis module (allin1 BPM & section segmentation)."""

from dataclasses import dataclass
import json
from pathlib import Path
import subprocess
from typing import Any, Callable

CommandRunner = Callable[..., subprocess.CompletedProcess]


@dataclass
class AnalysisResult:
    bpm: float
    sections: list[dict[str, Any]]


def parse_allin1_json(data: dict[str, Any], duration: float) -> AnalysisResult:
    """Parse an allin1 JSON output dictionary into normalized BPM and sections."""
    raw_bpm = data.get("bpm", 120.0)
    try:
        bpm = round(float(raw_bpm), 1)
        if bpm <= 0:
            bpm = 120.0
    except (TypeError, ValueError):
        bpm = 120.0

    raw_segments = data.get("segments") or data.get("sections") or []
    sections: list[dict[str, Any]] = []
    for idx, seg in enumerate(raw_segments, start=1):
        try:
            start = max(0.0, round(float(seg.get("start", 0.0)), 2))
            end = round(float(seg.get("end", start)), 2)
            if duration > 0:
                end = min(round(duration, 2), end)
            if end <= start:
                continue
            label = str(seg.get("label") or f"section_{idx}").strip().lower()
            sections.append(
                {
                    "id": f"sec_{idx}",
                    "label": label,
                    "start": start,
                    "end": end,
                }
            )
        except (TypeError, ValueError):
            continue

    if not sections and duration > 0:
        sections = [
            {"id": "sec_1", "label": "full", "start": 0.0, "end": round(duration, 2)}
        ]

    return AnalysisResult(bpm=bpm, sections=sections)


def analyze_structure(
    input_wav: Path,
    work_dir: Path,
    duration: float,
    runner: CommandRunner = subprocess.run,
) -> AnalysisResult:
    """Run allin1 CLI to extract BPM and musical structure sections."""
    out_dir = work_dir / "allin1"
    out_dir.mkdir(parents=True, exist_ok=True)
    cmd = ["allin1", str(input_wav), "--out-dir", str(out_dir)]

    try:
        runner(cmd, check=True, capture_output=True, text=True)
        json_files = sorted(out_dir.glob("*.json"))
        if json_files:
            data = json.loads(json_files[0].read_text(encoding="utf-8"))
            return parse_allin1_json(data, duration)
    except Exception:
        pass

    return parse_allin1_json({}, duration)
