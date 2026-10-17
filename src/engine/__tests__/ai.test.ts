import { describe, expect, it } from 'vitest';
import { Card, makeDeck, shuffle, Suit } from '../cards';
import { createGame, doPick, doRequest, doRespond, GameState } from '../game';
import { evaluateChosen } from '../scoring';
import { aiArrange, aiChooseAction, aiPickFromOpponent, aiRespond, BotMemory } from '../ai';

const c = (rank: number, suit: Suit): Card => ({ id: `${suit}${rank}`, rank, suit });

/** 4 人局，前几个座位指定手牌，其余座位与牌堆从剩下的牌里发 */
function table(hands: Card[][]): GameState {
  const s = createGame(['a', 'b', 'c', 'd'], []);
  const used = new Set(hands.flat().map((x) => x.id));
  const rest = shuffle(makeDeck().filter((x) => !used.has(x.id)));
  s.players.forEach((p, i) => {
    p.hand = hands[i] ?? rest.splice(0, 5);
  });
  s.deck = rest;
  return s;
}

const NIU_PAIR = [c(10, 'S'), c(12, 'H'), c(13, 'D'), c(9, 'S'), c(9, 'H')]; // 牛 + 对子，牌力 7
const NO_NIU = [c(2, 'S'), c(3, 'H'), c(4, 'D'), c(6, 'C'), c(8, 'S')]; // 任意 3 张都凑不成 10 的倍数

describe('蒙特卡洛 AI', () => {
  it('牌已经很强就不换', () => {
    const s = table([NIU_PAIR]);
    expect(aiChooseAction(s, 0)).toEqual({ type: 'pass' });
  });

  it('无牛且还能摸牌：去牌堆换一张', () => {
    const s = table([NO_NIU]);
    expect(aiChooseAction(s, 0).type).toBe('deckSwap');
  });

  it('强牌拒绝交换请求，无牛的牌在不能摸牌时接受', () => {
    let s = table([NO_NIU, NIU_PAIR]);
    s = doRequest(s, 0, 1);
    expect(aiRespond(s, 1)).toBe(false);

    s = table([NIU_PAIR, NO_NIU]);
    s.players[1].hasActed = true; // 已与别人换过：牌堆不能再用
    s = doRequest(s, 0, 1);
    expect(aiRespond(s, 1)).toBe(true);
  });

  it('拆分：有牛的拆法一定选成牛的', () => {
    const s = table([NIU_PAIR]);
    const ids = aiArrange(s, 0);
    expect(evaluateChosen(s.players[0].hand, ids).kind).toBe('niu');
  });

  it('记忆：被换走的好牌知道在对方哪个位置，再换时把它拿回来', () => {
    // 1 号的 K 被 0 号换走；1 号看到了位置，记住了
    let s = table([NO_NIU, [c(10, 'S'), c(12, 'H'), c(13, 'D'), c(9, 'S'), c(9, 'H')]]);
    s = doRequest(s, 0, 1);
    s = doRespond(s, 1, true);
    s = doPick(s, 0, 'D13'); // 0 号拿走 1 号的 K♦（1 号手里第 3 张）
    s = doPick(s, 1, s.players[0].hand[4].id); // 1 号拿走 0 号的第 5 张（8♠）
    const mem = new BotMemory();
    mem.recordSwap(s, 0);
    expect(mem.known(1, 0).get(4)?.id).toBe('D13');
    expect(mem.known(0, 1).get(2)?.id).toBe('S8');
  });

  it('记忆：选牌时按已知位置挑', () => {
    // 1 号差一张 9♠ 成同花顺；它记得 0 号第 2 张就是 9♠（之前被换走的）
    const s0 = table([NO_NIU, [c(5, 'S'), c(6, 'S'), c(7, 'S'), c(8, 'S'), c(13, 'D')]]);
    s0.players[0].hand[1] = c(9, 'S');
    let s = doRequest(s0, 0, 1);
    s = doRespond(s, 1, true);
    const mem = new BotMemory();
    mem.sync(s);
    (mem as unknown as { facts: Map<string, Card> }).facts.set('1:0:1', c(9, 'S'));
    for (let i = 0; i < 5; i++) expect(aiPickFromOpponent(s, 1, mem)).toBe('S9');
  });

  it('记忆随新的一局清空', () => {
    const s = table([NO_NIU]);
    const mem = new BotMemory();
    mem.sync(s);
    (mem as unknown as { facts: Map<string, Card> }).facts.set('1:0:1', c(13, 'D'));
    mem.sync({ ...s, round: s.round + 1 });
    expect(mem.known(1, 0).size).toBe(0);
  });
});
