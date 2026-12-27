"""切字体，产物都不手改：
  src/fonts/sc.css、sc-ui.woff2  界面文案用到的汉字，单独一份小字体；别的字（玩家昵称）按需取原来那一百块
  src/fonts/face.woff2           牌面点数用的 Archivo，只有大写字母、数字和 ×（房间码也印在牌面上）
原来的思源黑体按字频切成一百块，界面几百个字散在二十来块里，首屏要多下半兆。
用法：pip install fonttools brotli；python3 tools/font.py
文案添了新字就重跑一次，src/fonts/__tests__/font.test.ts 会提醒。
思路和 Vinyl_Player_Simulator 的同名脚本一样。"""
import glob, os, re
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

DIR, GEIST, OUT = 'node_modules/@fontsource-variable/noto-sans-sc/', '@fontsource-variable/geist/', 'src/fonts/'
HAN = re.compile('[\u2018-\u201d\u2026\u3000-\u303f\u3400-\u9fff\uff00-\uffef]')
strip = lambda s: re.sub(r'(?m)(^|\s)//.*$', '', re.sub(r'/\*[\s\S]*?\*/', '', s))
files = [f for f in glob.glob('src/i18n/*.ts*') + glob.glob('src/ui/*.ts*')]
want = sorted(set().union(*(HAN.findall(strip(open(f, encoding='utf8').read())) for f in files)))


def ranges(text):
    for part in text.split(','):
        a, _, b = part.strip()[2:].partition('-')
        yield int(a, 16), int(b or a, 16)


def span(codes):
    runs = []
    for c in sorted(codes):
        if runs and runs[-1][1] == c - 1: runs[-1][1] = c
        else: runs.append([c, c])
    return ','.join(f'U+{a:x}' if a == b else f'U+{a:x}-{b:x}' for a, b in runs)


def subset(font, codes):
    o = Options(); o.layout_features = []; o.hinting = False; o.notdef_outline = True; o.drop_tables += ['HVAR', 'vhea', 'vmtx', 'BASE']
    s = Subsetter(o); s.populate(unicodes=codes); s.subset(font)


read = lambda f: open(f, encoding='utf8').read().replace('\n', ' ')
faces = [(n, list(ranges(r))) for n, r in re.findall(r'files/([\w-]+\.woff2).*?unicode-range: ([^;]+);', read(DIR + 'index.css'))]

# 每块里只留要用的字，再把各块拼到第一块里
where = {}
for c in want:
    for n, r in faces:
        if any(a <= ord(c) <= b for a, b in r): where.setdefault(n, []).append(ord(c)); break
base, got = None, []
for n, codes in where.items():
    f = TTFont(DIR + 'files/' + n); subset(f, codes); names = f.getBestCmap()
    if base is None:
        base = f; order, cmap = ['.notdef'], {}
        glyphs, deltas, widths = ({'.notdef': f[t].glyphs['.notdef'] if t == 'glyf' else getattr(f[t], a).get('.notdef', [])} for t, a in (('glyf', ''), ('gvar', 'variations'), ('hmtx', 'metrics')))
    for c in codes:
        g = names.get(c)
        if not g: print('没有这个字', chr(c)); continue
        k = f'u{c:04X}'; gl = f['glyf'][g]; gl.expand(f['glyf']); assert not gl.isComposite()
        glyphs[k], deltas[k], widths[k] = gl, f['gvar'].variations.get(g, []), f['hmtx'].metrics[g]; order.append(k); cmap[c] = k
base.setGlyphOrder(order)
base['glyf'].glyphs, base['gvar'].variations, base['hmtx'].metrics = glyphs, deltas, widths
base['glyf'].glyphOrder = order; base['glyf']._reverseGlyphOrder = {}
base['maxp'].numGlyphs = len(order); base['post'].formatType = 3.0
for t in ('GSUB', 'GPOS', 'GDEF'):
    if t in base: del base[t]
for t in base['cmap'].tables: t.cmap = {k: v for k, v in cmap.items() if k < 0x10000 or t.format == 12}
base.flavor = 'woff2'; base.save(OUT + 'sc-ui.woff2')
print('界面', len(cmap), '个字', os.path.getsize(OUT + 'sc-ui.woff2') // 1024, 'KB')

# 旧块照样按需取，但剔掉小字体里已有的字；英文也剔掉，交给 Geist，免得它没到时白下中文块里的英文
geist = read('node_modules/' + GEIST + 'index.css')
gone = set(cmap) | {c for m in re.findall(r'unicode-range: ([^;]+);', geist) for a, b in ranges(m) for c in range(a, b + 1)}
FACE = "@font-face{font-family:'Noto Sans SC Variable';font-style:normal;font-display:swap;font-weight:100 900;src:url(%s) format('woff2-variations');unicode-range:%s}\n"
sheet = '/* tools/font.py 生成，不手改：代替 @fontsource-variable/noto-sans-sc/index.css。界面的字在 sc-ui.woff2 里，其余按需取 */\n'
for n, r in faces:
    left = {c for a, b in r for c in range(a, b + 1)} - gone
    if left: sheet += FACE % ('@fontsource-variable/noto-sans-sc/files/' + n, span(left))
sheet += FACE % ('./sc-ui.woff2', span(cmap))
open(OUT + 'sc.css', 'w', encoding='utf8').write(sheet)

# 牌面点数：定死字宽字重，只要几十个字形
f = TTFont('node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2')
f = instantiateVariableFont(f, {'wdth': 82, 'wght': 700}); subset(f, [ord(c) for c in 'ABCDEFGHJKMNOPQRSTUVWXYZ0123456789×'])
f.flavor = 'woff2'; f.save(OUT + 'face.woff2'); print('牌面', os.path.getsize(OUT + 'face.woff2'), 'B')
