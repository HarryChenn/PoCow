import { describe, expect, it } from 'vitest';
import { Card, makeDeck, shuffle, Suit } from '../cards';
import { compareHands } from '../compare';
import { encode, evalFast } from '../fastEval';
import { evaluateHand } from '../scoring';

const fast = (cards: Card[]) => evalFast(cards.map(encode), { strength: 0, power: 0, payout: 0 });

function expectSame(a: Card[], b: Card[]) {
  const ea = evaluateHand(a);
  const eb = evaluateHand(b);
  const fa = fast(a);
  const fb = fast(b);
  const label = `${a.map((x) => x.id)} / ${b.map((x) => x.id)}`;
  expect([fa.power, fa.payout], label).toEqual([ea.power, ea.payout]);
  expect(Math.sign(fa.strength - fb.strength), label).toBe(
    Math.sign(compareHands({ eval: ea, cards: a }, { eval: eb, cards: b })),
  );
}

describe('估牌快车道与正式结算一致', () => {
  it('随机 2 万对手牌：牌力、赔分、胜负都相同', () => {
    for (let i = 0; i < 20000; i++) {
      const d = shuffle(makeDeck());
      expectSame(d.slice(0, 5), d.slice(5, 10));
    }
  });

  it('随机牌里少见的特殊牌型', () => {
    const c = (rank: number, suit: Suit): Card => ({ id: `${suit}${rank}`, rank, suit });
    const jokers = makeDeck().filter((x) => x.rank === 14);
    const rare = [
      [5, 6, 7, 8, 9].map((r) => c(r, 'S')), // 同花顺
      [c(9, 'S'), c(9, 'H'), c(9, 'D'), c(9, 'C'), c(2, 'S')], // 炸弹
      [c(11, 'S'), c(11, 'H'), c(12, 'D'), c(12, 'C'), c(13, 'S')], // 五花牛
      [c(1, 'S'), c(1, 'H'), c(2, 'D'), c(2, 'C'), c(3, 'S')], // 五小牛
      [...jokers, c(2, 'S'), c(3, 'H'), c(6, 'D')], // 王炸、无牛
      [...jokers, c(10, 'S'), c(11, 'S'), c(12, 'S')], // 王炸 + 成牛
      [c(10, 'S'), c(11, 'H'), c(12, 'D'), c(13, 'C'), jokers[0]], // 最大的五张顺子
      [c(9, 'S'), c(10, 'H'), c(11, 'D'), c(12, 'C'), c(13, 'S')], // K 高顺子
      [c(1, 'S'), c(11, 'H'), c(12, 'D'), c(13, 'C'), jokers[0]], // 挨着 A 和王，但不是顺子
    ];
    for (const a of rare) for (const b of rare) expectSame(a, b);
  });
});
