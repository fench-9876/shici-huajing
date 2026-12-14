"""作品星空用的字体切片（按 unicode-range 分片，浏览器只下载页面用到的那几片）
   全部作品约用一万三千字，不能整体裁进一个小字体；这里把楷体（霞鹜文楷）与宋体（Noto Serif SC 常规）
   按字频切成若干片，生成 public/fonts/x/slices.css。原有的 PoemKai / PoemSong 小字体仍管界面用字，
   作品里多出来的字由 PoemKaiX / PoemSongX 补上；两种都缺的字，再落到系统字体。
   用法：python3 tools/slice_fonts.py /tmp/corpus_chars.txt   （字表按字频排序，由 build_works 之后统计）"""
import pathlib, sys
from fontTools import subset
from fontTools.ttLib import TTFont
root = pathlib.Path(__file__).resolve().parent.parent
chars = pathlib.Path(sys.argv[1]).read_text('utf-8')
out = root / 'public' / 'fonts' / 'x'; out.mkdir(parents=True, exist_ok=True)
for f in out.glob('*.woff2'): f.unlink()
SRC = {'kai': root / 'tools/fonts-src/wenkai.ttf', 'song': root / 'tools/fonts-src/notoserif.ttf'}
# 宋体是可变字体：先取常规一档存成临时文件
song400 = pathlib.Path('/tmp/notoserif-400.ttf')
if not song400.exists():
    from fontTools.varLib import instancer
    instancer.instantiateVariableFont(TTFont(SRC['song']), {'wght': 400}).save(song400)
SRC['song'] = song400
def slices(cs):
    # 常用字小片（一首诗多半只碰到少数几片），罕用字大片
    out, i = [], 0
    for n, size in ((1000, 100), (3000, 125), (6000, 200), (10 ** 9, 400)):
        while i < min(n, len(cs)): out.append(cs[i:i + size]); i += size
    return out
css = ['/* 由 tools/slice_fonts.py 生成：作品星空用字（按字频分片） */']
for fam, name in (('kai', 'PoemKaiX'), ('song', 'PoemSongX')):
    cmap = TTFont(SRC[fam]).getBestCmap()
    have = [c for c in chars if ord(c) in cmap]
    print(fam, 'covers', len(have), 'of', len(chars))
    for k, part in enumerate(slices(have)):
        o = subset.Options(); o.flavor = 'woff2'; o.layout_features = []; o.hinting = False; o.desubroutinize = True
        font = TTFont(SRC[fam]); s = subset.Subsetter(o); s.populate(text=''.join(part)); s.subset(font)
        fn = f'{fam}-{k:02d}.woff2'; font.flavor = 'woff2'; font.save(out / fn)
        rng = ','.join('U+%X' % ord(c) for c in sorted(part))
        css.append(f'@font-face{{font-family:"{name}";src:url("./{fn}") format("woff2");font-display:swap;unicode-range:{rng}}}')
(out / 'slices.css').write_text('\n'.join(css) + '\n', 'utf-8')
tot = sum(p.stat().st_size for p in out.glob('*.woff2'))
print('slices', len(list(out.glob('*.woff2'))), 'total', tot // 1024, 'KB')
