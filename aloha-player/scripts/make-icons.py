#!/usr/bin/env python3
"""Deterministic PNG icon generator for the Aloha Player add-on.

Draws a rounded-square gradient tile with a white play glyph and a download
chevron, using only the Python standard library (zlib + struct) so icons can be
regenerated on any machine without image dependencies.

Usage: python3 scripts/make-icons.py
"""

from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "icons"
SIZES = (16, 32, 48, 96, 128)

TEAL = (20, 224, 200)
VIOLET = (109, 40, 217)
INK = (10, 14, 26)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def mix(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[float, float, float]:
    return (lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t))


def rounded_rect_alpha(x: float, y: float, inset: float, radius: float, size: float) -> float:
    """Coverage of a rounded square from 0..1 with 1px antialiasing."""
    left, top = inset, inset
    right, bottom = size - inset, size - inset
    cx = min(max(x, left + radius), right - radius)
    cy = min(max(y, top + radius), bottom - radius)
    inside_box = left <= x <= right and top <= y <= bottom
    if not inside_box:
        return 0.0
    dist = math.hypot(x - cx, y - cy)
    return max(0.0, min(1.0, radius + 0.5 - dist))


def triangle_alpha(x: float, y: float, cx: float, cy: float, half: float) -> float:
    """Equilateral play glyph pointing right, antialiased."""
    height = half * 1.732
    ax, ay = cx - half * 0.62, cy - height / 2
    bx, by = cx - half * 0.62, cy + height / 2
    px, py = cx + half * 0.95, cy

    def edge(ax, ay, bx, by, px, py):
        return (bx - ax) * (py - ay) - (by - ay) * (px - ax)

    d1 = edge(ax, ay, bx, by, x, y)
    d2 = edge(bx, by, px, py, x, y)
    d3 = edge(px, py, ax, ay, x, y)
    if (d1 >= 0 and d2 >= 0 and d3 >= 0) or (d1 <= 0 and d2 <= 0 and d3 <= 0):
        return 1.0
    return 0.0


def chevron_alpha(x: float, y: float, cx: float, cy: float, size: float) -> float:
    """Downward download arrow: shaft + head."""
    shaft_w = size * 0.075
    shaft_top, shaft_bottom = cy - size * 0.16, cy + size * 0.06
    if abs(x - cx) <= shaft_w and shaft_top <= y <= shaft_bottom:
        return 1.0
    head_top, head_bottom = cy + size * 0.02, cy + size * 0.19
    if head_top <= y <= head_bottom:
        half = (head_bottom - y) * 1.15
        if abs(x - cx) <= half:
            return 1.0
    return 0.0


def render(size: int) -> bytes:
    ss = 3 if size <= 48 else 2  # supersampling factor
    radius = size * 0.235
    inset = size * 0.045
    rows = []
    for py in range(size):
        row = bytearray()
        for px in range(size):
            r = g = b = a = 0.0
            for sy in range(ss):
                for sx in range(ss):
                    x = px + (sx + 0.5) / ss
                    y = py + (sy + 0.5) / ss
                    cover = rounded_rect_alpha(x, y, inset, radius, size)
                    if cover <= 0:
                        continue
                    t = (x / size) * 0.55 + (y / size) * 0.45
                    base = mix(TEAL, VIOLET, t)
                    # subtle vertical sheen
                    sheen = 1.0 + 0.12 * math.cos((y / size - 0.2) * math.pi)
                    bg = tuple(min(255.0, c * sheen) for c in base)
                    bg = mix(INK, bg, 0.9)
                    glyph = max(
                        triangle_alpha(x, y, size * 0.43, size * 0.46, size * 0.21),
                        chevron_alpha(x, y, size * 0.76, size * 0.66, size * 0.5),
                    )
                    # The glyphs sit on slightly different layers so the arrow never
                    # collides with the play head at 16px.
                    if size <= 32:
                        glyph = triangle_alpha(x, y, size * 0.5, size * 0.47, size * 0.28)
                    cr = lerp(bg[0], 255.0, glyph)
                    cg = lerp(bg[1], 255.0, glyph)
                    cb = lerp(bg[2], 255.0, glyph)
                    r += cr * cover
                    g += cg * cover
                    b += cb * cover
                    a += cover
            total = ss * ss
            if a <= 0:
                row += bytes((0, 0, 0, 0))
            else:
                row += bytes(
                    (
                        int(round(r / max(a, 1e-6) * min(1.0, a))),
                        int(round(g / max(a, 1e-6) * min(1.0, a))),
                        int(round(b / max(a, 1e-6) * min(1.0, a))),
                        int(round(a / total * 255)),
                    )
                )
        rows.append(bytes(row))
    return b"".join(rows)


def chunk(tag: bytes, data: bytes) -> bytes:
    return (
        struct.pack(">I", len(data))
        + tag
        + data
        + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    )


def write_png(path: Path, size: int) -> None:
    raw = render(size)
    stride = size * 4
    scanlines = b"".join(
        b"\x00" + raw[y * stride : (y + 1) * stride] for y in range(size)
    )
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(scanlines, 9))
        + chunk(b"IEND", b"")
    )
    path.write_bytes(png)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for size in SIZES:
        write_png(OUT_DIR / f"icon-{size}.png", size)
        print(f"wrote {OUT_DIR / f'icon-{size}.png'}")


if __name__ == "__main__":
    main()
