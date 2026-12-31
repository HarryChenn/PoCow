import { afterEach, describe, expect, it, vi } from 'vitest';
import { en, zh } from '../dict';
import { detectLang, translate } from '../index';
import { detailText, fmtNum, labelText, tieText } from '../format';
import { evaluateHand } from '../../engine/scoring';
import { Card, JOKER_RANK, Suit } from '../../engine/cards';

let seq = 0;
const c = (rank: number, suit: Suit | null = 'S'): Card => ({ id: `t${seq++}`, rank, suit });
const joker = (): Card => ({ id: `t${seq++}`, rank: JOKER_RANK, suit: null });

describe('文案字典', () => {
  // 英文名就是 PoCow，没有第二个名字，副标题按设计为空（组件据此不渲染）
  const MAY_BE_EMPTY: Record<string, string[]> = { en: ['home.subtitle'], zh: [] };

  it('中英文键完全一致，非豁免项均非空', () => {
    const ek = Object.keys(en).sort();
    const zk = Object.keys(zh).sort();
    expect(zk).toEqual(ek);
    for (const k of ek) {
      if (!MAY_BE_EMPTY.en.includes(k)) {
        expect(en[k as keyof typeof en].length, `en 缺 ${k}`).toBeGreaterThan(0);
      }
      if (!MAY_BE_EMPTY.zh.includes(k)) {
        expect(zh[k as keyof typeof zh].length, `zh 缺 ${k}`).toBeGreaterThan(0);
      }
    }
  });

  it('豁免为空的键确实为空——不为空就说明该收回豁免', () => {
    for (const [lang, keys] of Object.entries(MAY_BE_EMPTY)) {
      const dict = lang === 'en' ? en : zh;
      for (const k of keys) expect(dict[k as keyof typeof en], `${lang}.${k}`).toBe('');
    }
  });

  it('英文不再出现 Texas Niu，中文保留德牛', () => {
    for (const [k, v] of Object.entries(en)) expect(/texas\s*niu/i.test(v), `en.${k}`).toBe(false);
    expect(zh['home.subtitle']).toBe('德牛');
  });

  it('同一条文案两种语言的占位符集合一致', () => {
    const slots = (s: string) => (s.match(/\{(\w+)\}/g) ?? []).sort();
    for (const k of Object.keys(en) as (keyof typeof en)[]) {
      expect(slots(zh[k]), `占位符不匹配：${k}`).toEqual(slots(en[k]));
    }
  });

  it('英文文案里不残留中文字符（lang.* 是语言自称，按设计保留）', () => {
    for (const [k, v] of Object.entries(en)) {
      if (k.startsWith('lang.')) continue;
      expect(/[一-鿿]/.test(v), `en.${k} 含中文：${v}`).toBe(false);
    }
  });

  it('插值替换生效，未提供的占位符保持原样', () => {
    expect(translate('en', 'table.round', { n: 3 })).toBe('Round 3');
    expect(translate('zh', 'table.round', { n: 3 })).toBe('第 3 局');
    expect(translate('en', 'table.round')).toBe('Round {n}');
  });
});

describe('结构化数据按语言渲染', () => {
  const t = (lang: 'en' | 'zh') => (k: Parameters<typeof translate>[1], p?: Record<string, string | number>) =>
    translate(lang, k, p);

  it('牌型标签与明细双语渲染', () => {
    // 三条 8 做底 ×3，踢脚 4+6 牛牛
    const ev = evaluateHand([c(8, 'S'), c(8, 'H'), c(8, 'D'), c(4, 'C'), c(6, 'H')]);
    expect(labelText(t('zh'), ev.label)).toBe('牛牛');
    expect(labelText(t('en'), ev.label)).toBe('Niu Niu');
    expect(detailText(t('zh'), ev.detail)).toBe('牌力 5 × 倍率 3（三条）= 15 分');
    expect(detailText(t('en'), ev.detail)).toBe('Power 5 × Mult 3 (Trips) = 15 pts');
    // 单数用 pt
    const one = evaluateHand([c(1, 'S'), c(3, 'H'), c(5, 'D'), c(7, 'C'), c(9, 'H')]);
    expect(detailText(t('en'), one.detail)).toBe('Power 0 (wins pay 1 pt)');
  });

  it('多个特殊胜利：牌力相加显示为 (8+9)', () => {
    const ev = evaluateHand([c(5, 'H'), c(6, 'H'), c(7, 'H'), c(8, 'H'), c(9, 'H')]);
    expect(labelText(t('zh'), ev.label)).toBe('五张顺子+五张同花');
    expect(labelText(t('en'), ev.label)).toBe('Five-Card Straight + Five-Card Flush');
    expect(detailText(t('en'), ev.detail)).toBe('Power (8+9) × Mult 4 (Flush · Straight) = 68 pts');
  });

  it('无牛用固定文案', () => {
    const ev = evaluateHand([c(1, 'S'), c(3, 'H'), c(5, 'D'), c(7, 'C'), c(9, 'H')]);
    expect(detailText(t('zh'), ev.detail)).toBe('牌力 0（若胜按 1 分结算）');
    expect(detailText(t('en'), ev.detail)).toBe('Power 0 (wins pay 1 pt)');
  });

  it('无牛 + 王炸：文案要说明 1 × 3 = 3', () => {
    const ev = evaluateHand([joker(), joker(), c(2, 'S'), c(5, 'H'), c(7, 'D')]);
    expect(ev.payout).toBe(3);
    expect(detailText(t('zh'), ev.detail)).toBe('牌力 0 · 若胜按 1 × 倍率 3（王炸）= 3 分结算');
    expect(detailText(t('en'), ev.detail)).toBe('Power 0 · wins pay 1 × Mult 3 (Joker Bomb) = 3 pts');
  });

  it('打平后的整手牌：说到分出高下为止', () => {
    const say = (lang: 'en' | 'zh', value: number[], depth: number) =>
      tieText(t(lang), { value, depth });
    expect(say('zh', [1, 3, 13, 6, 4], 1)).toBe('一对 3');
    expect(say('en', [1, 3, 13, 6, 4], 1)).toBe('pair of 3s');
    expect(say('zh', [1, 3, 13, 9, 4], 3)).toBe('一对 3，单张 K、9');
    expect(say('en', [1, 3, 13, 9, 4], 3)).toBe('pair of 3s, then K, 9');
    expect(say('zh', [2, 15, 2, 14], 2)).toBe('两对，王 和 2');
    expect(say('zh', [2, 15, 2, 14], 3)).toBe('两对，王 和 2，单张 A');
    expect(say('zh', [0, 14, 12, 9, 7, 2], 0)).toBe('没有对子');
    expect(say('zh', [0, 14, 12, 9, 7, 2], 1)).toBe('没有对子，单张 A');
    expect(say('zh', [4, 15], 1)).toBe('顺子到 王');
    expect(say('en', [8, 9], 1)).toBe('straight flush to 9');
    expect(say('zh', [6, 9, 5], 1)).toBe('三张 9 带一对 5');
    // 九类都有名字
    for (let k = 0; k <= 8; k++) expect(say('en', [k, 9, 5, 3], 0)).not.toContain('whole.');
  });

  it('王炸叠底牌倍率：同花 ×2 × 王炸 ×3 = ×6', () => {
    const ev = evaluateHand([c(2, 'S'), c(3, 'S'), c(5, 'S'), joker(), joker()]);
    expect(detailText(t('zh'), ev.detail)).toBe('牌力 7 × 倍率 6（同花·王炸）= 42 分');
    expect(detailText(t('en'), ev.detail)).toBe('Power 7 × Mult 6 (Flush · Joker Bomb) = 42 pts');
  });
});

describe('分数', () => {
  it('平分累积的浮点零头不露出来', () => {
    expect(fmtNum(0.1 + 0.2 - 0.3)).toBe('0');
    expect(fmtNum(-1e-15)).toBe('0');
    expect(fmtNum(7 / 3 + 7 / 3 + 7 / 3)).toBe('7');
    expect(fmtNum(-7 / 3)).toBe('−2.3');
  });
});

describe('默认语言', () => {
  afterEach(() => vi.unstubAllGlobals());
  const open = (saved: string | null) => {
    vi.stubGlobal('navigator', { language: 'zh-CN' });
    vi.stubGlobal('localStorage', { getItem: () => saved });
    return detectLang();
  };

  it('第一次打开是英文，浏览器是中文也一样；自己选过的照旧', () => {
    expect(open(null)).toBe('en');
    expect(open('zh')).toBe('zh');
    expect(open('en')).toBe('en');
  });
});
