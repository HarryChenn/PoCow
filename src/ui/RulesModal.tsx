import { ReactNode, useState } from 'react';
import { Card, rankLabel, totalPoints } from '../engine/cards';
import { bonusOf3, evaluateChosen, evaluateHand, handBonus, isNiuBottom } from '../engine/scoring';
import { Rich, useI18n } from '../i18n';
import { Key } from '../i18n/dict';
import { detailText, labelText, niuText } from '../i18n/format';
import { CardView } from './CardView';
import { CloseIcon, SwapIcon } from './icons';
import {
  cards,
  practiceHand,
  RankId,
  RANKING,
  rankId,
  shownPower,
  sumText,
  toggleBottom,
} from './ruleExamples';

const TABS = ['win', 'hands', 'swap'] as const;
export type RulesTab = (typeof TABS)[number];

interface Props {
  onClose: () => void;
  initialTab?: RulesTab;
  /** 牌局中打开时传入手牌：在牌型表里标出自己在哪一行 */
  hand?: Card[];
}

function Row({ list, className = '' }: { list: Card[]; className?: string }) {
  return (
    <span className={`mini ${className}`}>
      {list.map((c) => (
        <CardView key={c.id} card={c} />
      ))}
    </span>
  );
}

/* ---------- 怎么赢 ---------- */

/** 一手可以自己分的牌，操作和牌局里选底牌一样 */
function Practice() {
  const { t } = useI18n();
  // 开场就是分好的样子，先看懂再动手
  const [hand, setHand] = useState(() => cards('H2 H3 H5 S9 D9'));
  const [picked, setPicked] = useState(['H2', 'H3', 'H5']);

  const bottom = hand.filter((c) => picked.includes(c.id));
  const kicker = hand.filter((c) => !picked.includes(c.id));
  const full = bottom.length === 3;
  const niu = isNiuBottom(bottom);
  const ev = evaluateChosen(hand, picked);

  const pair = kicker.length === 2 && kicker[0].rank === kicker[1].rank;
  const unit = totalPoints(kicker) % 10;

  return (
    <div className="practice">
      <div className="hand-cards">
        {hand.map((c) => (
          <CardView
            key={c.id}
            card={c}
            selectable
            picked={picked.includes(c.id)}
            onClick={() => setPicked((p) => toggleBottom(p, c.id))}
          />
        ))}
      </div>
      <div className="practice-math" aria-live="polite">
        <div className={full && niu ? 'good' : ''}>
          <span>{t('rules.bottom')}</span>
          <b>{bottom.length > 0 ? sumText(bottom) : '—'}</b>
          <span>{full ? niuText(t, bottom) : t('rules.try.pick', { n: 3 - bottom.length })}</span>
        </div>
        <div>
          <span>{t('rules.kicker')}</span>
          {/* 对子不看点数和 */}
          <b>{!full ? '—' : pair ? kicker.map((c) => rankLabel(c.rank)).join(' ') : sumText(kicker)}</b>
          <span>
            {full &&
              (!niu
                ? t('rules.try.noPower')
                : t(pair ? 'rules.try.pair' : 'rules.try.unit', { unit, n: shownPower(ev) }))}
          </span>
        </div>
      </div>
      <p className="practice-total">
        {full && (niu ? <b>{detailText(t, ev.detail)}</b> : t('rules.try.retry'))}
        {full && niu && evaluateHand(hand).payout > ev.payout && ` ${t('rules.try.better')}`}
      </p>
      <button
        className="btn btn-small"
        onClick={() => {
          setHand(practiceHand());
          setPicked([]);
        }}
      >
        {t('rules.try.again')}
      </button>
    </div>
  );
}

function WinTab() {
  const { t } = useI18n();
  return (
    <>
      <ol className="steps">
        {(['deal', 'swap', 'split', 'show'] as const).map((k) => (
          <li key={k}>{t(`rules.step.${k}`)}</li>
        ))}
      </ol>

      <h3>{t('rules.h.split')}</h3>
      <p>
        <Rich k="rules.split" />
      </p>
      <Practice />

      <h3>{t('rules.h.points')}</h3>
      <dl className="points">
        <div>
          <dt>
            <Row list={cards('SA')} />
          </dt>
          <dd>{t('rules.points.ace')}</dd>
        </div>
        <div>
          <dt>
            <Row list={cards('H2 S5 D9')} />
          </dt>
          <dd>{t('rules.points.number')}</dd>
        </div>
        <div>
          <dt>
            <Row list={cards('C10 HJ SQ DK JK')} />
          </dt>
          <dd>{t('rules.points.ten')}</dd>
        </div>
      </dl>

      <h3>{t('rules.h.win')}</h3>
      <p>
        <Rich k="rules.win" />
      </p>
    </>
  );
}

/* ---------- 牌型大小 ---------- */

const WHOLE_HAND = RANKING.filter((r) => evaluateHand(r.hand).kind === 'special');
const THREE_TWO = RANKING.filter((r) => !WHOLE_HAND.includes(r));

function Ladder({ rows, mine }: { rows: typeof RANKING; mine: RankId | null }) {
  const { t } = useI18n();
  return (
    <ul className="ladder">
      {rows.map(({ id, hand }) => {
        const ev = evaluateHand(hand);
        return (
          <li key={id} className={id === mine ? 'mine' : ''}>
            <span className="ladder-name">
              <b>{id === 'low' ? t('eval.kicker', { n: '1–6' }) : labelText(t, ev.label)}</b>
              <small>{t(`rules.why.${id}`)}</small>
              {id === mine && <span className="tag">{t('rules.mine')}</span>}
            </span>
            {ev.split ? (
              <span className="ladder-split">
                <Row list={ev.split.bottom} className="faded" />
                <Row list={ev.split.kicker} />
              </span>
            ) : (
              <Row list={hand} className={ev.kind === 'none' ? 'faded' : ''} />
            )}
            <span className="num">{shownPower(ev)}</span>
          </li>
        );
      })}
    </ul>
  );
}

const BONUSES: { key: Key; hand: Card[] }[] = [
  { key: 'rules.bonus.flush', hand: cards('H2 H3 H5') },
  { key: 'rules.bonus.straight', hand: cards('SJ HQ DK') },
  { key: 'rules.bonus.trips', hand: cards('S6 H6 D6') },
  { key: 'rules.bonus.jokers', hand: cards('JK JK') },
];

const DETAILS: Key[] = [
  'rules.more.tie',
  'rules.more.none',
  'rules.more.whole',
  'rules.more.wholeMult',
  'rules.more.joker',
];

function HandsTab({ hand }: { hand?: Card[] }) {
  const { t } = useI18n();
  const mine = hand ? rankId(evaluateHand(hand)) : null;
  return (
    <>
      <p>
        <Rich k="rules.ladder" />
      </p>
      <h3>{t('rules.h.whole')}</h3>
      <Ladder rows={WHOLE_HAND} mine={mine} />
      <h3>{t('rules.h.threeTwo')}</h3>
      <Ladder rows={THREE_TWO} mine={mine} />

      <h3>{t('rules.h.bonus')}</h3>
      <p>{t('rules.bonus')}</p>
      <ul className="bonuses">
        {BONUSES.map((b) => (
          <li key={b.key}>
            <Row list={b.hand} />
            <span className="num">
              <i>×</i>
              {(b.hand.length === 3 ? bonusOf3(b.hand) : handBonus(b.hand)).mult}
            </span>
            <span>
              <Rich k={b.key} />
            </span>
          </li>
        ))}
      </ul>

      <details>
        <summary>{t('rules.h.more')}</summary>
        <ul>
          {DETAILS.map((k) => (
            <li key={k}>
              <Rich k={k} />
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

/* ---------- 怎么换牌 ---------- */

function Way({ title, art, points }: { title: Key; art: ReactNode; points: Key[] }) {
  const { t } = useI18n();
  return (
    <section className="way">
      <h3>{t(title)}</h3>
      <div className="way-art" aria-hidden="true">
        {art}
      </div>
      <ul>
        {points.map((k) => (
          <li key={k}>
            <Rich k={k} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 一排牌背，其中一张被选中 */
function Backs({ on }: { on: number }) {
  return (
    <span className="mini backs">
      {[0, 1, 2, 3, 4].map((i) => (
        <CardView key={i} hidden picked={i === on} />
      ))}
    </span>
  );
}

function SwapTab() {
  const { t } = useI18n();
  const [drop] = cards('C4');
  return (
    <>
      <p>
        <Rich k="rules.swap" />
      </p>
      <div className="ways">
        <Way
          title="rules.h.deck"
          art={
            <>
              <figure>
                <span className="mini faded">
                  <CardView card={drop} />
                </span>
                <figcaption>{t('rules.deck.out')}</figcaption>
              </figure>
              <SwapIcon />
              <figure>
                <span className="deck-stack">
                  <CardView hidden />
                  <CardView hidden />
                  <CardView hidden />
                </span>
                <figcaption>{t('rules.deck.in')}</figcaption>
              </figure>
            </>
          }
          points={['rules.deck.1', 'rules.deck.2']}
        />
        <Way
          title="rules.h.player"
          art={
            <>
              <figure>
                <Backs on={3} />
                <figcaption>{t('rules.player.you')}</figcaption>
              </figure>
              <SwapIcon />
              <figure>
                <Backs on={1} />
                <figcaption>{t('rules.player.them')}</figcaption>
              </figure>
            </>
          }
          points={['rules.player.1', 'rules.player.2', 'rules.player.3', 'rules.player.4']}
        />
      </div>
      <p>{t('rules.swapEnd')}</p>
    </>
  );
}

export function RulesModal({ onClose, initialTab = 'win', hand }: Props) {
  const { t } = useI18n();
  const [tab, setTab] = useState<RulesTab>(initialTab);

  return (
    <div
      className="overlay"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div
        className="dialog rules"
        role="dialog"
        aria-modal="true"
        aria-label={t('rules.title')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rules-head">
          <div className="segments segments-text" role="group" aria-label={t('rules.title')}>
            {TABS.map((k) => (
              <button
                key={k}
                className={tab === k ? 'on' : ''}
                aria-pressed={tab === k}
                autoFocus={k === initialTab}
                onClick={() => setTab(k)}
              >
                {t(`rules.tab.${k}`)}
              </button>
            ))}
          </div>
          <button className="btn btn-round" aria-label={t('rules.close')} onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        {/* 换页时从头看起 */}
        <div className="rules-body" key={tab}>
          {tab === 'win' && <WinTab />}
          {tab === 'hands' && <HandsTab hand={hand} />}
          {tab === 'swap' && <SwapTab />}
        </div>
      </div>
    </div>
  );
}
