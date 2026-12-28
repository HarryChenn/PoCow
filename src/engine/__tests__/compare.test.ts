import { describe, expect, it } from 'vitest';
import { Card, JOKER_RANK, Suit } from '../cards';
import { compareHands, compareTexas, texasValue, tieBreaks } from '../compare';
import { evaluateHand } from '../scoring';

let seq = 0;
function c(rank: number, suit: Suit | null = 'S'): Card {
  return { id: `t${seq++}`, rank, suit };
}
function joker(): Card {
  return { id: `t${seq++}`, rank: JOKER_RANK, suit: null };
}

function hand(cards: Card[]) {
  return { eval: evaluateHand(cards), cards };
}

describe('德州扑克平局判定 compareTexas', () => {
  it('对子 > 高牌', () => {
    const pair = [c(2, 'S'), c(2, 'H'), c(5, 'D'), c(7, 'C'), c(9, 'S')];
    const high = [c(1, 'S'), c(13, 'H'), c(12, 'D'), c(7, 'C'), c(9, 'S')];
    expect(compareTexas(pair, high)).toBeGreaterThan(0);
  });

  it('双 Joker 对子 > 对 A', () => {
    const jokers = [joker(), joker(), c(5, 'D'), c(7, 'C'), c(9, 'S')];
    const aces = [c(1, 'S'), c(1, 'H'), c(5, 'D'), c(7, 'C'), c(9, 'S')];
    expect(compareTexas(jokers, aces)).toBeGreaterThan(0);
  });

  it('A-2-3-4-5 为最小顺子（wheel）', () => {
    const wheel = [c(1, 'S'), c(2, 'H'), c(3, 'D'), c(4, 'C'), c(5, 'S')];
    const sixHigh = [c(2, 'S'), c(3, 'H'), c(4, 'D'), c(5, 'C'), c(6, 'S')];
    expect(texasValue(wheel)[0]).toBe(4);
    expect(compareTexas(sixHigh, wheel)).toBeGreaterThan(0);
  });

  it('王只接在 K 后面：10-J-Q-K-王 是最大的顺子，J-Q-K-A-王 不是顺子', () => {
    const top = [c(10, 'S'), c(11, 'H'), c(12, 'D'), c(13, 'C'), joker()];
    const nine = [c(5, 'S'), c(6, 'H'), c(7, 'D'), c(8, 'C'), c(9, 'S')];
    const king = [c(9, 'S'), c(10, 'H'), c(11, 'D'), c(12, 'C'), c(13, 'S')];
    expect(texasValue(top)[0]).toBe(4);
    expect(compareTexas(top, nine)).toBeGreaterThan(0);
    expect(compareTexas(top, king)).toBeGreaterThan(0);
    // 两手都是五张顺子（牌力相同），靠平局规则分出大小
    expect(evaluateHand(top).power).toBe(evaluateHand(nine).power);
    expect(compareHands(hand(top), hand(nine))).toBeGreaterThan(0);

    const gap = [c(1, 'S'), c(11, 'H'), c(12, 'D'), c(13, 'C'), joker()];
    expect(texasValue(gap)[0]).toBe(0);
  });

  it('完全相同点数（不同花色）为平局', () => {
    const a = [c(2, 'S'), c(5, 'H'), c(7, 'D'), c(9, 'C'), c(13, 'S')];
    const b = [c(2, 'H'), c(5, 'S'), c(7, 'C'), c(9, 'D'), c(13, 'H')];
    expect(compareTexas(a, b)).toBe(0);
  });
});

describe('Showhand 比牌 compareHands', () => {
  it('特殊胜利 > 任何普通牛（十小 vs 牛牛+对子）', () => {
    const tenSmall = hand([c(1, 'S'), c(1, 'H'), c(2, 'S'), c(3, 'H'), c(3, 'D')]);
    const niuPair = hand([c(10, 'S'), c(10, 'H'), c(10, 'D'), c(5, 'S'), c(5, 'H')]);
    expect(compareHands(tenSmall, niuPair)).toBeGreaterThan(0);
  });

  it('特殊胜利之间按最高基数比：炸弹 > 五张顺子', () => {
    const bomb = hand([c(9, 'S'), c(9, 'H'), c(9, 'D'), c(9, 'C'), c(2, 'S')]);
    const straight = hand([c(5, 'H'), c(6, 'H'), c(7, 'S'), c(8, 'H'), c(9, 'H')]);
    expect(compareHands(bomb, straight)).toBeGreaterThan(0);
  });

  it('有牛 > 无牛；踢脚基数大者胜', () => {
    const niu1 = hand([c(2, 'S'), c(3, 'H'), c(5, 'D'), c(2, 'C'), c(4, 'H')]); // 底 10，踢 2+4=6 → 1×
    const none = hand([c(1, 'S'), c(3, 'H'), c(5, 'D'), c(7, 'C'), c(9, 'H')]);
    const niuniu = hand([c(13, 'S'), c(10, 'H'), c(11, 'D'), c(4, 'S'), c(6, 'H')]); // 牛牛 5×
    expect(compareHands(niu1, none)).toBeGreaterThan(0);
    expect(compareHands(niuniu, niu1)).toBeGreaterThan(0);
  });

  it('同为牛牛时按德州高牌决胜', () => {
    const a = hand([c(13, 'S'), c(10, 'H'), c(11, 'D'), c(3, 'S'), c(7, 'H')]); // K J 10 7 3
    const b = hand([c(13, 'H'), c(10, 'S'), c(11, 'H'), c(2, 'D'), c(8, 'C')]); // K J 10 8 2
    expect(evaluateHand(a.cards).power).toBe(5);
    expect(evaluateHand(b.cards).power).toBe(5);
    expect(compareHands(b, a)).toBeGreaterThan(0);
  });
});

describe('打平后凭什么赢 tieBreaks', () => {
  const seats = (...hands: Card[][]) => hands.map((h, id) => ({ id, ...hand(h) }));
  // 底牌都是 K+4+6=20，踢脚一对 3 / 一对 2
  const threes = () => [c(13, 'S'), c(4, 'S'), c(6, 'H'), c(3, 'S'), c(3, 'H')];
  const twos = () => [c(13, 'H'), c(4, 'D'), c(6, 'C'), c(2, 'S'), c(2, 'H')];

  it('对 3 赢对 2：看到第 1 位（对子的点数）就分出来', () => {
    const ties = tieBreaks(seats(twos(), threes()), [1]);
    expect(ties.get(1)).toMatchObject({ depth: 1, value: [1, 3, 13, 6, 4] });
    expect(ties.get(0)).toMatchObject({ depth: 1, value: [1, 2, 13, 6, 4] });
  });

  it('牌力不一样的人不算；没人打平就是空的', () => {
    const niuniu = [c(13, 'C'), c(12, 'H'), c(11, 'D'), c(4, 'H'), c(6, 'D')];
    expect([...tieBreaks(seats(threes(), twos(), niuniu), [0]).keys()]).toEqual([0, 1]);
    expect(tieBreaks(seats(threes(), niuniu), [0]).size).toBe(0);
  });

  it('好几家打平：输家各看到自己输的那一位，赢家看到最深的', () => {
    const nine = [c(9, 'S'), c(4, 'H'), c(7, 'D'), c(3, 'D'), c(3, 'C')];
    const ties = tieBreaks(seats(threes(), nine, twos()), [0]);
    expect([0, 1, 2].map((i) => ties.get(i)!.depth)).toEqual([2, 2, 1]);
  });

  it('整手都一样大：全是 -1', () => {
    const same = threes().map((x) => c(x.rank, x.suit === 'S' ? 'D' : 'C'));
    const ties = tieBreaks(seats(threes(), same), [0, 1]);
    expect([...ties.values()].map((x) => x.depth)).toEqual([-1, -1]);
  });
});
