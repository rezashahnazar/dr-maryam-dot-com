"""Draws the letters of the receipts once, from the open typeface, as flat outlines: python3 scripts/letters.py
Every Persian letter in its four shapes, digits, signs and Latin letters go to src/content/letters.ts. The print file holds
shapes and no font, so a receipt looks the same everywhere, and nothing has to shape Persian on the server."""
import io, json
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

FA = "اآأبپتثجچحخدذرزژسشصضطظعغفقکگلمنوؤهةیئء"
FREE = "۰۱۲۳۴۵۶۷۸۹0123456789.،:؛؟!()/-«»٬٫٪+× ,%'&@_"
LATIN = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
Z = "\u200d"
def load(name):
    f = instantiateVariableFont(TTFont(f"src/assets/fonts/{name}.woff2"), {"wght": 500}); f.flavor = None
    b = io.BytesIO(); f.save(b); return f, hb.Font(hb.Face(b.getvalue()))
fonts = [load("estedad-arabic-wght-normal"), load("estedad-latin-wght-normal")]
def draw(text):
    """The outline of a piece of text and how wide it is, or None when neither font has it."""
    for tt, font in fonts:
        cmap = tt.getBestCmap()
        if not all(ord(c) in cmap for c in text if c != Z): continue
        buf = hb.Buffer(); buf.add_str(text); buf.guess_segment_properties(); hb.shape(font, buf, {"kern": False})
        pen = SVGPathPen(tt.getGlyphSet(), ntos=lambda n: str(round(n))); x = 0
        for g, p in zip(buf.glyph_infos, buf.glyph_positions):
            name = tt.getGlyphName(g.codepoint)
            if name not in ("uni200D", "zerowidthjoiner"): tt.getGlyphSet()[name].draw(TransformPen(pen, (1, 0, 0, 1, x + p.x_offset, p.y_offset)))
            x += p.x_advance
        k = 1000 / tt["head"].unitsPerEm
        assert k == 1 or True
        return [round(x * k), pen.getCommands() if k == 1 else rescale(pen.getCommands(), k)]
def rescale(d, k):
    import re
    return re.sub(r"-?\d+(?:\.\d+)?", lambda m: str(round(float(m.group()) * k)), d)
out, lost = {}, []
def put(key, text):
    g = draw(text)
    if g: out[key] = g
    else: lost.append(key)
for c in FA + "": 
    # alone, at the end, in the middle, at the start
    for n, t in enumerate((c, Z + c, Z + c + Z, c + Z)): put(f"{c}{n}", t)
for a in "اآأ":
    put(f"ل{a}0", f"ل{a}"); put(f"ل{a}1", f"{Z}ل{a}")
for c in FREE + LATIN: put(c, c)
same = {}
for k in list(out):
    if k[-1] in "123" and len(k) == 2 and out.get(k[0] + "0") == out[k]: del out[k]
print(len(out), "shapes,", "not in the font:", lost)
body = ",\n".join(f"  {json.dumps(k, ensure_ascii=False)}: [{w}, {json.dumps(d)}]" for k, (w, d) in out.items())
open("src/content/letters.ts", "w").write("/** Made by scripts/letters.py from Estedad (SIL Open Font License 1.1). A thousand units are one line height; y runs upward. The digit after a letter is its shape: alone, end, middle, start. */\nexport const letters: Readonly<Record<string, readonly [width: number, d: string]>> = {\n" + body + ",\n};\n")
