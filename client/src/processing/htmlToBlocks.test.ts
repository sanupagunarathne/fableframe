// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { htmlToBlocks, parseHtml } from './htmlToBlocks.ts';

describe('htmlToBlocks', () => {
  it('converts MediaWiki output: headings, verse line breaks, skips edit links and scripts', () => {
    const html = `<div class="mw-parser-output">
      <h2><span class="mw-headline">පළමු කොටස</span><span class="mw-editsection">[සංස්කරණය]</span></h2>
      <p>මෙය <b>පළමු</b> ඡේදයයි.</p>
      <div class="poem"><p>පළමු පේළිය<br>දෙවන පේළිය</p></div>
      <script>alert(1)</script>
      <p style="text-align:center">— අවසානය —</p>
    </div>`;
    const { blocks } = htmlToBlocks(parseHtml(html));
    expect(blocks[0]).toEqual({ type: 'heading', level: 2, text: 'පළමු කොටස' });
    expect(blocks[1]).toMatchObject({
      type: 'paragraph',
      lang: 'si',
      inlines: [{ t: 'මෙය ' }, { t: 'පළමු', b: true }, { t: ' ඡේදයයි.' }],
    });
    expect(blocks[2]).toMatchObject({ type: 'paragraph', inlines: [{ t: 'පළමු පේළිය\nදෙවන පේළිය' }] });
    expect(blocks[3]).toMatchObject({ type: 'paragraph', align: 'center' });
    expect(blocks.some((b) => b.type === 'paragraph' && b.inlines.some((r) => r.t.includes('alert')))).toBe(
      false,
    );
  });

  it('records anchors for TOC fragments and ignores remote images', () => {
    const { blocks, anchors } = htmlToBlocks(
      parseHtml('<p>a</p><img src="https://evil.example/x.png"><h2 id="ch2">Two</h2><p>b</p>'),
      {
        resolveImage: (src) => (src.startsWith('http') ? null : src),
      },
    );
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'heading', 'paragraph']);
    expect(anchors.get('ch2')).toBe(1);
  });
});
