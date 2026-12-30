#!/usr/bin/env python3
"""Generate the Meridian PNG app icons with the Python standard library only.

The same geometry as public/icons/icon.svg is rasterised with 3x3 supersampling.
Run: python3 scripts/make-icons.py
"""
from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"

BG = (20, 48, 46)
PAPER = (243, 245, 239)
AMBER = (242, 181, 68)
MAGENTA = (199, 44, 99)
WHITE = (251, 252, 248)


def blend(dst, src, alpha):
    return tuple(int(round(dst[i] * (1 - alpha) + src[i] * alpha)) for i in range(3))


def point_in_poly(x, y, pts):
    inside = False
    j = len(pts) - 1
    for i in range(len(pts)):
        xi, yi = pts[i]
        xj, yj = pts[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi) + xi):
            inside = not inside
        j = i
    return inside


NORTH = [(0, -0.86), (0.26, -0.06), (0, -0.19), (-0.26, -0.06)]
SOUTH = [(0, 0.86), (0.26, 0.06), (0, 0.19), (-0.26, 0.06)]


def sample(x, y, maskable):
    """Return RGBA for a point in [-1, 1]^2 (x right, y down)."""
    color = None
    if maskable:
        color = BG
    else:
        # Rounded square with corner radius 0.34, half extent 0.94.
        h = 0.94
        r = 0.34
        ax, ay = abs(x), abs(y)
        if ax <= h and ay <= h:
            if ax <= h - r or ay <= h - r or (ax - (h - r)) ** 2 + (ay - (h - r)) ** 2 <= r * r:
                color = BG
    if color is None:
        return (0, 0, 0, 0)
    # Faint map grid.
    for g in (-0.5, 0.0, 0.5):
        if abs(x - g) < 0.012 or abs(y - g) < 0.012:
            if abs(x) < 0.72 and abs(y) < 0.72:
                color = blend(color, PAPER, 0.14)
    # Outer ring and inner dashed ring.
    radius = math.hypot(x, y)
    if abs(radius - 0.64) < 0.03:
        color = blend(color, PAPER, 0.72)
    if abs(radius - 0.5) < 0.012 and (int((math.atan2(y, x) + math.pi) / (math.pi / 14)) % 2 == 0):
        color = blend(color, PAPER, 0.32)
    if point_in_poly(x, y, NORTH):
        color = AMBER
    if point_in_poly(x, y, SOUTH):
        color = MAGENTA
    if radius < 0.095:
        color = WHITE
    if radius < 0.04:
        color = BG
    return (*color, 255)


def render(size, maskable=False):
    samples = 3
    rows = []
    for py in range(size):
        row = bytearray([0])
        for px in range(size):
            acc = [0, 0, 0, 0]
            for sy in range(samples):
                for sx in range(samples):
                    x = ((px + (sx + 0.5) / samples) / size) * 2 - 1
                    y = ((py + (sy + 0.5) / samples) / size) * 2 - 1
                    r, g, b, a = sample(x, y, maskable)
                    acc[0] += r * a
                    acc[1] += g * a
                    acc[2] += b * a
                    acc[3] += a
            n = samples * samples
            alpha = acc[3] / n
            if alpha == 0:
                row.extend((0, 0, 0, 0))
            else:
                row.extend((int(round(acc[0] / acc[3])), int(round(acc[1] / acc[3])), int(round(acc[2] / acc[3])), int(round(alpha))))
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    return png


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    targets = [(192, "icon-192.png", False), (512, "icon-512.png", False), (512, "icon-maskable-512.png", True)]
    for size, name, maskable in targets:
        data = render(size, maskable)
        (OUT / name).write_bytes(data)
        print(f"wrote public/icons/{name} ({len(data)} bytes)")


if __name__ == "__main__":
    main()
