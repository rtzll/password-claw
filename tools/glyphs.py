# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["fonttools==4.69.1", "brotli==1.2.1", "numpy==2.6.0", "scipy==1.18.1", "pillow==13.0.0"]
#
# [tool.uv]
# exclude-newer = "3d"
# no-build = true
# ///
# Flatten the letter outlines and draw a distance-to-edge atlas for the paint wear.
# uv run --locked --script tools/glyphs.py
import json
import numpy as np
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt as edt

SRC = 'node_modules/@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff2'
SET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?&@#$*+'
CAP = 1.62  # letter height in scene units (1 unit = 10 cm)
font = TTFont(SRC)
gs, cmap = font.getGlyphSet(), font.getBestCmap()
cap = font['OS/2'].sCapHeight or 1409
k = CAP / cap
font.flavor = None
font.save('.work/ArchivoBlack.ttf')

def flat(ch, n):
    pen = DecomposingRecordingPen(gs)
    gs[cmap[ord(ch)]].draw(pen)
    out, cur = [], []
    for op, a in pen.value:
        if op == 'moveTo': cur = [a[0]]
        elif op == 'lineTo': cur.append(a[0])
        elif op == 'qCurveTo':
            pts = list(a); p0 = cur[-1]
            for i in range(len(pts) - 1):
                c = pts[i]
                e = pts[i + 1] if i == len(pts) - 2 else ((c[0] + pts[i + 1][0]) / 2, (c[1] + pts[i + 1][1]) / 2)
                for s in range(1, n + 1):
                    t = s / n
                    cur.append(tuple((1 - t) ** 2 * p0[j] + 2 * t * (1 - t) * c[j] + t * t * e[j] for j in (0, 1)))
                p0 = e
        elif op == 'curveTo':
            p0 = cur[-1]; b, c, e = a
            for s in range(1, n + 1):
                t = s / n
                cur.append(tuple((1-t)**3*p0[j]+3*(1-t)**2*t*b[j]+3*(1-t)*t*t*c[j]+t**3*e[j] for j in (0, 1)))
        elif op in ('closePath', 'endPath'):
            c = [cur[0]]
            for p in cur[1:]:
                if np.hypot(p[0] - c[-1][0], p[1] - c[-1][1]) > 2: c.append(p)
            if np.hypot(c[0][0] - c[-1][0], c[0][1] - c[-1][1]) <= 2: c.pop()
            out.append(c)
    return out

area = lambda c: sum(a[0]*b[1]-b[0]*a[1] for a, b in zip(c, c[1:] + c[:1])) / 2
CELL, COLS = 256, 8
rows = -(-len(SET) // COLS)
SPAN = 2.2  # units covered by a cell
RANGE = .3  # distance encoded by 0..1
atlas = np.zeros((rows * CELL, COLS * CELL), np.uint8)
data = {}
for i, ch in enumerate(SET):
    fine = flat(ch, 6)
    xs = [p[0] for c in fine for p in c]; ys = [p[1] for c in fine for p in c]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    # '*' and '+' are drawn small in the font: bring them up to a size the claw can hold.
    s = k * (1.0 if ch not in '*+' else (1.3 * cap / CAP) / (max(ys) - min(ys)) * 1.0)
    norm = lambda cs: [[[round((x - cx) * s, 4), round((y - cy) * s, 4)] for x, y in c] for c in cs]
    f, c = norm(fine), norm(flat(ch, 2))
    if ch in '!?':  # a dowel holds the dot on
        lo = min(f, key=lambda q: max(p[1] for p in q)); hi = max(f, key=lambda q: max(p[1] for p in q))
        mx = (min(p[0] for p in lo) + max(p[0] for p in lo)) / 2
        dowel = [round(mx, 4), max(p[1] for p in lo) - .12, min(p[1] for p in hi) + .12]
    else: dowel = None
    sign = np.sign(area(max(f, key=lambda q: abs(area(q)))))
    data[ch] = dict(cell=i, fine=f, coarse=c, dowel=dowel,
        solid=[bool(np.sign(area(q)) == sign) for q in f],
        w=round((max(xs) - min(xs)) * s, 4), h=round((max(ys) - min(ys)) * s, 4))
    up = 4
    im = Image.new('L', (CELL * up, CELL * up), 0); d = ImageDraw.Draw(im)
    pix = lambda p: ((p[0] / SPAN + .5) * CELL * up, (.5 - p[1] / SPAN) * CELL * up)
    for q in sorted(f, key=lambda q: -abs(area(q))):
        d.polygon([pix(p) for p in q], fill=255 if np.sign(area(q)) == sign else 0)
    dist = edt(np.array(im) > 127) / (CELL * up) * SPAN
    dist = dist.reshape(CELL, up, CELL, up).mean((1, 3))
    r, cc = divmod(i, COLS)
    atlas[r*CELL:(r+1)*CELL, cc*CELL:(cc+1)*CELL] = np.clip(dist / RANGE, 0, 1) * 255
Image.fromarray(atlas).save('public/edges.png', optimize=True)
json.dump(dict(cols=COLS, rows=rows, span=SPAN, range=RANGE, depth=.52, glyphs=data), open('src/glyphs.json', 'w'))
print({c: (d['w'], d['h'], len(d['fine']), d['solid']) for c, d in data.items() if c in 'AIO!?@*+#8'}, atlas.shape)
