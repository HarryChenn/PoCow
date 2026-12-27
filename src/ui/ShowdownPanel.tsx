import { CSSProperties } from 'react';
import { Card } from '../engine/cards';
import { GameStateLike } from '../engine/game';
import { CardView } from './CardView';
import { useI18n } from '../i18n';
import { detailText, fmtNum, labelText, scoreText } from '../i18n/format';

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

  return (
    <div className="overlay">
      <div className="dialog showdown" role="dialog" aria-modal="true" aria-labelledby="showdown-title">
        <h2 id="showdown-title">{t('showdown.title', { n: state.round })}</h2>
        <div className="showdown-rows">
          {state.players.map((p, idx) => {
            const ev = result.evals[p.id];
            const isWinner = result.winners.includes(p.id);
            const delta = result.deltas[p.id];
            const rowDelay = BASE + idx * ROW_STEP;
            // 无需拆分的特殊牌型整手一组
            const groups = ev.split ? [ev.split.bottom, ev.split.kicker] : [p.hand];
            let cardIdx = 0;
            return (
              <div
                key={p.id}
                className={`showdown-row ${isWinner ? 'winner' : ''}`}
                style={
                  { '--row-delay': `${rowDelay}s`, '--win-delay': `${winDelay}s` } as CSSProperties
                }
              >
                <div className="showdown-name">
                  <span>{p.name}</span>
                  {p.id === myId && <span className="tag">{t('showdown.you')}</span>}
                </div>
                <div className="showdown-cards">
                  {groups.map((cards, g) => (
                    <div key={g} className="card-group">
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
                <div className="showdown-eval fade-in" style={reveal(rowDelay + 0.55)}>
                  <b>{labelText(t, ev.label)}</b>
                  <span>{detailText(t, ev.detail)}</span>
                </div>
                <div className="showdown-delta fade-in" style={reveal(winDelay + 0.15)}>
                  <b className={delta >= 0 ? 'plus' : 'minus'}>
                    {delta > 0 ? '+' : ''}
                    {fmtNum(delta)}
                  </b>
                  <span>{scoreText(t, p.score)}</span>
                </div>
              </div>
            );
          })}
        </div>
        <div className="dialog-actions fade-in" style={reveal(winDelay + 0.4)}>
          <button className="btn" onClick={onExit}>
            {exitLabel}
          </button>
          {state.players[myId].away ? (
            <button className="btn btn-primary" onClick={onBack}>
              {t('table.comeBack')}
            </button>
          ) : canNextRound ? (
            <button className="btn btn-primary" onClick={onNextRound}>
              {t('showdown.next')}
            </button>
          ) : (
            <span className="hint">{t('showdown.waitHost')}</span>
          )}
        </div>
      </div>
    </div>
  );
}
