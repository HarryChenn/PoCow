import { expect, it } from 'vitest';
// @ts-expect-error 测试跑在 Node 里，项目没装它的类型
import { readFileSync } from 'node:fs';
import { zh } from '../../i18n/dict';

const sheet: string = readFileSync('src/fonts/sc.css', 'utf8');

/** sc-ui.woff2 收了哪些字：最后那条 @font-face 的 unicode-range */
function covered(): Set<number> {
  const rule = sheet.split('\n').find((l) => l.includes('./sc-ui.woff2')) ?? '';
  const out = new Set<number>();
  for (const [, a, b] of rule.matchAll(/U\+([0-9a-f]+)(?:-([0-9a-f]+))?/g)) {
    for (let c = parseInt(a, 16); c <= parseInt(b ?? a, 16); c++) out.add(c);
  }
  return out;
}

it('界面文案的字都在小字体里；漏了就重跑 python3 tools/font.py', () => {
  const have = covered();
  const text = Object.values(zh).join('');
  const lost = [...new Set(text.match(/[㐀-鿿]/g))].filter((c) => !have.has(c.codePointAt(0)!));
  expect(have.size).toBeGreaterThan(200);
  expect(lost.join('')).toBe('');
});
