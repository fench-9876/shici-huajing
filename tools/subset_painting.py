"""地图用霞鹜文楷和少量扩展汉字，逐一检查成品是否缺字或空白。"""
import gzip
from io import BytesIO
import json
from pathlib import Path
import subprocess

from fontTools import subset
from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / 'public'


def collect():
    atlas = json.loads((PUBLIC / 'atlas.json').read_text(encoding='utf-8'))
    # 除星表底本外，还要覆盖精制诗页的异文和地图单独指定的读本。
    sites = {site for art in atlas['paintings'] for site in art['sites']}
    editions = json.loads(subprocess.check_output([
        'node', '--input-type=module', '--eval', """
        import { runnerImport } from 'vite';
        const {module:{POEMS}} = await runnerImport('./src/data/poems.ts');
        console.log(JSON.stringify(Object.fromEntries(Object.entries(POEMS).map(([id,p])=>[id,p.lines]))));
        """
    ], cwd=ROOT))
    chars = set('·今景回画百景山川江南边塞图录')
    for art in atlas['paintings']:
        chars.update(art['title'] + art['verse'] + art['section'])
    authors, works = set(), set()
    shards = {}
    for site in atlas['places']:
        chars.update(site['name'])
        for poem in site['poems']:
            authors.add(poem['a'])
            chars.update(poem['a'] + poem.get('era', ''))
            if poem.get('site', site['id']) in sites:
                works.add(poem['work'])
            for key in ('t', 'l', 'quote'):
                chars.update(poem.get(key, ''))
            chars.update(''.join(editions.get(poem.get('id'), [])))
            chars.update(''.join(poem.get('full', [])))
            part, index = divmod(poem['work'], atlas['shard'])
            if part not in shards:
                with gzip.open(PUBLIC / 'data/text' / f'{part:03}.bin', 'rt', encoding='utf-8') as stream:
                    shards[part] = json.load(stream)
            chars.update(poem.get('reading') or shards[part][index][0])
    print(f'地图署名 {len(authors)} 人，配画作品 {len(works)} 篇')
    return {c for c in chars if c.strip()}


def verify(font, chars):
    # 有的字体给生僻字分配了码位，却没有笔画，浏览器也不会再尝试其他字体。
    cmap = font.getBestCmap()
    glyphs = font.getGlyphSet()
    invalid = []
    for c in sorted(chars):
        name = cmap.get(ord(c))
        pen = BoundsPen(glyphs)
        if name:
            glyphs[name].draw(pen)
        if not pen.bounds:
            invalid.append(f'{c} U+{ord(c):04X}')
    if invalid:
        raise ValueError('缺字或空字形 ' + '、'.join(invalid))


def encode(font, chars, filename):
    options = subset.Options()
    options.layout_features = ['*']
    sub = subset.Subsetter(options)
    sub.populate(text=''.join(sorted(chars)) + ' ')
    sub.subset(font)
    font.flavor = 'woff2'
    data = BytesIO()
    font.save(data)
    data.seek(0)
    verify(TTFont(data), chars)
    (PUBLIC / 'fonts' / filename).write_bytes(data.getvalue())


def main():
    chars = collect()
    base = ROOT / 'tools/fonts-src'
    kai = TTFont(base / 'wenkai.ttf', recalcTimestamp=False)
    ext = TTFont(base / 'map-ext.ttf', recalcTimestamp=False)
    extra = {c for c in chars if ord(c) not in kai.getBestCmap()}
    verify(ext, extra)
    encode(ext, extra, 'map-ext.woff2')
    encode(kai, chars - extra, 'map-kai.woff2')
    print(f'已核验 {len(chars)} 个字形，其中扩展字 {len(extra)} 个')


if __name__ == '__main__':
    main()
