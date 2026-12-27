import { useEffect, useRef } from 'react';
import {
  doArrange,
  doDeckSwap,
  doPass,
  doPick,
  doPickCommit,
  doRequest,
  doRespond,
  GameState,
  isBusy,
  startRound,
} from '../engine/game';
import { dealTime, winnerAt } from './timing';
import { aiArrange, aiChooseAction, aiPickFromOpponent, aiRespond, BotMemory } from '../engine/ai';

const AI_DELAY = 550;
const PICK_DELAY = 400;
/** 双方选定后先高亮片刻，看清各选了哪张，再互换（飞牌在互换之后播） */
const REVEAL_DELAY = 650;
/** 本机玩家（0 号位，单机/房主）离桌时，揭晓赢家后停这么久再自动开下一局 */
const AWAY_NEXT_ROUND_DELAY = 4000;

/** 真人都结束换牌后，电脑之间加快节奏，不让人干等 */
const HURRY = 0.5;

/** 每步之间带点随机停顿，像在思考 */
function pause(s: GameState, base: number, spread = 350): number {
  const waiting = s.phase === 'exchange' && !s.players.some((p) => p.isHuman && !p.passed);
  return (base + Math.random() * spread) * (waiting ? HURRY : 1);
}

/**
 * AI 驱动循环（自由换牌：并行会话）：每次状态变化处理一件最紧急的 AI 事务。
 * 单机与房主模式使用；客户端不驱动。传 null 关闭。
 */
export function useAiDriver(
  state: GameState | null,
  apply: (fn: (g: GameState) => GameState) => void,
) {
  // AI 的记忆跟着驱动方走（房主本地），不进 GameState，不会广播给客户端
  const memRef = useRef<BotMemory | null>(null);
  memRef.current ??= new BotMemory();
  const mem = memRef.current;

  useEffect(() => {
    if (!state) return;
    mem.sync(state);

    if (state.phase === 'showdown') {
      if (!state.players[0].away) return;
      const t = setTimeout(
        () => apply((g) => (g.phase === 'showdown' && g.players[0].away ? startRound(g) : g)),
        winnerAt(state.players.length) * 1000 + AWAY_NEXT_ROUND_DELAY,
      );
      return () => clearTimeout(t);
    }

    if (state.phase === 'arrange') {
      const next = state.players.find((p) => !p.isHuman && !p.arrangedDone);
      if (!next) return;
      const pid = next.id;
      const t = setTimeout(
        () =>
          apply((g) =>
            g.phase === 'arrange' && !g.players[pid].arrangedDone
              ? doArrange(g, pid, aiArrange(g, pid, mem))
              : g,
          ),
        pause(state, AI_DELAY),
      );
      return () => clearTimeout(t);
    }

    if (state.phase !== 'exchange') return;

    // 1) 双方已选定的会话 → 亮牌片刻后执行互换（对真人会话同样由驱动方计时）
    const ready = state.sessions.find((x) => x.fromPick !== null && x.toPick !== null);
    if (ready) {
      const from = ready.from;
      const t = setTimeout(
        () =>
          apply((g) => {
            mem.recordSwap(g, from);
            return doPickCommit(g, from);
          }),
        pause(state, REVEAL_DELAY, 0),
      );
      return () => clearTimeout(t);
    }

    // 2) 等待 AI 响应的请求
    const toRespond = state.sessions.find(
      (x) => x.stage === 'pending' && !state.players[x.to].isHuman,
    );
    if (toRespond) {
      const pid = toRespond.to;
      const t = setTimeout(
        () => apply((g) => doRespond(g, pid, aiRespond(g, pid, mem))),
        pause(state, AI_DELAY),
      );
      return () => clearTimeout(t);
    }

    // 3) 等待 AI 暗选的会话
    const toPick = state.sessions.find(
      (x) =>
        x.stage === 'picking' &&
        ((x.fromPick === null && !state.players[x.from].isHuman) ||
          (x.toPick === null && !state.players[x.to].isHuman)),
    );
    if (toPick) {
      const pid =
        toPick.fromPick === null && !state.players[toPick.from].isHuman
          ? toPick.from
          : toPick.to;
      const t = setTimeout(
        () =>
          apply((g) =>
            isBusy(g, pid) ? doPick(g, pid, aiPickFromOpponent(g, pid, mem)) : g,
          ),
        pause(state, PICK_DELAY),
      );
      return () => clearTimeout(t);
    }

    // 4) 空闲 AI 出招
    const idleAis = state.players.filter(
      (p) => !p.isHuman && !p.passed && !isBusy(state, p.id),
    );
    if (idleAis.length === 0) return;
    const ids = idleAis.map((p) => p.id);
    const first = Math.floor(Math.random() * ids.length);
    // 新一局等牌发完再动
    const opening = state.log[state.log.length - 1]?.kind === 'round';
    const wait = opening ? dealTime(state.players.length) : 0;
    const t = setTimeout(() => {
      apply((g) => {
        if (g.phase !== 'exchange') return g;
        // 从随机一位开始：他想换的人正忙（wait）就轮到下一位，不让全桌卡在一个人身上
        for (let k = 0; k < ids.length; k++) {
          const pid = ids[(first + k) % ids.length];
          if (g.players[pid].isHuman || g.players[pid].passed || isBusy(g, pid)) continue;
          const a = aiChooseAction(g, pid, mem);
          if (a.type === 'deckSwap') return doDeckSwap(g, pid, a.cardId);
          if (a.type === 'request') return doRequest(g, pid, a.to);
          if (a.type === 'pass') return doPass(g, pid);
        }
        return g; // 都在等：下次状态变化再说
      });
    }, wait + pause(state, AI_DELAY));
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
}
