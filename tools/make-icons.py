"""Makes every picture of the logo from brand/logo.png: the program and installer icon, the logo in the app and the one on
the web page. The artwork is only cut out and made smaller, never redrawn. Run it again when the logo changes. Needs Pillow."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
LEFT, SIDE = 314, 1304  # where the tile is in brand/logo.png, the same from the left and from the top
CURVE, BEND = 354, 2.31  # its corner, measured on the drawing: |1-x/CURVE|^BEND + |1-y/CURVE|^BEND = 1
EDGE = 2  # cut this far inside, so no line of the background stays


def inside(x, y):
    """Whether a point, counted from the top left of the tile, is on the tile."""
    x, y = min(x, SIDE - x) - EDGE, min(y, SIDE - y) - EDGE
    if x < 0 or y < 0:
        return False
    if x >= CURVE or y >= CURVE:
        return True
    return (1 - x / CURVE) ** BEND + (1 - y / CURVE) ** BEND <= 1


def tile():
    im = Image.open(ROOT / 'brand/logo.png').convert('RGB').crop((LEFT, LEFT, LEFT + SIDE, LEFT + SIDE))
    mask = Image.new('L', im.size)
    mask.putdata([255 if inside(x + .5, y + .5) else 0 for y in range(SIDE) for x in range(SIDE)])
    im.putalpha(mask)
    return im


def main():
    big = tile()
    # Pillow weighs colours by how solid they are when it makes a picture smaller, so the edge does not turn dark
    size = lambda n: big.resize((n, n), Image.LANCZOS)
    size(512).save(ROOT / 'app/icons/icon.png', optimize=True)
    sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
    each = [size(n) for n in sizes]
    each[-1].save(ROOT / 'app/icons/icon.ico', sizes=[(n, n) for n in sizes], append_images=each[:-1])
    size(192).save(ROOT / 'ui/logo.png', optimize=True)
    site = ROOT / 'Web Page/webpage/superdock'
    size(256).save(site / 'icon.png', optimize=True)
    size(64).save(site / 'favicon.png', optimize=True)
    size(84).save(site / 'logo-84.webp', quality=88, method=6)  # shown at 28, sharp on a phone


if __name__ == '__main__':
    main()
