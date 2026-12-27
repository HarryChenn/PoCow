import { KeyboardEvent } from 'react';
import { Card, isJoker, rankLabel, Suit, SUIT_SYMBOL } from '../engine/cards';
import { CardArt, SUIT_PATH } from './CardFace';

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

function SuitIcon({ suit, className }: { suit: Suit; className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d={SUIT_PATH[suit]} fill="currentColor" />
    </svg>
  );
}

/** 牌角：点数在上、花色在下，和真牌一样对角各印一个 */
function Index({ card, flip }: { card: Card; flip?: boolean }) {
  return (
    <span className={flip ? 'card-index card-index-low' : 'card-index'} aria-hidden={flip}>
      <span className="card-rank">{rankLabel(card.rank)}</span>
      {card.suit && <SuitIcon suit={card.suit} className="card-suit" />}
    </span>
  );
}

/** 牌面尺寸由所在容器的 --cw（牌宽）决定，见 styles.css。小牌只留牌角，中间的图案换成一枚大花色 */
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
      <Index card={card} />
      <Index card={card} flip />
      <CardArt rank={card.rank} suit={card.suit} />
      {card.suit && <SuitIcon suit={card.suit} className="card-pip" />}
    </div>
  );
}
