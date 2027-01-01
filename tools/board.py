# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["numpy==2.6.0", "scipy==1.18.1", "pillow==13.0.0"]
#
# [tool.uv]
# exclude-newer = "3d"
# no-build = true
# ///
# Paint for the two form boards: quiet enamel and worn steel, laid out in the same pixels as the page.
# uv run --locked --script tools/board.py
import json, os
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt as edt, map_coordinates
here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = here + '/.work/board'
os.makedirs(out, exist_ok=True)
S = 3
load = lambda n: np.asarray(Image.open(f'{here}/public/{n}.webp').convert('RGB')).astype(np.float32) / 255
noise, wood = load('noise'), load('wood')
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a * (1 - t) + b * t
def tex(t, u, v):
    h, w = t.shape[:2]
    return np.stack([map_coordinates(t[..., c], [(v * h) % h, (u * w) % w], order=1, mode='grid-wrap') for c in range(3)], -1)
def save(name, linear):
    c = np.clip(linear, 0, 1)
    c = np.where(c < .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)
    Image.fromarray((c * 255 + .5).astype(np.uint8)).save(f'{out}/{name}.png')
def data(name, a):
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{out}/{name}.png')
def height(name, a):
    Image.fromarray((np.clip(a, 0, 1) * 65535).astype(np.uint16)).save(f'{out}/{name}.png')
V = lambda *c: np.array(c, np.float32)
for name, plan in json.load(open(here + '/scene/board.json')).items():
    W, H = plan['size']
    y, x = np.mgrid[0:H * S, 0:W * S].astype(np.float32) / S
    seed = .31 if name == 'phone' else 0.
    p = (x / 100 + seed * 7, y / 100 + seed * 3)
    na, nb, nc = (tex(noise, p[0] * k, p[1] * k) for k in (.23, .95, 3.1))
    run = tex(noise, p[0] * .9, p[1] * .05 + .2)
    sc = tex(wood, p[0] * .5, p[1] * .5 + .3)
    # Honest wear only: bare metal at the frame and a hairline round each recess. The rest stays calm behind the type.
    f = plan['frame']
    away = np.minimum(np.minimum(x, W - x), np.minimum(y, H - y)) - f
    corner = np.minimum(np.hypot(np.minimum(x, W - x) - f, y - f), np.hypot(np.minimum(x, W - x) - f, H - y - f))
    bite = nb[..., 1] * .62 + na[..., 1] * .24 + nc[..., 1] * .14
    solid = np.ones((H * S, W * S), bool)
    for r in plan['wells'] + [plan['button']]:
        a, b, c, d = (int(v * S) for v in r)
        solid[b:b + d, a:a + c] = False
    lip = np.exp(-edt(solid) / S / 1.1)
    edge = np.maximum(np.exp(-away.clip(0) / 3), .95 * np.exp(-corner / 9))
    shut = np.exp(-away.clip(0) / 16)
    gone = np.maximum(ss(0, .03, edge * .80 + bite * .95 - 1.02), ss(0, .05, lip * .8 + bite * .6 - .95))
    halo = np.clip(ss(0, .03, edge * .80 + bite * .95 - .98) - gone, 0, 1)
    dirt = np.clip(ss(.15, .95, shut) * (.35 + .6 * na[..., 0]) + ss(.62, .98, run[..., 1]) * .10, 0, 1)
    scuff = ss(.45, .9, sc[..., 2]) * ss(.35, .7, na[..., 1])
    e = lambda a: a[..., None]
    paint = V(.050, .112, .104) * e(mix(.90, 1.12, na[..., 0]) * mix(.96, 1.04, nb[..., 2]))
    paint = mix(paint, V(.012, .010, .008), e(dirt * .62))
    paint = mix(paint, paint * 1.7 + .012, e(scuff * .22))
    rust = mix(V(.085, .028, .010), V(.24, .085, .025), e(nc[..., 0]))
    rusty = ss(.35, .62, nb[..., 0] + shut * .3)
    metal = mix(V(.30, .28, .26), rust, e(rusty))
    save(name + '-paint', mix(mix(paint, rust * .8, e(halo * .8)), metal, e(gone)))
    rough = mix(.26 + .17 * na[..., 0] + .10 * nb[..., 2] + dirt * .3 + scuff * .14, mix(.42, .85, nb[..., 0]), gone)
    data(name + '-paint-surf', np.stack([rough, gone * (1 - rusty) * .9, gone], -1))
    height(name + '-paint-high', .3 + (1 - gone) * .4 + halo * .12 + nc[..., 0] * .018 + nb[..., 0] * .03 - scuff * .03)
    line = tex(wood, p[0] * .35, p[1] * 1.9)[..., 0]
    tarnish = np.clip(ss(.35, .9, na[..., 0] * .65 + nb[..., 0] * .35) * .75 + .15, 0, 1)
    rust_ = ss(.66, .92, nb[..., 1] * .5 + na[..., 1] * .3 + nc[..., 0] * .2)
    steel = V(.24, .215, .185) * e(mix(.74, 1.12, nb[..., 0]) * mix(.9, 1.08, line))
    steel = mix(steel, V(.09, .068, .048), e(tarnish * .6))
    save(name + '-steel', mix(steel, rust, e(rust_ * .85)))
    data(name + '-steel-surf', np.stack([np.clip(.30 + tarnish * .28 + line * .1 + rust_ * .4 + ss(.3, .8, sc[..., 2]) * .14, 0, 1), 1 - rust_ * .9, rust_], -1))
    height(name + '-steel-high', .4 + line * .06 + nb[..., 0] * .1 + rust_ * nc[..., 0] * .3 - ss(.3, .8, sc[..., 2]) * .06)
    save(name + '-well', V(.010, .020, .020) * e(mix(.8, 1.2, na[..., 0])))
    # Milk glass like the sign on the machine: dull when off, bulbs behind it when on.
    bx, by, bw, bh = plan['button']
    age = e(mix(.88, 1.04, nb[..., 0]) * mix(.9, 1.05, na[..., 0]))
    rim = e(1 - .35 * np.exp(-np.minimum(np.minimum(x - bx, bx + bw - x), np.minimum(y - by, by + bh - y)).clip(0) / 7))
    save(name + '-glow', V(.085, .066, .044) * age * rim)
    lamps = sum(np.exp(-(((x - bx - bw * c) / 44) ** 2 + ((y - by - bh / 2) / 34) ** 2)) for c in (.1, .37, .63, .9))
    save(name + '-lit', mix(V(.30, .150, .045), V(.92, .62, .30), e(np.clip(lamps, 0, 1))) * age * rim)
print('ok')
