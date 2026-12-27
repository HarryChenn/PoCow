import { LogEntry } from '../engine/game';
import { Card, totalPoints } from '../engine/cards';
import { EvalDetail, HandLabel, isNiuBottom } from '../engine/scoring';
import { Key } from './dict';
import { Params } from './index';

export type TFn = (key: Key, params?: Params) => string;

/** 分数单位：英文按单复数，中文两者同形 */
function unit(t: TFn, n: number): string {
  return t(n === 1 ? 'unit.pt' : 'unit.pts');
}

/** 分数：整数原样，平分底池产生的小数留一位；负号用真正的减号 */
export function fmtNum(n: number): string {
  // 平分会累积出 1e-15 这样的零头，先抹到一位小数再看是不是整数
  const r = Math.round(n * 10) / 10 || 0;
  return (Number.isInteger(r) ? String(r) : r.toFixed(1)).replace('-', '−');
}

/** 这一局的输赢：赢的带上加号 */
export const signed = (n: number): string => (n > 0 ? '+' : '') + fmtNum(n);

/** 带单位的分数，如「12 pts」「12 分」 */
export function scoreText(t: TFn, n: number): string {
  return `${fmtNum(n)} ${unit(t, n)}`;
}

/** 牌型标签 → 当前语言的文案 */
export function labelText(t: TFn, label: HandLabel): string {
  switch (label.k) {
    case 'none':
      return t('eval.none');
    case 'pair':
      return t('eval.pair');
    case 'doubleJoker':
      return t('eval.doubleJoker');
    case 'niuniu':
      return t('eval.niuniu');
    case 'kicker':
      return t('eval.kicker', { n: label.unit });
    case 'special':
      return label.names.map((n) => t(`special.${n}` as Key)).join(t('join.special'));
  }
}

/** 选好的 3 张底牌成没成牛，为什么 */
export function niuText(t: TFn, bottom: Card[]): string {
  if (!isNiuBottom(bottom)) return t('niu.miss');
  return t(totalPoints(bottom) % 10 === 0 ? 'niu.yes' : 'niu.trips');
}

/** 牌力明细 → 「牌力 A × 倍率 B（…）= C 分」 */
export function detailText(t: TFn, detail: EvalDetail): string {
  const tags = () => detail.tags.map((x) => t(`bonus.${x}` as Key)).join(t('join.tags'));
  const u = unit(t, detail.payout);
  if (detail.noNiu) {
    // 无牛：牌力 0，赔分自基础 1 起算；有王炸时仍吃手牌倍率
    return detail.mult <= 1
      ? t('detail.none')
      : t('detail.noneMult', { mult: detail.mult, tags: tags(), payout: detail.payout, unit: u });
  }
  const base = detail.parts ? `(${detail.parts.join('+')})` : String(detail.base);
  if (detail.mult <= 1) return t('detail.plain', { base, payout: detail.payout, unit: u });
  return t('detail.withMult', {
    base,
    mult: detail.mult,
    tags: tags(),
    payout: detail.payout,
    unit: u,
  });
}

/** 结构化日志 → 一行战报（座位号经 nameOf 解析为昵称） */
export function logText(t: TFn, e: LogEntry, nameOf: (seat: number) => string): string {
  const name = e.seat !== undefined ? nameOf(e.seat) : '';
  const name2 = e.seat2 !== undefined ? nameOf(e.seat2) : '';
  switch (e.kind) {
    case 'round':
      return t('log.round', { n: e.num ?? 0 });
    case 'arrange':
      return t('log.arrange');
    case 'win':
      return t('log.win', {
        names: (e.seats ?? []).map(nameOf).join(t('join.names')),
        label: e.label ? labelText(t, e.label) : '',
        payout: e.num ?? 0,
        unit: unit(t, e.num ?? 0),
      });
    case 'swap':
      return t('log.swap', { name, name2, n: e.num ?? 0 });
    case 'request':
    case 'refuse':
      return t(`log.${e.kind}`, { name, name2 });
    default:
      return t(`log.${e.kind}` as Key, { name });
  }
}
