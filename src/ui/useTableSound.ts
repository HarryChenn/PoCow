import { useEffect, useRef } from 'react';
import { GameStateLike } from '../engine/game';
import { ask, chips, flip, knock, slide } from './sound';
import { cardAt, dealStep, winnerAt } from './timing';

/** 桌上发生了什么就响什么，由战报驱动；自己的动作响一点，别人的轻一点 */
export function useTableSound(state: GameStateLike, myId: number) {
  const lastId = useRef<number | null>(null);
  const shown = useRef(0);

  useEffect(() => {
    // 中途坐回来时不补放旧声音；刚开的一局除外
    const newest = state.log[state.log.length - 1];
    lastId.current ??= newest ? newest.id - (newest.kind === 'round' ? 1 : 0) : -1;
    const n = state.players.length;
    for (const e of state.log) {
      if (e.id <= lastId.current) continue;
      lastId.current = e.id;
      const mine = e.seat === myId || e.seat2 === myId;
      const volume = mine ? 1 : 0.45;
      if (e.kind === 'round') {
        for (let i = 0; i < n * 5; i++) slide((i * dealStep(n)) / 1000, 0.7);
      } else if (e.kind === 'swap' || e.kind === 'deckSwap') {
        slide(0, volume);
        slide(0.14, volume);
        if (mine) flip(0.45);
      } else if (e.kind === 'pass') {
        knock(volume);
      } else if (e.kind === 'request' && e.seat2 === myId) {
        ask();
      }
    }

    if (state.phase === 'showdown' && state.result && shown.current !== state.round) {
      shown.current = state.round;
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      // 第一家是自己，牌本来就摊着
      if (!still) {
        for (let row = 1; row < n; row++) for (let i = 0; i < 5; i++) flip(cardAt(row, i), 0.6);
      }
      chips(still ? 0 : winnerAt(n) + 0.45, 12);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
}
