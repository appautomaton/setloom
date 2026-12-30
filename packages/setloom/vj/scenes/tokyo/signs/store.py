"""Stores what bake.html drew: python3 packages/setloom/vj/scenes/tokyo/signs/store.py <file with the result of `() => ({image: SHEET(.88), places: PLACES})`>.
sheet.webp is for looking at. sheet.js holds the same picture as text, because a page opened from disk may not hand an image file to the graphics card."""
import base64, json, pathlib, sys
here = pathlib.Path(__file__).parent
data = json.loads(pathlib.Path(sys.argv[1]).read_text())
(here / 'sheet.webp').write_bytes(base64.b64decode(data['image'].split(',')[1]))
(here / 'sheet.js').write_text('// Written by store.py. The signs of Tokyo in one sheet: the picture, and for each sign its corners in it, its metres and what it is made of.\nglobalThis.TOKYO_SHEET=' + json.dumps(data, separators=(',', ':'), ensure_ascii=False) + ';\n')
print(len(data['places']), 'signs,', (here / 'sheet.js').stat().st_size // 1024, 'KB')
