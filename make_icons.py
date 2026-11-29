#!/usr/bin/env python3
"""Generate paw-print PNG app icons using only the Python standard library."""
import struct, zlib, math

# Theme colors
BG_TOP = (0x5B, 0x8C, 0x7B)     # muted green
BG_BOT = (0x3E, 0x63, 0x57)     # deeper green
PAW    = (0xFF, 0xF4, 0xE0)     # cream

def rounded_rect(x, y, w, h, r, px, py):
    """True if point (px,py) inside rounded rect."""
    if px < x or px > x + w or py < y or py > y + h:
        return False
    # corners
    for cx, cy in ((x + r, y + r), (x + w - r, y + r),
                   (x + r, y + h - r), (x + w - r, y + h - r)):
        if (cx - x <= r) and (cy - y <= r):
            pass
    # simpler: check each corner region
    if px < x + r and py < y + r:
        return (px - (x + r))**2 + (py - (y + r))**2 <= r*r
    if px > x + w - r and py < y + r:
        return (px - (x + w - r))**2 + (py - (y + r))**2 <= r*r
    if px < x + r and py > y + h - r:
        return (px - (x + r))**2 + (py - (y + h - r))**2 <= r*r
    if px > x + w - r and py > y + h - r:
        return (px - (x + w - r))**2 + (py - (y + h - r))**2 <= r*r
    return True

def make(size, path):
    S = size
    # paw geometry scaled to size
    cx, cy = S * 0.5, S * 0.56
    main_r = S * 0.17
    toe_r = S * 0.082
    toes = [
        (cx - S*0.20, cy - S*0.17),
        (cx - S*0.07, cy - S*0.26),
        (cx + S*0.07, cy - S*0.26),
        (cx + S*0.20, cy - S*0.17),
    ]
    rr_r = S * 0.22
    rows = []
    for py in range(S):
        row = bytearray()
        for px in range(S):
            inside_bg = rounded_rect(0, 0, S, S, rr_r, px, py)
            if not inside_bg:
                row += bytes((0, 0, 0, 0))
                continue
            # gradient background
            t = py / S
            r = int(BG_TOP[0] + (BG_BOT[0]-BG_TOP[0]) * t)
            g = int(BG_TOP[1] + (BG_BOT[1]-BG_TOP[1]) * t)
            b = int(BG_TOP[2] + (BG_BOT[2]-BG_TOP[2]) * t)
            color = (r, g, b)
            # paw main pad (slightly squashed ellipse)
            dx = (px - cx) / (main_r * 1.15)
            dy = (py - cy) / (main_r * 0.95)
            if dx*dx + dy*dy <= 1.0:
                color = PAW
            else:
                for tx, ty in toes:
                    if (px - tx)**2 + (py - ty)**2 <= toe_r*toe_r:
                        color = PAW
                        break
            row += bytes((color[0], color[1], color[2], 255))
        rows.append(bytes(row))

    # encode PNG (RGBA, 8-bit)
    raw = bytearray()
    for row in rows:
        raw.append(0)  # filter type 0
        raw += row
    compressed = zlib.compress(bytes(raw), 9)

    def chunk(typ, data):
        c = struct.pack(">I", len(data)) + typ + data
        c += struct.pack(">I", zlib.crc32(typ + data) & 0xffffffff)
        return c

    sig = b'\x89PNG\r\n\x1a\n'
    ihdr = struct.pack(">IIBBBBB", S, S, 8, 6, 0, 0, 0)
    png = sig + chunk(b'IHDR', ihdr) + chunk(b'IDAT', compressed) + chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(png)
    print("wrote", path, S)

make(192, "icon-192.png")
make(512, "icon-512.png")
make(180, "apple-touch-icon.png")
make(32, "favicon-32.png")
