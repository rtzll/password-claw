# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["numpy==2.6.0", "scipy==1.18.1", "pillow==13.0.0", "openexr==3.5.5"]
#
# [tool.uv]
# exclude-newer = "3d"
# no-build = true
# ///
# Turn the newest bakes into small web textures.
# uv run --locked --script tools/pack.py
import glob, json, sys
import numpy as np, OpenEXR
from PIL import Image
from scipy.ndimage import median_filter, gaussian_filter
W = '.work/'
def new(n):
    f = sorted(glob.glob(W + n + '-*.exr'))[-1]
    ch = OpenEXR.File(f).channels()
    a = next(c.pixels for k, c in ch.items() if k in ('RGB', 'RGBA')) if any(k in ch for k in ('RGB', 'RGBA')) else np.stack([ch[c].pixels for c in 'RGB'], -1)
    return np.nan_to_num(a[..., :3].astype(np.float32))
def calm(a):
    # Remove fireflies without softening shadow edges much.
    m = np.stack([median_filter(a[..., i], 3) for i in range(3)], -1)
    out = np.where(a > m * 1.35 + .01, m, a)
    b = np.stack([gaussian_filter(out[..., i], .8) for i in range(3)], -1)
    return b
scale = {}
for n in ('fill', 'bounce'):
    a = calm(new(n)); top = float(np.percentile(a, 99.7)); scale[n] = top
    Image.fromarray((np.sqrt(np.clip(a / top, 0, 1)) * 255 + .5).astype(np.uint8)).save(f'public/{n}.webp', quality=90, method=6)
w = new('wear')
Image.fromarray((np.clip(w, 0, 1) * 255).astype(np.uint8)).save('public/wear.webp', quality=88, method=6)
for n in ('inside', 'outside'):
    a = np.clip(new(n), 0, 60); a = a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, 3).mean((1, 3)) if a.shape[0] >= 512 else a
    # Shared-exponent bytes: three.js reads these straight into a float texture.
    m = a.max(-1); e = np.ceil(np.log2(np.maximum(m, 1e-6))); s = np.exp2(-e)[..., None] * 255
    rgbe = np.concatenate([np.clip(a * s, 0, 255), (e + 128)[..., None]], -1).astype(np.uint8)
    open(f'public/{n}.rgbe', 'wb').write(np.array([a.shape[1], a.shape[0]], np.uint16).tobytes() + rgbe.tobytes())
try: Image.open(W + 'room.png').convert('RGB').save('public/room.webp', quality=92, method=6)
except FileNotFoundError: pass
for n in ('noise', 'wood', 'glass'):
    try: Image.open(W + n + '.png').save(f'public/{n}.webp', quality=90, method=6)
    except FileNotFoundError: pass
json.dump(scale, open('src/light.json', 'w')); print(scale)
