"""Draws the app icon as PNG files, using only the Python standard library."""
import math
import struct
import sys
import zlib

GREEN, WHITE = (15, 107, 92), (255, 255, 255)
HANDS = [(0.5, 0.332), (0.62, 0.569)]


def white_distance(x, y):
    """Distance to the nearest white shape, negative inside it (icon is 1 wide)."""
    best = abs(math.hypot(x - 0.5, y - 0.5) - 0.268) - 0.032
    for hx, hy in HANDS:
        dx, dy = hx - 0.5, hy - 0.5
        t = max(0, min(1, ((x - 0.5) * dx + (y - 0.5) * dy) / (dx * dx + dy * dy)))
        best = min(best, math.hypot(x - 0.5 - t * dx, y - 0.5 - t * dy) - 0.029)
    return best


def png(size):
    rows = bytearray()
    for j in range(size):
        rows.append(0)
        for i in range(size):
            d = white_distance((i + 0.5) / size, (j + 0.5) / size) * size
            a = max(0, min(1, 0.5 - d))
            rows += bytes(round(g + (w - g) * a) for g, w in zip(GREEN, WHITE))

    def chunk(kind, body):
        crc = zlib.crc32(kind + body)
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", crc)

    header = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header)
            + chunk(b"IDAT", zlib.compress(bytes(rows), 9)) + chunk(b"IEND", b""))


for size in (180, 512):
    with open(f"{sys.argv[1]}/icon-{size}.png", "wb") as f:
        f.write(png(size))
