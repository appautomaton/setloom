# SPDX-License-Identifier: AGPL-3.0-only
"""Turns a line of text into one SVG path.   uv run --with fonttools --with brotli --with uharfbuzz python outline.py <font.woff2> <weight> <letter spacing in em> <text> ..."""
import json, sys, io
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

path, weight, spacing, *lines = sys.argv[1:]
font = instantiateVariableFont(TTFont(path), {'wght': float(weight)}); font.flavor = None
data = io.BytesIO(); font.save(data); face = hb.Face(data.getvalue()); shaper = hb.Font(face); glyphs = font.getGlyphSet(); names = font.getGlyphOrder(); em = font['head'].unitsPerEm
out = []
for text in lines:
    b = hb.Buffer(); b.add_str(text); b.guess_segment_properties(); hb.shape(shaper, b, {'kern': True, 'liga': True})
    pen, x = SVGPathPen(glyphs, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.')), 0
    k = 100 / em                                                                             # 100 units to the em.
    for info, pos in zip(b.glyph_infos, b.glyph_positions):
        glyphs[names[info.codepoint]].draw(TransformPen(pen, (k, 0, 0, -k, x + pos.x_offset * k, 0))); x += pos.x_advance * k + float(spacing) * 100
    out.append({'text': text, 'd': pen.getCommands(), 'width': round(x, 1)})
json.dump(out, sys.stdout)
