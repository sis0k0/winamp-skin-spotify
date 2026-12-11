#!/usr/bin/env python3
"""
Generate "LeafAmp", an original classic Winamp 2.x skin (.wsz) inspired by MongoDB's
colour palette: dark slate, forest and spring greens, and a (hand-drawn, original) leaf.
Not an official MongoDB product; no MongoDB logos or artwork are used.

Usage: python3 tools/skins/make_leafamp.py [output.wsz]
Requires Pillow. Every bitmap follows the Winamp 2 sprite layout (see src/wsz/sprites.ts).
"""
import io
import sys
import zipfile
from PIL import Image, ImageDraw

# ---- Palette (MongoDB-inspired) -------------------------------------------------
SLATE = (0, 30, 43)        # #001E2B
SLATE_HI = (16, 52, 66)
SLATE_LO = (0, 18, 27)
INK = (0, 12, 18)          # display background
EVER = (2, 52, 48)         # #023430
FOREST = (0, 104, 74)      # #00684A
SPRING = (0, 237, 100)     # #00ED64
SPRING_DIM = (0, 92, 52)
MIST = (227, 252, 247)     # #E3FCF7
GRAY = (136, 147, 151)     # #889397
GRAY_DIM = (62, 78, 86)


def mix(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


# ---- 4x5 pixel font (drawn into 5x6 cells, Winamp TEXT.BMP style) --------------
GLYPHS = {
    'A': ['.##.', '#..#', '####', '#..#', '#..#'], 'B': ['###.', '#..#', '###.', '#..#', '###.'],
    'C': ['.###', '#...', '#...', '#...', '.###'], 'D': ['###.', '#..#', '#..#', '#..#', '###.'],
    'E': ['####', '#...', '###.', '#...', '####'], 'F': ['####', '#...', '###.', '#...', '#...'],
    'G': ['.###', '#...', '#.##', '#..#', '.###'], 'H': ['#..#', '#..#', '####', '#..#', '#..#'],
    'I': ['###.', '.#..', '.#..', '.#..', '###.'], 'J': ['..##', '...#', '...#', '#..#', '.##.'],
    'K': ['#..#', '#.#.', '##..', '#.#.', '#..#'], 'L': ['#...', '#...', '#...', '#...', '####'],
    'M': ['#..#', '####', '####', '#..#', '#..#'], 'N': ['#..#', '##.#', '#.##', '#..#', '#..#'],
    'O': ['.##.', '#..#', '#..#', '#..#', '.##.'], 'P': ['###.', '#..#', '###.', '#...', '#...'],
    'Q': ['.##.', '#..#', '#..#', '#.#.', '.#.#'], 'R': ['###.', '#..#', '###.', '#.#.', '#..#'],
    'S': ['.###', '#...', '.##.', '...#', '###.'], 'T': ['###.', '.#..', '.#..', '.#..', '.#..'],
    'U': ['#..#', '#..#', '#..#', '#..#', '.##.'], 'V': ['#..#', '#..#', '#..#', '.##.', '.##.'],
    'W': ['#..#', '#..#', '####', '####', '#..#'], 'X': ['#..#', '.##.', '.##.', '.##.', '#..#'],
    'Y': ['#.#.', '#.#.', '.#..', '.#..', '.#..'], 'Z': ['####', '..#.', '.#..', '#...', '####'],
    '0': ['.##.', '#.##', '##.#', '#..#', '.##.'], '1': ['.#..', '##..', '.#..', '.#..', '###.'],
    '2': ['###.', '...#', '.##.', '#...', '####'], '3': ['###.', '...#', '.##.', '...#', '###.'],
    '4': ['#..#', '#..#', '####', '...#', '...#'], '5': ['####', '#...', '###.', '...#', '###.'],
    '6': ['.##.', '#...', '###.', '#..#', '.##.'], '7': ['####', '...#', '..#.', '.#..', '.#..'],
    '8': ['.##.', '#..#', '.##.', '#..#', '.##.'], '9': ['.##.', '#..#', '.###', '...#', '.##.'],
    '"': ['#.#.', '#.#.', '....', '....', '....'], '@': ['.##.', '#.##', '#.##', '#...', '.###'],
    '…': ['....', '....', '....', '....', '#.#.'], '.': ['....', '....', '....', '....', '.#..'],
    ':': ['....', '.#..', '....', '.#..', '....'], '(': ['..#.', '.#..', '.#..', '.#..', '..#.'],
    ')': ['.#..', '..#.', '..#.', '..#.', '.#..'], '-': ['....', '....', '###.', '....', '....'],
    "'": ['.#..', '.#..', '....', '....', '....'], '!': ['.#..', '.#..', '.#..', '....', '.#..'],
    '_': ['....', '....', '....', '....', '####'], '+': ['....', '.#..', '###.', '.#..', '....'],
    '\\': ['#...', '#...', '.#..', '..#.', '..#.'], '/': ['..#.', '..#.', '.#..', '#...', '#...'],
    '[': ['.##.', '.#..', '.#..', '.#..', '.##.'], ']': ['.##.', '..#.', '..#.', '..#.', '.##.'],
    '^': ['.#..', '#.#.', '....', '....', '....'], '&': ['.#..', '#.#.', '.#..', '#.#.', '.#.#'],
    '%': ['#..#', '..#.', '.#..', '#...', '#..#'], ',': ['....', '....', '....', '.#..', '#...'],
    '=': ['....', '###.', '....', '###.', '....'], '$': ['.###', '##..', '.##.', '..##', '###.'],
    '#': ['.#.#', '####', '.#.#', '####', '.#.#'], '?': ['###.', '...#', '.##.', '....', '.#..'],
    '*': ['....', '#.#.', '.#..', '#.#.', '....'], ' ': ['....'] * 5,
    'Å': ['.##.', '#..#', '####', '#..#', '#..#'], 'Ö': ['#..#', '.##.', '#..#', '#..#', '.##.'],
    'Ä': ['#..#', '.##.', '#..#', '####', '#..#'],
}
# TEXT.BMP layout: [row, column] per character (Winamp's order).
FONT_LOOKUP = {**{c: (0, i) for i, c in enumerate('ABCDEFGHIJKLMNOPQRSTUVWXYZ')}, '"': (0, 26), '@': (0, 27), ' ': (0, 30),
               **{c: (1, i) for i, c in enumerate('0123456789')}, '…': (1, 10), '.': (1, 11), ':': (1, 12),
               '(': (1, 13), ')': (1, 14), '-': (1, 15), "'": (1, 16), '!': (1, 17), '_': (1, 18), '+': (1, 19),
               '\\': (1, 20), '/': (1, 21), '[': (1, 22), ']': (1, 23), '^': (1, 24), '&': (1, 25), '%': (1, 26),
               ',': (1, 27), '=': (1, 28), '$': (1, 29), '#': (1, 30), 'Å': (2, 0), 'Ö': (2, 1),
               'Ä': (2, 2), '?': (2, 3), '*': (2, 4)}


def text(d, x, y, s, fill, scale=1):
    """Draw a string with the pixel font (4px glyph + 1px spacing)."""
    for ch in s.upper():
        rows = GLYPHS.get(ch, GLYPHS[' '])
        for ry, row in enumerate(rows):
            for rx, px in enumerate(row):
                if px == '#':
                    d.rectangle([x + rx * scale, y + ry * scale, x + rx * scale + scale - 1, y + ry * scale + scale - 1], fill=fill)
        x += 5 * scale


def text_w(s, scale=1):
    return len(s) * 5 * scale - scale


# ---- Drawing helpers ----------------------------------------------------------
def bevel(d, box, face, hi, lo, radius=0):
    x0, y0, x1, y1 = box
    if radius:
        d.rounded_rectangle(box, radius=radius, fill=face, outline=None)
    else:
        d.rectangle(box, fill=face)
    d.line([(x0 + radius, y0), (x1 - radius, y0)], fill=hi)
    d.line([(x0, y0 + radius), (x0, y1 - radius)], fill=hi)
    d.line([(x0 + radius, y1), (x1 - radius, y1)], fill=lo)
    d.line([(x1, y0 + radius), (x1, y1 - radius)], fill=lo)


def inset(d, box, face=INK):
    """A recessed display panel."""
    x0, y0, x1, y1 = box
    d.rectangle(box, fill=face)
    d.line([(x0, y0), (x1, y0)], fill=SLATE_LO)
    d.line([(x0, y0), (x0, y1)], fill=SLATE_LO)
    d.line([(x0, y1), (x1, y1)], fill=SLATE_HI)
    d.line([(x1, y0), (x1, y1)], fill=SLATE_HI)


def leaf(d, cx, top, h, fill, vein=None):
    """An original stylised leaf: a pointed lens shape with a central vein."""
    w = max(3, round(h * 0.42))
    for i in range(h):
        t = i / (h - 1)
        half = w / 2 * (1 - abs(1 - 2 * t) ** 1.6)
        x0 = round(cx - half)
        x1 = round(cx + half)
        if x1 >= x0:
            d.line([(x0, top + i), (x1, top + i)], fill=fill)
    if vein:
        d.line([(cx, top + 1), (cx, top + h + 1)], fill=vein)


def chrome_bg(img, box, a=SLATE, b=SLATE_LO):
    """Vertical gradient with faint diagonal 'grain' lines."""
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = box
    for y in range(y0, y1 + 1):
        d.line([(x0, y), (x1, y)], fill=mix(a, b, (y - y0) / max(1, y1 - y0)))
    for k in range(x0 - (y1 - y0), x1, 7):
        d.line([(k, y1), (k + (y1 - y0), y0)], fill=mix(a, SLATE_HI, 0.18))


# ---- Bitmaps ------------------------------------------------------------------
def main_bmp():
    im = Image.new('RGB', (275, 116), SLATE)
    chrome_bg(im, (0, 0, 274, 115))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 274, 115], outline=SLATE_LO)
    d.line([(1, 1), (273, 1)], fill=SLATE_HI)
    inset(d, (22, 22, 101, 61))                 # time + visualizer
    inset(d, (109, 23, 266, 35))                # song title
    inset(d, (109, 40, 127, 50))                # kbps
    inset(d, (153, 40, 167, 50))                # khz
    text(d, 130, 43, 'KBPS', GRAY)
    text(d, 170, 43, 'KHZ', GRAY)
    # Groove behind the seek bar, and accents.
    d.line([(16, 70), (263, 70)], fill=SLATE_LO)
    d.line([(16, 83), (263, 83)], fill=SLATE_HI)
    d.line([(14, 108), (238, 108)], fill=FOREST)
    text(d, 14, 110, 'LEAFAMP', SPRING_DIM)
    # Logo corner: our leaf.
    leaf(d, 259, 91, 15, SPRING, FOREST)
    return im


def titlebar_bmp():
    im = Image.new('RGB', (344, 87), SLATE_LO)
    d = ImageDraw.Draw(im)

    def btn(x, y, glyph, pressed=False):
        face = SPRING if pressed else EVER
        ink = SLATE if pressed else SPRING
        bevel(d, (x, y, x + 8, y + 8), face, mix(face, MIST, 0.4), mix(face, (0, 0, 0), 0.5))
        if glyph == 'menu':
            d.line([(x + 2, y + 3), (x + 6, y + 3)], fill=ink)
            d.line([(x + 2, y + 5), (x + 6, y + 5)], fill=ink)
        elif glyph == 'min':
            d.line([(x + 2, y + 6), (x + 6, y + 6)], fill=ink)
        elif glyph == 'shade':
            d.rectangle([x + 2, y + 2, x + 6, y + 3], fill=ink)
        elif glyph == 'close':
            d.line([(x + 2, y + 2), (x + 6, y + 6)], fill=ink)
            d.line([(x + 6, y + 2), (x + 2, y + 6)], fill=ink)

    for pressed, y in ((False, 0), (True, 9)):
        btn(0, y, 'menu', pressed)
        btn(9, y, 'min', pressed)
        btn(18, y, 'close', pressed)
    btn(0, 18, 'shade')
    btn(9, 18, 'shade', True)
    btn(0, 27, 'shade')
    btn(9, 27, 'shade', True)

    def bar(y, active, title='LEAFAMP'):
        top = FOREST if active else EVER
        for i in range(14):
            d.line([(27, y + i), (301, y + i)], fill=mix(top, SLATE_LO, i / 13))
        d.line([(27, y), (301, y)], fill=mix(top, MIST, 0.35))
        # Title in the middle with a leaf, flanked by thin rails.
        w = text_w(title) + 10
        x = 27 + (275 - w) // 2
        leaf(d, x + 3, y + 3, 8, SPRING if active else GRAY, None)
        text(d, x + 9, y + 4, title, MIST if active else GRAY)
        rail = SPRING if active else GRAY_DIM
        for ry in (y + 5, y + 8):
            d.line([(27 + 18, ry), (x - 4, ry)], fill=mix(rail, top, 0.45))
            d.line([(x + w + 3, ry), (27 + 213, ry)], fill=mix(rail, top, 0.45))

    bar(0, True)
    bar(15, False)
    bar(29, True)   # windowshade
    bar(42, False)
    bar(57, True)
    bar(72, False)
    # Clutter bar (O A I D V) at 304,0 and its disabled twin at 312,0.
    for x, ink in ((304, GRAY), (312, GRAY_DIM)):
        d.rectangle([x, 0, x + 7, 42], fill=SLATE_LO)
        d.line([(x + 7, 0), (x + 7, 42)], fill=SLATE_HI)
        for ch, ty in zip('OAIDV', (4, 11, 18, 26, 33)):
            text(d, x + 2, ty, ch, ink)
    # Pressed clutter letters.
    for ch, (sx, sy, h) in zip('OAIDV', ((304, 47, 8), (312, 55, 7), (320, 62, 7), (328, 69, 8), (336, 77, 7))):
        d.rectangle([sx, sy, sx + 7, sy + h - 1], fill=FOREST)
        text(d, sx + 2, sy + (1 if h == 8 else 0), ch, SPRING)
    return im


def cbuttons_bmp():
    im = Image.new('RGB', (136, 36), SLATE)
    d = ImageDraw.Draw(im)

    def glyph(x, y, kind, ink):
        cx, cy = x + 11, y + 8
        if kind == 'prev':
            d.rectangle([cx - 5, cy - 3, cx - 4, cy + 3], fill=ink)
            d.polygon([(cx + 4, cy - 4), (cx - 3, cy), (cx + 4, cy + 4)], fill=ink)
        elif kind == 'play':
            d.polygon([(cx - 3, cy - 4), (cx + 4, cy), (cx - 3, cy + 4)], fill=ink)
        elif kind == 'pause':
            d.rectangle([cx - 3, cy - 4, cx - 2, cy + 4], fill=ink)
            d.rectangle([cx + 1, cy - 4, cx + 2, cy + 4], fill=ink)
        elif kind == 'stop':
            d.rectangle([cx - 3, cy - 3, cx + 3, cy + 3], fill=ink)
        elif kind == 'next':
            d.polygon([(cx - 4, cy - 4), (cx + 3, cy), (cx - 4, cy + 4)], fill=ink)
            d.rectangle([cx + 4, cy - 3, cx + 5, cy + 3], fill=ink)
        elif kind == 'eject':
            d.polygon([(cx - 4, cy + 1), (cx, cy - 4), (cx + 4, cy + 1)], fill=ink)
            d.rectangle([cx - 4, cy + 3, cx + 4, cy + 4], fill=ink)

    for pressed, row in ((False, 0), (True, 1)):
        face = SPRING if pressed else EVER
        ink = SLATE if pressed else SPRING
        for i, kind in enumerate(['prev', 'play', 'pause', 'stop', 'next']):
            x, w = i * 23, (22 if kind == 'next' else 23)
            y = row * 18
            bevel(d, (x, y, x + w - 1, y + 17), face, mix(face, MIST, 0.35), mix(face, (0, 0, 0), 0.55), radius=3)
            glyph(x, y + 1, kind, ink)
        y = row * 16
        bevel(d, (114, y, 135, y + 15), face, mix(face, MIST, 0.35), mix(face, (0, 0, 0), 0.55), radius=3)
        glyph(114, y, 'eject', ink)
    return im


def nums_ex_bmp():
    im = Image.new('RGB', (108, 13), INK)
    d = ImageDraw.Draw(im)
    seg = {'a': (1, 0, 7, 1), 'b': (6, 1, 7, 6), 'c': (6, 6, 7, 11), 'd': (1, 11, 7, 12),
           'e': (1, 6, 2, 11), 'f': (1, 1, 2, 6), 'g': (1, 6, 7, 6)}
    digits = {'0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd',
              '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg'}
    ghost = mix(INK, SPRING, 0.12)
    for i in range(12):
        ox = i * 9
        for s in seg.values():  # unlit segments
            d.rectangle([ox + s[0], s[1], ox + s[2], s[3]], fill=ghost)
        lit = digits.get(str(i), '' if i == 10 else 'g')  # 10 = blank, 11 = minus
        for k in lit:
            s = seg[k]
            d.rectangle([ox + s[0], s[1], ox + s[2], s[3]], fill=SPRING)
    return im


def playpaus_bmp():
    im = Image.new('RGB', (42, 9), INK)
    d = ImageDraw.Draw(im)
    d.polygon([(1, 0), (7, 4), (1, 8)], fill=SPRING)
    d.rectangle([10, 1, 11, 7], fill=SPRING)
    d.rectangle([14, 1, 15, 7], fill=SPRING)
    d.rectangle([19, 1, 25, 7], fill=GRAY)
    d.rectangle([36, 0, 38, 8], fill=INK)
    d.rectangle([39, 0, 41, 8], fill=SPRING_DIM)
    return im


def monoster_bmp():
    im = Image.new('RGB', (56, 24), SLATE)
    d = ImageDraw.Draw(im)
    for y, ink in ((0, SPRING), (12, GRAY_DIM)):
        text(d, 0, y + 3, 'STEREO', ink)  # exactly 29px wide
        text(d, 31, y + 3, 'MONO', ink)
    return im


def posbar_bmp():
    im = Image.new('RGB', (307, 10), SLATE)
    d = ImageDraw.Draw(im)
    inset(d, (0, 2, 247, 7), INK)
    d.line([(1, 4), (246, 4)], fill=mix(INK, FOREST, 0.6))
    for x, face in ((248, FOREST), (278, SPRING)):
        bevel(d, (x, 0, x + 28, 9), face, mix(face, MIST, 0.4), mix(face, (0, 0, 0), 0.5), radius=3)
        for gx in (x + 12, x + 14, x + 16):
            d.line([(gx, 3), (gx, 6)], fill=mix(face, (0, 0, 0), 0.45))
    return im


def thumb(d, x, y, face):
    bevel(d, (x, y, x + 13, y + 10), face, mix(face, MIST, 0.4), mix(face, (0, 0, 0), 0.5), radius=3)
    d.line([(x + 7, y + 3), (x + 7, y + 7)], fill=mix(face, (0, 0, 0), 0.45))


def volume_bmp():
    im = Image.new('RGB', (68, 433), SLATE)
    d = ImageDraw.Draw(im)
    for f in range(28):
        y = f * 15
        inset(d, (0, y + 4, 67, y + 8), INK)
        fill_w = round(66 * f / 27)
        if fill_w:
            d.rectangle([1, y + 5, fill_w, y + 7], fill=mix(FOREST, SPRING, f / 27))
    thumb(d, 15, 422, FOREST)
    thumb(d, 0, 422, SPRING)
    return im


def balance_bmp():
    im = Image.new('RGB', (47, 433), SLATE)
    d = ImageDraw.Draw(im)
    for f in range(28):
        y = f * 15
        inset(d, (9, y + 4, 46, y + 8), INK)
        reach = round(18 * f / 27)
        col = mix(SPRING, (255, 170, 60), f / 27)
        d.rectangle([27 - reach, y + 5, 28 + reach, y + 7], fill=col)
    thumb(d, 15, 422, FOREST)
    thumb(d, 0, 422, SPRING)
    return im


def shufrep_bmp():
    im = Image.new('RGB', (92, 85), SLATE)
    d = ImageDraw.Draw(im)

    def pill(x, y, w, h, label, on, pressed):
        face = mix(EVER, SPRING, 0.25) if pressed else EVER
        bevel(d, (x, y, x + w - 1, y + h - 1), face, mix(face, MIST, 0.3), mix(face, (0, 0, 0), 0.55), radius=3)
        led = SPRING if on else GRAY_DIM
        d.rectangle([x + 3, y + h // 2 - 1, x + 5, y + h // 2 + 1], fill=led)
        text(d, x + 8, y + (h - 5) // 2, label, MIST if on else GRAY)

    for i, (on, pressed) in enumerate(((False, False), (False, True), (True, False), (True, True))):
        pill(0, i * 15, 28, 15, 'REP', on, pressed)
        pill(28, i * 15, 47, 15, 'SHUFFLE', on, pressed)
    for x, label in ((0, 'EQ'), (23, 'PL')):
        pill(x, 61, 23, 12, label, False, False)
        pill(x, 73, 23, 12, label, True, False)
        pill(x + 46, 61, 23, 12, label, False, True)
        pill(x + 46, 73, 23, 12, label, True, True)
    return im


def text_bmp():
    im = Image.new('RGB', (155, 18), INK)
    d = ImageDraw.Draw(im)
    for ch, (row, col) in FONT_LOOKUP.items():
        text(d, col * 5, row * 6, ch, SPRING)
    return im


def eqmain_bmp():
    im = Image.new('RGB', (275, 315), SLATE)
    chrome_bg(im, (0, 0, 274, 115))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 274, 115], outline=SLATE_LO)
    inset(d, (85, 16, 199, 36))
    text(d, 12, 105, 'PREAMP', GRAY)
    for i, lab in enumerate(['60', '170', '310', '600', '1K', '3K', '6K', '12K', '14K', '16K']):
        cx = 78 + i * 18 + 7
        text(d, cx - text_w(lab) // 2, 105, lab, GRAY)
    text(d, 46, 40, '+12', GRAY)
    text(d, 51, 67, '0', GRAY)
    text(d, 46, 95, '-12', GRAY)
    # Close button (116 normal, 125 pressed).
    for y, face in ((116, EVER), (125, SPRING)):
        bevel(d, (0, y, 8, y + 8), face, mix(face, MIST, 0.4), mix(face, (0, 0, 0), 0.5))
        ink = SLATE if face == SPRING else SPRING
        d.line([(2, y + 2), (6, y + 6)], fill=ink)
        d.line([(6, y + 2), (2, y + 6)], fill=ink)

    def tbtn(x, y, w, label, on, pressed):
        face = mix(EVER, SPRING, 0.25) if pressed else EVER
        bevel(d, (x, y, x + w - 1, y + 11), face, mix(face, MIST, 0.3), mix(face, (0, 0, 0), 0.55), radius=2)
        d.rectangle([x + 3, y + 5, x + 5, y + 7], fill=SPRING if on else GRAY_DIM)
        text(d, x + 8, y + 4, label, MIST if on else GRAY)

    for x, on, pr in ((10, False, False), (69, True, False), (128, False, True), (187, True, True)):
        tbtn(x, 119, 26, 'ON', on, pr)
    # In this player the AUTO slot is the EQ ENGINE button, so label it that way.
    for x, on, pr in ((36, False, False), (95, True, False), (154, False, True), (213, True, True)):
        face = mix(EVER, SPRING, 0.25) if pr else EVER
        bevel(d, (x, 119, x + 31, 130), face, mix(face, MIST, 0.3), mix(face, (0, 0, 0), 0.55), radius=2)
        text(d, x + 2, 123, 'ENGINE', SPRING if on else GRAY)
    # Title bars (134 active, 149 inactive).
    for y, active in ((134, True), (149, False)):
        top = FOREST if active else EVER
        for i in range(14):
            d.line([(0, y + i), (274, y + i)], fill=mix(top, SLATE_LO, i / 13))
        t = 'EQUALIZER'
        x = (275 - text_w(t)) // 2
        text(d, x, y + 4, t, MIST if active else GRAY)
        for ry in (y + 5, y + 8):
            d.line([(14, ry), (x - 6, ry)], fill=mix(SPRING if active else GRAY_DIM, top, 0.45))
            d.line([(x + text_w(t) + 5, ry), (250, ry)], fill=mix(SPRING if active else GRAY_DIM, top, 0.45))
    # Slider thumbs and the 28 slider-background frames (14 per row).
    thumb_small = lambda x, y, face: (bevel(d, (x, y, x + 10, y + 10), face, mix(face, MIST, 0.4), mix(face, (0, 0, 0), 0.5), radius=3),
                                      d.line([(x + 3, y + 5), (x + 7, y + 5)], fill=mix(face, (0, 0, 0), 0.45)))
    thumb_small(0, 164, FOREST)
    thumb_small(0, 176, SPRING)
    for f in range(28):
        x = 13 + (f % 14) * 15
        y = 164 + (f // 14) * 65
        inset(d, (x + 5, y, x + 8, y + 62), INK)
        level = round(61 * f / 27)
        if level:
            d.rectangle([x + 6, y + 62 - level, x + 7, y + 61], fill=mix(FOREST, SPRING, f / 27))
    # Presets button.
    for y, face in ((164, EVER), (176, mix(EVER, SPRING, 0.25))):
        bevel(d, (224, y, 267, y + 11), face, mix(face, MIST, 0.3), mix(face, (0, 0, 0), 0.55), radius=2)
        text(d, 229, y + 4, 'PRESETS', MIST)
    # Graph background, line colours, preamp line.
    d.rectangle([0, 294, 112, 312], fill=INK)
    for gx in range(0, 113, 12):
        d.line([(gx, 294), (gx, 312)], fill=mix(INK, FOREST, 0.25))
    d.line([(0, 303), (112, 303)], fill=mix(INK, FOREST, 0.4))
    for i in range(19):
        d.point((115, 294 + i), fill=mix(MIST, FOREST, i / 18) if i < 9 else mix(SPRING, FOREST, (i - 9) / 9))
    d.line([(0, 314), (112, 314)], fill=SPRING_DIM)
    return im


def pledit_bmp():
    im = Image.new('RGB', (280, 186), SLATE)
    d = ImageDraw.Draw(im)

    def top(y, active):
        base = FOREST if active else EVER
        for i in range(20):
            d.line([(0, y + i), (177, y + i)], fill=mix(base, SLATE, min(1, i / 9)))
        d.line([(0, y), (177, y)], fill=mix(base, MIST, 0.3))
        # Title plate (26..125) with leaf + PLAYLIST.
        d.rectangle([26, y + 4, 125, y + 13], fill=mix(base, SLATE_LO, 0.5))
        leaf(d, 46, y + 5, 8, SPRING if active else GRAY)
        text(d, 52, y + 7, 'PLAYLIST', MIST if active else GRAY)
        # Rails on the tiles.
        rail = mix(SPRING if active else GRAY_DIM, base, 0.45)
        for ry in (y + 7, y + 10):
            d.line([(127, ry), (151, ry)], fill=rail)
            d.line([(6, ry), (24, ry)], fill=rail)
            d.line([(153, ry), (164, ry)], fill=rail)
        # Close button inside the top-right corner (window x 264 → corner x 14).
        bevel(d, (167, y + 3, 175, y + 11), EVER, mix(EVER, MIST, 0.4), SLATE_LO)
        d.line([(169, y + 5), (173, y + 9)], fill=SPRING)
        d.line([(173, y + 5), (169, y + 9)], fill=SPRING)

    top(0, True)
    top(21, False)
    # Side tiles.
    d.rectangle([0, 42, 11, 70], fill=SLATE)
    d.line([(11, 42), (11, 70)], fill=SLATE_LO)
    d.line([(1, 42), (1, 70)], fill=SLATE_HI)
    d.rectangle([31, 42, 50, 70], fill=SLATE)
    d.line([(31, 42), (31, 70)], fill=SLATE_HI)
    # Scrollbar groove: only vertical edges, so stacked tiles join seamlessly.
    d.rectangle([36, 42, 44, 70], fill=INK)
    d.line([(36, 42), (36, 70)], fill=SLATE_LO)
    d.line([(44, 42), (44, 70)], fill=SLATE_HI)
    # Close / collapse pressed, scroll handles.
    for x in (52, 62):
        bevel(d, (x, 42, x + 8, 50), SPRING, MIST, FOREST)
    for x, face in ((52, FOREST), (61, SPRING)):
        bevel(d, (x, 53, x + 7, 70), face, mix(face, MIST, 0.4), mix(face, (0, 0, 0), 0.5), radius=2)
    # Shade backgrounds.
    for x, y, w in ((72, 42, 25), (72, 57, 25), (99, 42, 50), (99, 57, 50)):
        d.rectangle([x, y, x + w - 1, y + 13], fill=EVER)
    # Bottom tile, visualizer box.
    d.rectangle([179, 0, 203, 37], fill=SLATE)
    d.line([(179, 0), (203, 0)], fill=SLATE_HI)
    d.rectangle([205, 0, 279, 37], fill=SLATE)
    inset(d, (210, 6, 273, 31), INK)

    def plate(x0, y0, w, h, labels):
        d.rectangle([x0, y0, x0 + w - 1, y0 + h - 1], fill=SLATE)
        d.line([(x0, y0), (x0 + w - 1, y0)], fill=SLATE_HI)
        for i, lab in enumerate(labels):
            bx = x0 + 11 + i * 29
            bevel(d, (bx, y0 + 10, bx + 22, y0 + 27), EVER, mix(EVER, MIST, 0.3), SLATE_LO, radius=2)
            text(d, bx + 2 + (19 - text_w(lab)) // 2, y0 + 16, lab, SPRING)

    plate(0, 72, 125, 38, ['ADD', 'REM', 'SEL', 'MSC'])
    d.rectangle([126, 72, 275, 109], fill=SLATE)
    d.line([(126, 72), (275, 72)], fill=SLATE_HI)
    inset(d, (131, 95, 197, 104), INK)  # mini time display
    bevel(d, (243, 82, 266, 99), EVER, mix(EVER, MIST, 0.3), SLATE_LO, radius=2)
    text(d, 245, 88, 'LIST', SPRING)
    leaf(d, 228, 80, 14, SPRING, FOREST)
    # Menu button sprites (22x18) and menu bars.
    for col, x in enumerate((0, 54, 104, 154, 204)):
        for row in range(4 if col == 1 else 3):
            y = 111 + row * 19
            for sel, dx in ((False, 0), (True, 23)):
                face = SPRING if sel else EVER
                bevel(d, (x + dx, y, x + dx + 21, y + 17), face, mix(face, MIST, 0.3), SLATE_LO, radius=2)
        d.rectangle([x + 46 if col else 48, 111, (x + 48 if col else 50), 165 + (18 if col == 1 else 0)], fill=FOREST)
    return im


VISCOLOR = [INK, mix(INK, FOREST, 0.35)]
VISCOLOR += [mix(MIST, SPRING, i / 6) if i < 6 else mix(SPRING, FOREST, (i - 6) / 9) for i in range(16)]
VISCOLOR += [SPRING, mix(SPRING, MIST, 0.3), mix(SPRING, FOREST, 0.3), mix(SPRING, FOREST, 0.6), FOREST, MIST]

PLEDIT_TXT = """[Text]
Normal=#00ED64
Current=#E3FCF7
NormalBG=#001E2B
SelectedBG=#00684A
Font=Arial
"""

# Chamfered corners: classic "shaped" skin trick.
REGION_TXT = """[Normal]
NumPoints=8
PointList=3,0, 272,0, 275,3, 275,113, 272,116, 3,116, 0,113, 0,3
"""

README = """LeafAmp - a classic Winamp 2.x skin
Original artwork inspired by MongoDB's colour palette (slate, forest and spring green).
Not an official MongoDB product and uses no MongoDB logos.
"""


def bmp(img):
    buf = io.BytesIO()
    img.save(buf, format='BMP')
    return buf.getvalue()


def build(path):
    files = {
        'main.bmp': bmp(main_bmp()),
        'titlebar.bmp': bmp(titlebar_bmp()),
        'cbuttons.bmp': bmp(cbuttons_bmp()),
        'nums_ex.bmp': bmp(nums_ex_bmp()),
        'playpaus.bmp': bmp(playpaus_bmp()),
        'monoster.bmp': bmp(monoster_bmp()),
        'posbar.bmp': bmp(posbar_bmp()),
        'volume.bmp': bmp(volume_bmp()),
        'balance.bmp': bmp(balance_bmp()),
        'shufrep.bmp': bmp(shufrep_bmp()),
        'text.bmp': bmp(text_bmp()),
        'eqmain.bmp': bmp(eqmain_bmp()),
        'pledit.bmp': bmp(pledit_bmp()),
        'viscolor.txt': '\r\n'.join(f'{r},{g},{b}' for r, g, b in VISCOLOR).encode(),
        'pledit.txt': PLEDIT_TXT.replace('\n', '\r\n').encode(),
        'region.txt': REGION_TXT.replace('\n', '\r\n').encode(),
        'readme.txt': README.replace('\n', '\r\n').encode(),
    }
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        for name, data in files.items():
            z.writestr(name, data)
    print(f'wrote {path} ({sum(len(v) for v in files.values()) // 1024} KB uncompressed, {len(files)} files)')


if __name__ == '__main__':
    build(sys.argv[1] if len(sys.argv) > 1 else 'LeafAmp.wsz')
