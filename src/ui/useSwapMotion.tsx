import { CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Card } from '../engine/cards';
import { GameStateLike } from '../engine/game';
import { CardView } from './CardView';
import { DEAL_MS, dealAt } from './timing';

const FLIGHT_MS = 720;
/** 与牌堆换牌：弃牌先走，摸的牌稍后跟上 */
const DRAW_DELAY_MS = 140;
/** 新到手的牌落地后高亮时长，与 .fresh 一致 */
const FRESH_MS = 1800;
/** 被选中的牌抬起的高度（占牌高），与 .picked 一致 */
const PICK_LIFT = 0.18;
/** 别人与牌堆换了哪一张不公开，统一从中间那张起落 */
const MIDDLE = 2;

/** 牌位的视口中心、牌宽和倾斜角度 */
interface Spot {
  x: number;
  y: number;
  w: number;
  r: number;
}

interface Flight {
  key: number;
  from: Spot;
  to: Spot;
  delay: number;
  /** 落点牌位：落地前那里空着 */
  slot?: string;
  /** 开局发牌：贴着桌面滑过去，不走弧线；落地后留在原处，等全部发完一起换成真牌 */
  deal?: boolean;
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

/** 弃牌堆最上面那张 */
export const DISCARD = 'discard';

const stillMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 手里的牌成扇形、对手的座位沿桌边排开，牌位的倾斜要把外层的也算上 */
function tilt(el: Element | null): number {
  let deg = 0;
  for (let e = el; e && !e.classList.contains('table-screen'); e = e.parentElement) {
    deg += parseFloat(getComputedStyle(e).rotate) || 0;
  }
  return deg;
}

/** 牌位的静止位置：去掉悬停、抬起等进行中的位移（沿牌自己的方向，所以要转回来） */
function spotOf(slot: string, lifted = false): Spot | null {
  const el = document.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
  if (!el) return null;
  const box = el.getBoundingClientRect();
  const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
  const r = tilt(el);
  const up = (lifted ? el.offsetHeight * PICK_LIFT : 0) + m.m42;
  const rad = (r * Math.PI) / 180;
  return {
    x: box.left + box.width / 2 - m.m41 * Math.cos(rad) + up * Math.sin(rad),
    y: box.top + box.height / 2 - m.m41 * Math.sin(rad) - up * Math.cos(rad),
    w: el.offsetWidth,
    r,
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
  // 刚开的一局从发牌演起；中途坐回来的直接看到牌
  const opening = state.log[state.log.length - 1]?.kind === 'round';
  const last = useRef({ round: opening ? 0 : state.round, hand });
  const picks = useRef(new Map<string, Picks>());

  const markFresh = (id: string) => {
    setFreshIds((f) => [...f, id]);
    setTimeout(() => setFreshIds((f) => f.filter((x) => x !== id)), FRESH_MS);
  };

  /**
   * 从自己开始，一人一张，转五圈。
   * 中途不碰 React 也不重画桌面，全交给浏览器的合成线程，八个人四十张也不卡。
   */
  const deal = (): Flight[] => {
    const deck = spotOf('deck');
    const n = state.players.length;
    if (!deck) return [];
    return Array.from({ length: n * 5 }, (_, k): Flight | null => {
      const seat = (myId + (k % n)) % n;
      const index = Math.floor(k / n);
      const slot = slotKey(seat, index);
      const to = spotOf(slot);
      if (!to) return null;
      const f: Flight = { key: seq.current++, from: deck, to, slot, delay: dealAt(n, k), deal: true };
      return seat === myId ? { ...f, front: hand[index], turn: 'up' } : f;
    }).filter((f) => f !== null);
  };

  useBeforePaint(() => {
    const before = last.current;
    last.current = { round: state.round, hand };
    const events = state.log.filter((e) => e.id > lastLogId.current);
    if (events.length > 0) lastLogId.current = events[events.length - 1].id;

    if (before.round !== state.round) {
      picks.current.clear();
      setFlights(opening && !stillMotion() ? deal() : []);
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
      f.slot = taker ? slotKey(...taker) : DISCARD;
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
        fly(at, spotOf(DISCARD), [e.seat, index], null);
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

    const still = stillMotion();
    if (!still && next.length > 0) setFlights((f) => [...f, ...next]);
    // 没有飞牌可等的新牌（减弱动效、找不到起点）：直接高亮
    hand.forEach((c, i) => {
      if (c.id === before.hand[i]?.id) return;
      if (still || !next.some((f) => f.slot === slotKey(myId, i))) markFresh(c.id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const land = (f: Flight) => {
    setFlights((all) => all.filter((x) => (f.deal ? !x.deal : x.key !== f.key)));
    if (f.turn === 'up' && f.front && !f.deal) markFresh(f.front.id);
  };

  return {
    freshIds,
    /** 还在发牌 */
    dealing: flights.some((f) => f.deal),
    /** 正飞向弃牌堆的张数 */
    discarding: flights.filter((f) => f.slot === DISCARD).length,
    /** 该牌位的牌还在路上 */
    inAir: (seat: number, index: number) => flights.some((f) => f.slot === slotKey(seat, index)),
    /** 该座位还有牌在路上 */
    seatInAir: (seat: number) => flights.some((f) => f.slot?.startsWith(`${seat}:`)),
    flightLayer: flights.map((f) => (
      <FlightCard
        key={f.key}
        flight={f}
        // 发牌只等最后一张
        onLand={f.deal && flights.some((x) => x.deal && x.delay > f.delay) ? undefined : land}
      />
    )),
  };
}

/** 沿弧线飞行的一张牌：往返两张各弯向一侧，不会撞在一起 */
function FlightCard({ flight, onLand }: { flight: Flight; onLand?: (f: Flight) => void }) {
  const path = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const { from, to, delay, front, turn, deal } = flight;
  const ms = deal ? DEAL_MS : FLIGHT_MS;
  const width = Math.max(from.w, to.w);

  useBeforePaint(() => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy) || 1;
    const bend = deal ? 0 : Math.min(80, Math.max(26, dist * 0.16)) / dist;
    // 发出去的牌边滑边转半圈；牌背转半圈是一样的，起手时和牌堆对得上
    const spin = deal ? from.r - 180 : from.r;
    // 整条路径只用一条缓动曲线，中途不减速
    const frames = Array.from({ length: 21 }, (_, i) => {
      const p = i / 20;
      const arc = 4 * p * (1 - p);
      const x = from.x + dx * p - dy * bend * arc;
      const y = from.y + dy * p + dx * bend * arc;
      const scale = ((from.w + (to.w - from.w) * p) / width) * (1 + 0.08 * arc);
      const r = spin + (to.r - spin) * p;
      return {
        // 没轮到的先不露面，看着就还在牌堆里。用透明度，浏览器会提前把牌画好，出手时不用现画
        opacity: deal && i === 0 ? 0 : 1,
        transform: `translate(${x - width / 2}px, ${y - width * 0.7}px) rotate(${r}deg) scale(${scale})`,
      };
    });
    const fly = path.current!.animate(frames, {
      duration: ms,
      delay,
      easing: deal ? 'cubic-bezier(0.2, 0.7, 0.3, 1)' : 'cubic-bezier(0.45, 0.05, 0.2, 1)',
      fill: 'both',
    });
    fly.onfinish = () => onLand?.(flight);

    const flip =
      turn &&
      body.current!.animate(
        (turn === 'up' ? [0, 180] : [180, 360]).map((deg) => ({
          transform: `perspective(600px) rotateY(${deg}deg)`,
        })),
        {
          duration: ms * 0.5,
          delay: delay + ms * (turn === 'up' ? (deal ? 0.45 : 0.2) : 0.05),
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
      {/* 只见牌背的不用做两面 */}
      <div ref={body} className={front && 'two-sided'}>
        <CardView hidden />
        {front && <CardView card={front} />}
      </div>
    </div>
  );
}
