import { expect, it } from 'vitest';
// @ts-expect-error 测试跑在 Node 里，项目没装它的类型
import { readFileSync } from 'node:fs';
import { zh } from '../../i18n/dict';

const sheet: string = readFileSync('src/fonts/sc.css', 'utf8');

/** 这份小字体收了哪些字：它那条 @font-face 的 unicode-range */
function covered(file: string): Set<number> {
  const rule = sheet.split('\n').find((l) => l.includes(file)) ?? '';
  const out = new Set<number>();
  for (const [, a, b] of rule.matchAll(/U\+([0-9a-f]+)(?:-([0-9a-f]+))?/g)) {
    for (let c = parseInt(a, 16); c <= parseInt(b ?? a, 16); c++) out.add(c);
  }
  return out;
}

it.each(['./sc-ui.woff2', './sc-title.woff2', './sc-say.woff2'])('界面文案的字都在 %s 里；漏了就重跑 python3 tools/font.py', (file) => {
  const have = covered(file);
  const text = Object.values(zh).join('');
  const lost = [...new Set(text.match(/[㐀-鿿]/g))].filter((c) => !have.has(c.codePointAt(0)!));
  expect(have.size).toBeGreaterThan(200);
  expect(lost.join('')).toBe('');
});
