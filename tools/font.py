"""切字体，产物都不手改：
  src/fonts/sc.css、sc-ui.woff2、sc-title.woff2、sc-say.woff2
                                 三套中文，只有界面文案用到的汉字：思源黑体写正文、按钮，思源宋体写标题，
                                 得意黑写桌上的话
  src/fonts/sc-rest.css          别的字（玩家昵称）按需取原来那一百块。光这些规则就上百 KB，页面出来以后再加载
  src/fonts/face.woff2           牌面点数用的 Archivo，只有大写字母、数字和 ×（房间码也印在牌面上）
原来的中文字体按字频切成一百块，界面几百个字散在二十来块里，首屏要多下半兆。
用法：pip install fonttools brotli；python3 tools/font.py
文案添了新字就重跑一次，src/fonts/__tests__/font.test.ts 会提醒。
思路和 Vinyl_Player_Simulator 的同名脚本一样。"""
import glob, os, re
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

PKG, OUT = 'node_modules/@fontsource-variable/', 'src/fonts/'
# 包名、字体名、可变字重范围、小字体文件名、定死的字重（标题只用一档，定死能小一半）、配它的英文字体、汉字之外还要的字
SETS = [
    ('noto-sans-sc', 'Noto Sans SC Variable', '100 900', 'sc-ui', None, 'geist', ''),
    ('noto-serif-sc', 'Noto Serif SC Variable', '200 900', 'sc-title', 800, 'fraunces', '0123456789+=×−'),
]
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
FACE = "@font-face{font-family:'%s';font-style:normal;font-display:swap;font-weight:%s;src:url(%s) format('woff2-variations');unicode-range:%s}\n"
NOTE = '/* tools/font.py 生成，不手改：%s */\n'


def build(pkg, family, weights, out, fixed, latin, extra):
    """每块里只留要用的字，拼成一份小字体；返回它的 @font-face 和其余各块的"""
    d = PKG + pkg + '/'
    faces = [(n, list(ranges(r))) for n, r in re.findall(r'files/([\w-]+\.woff2).*?unicode-range: ([^;]+);', read(d + 'index.css'))]
    where = {}
    for c in want + list(extra):
        for n, r in faces:
            if any(a <= ord(c) <= b for a, b in r): where.setdefault(n, []).append(ord(c)); break
    base, order, cmap = None, ['.notdef'], {}
    for n, codes in where.items():
        f = TTFont(d + 'files/' + n); subset(f, codes); names = f.getBestCmap()
        if base is None:
            base = f
            glyphs, deltas, widths = {'.notdef': f['glyf'].glyphs['.notdef']}, {'.notdef': f['gvar'].variations.get('.notdef', [])}, {'.notdef': f['hmtx'].metrics.get('.notdef', [])}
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
    if fixed: base = instantiateVariableFont(base, {'wght': fixed})
    base.flavor = 'woff2'; base.save(f'{OUT}{out}.woff2')
    print(out, len(cmap), '个字', os.path.getsize(f'{OUT}{out}.woff2') // 1024, 'KB')
    # 旧块照样按需取，但剔掉小字体里已有的字；英文也剔掉，交给配它的英文字体，免得它没到时白下中文块里的英文
    gone = set(cmap) | {c for m in re.findall(r'unicode-range: ([^;]+);', read(PKG + latin + '/index.css')) for a, b in ranges(m) for c in range(a, b + 1)}
    rest = ''
    for n, r in faces:
        left = {c for a, b in r for c in range(a, b + 1)} - gone
        if left: rest += FACE % (family, weights, f'@fontsource-variable/{pkg}/files/{n}', span(left))
    ui = FACE % (family, weights, f'./{out}.woff2', span(set(cmap) - set(map(ord, extra))))
    # Fraunces 的数字太花，跟汉字不搭：数字单立一个名字排在它前面，用的还是这份文件
    if extra: ui += FACE % ('Title Num', weights, f'./{out}.woff2', span(map(ord, extra)))
    return ui, rest


def build_say():
    """得意黑只有一档粗细，整份在一个包里，按字频切好的几十块在另一个包里"""
    whole, sliced = 'node_modules/@fontsource/smiley-sans/files/smiley-sans-%s-400-italic.woff2', '@chinese-fonts/dyh/dist/SmileySans-Oblique/'
    f = TTFont(whole % 'chinese-simplified'); subset(f, map(ord, want)); have = set(f.getBestCmap())
    # 许可证要求改过的字体不能再叫原来的名字
    for n in f['name'].names: n.string = str(n).replace('Smiley Sans', 'PoCow Say').replace('SmileySans', 'PoCowSay')
    f.flavor = 'woff2'; f.save(OUT + 'sc-say.woff2'); print('sc-say', len(have), '个字', os.path.getsize(OUT + 'sc-say.woff2') // 1024, 'KB')
    latin = {c for m in re.findall(r'latin-400-italic\.woff2\) format\(.*?\);\s*unicode-range: ([^;]+);', read('node_modules/@fontsource/smiley-sans/400-italic.css')) for a, b in ranges(m) for c in range(a, b + 1)}
    # 这套字又窄又小，整体放大一点，和别的字换着用时不用另调字号
    name, any_weight = 'Smiley Sans', '100 900;size-adjust:116%'
    ui = FACE % (name, any_weight, './sc-say.woff2', span(have - latin)) + FACE % (name, any_weight, (whole % 'latin').removeprefix('node_modules/'), span(latin))
    rest = ''
    for file, r in re.findall(r'url\("\./([\w]+\.woff2)"\).*?unicode-range:([^;}]+)', read('node_modules/' + sliced + 'result.css')):
        left = {c for a, b in ranges(r) for c in range(a, b + 1)} - have - latin
        if left: rest += FACE % (name, any_weight, sliced + file, span(left))
    return ui, rest


ui, rest = zip(*(build(*s) for s in SETS), build_say())
open(OUT + 'sc.css', 'w', encoding='utf8').write(NOTE % '界面文案用到的字' + ''.join(ui))
open(OUT + 'sc-rest.css', 'w', encoding='utf8').write(NOTE % '其余的字，用到哪块取哪块' + ''.join(rest))

# 牌面点数：定死字宽字重，只要几十个字形
f = TTFont('node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2')
f = instantiateVariableFont(f, {'wdth': 82, 'wght': 700}); subset(f, [ord(c) for c in 'ABCDEFGHJKMNOPQRSTUVWXYZ0123456789×'])
f.flavor = 'woff2'; f.save(OUT + 'face.woff2'); print('牌面', os.path.getsize(OUT + 'face.woff2'), 'B')
