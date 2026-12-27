import { Card } from './cards';

/**
 * 估牌快车道：结果与 evaluateHand + compareHands 完全一致（有测试逐手核对），
 * 但不分配对象，供 AI 每次决策评估上万手牌。界面与结算仍用 scoring.ts。
 *
 * 牌编码：rank * 8 + 花色（0–3；Joker 为 4）。
 */
export function encode(c: Card): number {
  return c.rank * 8 + (c.suit === null ? 4 : 'SHDC'.indexOf(c.suit));
}

/** strength 里牌力的单位：低于它的部分是平局用的德州牌型 */
export const POWER_UNIT = 2 ** 24;

/** 一手 5 张的估值结果；重复使用同一个对象，读完即弃 */
export interface FastValue {
  /** 大小：牌力在高位，平局时的德州牌型在低位，可直接比较 */
  strength: number;
  /** 牌力：无牛 0，普通牛 1–7，特殊胜利 100+ */
  power: number;
  payout: number;
}

/** C(5,3) 的 10 种拆法：前三个下标是底牌，后两个是踢脚 */
const SPLITS = [
  [0, 1, 2, 3, 4],
  [0, 1, 3, 2, 4],
  [0, 1, 4, 2, 3],
  [0, 2, 3, 1, 4],
  [0, 2, 4, 1, 3],
  [0, 3, 4, 1, 2],
  [1, 2, 3, 0, 4],
  [1, 2, 4, 0, 3],
  [1, 3, 4, 0, 2],
  [2, 3, 4, 0, 1],
];

const R = new Int32Array(5);
const S = new Int32Array(5);
const P = new Int32Array(5);
const T = new Int32Array(5);

function bonus3(i: number, j: number, k: number): number {
  let mult = 1;
  const a = R[i];
  const b = R[j];
  const c = R[k];
  if (a === b && b === c) mult = 3;
  if (S[i] !== 4 && S[i] === S[j] && S[j] === S[k]) mult *= 2;
  const lo = Math.min(a, b, c);
  if (a !== b && b !== c && a !== c && Math.max(a, b, c) - lo === 2) mult *= 2;
  return mult;
}

/** 德州牌型压成一个整数：类别在最高位，决胜点数依次排在后面 */
function texas(flush: boolean): number {
  for (let i = 0; i < 5; i++) {
    const r = R[i];
    const v = r === 1 ? 14 : r === 14 ? 15 : r;
    let j = i;
    while (j > 0 && T[j - 1] < v) {
      T[j] = T[j - 1];
      j--;
    }
    T[j] = v;
  }
  // 按「张数多者在前、同张数点大者在前」重排成组
  let c4 = 0;
  let c3 = 0;
  let p1 = 0;
  let p2 = 0;
  let singles = 0;
  let nSingles = 0;
  for (let i = 0; i < 5; ) {
    let j = i + 1;
    while (j < 5 && T[j] === T[i]) j++;
    const n = j - i;
    if (n === 4) c4 = T[i];
    else if (n === 3) c3 = T[i];
    else if (n === 2) {
      if (p1) p2 = T[i];
      else p1 = T[i];
    } else {
      singles = singles * 16 + T[i];
      nSingles++;
    }
    i = j;
  }
  const pack = (cat: number, tail: number, len: number) => cat * 1048576 + tail * 16 ** (5 - len);
  if (c4) return pack(7, c4 * 16 + singles, 2);
  if (c3) return p1 ? pack(6, c3 * 16 + p1, 2) : pack(3, c3 * 256 + singles, 3);
  if (p2) return pack(2, p1 * 256 + p2 * 16 + singles, 3);
  if (p1) return pack(1, p1 * 4096 + singles, 4);
  let high = 0;
  if (nSingles === 5) {
    // 王（15）只接在 K 后面，见 compare.ts
    if (T[0] === 15 ? T[1] === 13 && T[4] === 10 : T[0] - T[4] === 4) high = T[0];
    if (T[0] === 14 && T[1] === 5 && T[4] === 2) high = 5;
  }
  if (high) return pack(flush ? 8 : 4, high, 1);
  return pack(flush ? 5 : 0, singles, 5);
}

export function evalFast(h: ArrayLike<number>, out: FastValue): FastValue {
  let total = 0;
  let jokers = 0;
  let lo = 99;
  let hi = 0;
  let faces = 0;
  for (let i = 0; i < 5; i++) {
    const r = h[i] >> 3;
    R[i] = r;
    S[i] = h[i] & 7;
    P[i] = r >= 10 ? 10 : r;
    total += P[i];
    if (r === 14) jokers++;
    if (r >= 11) faces++;
    if (r < lo) lo = r;
    if (r > hi) hi = r;
  }
  let same = 0;
  let four = false;
  for (let i = 0; i < 5; i++) {
    let n = 0;
    for (let j = 0; j < 5; j++) if (R[j] === R[i]) n++;
    if (n === 4) four = true;
    if (n > 1) same++;
  }
  const flush = S[0] !== 4 && S[0] === S[1] && S[1] === S[2] && S[2] === S[3] && S[3] === S[4];
  const hand = jokers === 2 ? 3 : 1;

  let sum = 0;
  let max = 0;
  const special = (base: number) => {
    sum += base;
    if (base > max) max = base;
  };
  if (same === 0 && hi - lo === 4) special(8);
  if (flush) special(9);
  if (faces === 5) special(10);
  if (total <= 10) special(11);
  if (four) special(12);

  let power = 0;
  let mult = 1;
  let base = 1;
  if (max > 0) {
    for (const s of SPLITS) mult = Math.max(mult, bonus3(s[0], s[1], s[2]));
    power = 100 + max;
    base = sum;
  } else {
    let best = 0;
    for (const s of SPLITS) {
      const [i, j, k, x, y] = s;
      if ((P[i] + P[j] + P[k]) % 10 !== 0 && !(R[i] === R[j] && R[j] === R[k])) continue;
      const u = (P[x] + P[y]) % 10;
      const kick = R[x] === R[y] ? 7 : u === 0 ? 5 : u >= 7 ? u - 5 : 1;
      if (kick < power) continue;
      const m = bonus3(i, j, k);
      if (kick > power || kick * m > best) {
        power = kick;
        mult = m;
        best = kick * m;
      }
    }
    base = power || 1;
  }
  out.power = power;
  out.payout = base * mult * hand;
  out.strength = power * POWER_UNIT + texas(flush);
  return out;
}
