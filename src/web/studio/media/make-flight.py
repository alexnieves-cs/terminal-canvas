"""Stage 1 prototype: the demo's drone pass, made from one public aerial photo.

The photo is a USDA NAIP orthophoto of Flagstaff, AZ (public domain, 0.6 m
per pixel). This script flies a virtual camera over it along a smooth path
and writes three things the studio uses:
  flight-0412.mp4   the footage (960x540, 24 fps, 24 s)
  flight-0412.csv   the flight log: t, east_m, north_m, alt_m
  ../kits/scene/ground.jpg   the photo, smaller, for the Scene kit's ground
Run: python3 make-flight.py /path/to/naip.jpg
"""
import csv, subprocess, sys
from PIL import Image

SRC = sys.argv[1]
GSD = 0.6
W, H, FPS, DUR = 960, 540, 24, 24.0
# (t, x_px, y_px, alt_m) on the source photo
KEYS = [(0, 1960, 430, 110), (6, 1720, 860, 86), (12, 2060, 1060, 80), (18, 2400, 900, 90), (24, 2430, 610, 104)]

img = Image.open(SRC).convert('RGB')
IW, IH = img.size

def cat(p0, p1, p2, p3, u):
    return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3)

def at(t):
    k = max(0, min(len(KEYS) - 2, int(t // 6)))
    u = (t - KEYS[k][0]) / (KEYS[k + 1][0] - KEYS[k][0])
    P = [KEYS[max(0, k - 1)], KEYS[k], KEYS[k + 1], KEYS[min(len(KEYS) - 1, k + 2)]]
    return tuple(cat(P[0][i], P[1][i], P[2][i], P[3][i], u) for i in (1, 2, 3))

def foot(alt):
    fw = alt * 7.0
    return fw, fw * H / W

ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                       '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', 'flight-0412.mp4'], stdin=subprocess.PIPE)
rows = []
n = int(DUR * FPS)
for i in range(n):
    t = i / FPS
    x, y, alt = at(t)
    fw, fh = foot(alt)
    box = (x - fw / 2, y - fh / 2, x + fw / 2, y + fh / 2)
    assert box[0] >= 0 and box[1] >= 0 and box[2] <= IW and box[3] <= IH, (t, box)
    fr = img.resize((W, H), Image.BICUBIC, box=box)
    ff.stdin.write(fr.tobytes())
    if i % 6 == 0:
        rows.append((round(t, 3), round((x - IW / 2) * GSD, 2), round((IH / 2 - y) * GSD, 2), round(alt, 2)))
ff.stdin.close(); ff.wait()
with open('flight-0412.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['t', 'east_m', 'north_m', 'alt_m']); w.writerows(rows)
g = img.resize((2048, round(2048 * IH / IW)), Image.LANCZOS)
g.save('../kits/scene/ground.jpg', quality=82)
print('frames', n, 'log rows', len(rows), 'ground', g.size)
