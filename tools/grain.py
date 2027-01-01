# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["numpy==2.6.0", "scipy==1.18.1", "pillow==13.0.0"]
#
# [tool.uv]
# exclude-newer = "3d"
# no-build = true
# ///
# Tileable surface noise used by the paint, wood and glass shaders. Everything here is generated.
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as gf
rng = np.random.default_rng(12)
N = 1024
def spec(beta, sx=1, sy=1, lo=1):
    f = np.fft.fft2(rng.standard_normal((N, N)))
    y = np.fft.fftfreq(N)[:, None] * N * sy; x = np.fft.fftfreq(N)[None] * N * sx
    r = np.hypot(x, y); r[0, 0] = 1
    a = np.real(np.fft.ifft2(f * np.where(r < lo, 0, r ** (-beta / 2))))
    r = a.argsort(axis=None).argsort().reshape(N, N) / (N * N)  # flat histogram
    return r
def scratches(n, lmin, lmax, wide=1.0):
    from PIL import ImageDraw
    im = Image.new('L', (N * 2, N * 2), 0)
    for _ in range(n):
        x, y = rng.random(2) * N * 2; a = rng.normal(0.5, .9); L = rng.uniform(lmin, lmax) * 2; b = rng.normal(0, .25)
        pts = [(x + np.cos(a + b * t) * L * t, y + np.sin(a + b * t) * L * t) for t in np.linspace(0, 1, 12)]
        v = int(rng.uniform(40, 255))
        for ox in (-N * 2, 0, N * 2):
            for oy in (-N * 2, 0, N * 2):
                q = [(px + ox, py + oy) for px, py in pts]
                if max(p[0] for p in q) < 0 or min(p[0] for p in q) > N * 2 or max(p[1] for p in q) < 0 or min(p[1] for p in q) > N * 2: continue
                ImageDraw.Draw(im).line(q, fill=v, width=int(rng.choice([1, 1, 2]) * wide))
    return np.asarray(im.resize((N, N), Image.BOX)) / 255
blotch = spec(3.2, lo=2)
chips = spec(3.3, lo=8)
fine = spec(.9, lo=20)
scr = np.clip(scratches(420, 40, 420) * 1.3, 0, 1)
Image.fromarray((np.stack([blotch, chips, fine, ], -1) * 255).astype(np.uint8)).save('.work/noise.png')
# Wood: long fibres along X with pores and slow rings.
fib = spec(1.5, sx=26, sy=1, lo=1); ring = spec(3.4, sx=14, sy=1, lo=1)
pore = np.clip((spec(.7, sx=18, sy=1, lo=30) - .86) / .14, 0, 1)
Image.fromarray((np.stack([ring * .55 + fib * .45, pore, scr], -1) * 255).astype(np.uint8)).save('.work/wood.png')
# Glass: smudges, fingerprints, wiping arcs, fine scratches.
sm = np.clip((spec(3.4, lo=2) - .55) / .45, 0, 1) ** 1.6
wipe = np.zeros((N, N)); yy, xx = np.mgrid[0:N, 0:N]
for cx, cy, r0 in [(350, 980, 520), (760, 1100, 640), (200, 700, 380)]:
    r = np.hypot(xx - cx, yy - cy); band = np.exp(-((r - r0) / 95) ** 2)
    wipe += band * (.5 + .5 * np.sin(r * .55 + 3 * blotch)) * .55
prints = np.zeros((N, N))
for _ in range(34):
    cx, cy = rng.random(2) * N; a = rng.uniform(-.6, .6); s = rng.uniform(.8, 1.15); f = rng.uniform(.35, 1)
    dx, dy = xx - cx, yy - cy
    m = np.abs(dx) + np.abs(dy) < 90
    u = (dx * np.cos(a) + dy * np.sin(a)) / s; v = (-dx * np.sin(a) + dy * np.cos(a)) / s
    oval = np.clip(1.15 - np.hypot(u / 15, v / 21), 0, 1) ** .5
    ridge = .5 + .5 * np.sin(np.hypot(u * 1.15, (v + 5) * .85) * 1.9 + 1.5 * np.sin(v * .13 + u * .09))
    prints = np.maximum(prints, m * oval * ridge * f * (.35 + .65 * chips))
dust = (rng.random((N, N)) > .9993).astype(float); dust = np.clip(gf(dust, .8) * 5, 0, 1)
smear = np.clip(sm * .55 + wipe * sm * .8 + prints * .9, 0, 1)
Image.fromarray((np.stack([smear, np.clip(scratches(260, 30, 500) * 1.2, 0, 1), dust], -1) * 255).astype(np.uint8)).save('.work/glass.png')
