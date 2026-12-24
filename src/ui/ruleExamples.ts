import { Card, JOKER_RANK, makeDeck, points, shuffle, Suit, totalPoints } from '../engine/cards';
import { evaluateHand, HandEval, SpecialName } from '../engine/scoring';

/** 规则图示用的牌：「S10 HA JK」→ 黑桃 10、红桃 A、王 */
export function cards(text: string): Card[] {
  const faces: Record<string, number> = { A: 1, J: 11, Q: 12, K: 13 };
  return text.split(' ').map((code, i) => {
    if (code === 'JK') return { id: `JOKER-${i}`, rank: JOKER_RANK, suit: null };
    const label = code.slice(1);
    return { id: code, rank: faces[label] ?? Number(label), suit: code[0] as Suit };
  });
}

export type RankId = SpecialName | 'pair' | 'niuniu' | 'nine' | 'eight' | 'seven' | 'low' | 'none';

/** 牌型从大到小，各配一手例子。牌力不写在这里，由计分代码现算（顺序和归类有测试核对） */
export const RANKING: { id: RankId; hand: Card[] }[] = [
  { id: 'bomb', hand: cards('S8 H8 D8 C8 HK') },
  { id: 'tenSmall', hand: cards('SA HA D2 C2 S3') },
  { id: 'allFace', hand: cards('SJ HQ DQ CK JK') },
  { id: 'flush5', hand: cards('H2 H5 H7 H9 HK') },
  { id: 'straight5', hand: cards('S5 H6 D7 C8 S9') },
  { id: 'pair', hand: cards('S10 D6 C4 H9 S9') },
  { id: 'niuniu', hand: cards('S10 D6 C4 H7 S3') },
  { id: 'nine', hand: cards('S10 D6 C4 H8 SA') },
  { id: 'eight', hand: cards('S10 D6 C4 H5 S3') },
  { id: 'seven', hand: cards('S10 D6 C4 H5 S2') },
  { id: 'low', hand: cards('S10 D6 C4 HQ S3') },
  { id: 'none', hand: cards('S2 H3 D4 C6 S8') },
];

/** 一手牌落在上表哪一行；同时满足几种整手牌型时取最大的 */
export function rankId(ev: HandEval): RankId {
  switch (ev.label.k) {
    case 'special':
      return ev.specials.reduce((a, b) => (b.base > a.base ? b : a)).name;
    case 'doubleJoker':
      return 'pair';
    case 'kicker':
      return ({ 7: 'seven', 8: 'eight', 9: 'nine' } as const)[ev.label.unit] ?? 'low';
    default:
      return ev.label.k;
  }
}

/** 给玩家看的牌力：整手牌型在引擎里另加 100，只为排在普通牛前面 */
export function shownPower(ev: HandEval): number {
  return ev.kind === 'special' ? ev.power - 100 : ev.power;
}

/** 练习用的随机一手：一定凑得成牛，且不是整手牌型 */
export function practiceHand(): Card[] {
  for (;;) {
    const hand = shuffle(makeDeck()).slice(0, 5);
    if (evaluateHand(hand).kind === 'niu') return hand;
  }
}

/** 「10 + 6 + 4 = 20」 */
export function sumText(list: Card[]): string {
  const terms = list.map(points).join(' + ');
  return list.length > 1 ? `${terms} = ${totalPoints(list)}` : terms;
}

/** 点选底牌：再点一次取消；已选满 3 张时换掉最早选的那张 */
export function toggleBottom(selected: string[], id: string): string[] {
  return selected.includes(id) ? selected.filter((x) => x !== id) : [...selected.slice(-2), id];
}
