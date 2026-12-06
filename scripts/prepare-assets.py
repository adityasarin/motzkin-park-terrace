"""One-off: turn the client's Drive assets (artifacts/) into web assets in landing/assets/.
Run from the repo root:  python -I scripts/prepare-assets.py
Needs Pillow. Re-running overwrites the outputs."""
import io, zipfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "artifacts"
IMG = ROOT / "landing/assets/img"
LOGO = ROOT / "landing/assets/logo"

def find(pattern):
    hits = sorted(ART.glob(pattern))
    if not hits:
        raise SystemExit(f"missing: artifacts/{pattern}")
    return hits[0]

def webp(im, path, width, q=80):
    im = im.copy()
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(path, "WEBP", quality=q, method=6)
    print(f"{path.relative_to(ROOT)}  {im.width}x{im.height}  {path.stat().st_size // 1024} KB")

# 1. Logo sheet: PT wordmark, Motzkin logo, gold motif
sheet = Image.open(find("PT Logo*/**/PT logo, motifs.png")).convert("RGBA")

def trim(box):
    c = sheet.crop(box)
    return c.crop(c.getchannel("A").getbbox())

pt = trim((1150, 850, 2120, 1650))
motzkin = trim((2200, 850, 3120, 1420))  # starts right of the divider line
motif = trim((1000, 0, 2800, 720))

def is_gold(r, g, b):
    return r - b > 70 and r >= g and g - b > 25

def ivory(im):
    """Recolour everything that is not gold to ivory, for use on dark green."""
    out = im.copy(); px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a and not is_gold(r, g, b):
                px[x, y] = (246, 243, 234, a)
    return out

for name, im in {"pt-logo-green": pt, "pt-logo-ivory": ivory(pt)}.items():
    small = im.resize((480, round(im.height * 480 / im.width)), Image.LANCZOS)
    small.save(LOGO / f"{name}.png", optimize=True)
    webp(im, LOGO / f"{name}.webp", 480, q=90)
webp(ivory(motzkin), LOGO / "motzkin-logo-ivory.webp", 360, q=90)
webp(motif, IMG / "motif-gold.webp", 1200, q=82)

# 2. Home-section renders (1672x941). 3.png is NOT used: its gate sign names another project.
renders = {"1.png": "render-street-perspective", "2.png": "render-frontage"}
for src, name in renders.items():
    im = Image.open(find(f"Home section Images*/**/{src}")).convert("RGB")
    for w in (640, 1280, 1672):
        webp(im, IMG / f"{name}-{w}.webp", w, q=78)
    if src == "1.png":  # portrait crop for phones: the row of houses and the avenue
        h = im.height; w = round(h * 0.62)
        port = im.crop((640, 0, 640 + w, h))
        for pw in (480, 800):
            webp(port, IMG / f"{name}-portrait-{pw}.webp", pw, q=78)

# 3. Floor plans (brochure pages, 1414x2000)
with zipfile.ZipFile(find("Floor plan*/**/Floor plan.zip")) as z:
    for src, name in (("4.jpg", "floorplan-4bhk"), ("5.jpg", "floorplan-5bhk")):
        im = Image.open(io.BytesIO(z.read(src))).convert("RGB")
        webp(im, IMG / f"{name}-800.webp", 800, q=80)
        webp(im, IMG / f"{name}-1414.webp", 1414, q=82)
