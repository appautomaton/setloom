# SPDX-License-Identifier: AGPL-3.0-only
"""Hang one piece of cloth for each song from the three threads.

The pieces are photographs of `making/swatch.html` in the website's repository, one <song>.png each.

    uv run --with pillow --with numpy python docs/images/source/songs.py <folder of pieces> docs/images/songs.webp 50 1280
"""
import sys, os, math
import numpy as np
from PIL import Image, ImageDraw
src, out, quality = sys.argv[1], sys.argv[2], int(sys.argv[3])
SONGS, W, GAP, TALL, ROD = ['altum', 'eurydice', 'aubade', 'potential-well', 'umklapp', 'palimpsest'], 1692, 30, 350, 40
wide = (W - 5 * GAP) // 6; left = [round(i * (W - wide) / 5) for i in range(6)]
im = Image.new('RGBA', (W, ROD - 12 + TALL), (0, 0, 0, 0))
# Cut with pinking shears, like a sample from a fabric shop.
S, teeth = 4, 11; mask = Image.new('L', (wide * S, TALL * S), 0); step = wide * S / teeth; deep = step * .5
points = [(0, 0), (wide * S, 0)] + [(wide * S - i * step / 2, TALL * S - (0 if i % 2 else deep)) for i in range(teeth * 2 + 1)]
ImageDraw.Draw(mask).polygon(points, fill=255); mask = mask.resize((wide, TALL), Image.LANCZOS)
for x, name in zip(left, SONGS):
    piece = Image.open(f'{src}/{name}.png').convert('RGB'); h = round(piece.width * TALL / wide); piece = piece.crop((0, 0, piece.width, h)).resize((wide, TALL), Image.LANCZOS)
    im.paste(piece, (x, ROD - 12), mask)
# The three threads, each of two plies.
rod = np.zeros((ROD * S, W * S, 4), np.float32); yy, xx = np.mgrid[0:ROD * S, 0:W * S].astype(np.float32) / S
for i, colour in enumerate(['#46cdf0', '#9a7dfb', '#fb469a']):
    c = np.array([int(colour[k:k + 2], 16) for k in (1, 3, 5)], np.float32); mid = 6 + i * 12.5; d = (yy - mid) / 4.6; inside = np.clip((1 - np.abs(d)) * 4.6 * S / 2, 0, 1)
    ply = .5 + .5 * np.sin((xx * .62 + d * 2.1)); lit = .80 + .20 * ply + .34 * np.clip(1 - np.abs(d + .25) * 2.2, 0, 1)
    rgb = np.clip(c[None, None] * lit[..., None], 0, 255); rod[..., :3] = np.where(inside[..., None] > 0, rgb, rod[..., :3]); rod[..., 3] = np.maximum(rod[..., 3], inside * 255)
rod = Image.fromarray(rod.astype('uint8')).resize((W, ROD), Image.LANCZOS)
shade = Image.new('RGBA', im.size, (0, 0, 0, 0)); a = np.zeros(im.size[::-1], np.float32); a[31:50] = np.linspace(110, 0, 19)[:, None]
a = np.minimum(a, np.array(im)[..., 3]); shade.putalpha(Image.fromarray(a.astype('uint8'))); im = Image.alpha_composite(im, shade)
top = Image.new('RGBA', im.size, (0, 0, 0, 0)); top.paste(rod, (0, 0)); im = Image.alpha_composite(im, top)
im = im.resize((int(sys.argv[4]), round(im.height * int(sys.argv[4]) / W)), Image.LANCZOS) if len(sys.argv) > 4 else im
im.save(out, quality=quality, method=6, alpha_quality=90); print(out, im.size, os.path.getsize(out))
