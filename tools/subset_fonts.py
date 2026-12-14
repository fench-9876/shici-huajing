"""把开源字体按原型实际用到的字裁成小的 woff2（文字有变动后重跑：npm run fonts）"""
import pathlib, re, sys
from fontTools import subset
from fontTools.ttLib import TTFont
root = pathlib.Path(__file__).resolve().parent.parent
text = ''.join(p.read_text('utf-8') for p in list((root / 'src').rglob('*')) + [root / 'index.html'] if p.is_file() and p.suffix in ('.ts', '.css', '.html'))
chars = set(c for c in text if ord(c) > 127) | set(chr(i) for i in range(32, 127)) | set('，。、；：？！“”‘’《》（）—…·〇一二三四五六七八九十')
out = root / 'public' / 'fonts'; out.mkdir(exist_ok=True)
FONTS = {'wenkai': 'wenkai.ttf', 'song': 'notoserif.ttf', 'xing': 'zhimang.ttf'}
for name, f in FONTS.items():
    src = root / 'tools' / 'fonts-src' / f
    font = TTFont(src)
    if 'fvar' in font:   # 可变字体：取常规与半粗两档
        from fontTools.varLib import instancer
        for w in (400, 600):
            inst = instancer.instantiateVariableFont(TTFont(src), {'wght': w})
            o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['*']
            s = subset.Subsetter(o); s.populate(text=''.join(chars)); s.subset(inst)
            inst.flavor = 'woff2'; inst.save(out / f'{name}-{w}.woff2')
        continue
    cmap = font.getBestCmap(); miss = [c for c in chars if ord(c) not in cmap and ord(c) > 0x3000]
    o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['*']
    s = subset.Subsetter(o); s.populate(text=''.join(chars)); s.subset(font)
    font.flavor = 'woff2'; font.save(out / f'{name}.woff2')
    print(name, 'missing', len(miss), ''.join(sorted(miss))[:80])
for p in sorted(out.iterdir()): print(p.name, p.stat().st_size // 1024, 'KB')
print(len(chars), 'chars')
