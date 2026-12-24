import { describe, expect, it } from 'vitest';
import { combinations, makeDeck, rankLabel } from '../../engine/cards';
import { evaluateHand, isNiuBottom, isStraight } from '../../engine/scoring';
import { practiceHand, RANKING, rankId, shownPower, sumText, toggleBottom, cards } from '../ruleExamples';

describe('规则图示与计分规则一致', () => {
  it('每手例子都落在自己那一行，且牌力从上到下递减', () => {
    for (const r of RANKING) expect(rankId(evaluateHand(r.hand)), r.id).toBe(r.id);
    const powers = RANKING.map((r) => evaluateHand(r.hand).power);
    expect(powers).toEqual([...powers].sort((a, b) => b - a));
    expect(new Set(powers).size).toBe(RANKING.length);
    expect(RANKING.map((r) => shownPower(evaluateHand(r.hand)))).toEqual([
      12, 11, 10, 9, 8, 7, 5, 4, 3, 2, 1, 0,
    ]);
  });

  it('图里写的「底牌顺子只有三种」没有漏', () => {
    const found = combinations(makeDeck(), 3)
      .filter((c) => isStraight(c) && isNiuBottom(c))
      .map((c) => c.map((x) => x.rank).sort((a, b) => a - b).map(rankLabel).join('-'));
    expect([...new Set(found)].sort()).toEqual(['10-J-Q', 'J-Q-K', 'Q-K-JOKER']);
  });

  it('细则里的赔分例子', () => {
    expect(evaluateHand(cards('S5 H6 D7 C8 S9')).payout).toBe(16);
    expect(evaluateHand(cards('S8 H8 D8 C8 HK')).payout).toBe(36);
    expect(evaluateHand(cards('S5 S6 S7 S8 S9')).payout).toBe(68);
    expect(evaluateHand(cards('JK JK S2 H3 D6')).payout).toBe(3);
  });

  it('练习牌一定凑得成牛', () => {
    for (let i = 0; i < 200; i++) expect(evaluateHand(practiceHand()).kind).toBe('niu');
  });

  it('算式按点数写；选满 3 张后再点，换掉最早选的', () => {
    expect(sumText(cards('SK D6 C4'))).toBe('10 + 6 + 4 = 20');
    expect(sumText(cards('SA'))).toBe('1');
    expect(toggleBottom(['a', 'b', 'c'], 'd')).toEqual(['b', 'c', 'd']);
    expect(toggleBottom(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
  });
});
