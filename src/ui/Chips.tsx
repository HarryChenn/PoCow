import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { winnerAt } from './timing';

export type ChipColor = 'red' | 'black' | 'gold' | 'blue';
const COLORS: ChipColor[] = ['red', 'black', 'gold', 'blue'];

/** 俯看的一枚筹码：边上八个白格，中间一圈压纹 */
export function Chip({ color = 'red', className = '' }: { color?: ChipColor; className?: string }) {
  return (
    <svg className={`chip chip-${color} ${className}`.trim()} viewBox="0 0 32 32" aria-hidden="true">
      <circle className="chip-body" cx="16" cy="16" r="16" />
      {/* 周长 2π × 13.4 ≈ 84.2，分成 8 份 */}
      <circle className="chip-spots" cx="16" cy="16" r="13.4" strokeDasharray="4.6 5.925" />
      <circle className="chip-ring" cx="16" cy="16" r="9.2" />
    </svg>
  );
}

/** 一摞筹码，侧看只露出下面几枚的边 */
export function ChipStack({ color, count }: { color: ChipColor; count: number }) {
  return (
    <span className="stack">
      {Array.from({ length: count }, (_, i) => (
        <Chip key={i} color={color} />
      ))}
    </span>
  );
}

/** 揭晓赢家了没有。之前分数还按这一局开始时的显示，不提前剧透 */
export function useSettled(showdown: boolean, round: number, players: number): boolean {
  const [done, setDone] = useState(0);
  useEffect(() => {
    if (!showdown) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => setDone(round), still ? 0 : winnerAt(players) * 1000);
    return () => clearTimeout(timer);
  }, [showdown, round, players]);
  return showdown && done === round;
}

interface Hop {
  key: number;
  color: ChipColor;
  from: DOMRect;
  to: DOMRect;
  delay: number;
}

/** 输家的筹码滑到赢家那边。挂上就播一次，播完自己消失 */
export function ChipFlights({ deltas }: { deltas: number[] }) {
  const [hops, setHops] = useState<Hop[]>([]);

  useLayoutEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const at = (seat: number) =>
      document.querySelector(`[data-chips="${seat}"]`)?.getBoundingClientRect();
    const winners = deltas.flatMap((d, i) => (d > 0 ? [i] : []));
    const next: Hop[] = [];
    deltas.forEach((d, seat) => {
      if (d >= 0) return;
      // 赔得多就多推几枚
      const count = Math.min(7, Math.max(2, Math.round(-d / 4) + 1));
      for (let i = 0; i < count; i++) {
        const from = at(seat);
        const to = at(winners[i % winners.length]);
        if (!from || !to) continue;
        next.push({ key: next.length, color: COLORS[(seat + i) % 4], from, to, delay: i * 65 });
      }
    });
    setHops(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      {hops.map((h) => (
        <ChipHop
          key={h.key}
          hop={h}
          onLand={() => setHops((all) => all.filter((x) => x.key !== h.key))}
        />
      ))}
    </>
  );
}

function ChipHop({ hop, onLand }: { hop: Hop; onLand: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const { from, to, delay } = hop;
    const x = (r: DOMRect) => r.left + r.width / 2;
    const y = (r: DOMRect) => r.top + r.height / 2;
    // 落点散开一点，像一把推过去的
    const off = () => (Math.random() - 0.5) * 34;
    const end = `translate(${x(to) + off()}px, ${y(to) + off()}px) rotate(${220 + off() * 4}deg)`;
    const move = ref.current!.animate(
      [
        { transform: `translate(${x(from)}px, ${y(from)}px)`, opacity: 0 },
        { opacity: 1, offset: 0.12 },
        { transform: end, opacity: 1, offset: 0.8 },
        { transform: end, opacity: 0 },
      ],
      { duration: 1000, delay, easing: 'cubic-bezier(0.3, 0.6, 0.2, 1)', fill: 'both' },
    );
    move.onfinish = onLand;
    return () => move.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={ref} className="chip-hop">
      <Chip color={hop.color} />
    </div>
  );
}
