#!/usr/bin/env python3
"""Decode and check the packaged score. Optional mastering QA, outside the game build."""
import hashlib
import json
from pathlib import Path
import subprocess

import numpy as np


ROOT = Path(__file__).resolve().parent
SAMPLE_RATE = 32_000
AAC_FRAME = 1024


def verify(track):
    name = f"nb-{track['id']}.m4a"
    if track["game"] != name or not track["id"].isdecimal():
        raise ValueError(f"Unexpected track name {name}")
    path = ROOT.parent / "minigame" / "assets" / "audio" / name
    data = path.read_bytes()
    if len(data) != track["game_bytes"] or hashlib.sha256(data).hexdigest() != track["game_sha256"]:
        raise ValueError(f"{name} differs from the mastering manifest")
    pcm = subprocess.check_output([
        "ffmpeg", "-nostdin", "-v", "error", "-xerror", "-i", str(path),
        "-ar", str(SAMPLE_RATE), "-ac", "2", "-f", "f32le", "-",
    ])
    stereo = np.frombuffer(pcm, dtype="<f4").reshape(-1, 2)
    expected = round(60 * SAMPLE_RATE * track["bars"] * track["barBeats"] / track["bpm"])
    # Some FFmpeg versions keep the final AAC packet, others trim its padding.
    padding = len(stereo) - expected
    if not -1 <= padding <= AAC_FRAME or not np.isfinite(stereo).all():
        raise ValueError(f"{name} has invalid PCM or length ({padding:+d} frames)")
    loop = stereo[:expected]
    peak = np.max(np.abs(loop))
    rms = np.sqrt(np.mean(loop ** 2))
    if peak >= 1 or rms < .001:
        raise ValueError(f"{name} clipped or silent (peak {peak:.4f}, RMS {rms:.4f})")
    # Measure the raw wrap before the player's 2 ms smoothing. Flag an edge
    # much louder than the recording's own short transients for inspection.
    edge = np.max(np.abs(loop[-1] - loop[0]))
    transient = np.percentile(np.abs(np.diff(loop, axis=0)), 99.9)
    if edge > 2 * transient:
        raise ValueError(f"{name} discontinuity {edge:.5f}, P99.9 step {transient:.5f}")
    print(f"{name}  {expected/SAMPLE_RATE:6.3f} s  {padding:+5d} frames  "
          f"peak {peak:.3f}  RMS {rms:.3f}  wrap {edge:.5f}  {track['title']}")


if __name__ == "__main__":
    tracks = json.loads((ROOT / "track-manifest.json").read_text(encoding="utf-8"))
    if [t["id"] for t in tracks] != [f"{i:02d}" for i in range(1, 14)]:
        raise ValueError("Expected scene recordings 01 to 13 in order")
    for item in tracks:
        verify(item)
