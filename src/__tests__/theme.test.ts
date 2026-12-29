import { expect, it } from 'vitest';
// @ts-expect-error 测试跑在 Node 里，项目没装它的类型
import { readFileSync } from 'node:fs';

const read = (path: string): string => readFileSync(path, 'utf8');
const css = read('src/styles.css');

/** 某个选择器后面那对花括号里的变量名 */
function vars(selector: string): string[] {
  const from = css.indexOf(`${selector} {`);
  expect(from).toBeGreaterThan(-1);
  return [...css.slice(from, css.indexOf('\n}', from)).matchAll(/^ {2}(--[\w-]+):/gm)].map((m) => m[1]);
}

it('深色里定的每个颜色，浅色里都有一份', () => {
  const light = vars(':root');
  const dark = vars(":root[data-theme='dark']");
  expect(dark.length).toBeGreaterThan(20);
  expect(dark.filter((v) => !light.includes(v))).toEqual([]);
});

it('index.html 抢先定颜色的那几行，和 theme.ts 认同一个存储键', () => {
  const key = /const KEY = '([^']+)'/.exec(read('src/theme.ts'))![1];
  expect(read('index.html')).toContain(`localStorage.getItem('${key}')`);
});
