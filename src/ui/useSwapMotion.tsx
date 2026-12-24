import { CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Card } from '../engine/cards';
import { GameStateLike } from '../engine/game';
import { CardView } from './CardView';

const FLIGHT_MS = 720;
/** 与牌堆换牌：弃牌先走，摸的牌稍后跟上 */
const DRAW_DELAY_MS = 140;
/** 新到手的牌落地后高亮时长，与 .fresh 一致 */
const FRESH_MS = 1800;
/** 被选中的牌抬起的高度（占牌高），与 .picked 一致 */
const PICK_LIFT = 0.14;
/** 别人与牌堆换了哪一张不公开，统一从中间那张起落 */
const MIDDLE = 2;

/** 牌位的视口中心与牌宽 */
interface Spot {
  x: number;
  y: number;
  w: number;
}

interface Flight {
  key: number;
  from: Spot;
  to: Spot;
  delay: number;
  /** 落点牌位：落地前那里空着；飞向牌堆的没有 */
  slot?: string;
  /** 与本人有关的牌才知道牌面：送出时翻成背面，到手时翻开 */
  front?: Card;
  turn?: 'up' | 'down';
}

/** 双方都选定时记下的起点；提交后桌面中央摊开的牌就不在了 */
interface Picks {
  /** 发起方 / 应答方手里被换走的那张的位置 */
  fromIndex: number;
  toIndex: number;
  fromSpot: Spot | null;
  toSpot: Spot | null;
}

/** 首帧绘制前就要藏起牌位、放出飞牌，否则会闪；服务端渲染时退回 useEffect 免告警 */
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export const slotKey = (seat: number, index: number) => `${seat}:${index}`;

/** 牌位的静止位置：去掉悬停、抬起等进行中的位移 */
function spotOf(slot: string, lifted = false): Spot | null {
  const el = document.querySelector(`[data-slot="${slot}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
  return {
    x: r.left + r.width / 2 - m.m41,
    y: r.top + r.height / 2 - m.m42 - (lifted ? r.height * PICK_LIFT : 0),
    w: r.width,
  };
}

/**
 * 换牌动效：状态提交之后才播，由日志驱动。
 * 牌面此时已知，不必等动画结束再提交，也不受联机延迟影响。
 * stageSeat：手牌正摊在桌面中央的对手（从那里起飞，而不是座位上的小牌）。
 */
export function useSwapMotion(state: GameStateLike, myId: number, stageSeat: number | null) {
  const [flights, setFlights] = useState<Flight[]>([]);
  const [freshIds, setFreshIds] = useState<string[]>([]);
  const seq = useRef(0);
  // 从当前日志末尾开始：中途重新入座时不补播旧事件
  const lastLogId = useRef(state.log[state.log.length - 1]?.id ?? -1);
  const hand = state.players[myId].hand;
  const last = useRef({ round: state.round, hand });
  const picks = useRef(new Map<string, Picks>());

  const markFresh = (id: string) => {
    setFreshIds((f) => [...f, id]);
    setTimeout(() => setFreshIds((f) => f.filter((x) => x !== id)), FRESH_MS);
  };

  useBeforePaint(() => {
    const before = last.current;
    last.current = { round: state.round, hand };
    const events = state.log.filter((e) => e.id > lastLogId.current);
    if (events.length > 0) lastLogId.current = events[events.length - 1].id;

    if (before.round !== state.round) {
      picks.current.clear();
      setFlights([]);
      return;
    }

    const next: Flight[] = [];
    /** 一张牌从 giver 的手里（或牌堆）到 taker 的手里（或牌堆） */
    const fly = (
      from: Spot | null,
      to: Spot | null,
      giver: [seat: number, index: number] | null,
      taker: [seat: number, index: number] | null,
      delay = 0,
    ) => {
      if (!from || !to) return;
      const f: Flight = { key: seq.current++, from, to, delay };
      if (taker) f.slot = slotKey(...taker);
      if (taker?.[0] === myId) Object.assign(f, { front: hand[taker[1]], turn: 'up' });
      if (giver?.[0] === myId) Object.assign(f, { front: before.hand[giver[1]], turn: 'down' });
      next.push(f);
    };

    for (const e of events) {
      if (e.seat === undefined) continue;
      if (e.kind === 'deckSwap') {
        const index =
          e.seat === myId ? hand.findIndex((c, i) => c.id !== before.hand[i]?.id) : MIDDLE;
        const at = spotOf(slotKey(e.seat, index));
        const deck = spotOf('deck');
        fly(at, deck, [e.seat, index], null);
        fly(deck, at, null, [e.seat, index], DRAW_DELAY_MS);
      }
      if (e.kind === 'swap' && e.seat2 !== undefined) {
        const p = picks.current.get(`${e.seat}-${e.seat2}`);
        if (!p) continue;
        picks.current.delete(`${e.seat}-${e.seat2}`);
        const a: [number, number] = [e.seat, p.fromIndex];
        const b: [number, number] = [e.seat2, p.toIndex];
        fly(p.fromSpot, spotOf(slotKey(...b)), a, b);
        fly(p.toSpot, spotOf(slotKey(...a)), b, a);
      }
    }

    for (const s of state.sessions) {
      if (s.fromPick === null || s.toPick === null) continue;
      const fromIndex = state.players[s.from].hand.findIndex((c) => c.id === s.toPick);
      const toIndex = state.players[s.to].hand.findIndex((c) => c.id === s.fromPick);
      const start = (seat: number, index: number) =>
        spotOf(seat === stageSeat ? `stage:${index}` : slotKey(seat, index), true);
      picks.current.set(`${s.from}-${s.to}`, {
        fromIndex,
        toIndex,
        fromSpot: start(s.from, fromIndex),
        toSpot: start(s.to, toIndex),
      });
    }

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!still && next.length > 0) setFlights((f) => [...f, ...next]);
    // 没有飞牌可等的新牌（减弱动效、找不到起点）：直接高亮
    hand.forEach((c, i) => {
      if (c.id === before.hand[i]?.id) return;
      if (still || !next.some((f) => f.slot === slotKey(myId, i))) markFresh(c.id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const land = (f: Flight) => {
    setFlights((all) => all.filter((x) => x.key !== f.key));
    if (f.turn === 'up' && f.front) markFresh(f.front.id);
  };

  return {
    freshIds,
    /** 该牌位的牌还在路上 */
    inAir: (seat: number, index: number) => flights.some((f) => f.slot === slotKey(seat, index)),
    /** 该座位还有牌在路上 */
    seatInAir: (seat: number) => flights.some((f) => f.slot?.startsWith(`${seat}:`)),
    flightLayer: flights.map((f) => <FlightCard key={f.key} flight={f} onLand={land} />),
  };
}

/** 沿弧线飞行的一张牌：往返两张各弯向一侧，不会撞在一起 */
function FlightCard({ flight, onLand }: { flight: Flight; onLand: (f: Flight) => void }) {
  const path = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const { from, to, delay, front, turn } = flight;
  const width = Math.max(from.w, to.w);

  useBeforePaint(() => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy) || 1;
    const bend = Math.min(80, Math.max(26, dist * 0.16)) / dist;
    // 整条路径只用一条缓动曲线，中途不减速
    const frames = Array.from({ length: 21 }, (_, i) => {
      const p = i / 20;
      const arc = 4 * p * (1 - p);
      const x = from.x + dx * p - dy * bend * arc;
      const y = from.y + dy * p + dx * bend * arc;
      const scale = ((from.w + (to.w - from.w) * p) / width) * (1 + 0.08 * arc);
      return { transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})` };
    });
    const fly = path.current!.animate(frames, {
      duration: FLIGHT_MS,
      delay,
      easing: 'cubic-bezier(0.45, 0.05, 0.2, 1)',
      fill: 'both',
    });
    fly.onfinish = () => onLand(flight);

    const flip =
      turn &&
      body.current!.animate(
        (turn === 'up' ? [0, 180] : [180, 360]).map((deg) => ({
          transform: `perspective(600px) rotateY(${deg}deg)`,
        })),
        {
          duration: FLIGHT_MS * 0.5,
          delay: delay + FLIGHT_MS * (turn === 'up' ? 0.2 : 0.05),
          easing: 'ease-in-out',
          fill: 'both',
        },
      );
    return () => {
      fly.cancel();
      if (flip) flip.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={path} className="flight" style={{ '--cw': `${width}px` } as CSSProperties}>
      <div ref={body} className="two-sided">
        <CardView hidden />
        {front && <CardView card={front} />}
      </div>
    </div>
  );
}
