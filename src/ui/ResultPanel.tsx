import { X } from 'lucide-react';
import { tieBreaks } from '../engine/compare';
import { GameStateLike } from '../engine/game';
import { useI18n } from '../i18n';
import { detailText, labelText, signed, fmtNum, tieText } from '../i18n/format';
import { IconBtn } from './bits';
import { CardView } from './CardView';
import { useEscape } from './useEscape';

interface Props {
  state: GameStateLike;
  myId: number;
  onClose: () => void;
}

/** 摊牌后的明细：每家怎么拆、牌力和倍率怎么算、打平了凭什么赢、累计多少分 */
export function ResultPanel({ state, myId, onClose }: Props) {
  const { t } = useI18n();
  useEscape(onClose);
  const { evals, winners, deltas } = state.result!;
  const ties = tieBreaks(
    state.players.map((p) => ({ id: p.id, eval: evals[p.id], cards: p.hand })),
    winners,
  );

  return (
    <aside className="panel" aria-labelledby="result-title">
      <div className="head">
        <h2 id="result-title">{t('showdown.details')}</h2>
        <IconBtn label={t('rules.close')} onClick={onClose}>
          <X />
        </IconBtn>
      </div>
      <ul className="hands">
        {state.players.map((p) => {
          const ev = evals[p.id];
          const tie = ties.get(p.id);
          // 无需拆分的特殊牌型整手一组
          const groups = ev.split ? [ev.split.bottom, ev.split.kicker] : [p.hand];
          return (
            <li key={p.id} className={winners.includes(p.id) ? 'won' : ''}>
              <div className="hands-name">
                <strong>{p.name}</strong>
                {p.id === myId && <span className="tag">{t('showdown.you')}</span>}
              </div>
              <div className="hands-cards">
                {groups.map((cards, g) => (
                  <div key={g} className="mini">
                    {cards.map((c) => (
                      <CardView key={c.id} card={c} />
                    ))}
                  </div>
                ))}
              </div>
              <div className="hands-eval">
                <strong>{labelText(t, ev.label)}</strong>
                <span>{detailText(t, ev.detail)}</span>
                {tie && (
                  <p>
                    {t(tie.depth < 0 ? 'tie.same' : 'tie.vs')}
                    {tie.depth >= 0 && <strong>{tieText(t, tie)}</strong>}
                  </p>
                )}
              </div>
              <div className="hands-delta">
                <strong>{signed(deltas[p.id])}</strong>
                <span>{t('showdown.total', { n: fmtNum(p.score) })}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
