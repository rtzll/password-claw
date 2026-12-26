# Board renders to web images. uv run --no-project --with pillow python tools/board_pack.py
import os
from PIL import Image
here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for n in ('wide-off', 'wide-on', 'phone-off', 'phone-on', 'chain'):
    Image.open(f'{here}/.work/board/{n}.png').convert('RGBA').save(f'{here}/public/{n}.webp', quality=86, alpha_quality=90, method=6)
    print(n, os.path.getsize(f'{here}/public/{n}.webp') // 1024, 'kB')
