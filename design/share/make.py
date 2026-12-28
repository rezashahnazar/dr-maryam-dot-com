#!/usr/bin/env python3
"""
Makes the pictures that messengers and social networks show for a page: public/og.jpg, public/og-en.jpg and public/og/<language>/<name>.jpg.

    python3 design/share/make.py                 # all of them
    python3 design/share/make.py botox karaj     # only those whose address holds one of these words

It needs Python with playwright and Pillow, `pnpm install`, and the licensed typeface. The licence forbids sharing the font, so it is
NOT in this repository and must never be added: point SHARE_FONT at IRANYekanXVF.woff2 on a computer that holds the licence.

The words come from the site's own content (say.ts), the logos from src/assets/brand, untouched, and the drawings from the engine that
draws them on the site (src/client/skin.js). Change any of those, run this again, and look at every picture before it is committed.
"""
import base64, io, json, os, re, subprocess, sys
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
FONT = Path(os.environ.get("SHARE_FONT", "/home/claude/fonts/lic/IRANYekanXVF.woff2"))
HEAVY = 90_000
# The best quality that keeps a picture light, from Next's own image library. The drawings are full of fine lines, so they need its better packing.
PACK = """
const { createRequire } = require("node:module"), sharp = createRequire(require.resolve("next/package.json", { paths: [process.cwd()] }))("sharp"), chunks = [];
process.stdin.on("data", (c) => chunks.push(c)).on("end", async () => {
  let out;
  for (const quality of [86, 84, 82, 80, 78]) { out = await sharp(Buffer.concat(chunks)).jpeg({ quality, mozjpeg: true, chromaSubsampling: "4:2:0" }).toBuffer(); if (out.length <= %d) break; }
  process.stdout.write(out);
});
""" % HEAVY

# Where each scene is stopped, and what of it is in view: [moment, middle x, middle y, width], in the drawing's own units.
VIEW = {
    "botox": [.47, 490, 610, 700], "filler": [.58, 372, 505, 640], "booster": [.521, 482, 410, 536], "plla": [.68, 470, 505, 560], "meso": [.4925, 490, 372, 520],
    "prp": [.52, 600, 440, 560], "laser": [.5, 500, 325, 500], "subcision": [.55, 480, 470, 560], "mole": [.56, 500, 350, 440], "tag": [.44, 480, 300, 440],
    "biopsy": [.6, 450, 380, 500], "acne": [.2, 490, 390, 440], "melasma": [.3, 500, 345, 400], "hairloss": [.86, 520, 470, 600], "hairfiller": [.49, 530, 460, 600],
}
# The same for the small pictures on the list of treatments.
TILE = {
    "botox": [.5, 505, 900, 330], "filler": [.7, 500, 630, 420], "booster": [.6, 500, 400, 420], "plla": [.7, 500, 590, 400], "meso": [.58, 500, 340, 380],
    "prp": [.6, 640, 510, 360], "laser": [.5, 490, 290, 340], "subcision": [.55, 500, 440, 420], "mole": [.4, 500, 325, 300], "tag": [.2, 505, 215, 310],
    "biopsy": [.5, 562, 320, 340], "acne": [.2, 490, 380, 340], "melasma": [.3, 500, 330, 310], "hairloss": [.86, 450, 640, 420], "hairfiller": [.6, 540, 290, 480],
}

# The two halves of one picture need their middle in the middle.
HALVES = VIEW | {"filler": [0, 500, 490, 520]}
SHAPE = {"all": (TILE, 181.33 / 119.6), "halves": (HALVES, 560 / 630)}

uri = lambda path, kind: f"data:{kind};base64,{base64.b64encode(Path(path).read_bytes()).decode()}"


def aimed(source, views, aspect):
    """The drawing with its own views replaced by the ones above, and bent in finer steps than a moving one can afford. Nothing else in it changes."""
    assert "const step = coarse ? 5 : 2.5;" in source
    source = source.replace("const step = coarse ? 5 : 2.5;", "const step = 1;")
    for name, (_, x, y, w) in views.items():
        source, n = re.subn(rf"(S\.{name} = \{{\s*box: )\[[^\]]*\]", rf"\g<1>[{x}, {y}, {w}, {w / aspect:.1f}]", source)
        assert n == 1, name
    return source


def page_of(views, aspect):
    brand, svg = ROOT / "src/assets/brand", "image/svg+xml"
    mark = (brand / "mark.svg").read_text().replace("#651d32", "#fcf8f1")  # her mark in cream, as in her brand kit
    logos = {"fa": uri(brand / "lockup-header-burgundy.svg", svg), "en": uri(brand / "lockup-header-burgundy-en.svg", svg), "mark": f"data:{svg};base64,{base64.b64encode(mark.encode()).decode()}"}
    skin = aimed((ROOT / "src/client/skin.js").read_text().replace("export const SkinAtlas", "const SkinAtlas"), views, aspect)
    parts = {"__FONT__": uri(FONT, "font/woff2"), "__PHOTO__": uri(ROOT / "src/assets/img/hero-wide.webp", "image/webp"), "__LOGOS__": json.dumps(logos), "__SKIN__": skin}
    return re.sub("|".join(parts), lambda m: parts[m[0]], (Path(__file__).parent / "template.html").read_text())


def main(only):
    if not FONT.exists():
        sys.exit(f"The licensed font is not at {FONT}. Set SHARE_FONT to where it is; it is never kept in this repository.")
    said = subprocess.run(["pnpm", "-s", "tsx", "design/share/say.ts"], cwd=ROOT, check=True, capture_output=True, text=True).stdout
    pictures = [p for p in json.loads(said) if not only or any(o in p["file"] for o in only)]
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for kind in dict.fromkeys(p["art"]["kind"] if p["art"]["kind"] in SHAPE else "" for p in pictures):
            views, aspect = SHAPE.get(kind, (VIEW, 560 / 630))
            # Drawn at twice the size and brought down once, so thin lines and small letters stay clean.
            page = browser.new_page(viewport={"width": 1200, "height": 630}, device_scale_factor=2)
            page.set_content(page_of(views, aspect))
            for p in (p for p in pictures if (p["art"]["kind"] if p["art"]["kind"] in SHAPE else "") == kind):
                page.evaluate("([p, v, t]) => show(p, v, t)", [p, VIEW, TILE])
                faults = page.evaluate("faults()")
                shot = Image.open(io.BytesIO(page.screenshot())).convert("RGB").resize((1200, 630), Image.LANCZOS)
                out = ROOT / "public" / p["file"].lstrip("/")
                out.parent.mkdir(parents=True, exist_ok=True)
                png = io.BytesIO()
                shot.save(png, "PNG")
                out.write_bytes(subprocess.run(["node", "-e", PACK], cwd=ROOT, input=png.getvalue(), check=True, capture_output=True).stdout)
                size = out.stat().st_size
                print(f"{p['file']:36} {size / 1000:5.0f} KB{'  HEAVY' if size > HEAVY else ''}{'  ' + '; '.join(faults) if faults else ''}")
            page.close()
        browser.close()


main(sys.argv[1:])
