import { Suit } from '../engine/cards';
import { CowHead } from './icons';

/**
 * 牌面中间的图案，画布 100 × 140，和牌的比例一致。
 * 数字牌按传统扑克排点子，J Q K 是正反两头的牛，王是戴小丑帽的牛。
 */

/** 花色用 SVG 而非字符：避免各平台字形不一、iOS 渲染成 emoji */
export const SUIT_PATH: Record<Suit, string> = {
  H: 'M12 21C5 15 2 11.5 2 7.8 2 5 4.2 3 6.8 3c2 0 3.9 1.1 5.2 3 1.3-1.9 3.2-3 5.2-3C19.8 3 22 5 22 7.8c0 3.7-3 7.2-10 13.2z',
  D: 'M12 1.5 20 12l-8 10.5L4 12z',
  S: 'M12 2C6 8 3 10.5 3 14.2c0 2.6 2 4.3 4.2 4.3 1.5 0 2.9-.7 3.8-2-.2 2-1 3.8-2.5 5.5h7c-1.5-1.7-2.3-3.5-2.5-5.5.9 1.3 2.3 2 3.8 2 2.2 0 4.2-1.7 4.2-4.3C21 10.5 18 8 12 2z',
  C: 'M12 2a4.6 4.6 0 0 0-3.9 7A4.7 4.7 0 1 0 11 16.3c-.2 2.1-1 4-2.5 5.7h7c-1.5-1.7-2.3-3.6-2.5-5.7A4.7 4.7 0 1 0 15.9 9 4.6 4.6 0 0 0 12 2z',
};

/** 三列、七行（四行排法落在 0 2 4 6 上） */
const L = 35;
const M = 50;
const R = 65;
const Y = [26, 40.7, 55.3, 70, 84.7, 99.3, 114];

type Spot = [x: number, y: number];
const both = (...rows: number[]): Spot[] => rows.flatMap((y): Spot[] => [[L, y], [R, y]]);
const [top, , , mid, , , low] = Y;

/** 2–10 的点子位置；中线以下的倒过来 */
const PIPS: Record<number, Spot[]> = {
  2: [[M, top], [M, low]],
  3: [[M, top], [M, mid], [M, low]],
  4: both(top, low),
  5: [...both(top, low), [M, mid]],
  6: both(top, mid, low),
  7: [...both(top, mid, low), [M, 48]],
  8: [...both(top, mid, low), [M, 48], [M, 92]],
  9: [...both(Y[0], Y[2], Y[4], Y[6]), [M, mid]],
  10: [...both(Y[0], Y[2], Y[4], Y[6]), [M, Y[1]], [M, Y[5]]],
};

function Pip({ suit, x, y, size }: { suit: Suit; x: number; y: number; size: number }) {
  const s = size / 24;
  return (
    <path
      d={SUIT_PATH[suit]}
      fill="currentColor"
      transform={`translate(${x} ${y}) scale(${y > 70 ? -s : s}) translate(-12 -12)`}
    />
  );
}

/** 帽子画在牛头自己的 40 格画布里，正好戴在两只角中间 */
function Hat({ rank }: { rank: number }) {
  if (rank === 13) {
    return (
      <g className="gold">
        <path d="M11.5 9.5 10-1.5l5.4 5L20-4l4.6 7.5 5.4-5-1.5 11C23 7.6 17 7.6 11.5 9.5z" />
        <circle cx="10" cy="-2" r="1.5" />
        <circle cx="20" cy="-4.6" r="1.7" />
        <circle cx="30" cy="-2" r="1.5" />
      </g>
    );
  }
  if (rank === 12) {
    return (
      <>
        <path className="gold" d="M12 9c.5-4 3.5-6.5 5.8-6.6L20-1.5l2.2 3.9C24.5 2.5 27.5 5 28 9c-5-2-11-2-16 0z" />
        <circle className="robe" cx="20" cy="4.6" r="1.6" />
        {/* 耳边一朵花 */}
        <g className="robe" transform="translate(33 12)">
          <circle cx="0" cy="-2.4" r="2" />
          <circle cx="2.3" cy="-.7" r="2" />
          <circle cx="1.4" cy="2" r="2" />
          <circle cx="-1.4" cy="2" r="2" />
          <circle cx="-2.3" cy="-.7" r="2" />
        </g>
        <circle className="gold" cx="33" cy="12" r="1.3" />
      </>
    );
  }
  return (
    <>
      <path className="robe" d="M9.5 8.5C9 2 14-1.5 21-1.5c6.5 0 10.5 3 10 7.5-.2 1.8-1.2 2.8-3 2.5-6-1.2-12-1.2-18.5 0z" />
      <path className="gold" d="M10 9.7c-.7-1.2-.6-2.4.2-3.2 6-1.5 13-1.5 19 0 .8.8.9 2 .2 3.2-6-1.7-13.4-1.7-19.4 0z" />
      <path className="gold" d="M26 2c2-4.5 5-6.5 9-7-.5 4-3 7.5-7.5 8.8z" />
    </>
  );
}

/** 半身像：上半张画一次，倒过来再画一次 */
function Bust({ rank, suit }: { rank: number; suit: Suit }) {
  return (
    <>
      <path className="robe" d="M22 70V62c5-5 11-7.5 17-8h22c6 .5 12 3 17 8v8z" />
      <path className="gold" d="M22 66.5 34 57l3.5-1.2L28 70h-6zM78 66.5 66 57l-3.5-1.2L72 70h6z" />
      <g className="court-cow" transform="translate(30 26.5) scale(1)">
        <CowHead />
        <Hat rank={rank} />
        {rank === 13 && <path className="ring" d="M17.3 31.5a2.9 2.9 0 1 0 5.4 0" />}
        {rank === 12 && <path className="lash" d="M11.8 16.8l-1.9-1M12.7 15.7l-1.2-1.7M28.2 16.8l1.9-1M27.3 15.7l1.2-1.7" />}
      </g>
      <Pip suit={suit} x={29.5} y={22} size={11} />
    </>
  );
}

export function CourtArt({ rank, suit }: { rank: number; suit: Suit }) {
  return (
    <>
      <rect className="court-frame" x="23.5" y="12.5" width="53" height="115" rx="2.5" />
      <Bust rank={rank} suit={suit} />
      <g transform="rotate(180 50 70)">
        <Bust rank={rank} suit={suit} />
      </g>
      <path className="gold" d="M22 68.3h56v3.4H22z" />
    </>
  );
}

/** 黑桃 A 按惯例印牌厂的标志：这里是牛头 */
function AceArt({ suit }: { suit: Suit }) {
  if (suit !== 'S') return <Pip suit={suit} x={50} y={70} size={42} />;
  return (
    <>
      <Pip suit="S" x={50} y={68} size={62} />
      <g className="ace-cow" transform="translate(38.5 59) scale(.575)">
        <CowHead />
      </g>
    </>
  );
}

function JokerArt() {
  return (
    <g transform="translate(18 50) scale(1.6)">
      <CowHead />
      {/* 三角小丑帽，尖上挂铃铛 */}
      <path className="robe" d="M11 9.5C10 2 5-2-1-1c4 2 5 6 5.5 9.5C6.5 7 9 7.5 11 9.5z" />
      <path className="robe" d="M29 9.5C30 2 35-2 41-1c-4 2-5 6-5.5 9.5C33.5 7 31 7.5 29 9.5z" />
      <path className="gold" d="M10.5 9.8C11 3 14.5-3.5 20-9c5.5 5.5 9 12 9.5 18.8-5.5-2.2-13.5-2.2-19 0z" />
      <circle className="gold" cx="-1.5" cy="-.5" r="2" />
      <circle className="gold" cx="41.5" cy="-.5" r="2" />
      <circle className="robe" cx="20" cy="-9.8" r="2" />
    </g>
  );
}

export function CardArt({ rank, suit }: { rank: number; suit: Suit | null }) {
  return (
    <svg className="card-art" viewBox="0 0 100 140" aria-hidden="true">
      {suit === null ? (
        <JokerArt />
      ) : rank === 1 ? (
        <AceArt suit={suit} />
      ) : rank > 10 ? (
        <CourtArt rank={rank} suit={suit} />
      ) : (
        PIPS[rank].map(([x, y]) => <Pip key={`${x},${y}`} suit={suit} x={x} y={y} size={17} />)
      )}
    </svg>
  );
}
