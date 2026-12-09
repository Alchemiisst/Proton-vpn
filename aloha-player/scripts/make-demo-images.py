#!/usr/bin/env python3
"""Generates the abstract sample photos used by the live preview workbench.

Deterministic, dependency-free PNG writer (zlib + struct) so the demo assets
can be regenerated without any image tooling.

Usage: python3 scripts/make-demo-images.py
"""

from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "preview-assets"
WIDTH, HEIGHT = 720, 540

PALETTES = [
    ((24, 226, 197), (66, 58, 168), (9, 14, 26)),   # teal / violet dusk
    ((255, 154, 92), (196, 62, 122), (18, 10, 26)),  # sunset
    ((124, 182, 255), (63, 82, 194), (7, 12, 30)),   # deep ocean
    ((186, 240, 148), (48, 138, 120), (8, 20, 18)),  # forest
    ((255, 214, 118), (232, 113, 72), (24, 12, 16)),  # ember
    ((214, 170, 255), (106, 74, 200), (14, 8, 28)),  # orchid
]


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def mix(c1, c2, t):
    return (lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t))


def render(palette, seed: int) -> bytes:
    top, bottom, ink = palette
    rows = []
    cx = WIDTH * (0.3 + 0.4 * ((seed * 37) % 100) / 100)
    cy = HEIGHT * (0.28 + 0.34 * ((seed * 53) % 100) / 100)
    radius = HEIGHT * (0.2 + 0.1 * (seed % 3))
    for y in range(HEIGHT):
        row = bytearray()
        v = y / HEIGHT
        for x in range(WIDTH):
            u = x / WIDTH
            # diagonal gradient background
            t = min(1.0, max(0.0, 0.55 * u + 0.55 * v))
            base = mix(top, bottom, t)
            # soft radial light
            d = math.hypot((x - cx) / WIDTH, (y - cy) / HEIGHT)
            glow = max(0.0, 1.0 - d * 2.6) ** 2
            base = mix(base, (255, 255, 255), glow * 0.22)
            # concentric arcs
            ring = math.sin(d * 26 + seed) * 0.5 + 0.5
            if abs(d - 0.42) < 0.012:
                base = mix(base, (255, 255, 255), 0.5)
            elif abs(d - 0.58) < 0.008:
                base = mix(base, (255, 255, 255), 0.26)
            # horizon band
            if abs(v - 0.72) < 0.004:
                base = mix(base, (255, 255, 255), 0.3)
            # vignette
            vig = (u - 0.5) ** 2 + (v - 0.5) ** 2
            base = mix(base, ink, min(0.55, vig * 1.5))
            base = mix(base, base, 1.0)
            grain = ((x * 7 + y * 13 + seed * 31) % 11) / 11.0 - 0.5
            row += bytes(
                (
                    int(max(0, min(255, base[0] + grain * 6))),
                    int(max(0, min(255, base[1] + grain * 6))),
                    int(max(0, min(255, base[2] + grain * 6))),
                )
            )
        rows.append(bytes(row))
    raw = b"".join(b"\x00" + r for r in rows)

    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", WIDTH, HEIGHT, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 8))
        + chunk(b"IEND", b"")
    )


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for index, palette in enumerate(PALETTES, start=1):
        path = OUT_DIR / f"sample-{index}.png"
        path.write_bytes(render(palette, index))
        print(f"wrote {path} ({path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
