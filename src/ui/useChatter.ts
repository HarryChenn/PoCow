import { useEffect, useRef, useState } from 'react';
import { GameStateLike, LogKind } from '../engine/game';
import { Key } from '../i18n/dict';

/** 一句话在桌上停多久（毫秒） */
const SAY_MS = 1800;

/** 什么事配什么话；有几句就轮着说，别像复读机 */
const LINES: Partial<Record<LogKind, Key[]>> = {
  accept: ['say.yes.0', 'say.yes.1', 'say.yes.2'],
  refuse: ['say.no.0', 'say.no.1', 'say.no.2'],
  deckSwap: ['say.draw'],
  pass: ['say.done.0', 'say.done.1', 'say.done.2'],
  away: ['say.away'],
  back: ['say.back'],
};

/** 牌友刚说的话：由战报驱动，过一会儿自己收掉。自己的动作自己知道，不说 */
export function useChatter(state: GameStateLike, myId: number): Record<number, Key | undefined> {
  const [said, setSaid] = useState<Record<number, { id: number; line: Key } | undefined>>({});
  const lastId = useRef(state.log[state.log.length - 1]?.id ?? -1);

  useEffect(() => {
    for (const { id, kind, seat } of state.log) {
      if (id <= lastId.current) continue;
      lastId.current = id;
      if (kind === 'round') setSaid({});
      const lines = LINES[kind];
      if (!lines || seat === undefined || seat === myId) continue;
      setSaid((s) => ({ ...s, [seat]: { id, line: lines[id % lines.length] } }));
      setTimeout(
        () => setSaid((s) => (s[seat]?.id === id ? { ...s, [seat]: undefined } : s)),
        SAY_MS,
      );
    }
  }, [state.log, myId]);

  return Object.fromEntries(Object.entries(said).map(([seat, x]) => [seat, x?.line]));
}
