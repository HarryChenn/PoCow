import { CSSProperties } from 'react';
import { Play } from 'lucide-react';
import { Card } from '../engine/cards';
import { GameStateLike } from '../engine/game';
import { CardView } from './CardView';
import { useI18n } from '../i18n';
import { detailText, fmtNum, labelText } from '../i18n/format';

interface Props {
  state: GameStateLike;
  myId: number;
  canNextRound: boolean;
  onNextRound: () => void;
  /** 离桌时先回到座位，才能开下一局 */
  onBack: () => void;
  exitLabel: string;
  onExit: () => void;
}

/** 摊牌节奏（秒）：逐家亮牌，每家内部逐张翻牌，最后揭晓赢家 */
const BASE = 0.35;
const ROW_STEP = 0.55;
const CARD_STEP = 0.09;
/** 几个人的桌子，多久后揭晓赢家 */
export const winnerAt = (players: number) => BASE + players * ROW_STEP + 0.25;

function FlipCard({ card, delay }: { card: Card; delay: number }) {
  return (
    <div className="flip">
      <div className="two-sided flip-inner" style={{ animationDelay: `${delay}s` }}>
        <CardView hidden />
        <CardView card={card} />
      </div>
    </div>
  );
}

export function ShowdownPanel({
  state,
  myId,
  canNextRound,
  onNextRound,
  onBack,
  exitLabel,
  onExit,
}: Props) {
  const { t } = useI18n();
  const result = state.result!;
  const winDelay = winnerAt(state.players.length);
  const reveal = (s: number): CSSProperties => ({ animationDelay: `${s}s` });
  const { winners } = result;
  const headline =
    winners.length === 1 && winners[0] === myId
      ? t('showdown.youWin')
      : t(winners.length > 1 ? 'showdown.split' : 'showdown.wins', {
          names: winners.map((w) => state.players[w].name).join(t('join.names')),
        });

  return (
    <section className="showdown" aria-labelledby="showdown-title">
      {/* 先写「摊牌」，全部亮完才换成赢家的名字 */}
      <h1 className="title" id="showdown-title">
        <span className="until" style={reveal(winDelay)} aria-hidden="true">
          {t('table.phase.showdown')}
        </span>
        <span className="fade-in" style={reveal(winDelay)}>
          {headline}
        </span>
      </h1>
      <ul className="hands">
        {state.players.map((p, idx) => {
          const ev = result.evals[p.id];
          const isWinner = winners.includes(p.id);
          const delta = result.deltas[p.id];
          const rowDelay = BASE + idx * ROW_STEP;
          // 无需拆分的特殊牌型整手一组
          const groups = ev.split ? [ev.split.bottom, ev.split.kicker] : [p.hand];
          let cardIdx = 0;
          return (
            <li
              key={p.id}
              className={isWinner ? 'winner' : ''}
              style={
                { '--row-delay': `${rowDelay}s`, '--win-delay': `${winDelay}s` } as CSSProperties
              }
            >
              <div className="hands-name">
                <strong>{p.name}</strong>
                {p.id === myId && <span className="tag">{t('showdown.you')}</span>}
              </div>
              <div className="hands-cards">
                {groups.map((cards, g) => (
                  <div key={g}>
                    {cards.map((c) => (
                      <FlipCard
                        key={c.id}
                        card={c}
                        delay={rowDelay + 0.12 + cardIdx++ * CARD_STEP}
                      />
                    ))}
                  </div>
                ))}
              </div>
              <div className="hands-eval fade-in" style={reveal(rowDelay + 0.55)}>
                <strong>{labelText(t, ev.label)}</strong>
                <span>{detailText(t, ev.detail)}</span>
              </div>
              <div className="hands-delta fade-in" style={reveal(winDelay + 0.15)}>
                <strong>
                  {delta > 0 ? '+' : ''}
                  {fmtNum(delta)}
                </strong>
                <span>{t('showdown.total', { n: fmtNum(p.score) })}</span>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="row">
        {state.players[myId].away ? (
          <button className="pill" onClick={onBack}>
            {t('table.comeBack')}
          </button>
        ) : canNextRound ? (
          <button className="start" onClick={onNextRound}>
            <span className="go">
              <Play />
            </span>
            {t('showdown.next')}
          </button>
        ) : (
          <span className="note">{t('showdown.waitHost')}</span>
        )}
        <button className="text" onClick={onExit}>
          {exitLabel}
        </button>
      </div>
    </section>
  );
}
