import { KeyboardEvent } from 'react';
import { Card, isJoker, rankLabel, Suit, SUIT_SYMBOL } from '../engine/cards';
import { CowHead } from './icons';

interface Props {
  card?: Card;
  hidden?: boolean;
  selectable?: boolean;
  /** 被选中（待交换 / 选作底牌） */
  picked?: boolean;
  /** 刚换到手的新牌高亮 */
  fresh?: boolean;
  /** 牌位标识，换牌动画据此定位 */
  slot?: string;
  /** 牌还在飞来的路上：位置留着，先不显示 */
  gone?: boolean;
  /** 暗牌看不到牌面，可点时要另给一个读屏名字 */
  label?: string;
  onClick?: () => void;
}

/** 花色用 SVG 而非字符：避免各平台字形不一、iOS 渲染成 emoji */
const SUIT_PATH: Record<Suit, string> = {
  H: 'M12 21C5 15 2 11.5 2 7.8 2 5 4.2 3 6.8 3c2 0 3.9 1.1 5.2 3 1.3-1.9 3.2-3 5.2-3C19.8 3 22 5 22 7.8c0 3.7-3 7.2-10 13.2z',
  D: 'M12 1.5 20 12l-8 10.5L4 12z',
  S: 'M12 2C6 8 3 10.5 3 14.2c0 2.6 2 4.3 4.2 4.3 1.5 0 2.9-.7 3.8-2-.2 2-1 3.8-2.5 5.5h7c-1.5-1.7-2.3-3.5-2.5-5.5.9 1.3 2.3 2 3.8 2 2.2 0 4.2-1.7 4.2-4.3C21 10.5 18 8 12 2z',
  C: 'M12 2a4.6 4.6 0 0 0-3.9 7A4.7 4.7 0 1 0 11 16.3c-.2 2.1-1 4-2.5 5.7h7c-1.5-1.7-2.3-3.6-2.5-5.7A4.7 4.7 0 1 0 15.9 9 4.6 4.6 0 0 0 12 2z',
};

function SuitIcon({ suit, className }: { suit: Suit; className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d={SUIT_PATH[suit]} fill="currentColor" />
    </svg>
  );
}

function CowIcon() {
  return (
    <svg className="card-pip card-cow" viewBox="0 0 40 40" aria-hidden="true">
      <CowHead />
    </svg>
  );
}

/** 牌面尺寸由所在容器的 --cw（牌宽）决定，见 styles.css。王是反过来的黑牌白牛，一眼能认出来 */
export function CardView({
  card,
  hidden,
  selectable,
  picked,
  fresh,
  slot,
  gone,
  label,
  onClick,
}: Props) {
  const cls = ['card', selectable && 'selectable', picked && 'picked', fresh && 'fresh', gone && 'gone'];
  const interactive = selectable
    ? {
        role: 'button',
        tabIndex: 0,
        'aria-pressed': !!picked,
        onClick,
        onKeyDown: (e: KeyboardEvent) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          onClick?.();
        },
      }
    : {};

  if (hidden || !card) {
    return (
      <div
        className={[...cls, 'card-back'].filter(Boolean).join(' ')}
        data-slot={slot}
        aria-label={selectable ? label : undefined}
        {...interactive}
      />
    );
  }

  const joker = isJoker(card);
  const red = card.suit === 'H' || card.suit === 'D';
  return (
    <div
      className={[...cls, joker ? 'card-joker' : red ? 'card-red' : 'card-black']
        .filter(Boolean)
        .join(' ')}
      data-slot={slot}
      role="img"
      aria-label={joker ? 'Joker' : `${rankLabel(card.rank)}${SUIT_SYMBOL[card.suit!]}`}
      {...interactive}
    >
      <span className="card-rank">{joker ? 'JOKER' : rankLabel(card.rank)}</span>
      {/* 点数下面再来一枚小花色：牌叠着时也认得出 */}
      {!joker && <SuitIcon suit={card.suit!} className="card-corner" />}
      {joker ? <CowIcon /> : <SuitIcon suit={card.suit!} className="card-pip" />}
    </div>
  );
}
