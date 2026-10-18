import { CSSProperties, useEffect, useRef, useState } from 'react';
import {
  availableTargets,
  canDeckSwap,
  deckSize,
  GameStateLike,
  isBusy,
  sessionOf,
} from '../engine/game';
import { Card, rankLabel, SUIT_SYMBOL, totalPoints } from '../engine/cards';
import { evaluateChosen, evaluateHand, isNiuBottom } from '../engine/scoring';
import { PlayerAction } from '../net/protocol';
import { CardView } from './CardView';
import { ShowdownPanel } from './ShowdownPanel';
import { RulesModal } from './RulesModal';
import { burst, burstGold, burstGreen, shake } from './effects';
import { LangSwitch, useI18n } from '../i18n';
import { detailText, labelText, logText } from '../i18n/format';

const FLIGHT_MS = 900;
const CARD_W = 44;
const CARD_H = 62;
/** 新到手的牌高亮时长 */
const FRESH_MS = 2200;

interface Flight {
  key: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface FloatItem {
  key: string;
  x: number;
  y: number;
  text: string;
  stamp?: boolean;
}

interface Point {
  left: number;
  top: number;
}

interface Props {
  state: GameStateLike;
  myId: number;
  /** 本人所有交互统一出口（单机直接应用引擎，联机发给房主） */
  onAction: (a: PlayerAction) => void;
  /** 是否能开下一局（客户端为 false，显示等待房主） */
  canNextRound: boolean;
  exitLabel: string;
  onExit: () => void;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function cardRect(cardId: string): DOMRect | null {
  return document.querySelector(`[data-card-id="${cardId}"]`)?.getBoundingClientRect() ?? null;
}

function deckPoint(): Point | null {
  const r = document.querySelector('[data-deck]')?.getBoundingClientRect();
  return r ? { left: r.left + r.width / 2 - CARD_W / 2, top: r.top + r.height / 2 - CARD_H / 2 } : null;
}

function seatPoint(seat: number): Point | null {
  const r = document.querySelector(`[data-seat-id="${seat}"]`)?.getBoundingClientRect();
  return r ? { left: r.left + r.width / 2 - CARD_W / 2, top: r.top + r.height / 2 - CARD_H / 2 } : null;
}

export function GameTable({ state, myId, onAction, canNextRound, exitLabel, onExit }: Props) {
  const { t } = useI18n();
  const [mode, setMode] = useState<'idle' | 'discard'>('idle');
  const [flights, setFlights] = useState<Flight[]>([]);
  const [floats, setFloats] = useState<FloatItem[]>([]);
  const [banner, setBanner] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);
  /** 本人动作的飞牌动画进行中：暂锁交互，动画结束后才提交动作 */
  const [busy, setBusy] = useState(false);
  /** 拆分阶段：当前点选为底牌的 3 张 */
  const [bottomSel, setBottomSel] = useState<string[]>([]);
  /** 刚换到手的牌（落地后高亮几秒，看清换来的是什么） */
  const [freshIds, setFreshIds] = useState<string[]>([]);

  const me = state.players[myId];
  const opponents = [...state.players.slice(myId + 1), ...state.players.slice(0, myId)];
  const mySession = sessionOf(state, myId);
  const myPickDone = mySession
    ? (myId === mySession.from ? mySession.fromPick : mySession.toPick) !== null
    : false;
  const myPartnerId = mySession ? (myId === mySession.from ? mySession.to : mySession.from) : null;
  /** 离桌期间 AI 代打：本人的操作一律收起，只留「回到座位」 */
  const away = me.away;
  const iAmPicking =
    !!mySession && mySession.stage === 'picking' && !myPickDone && !busy && !away;
  const pendingToMe =
    !!mySession && mySession.stage === 'pending' && mySession.to === myId && !away;
  const iRequested = !!mySession && mySession.stage === 'pending' && mySession.from === myId;
  /** 空闲：可自由行动（发起交换 / 换牌堆 / 结束） */
  const iAmFree =
    state.phase === 'exchange' && !me.passed && !mySession && !busy && !away;
  const myEval = evaluateHand(me.hand);
  const targets = availableTargets(state, myId);
  const arranging = state.phase === 'arrange' && !me.arrangedDone && !away;

  const addFloat = (seatId: number, text: string, stamp = false) => {
    const el = document.querySelector(`[data-seat-id="${seatId}"]`);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const key = `float-${Date.now()}-${Math.random()}`;
    setFloats((f) => [...f, { key, x: r.left + r.width / 2, y: r.top + 6, text, stamp }]);
    setTimeout(() => setFloats((f) => f.filter((i) => i.key !== key)), 1200);
  };

  const seatCenter = (seat: number): Point | null => {
    const r = document.querySelector(`[data-seat-id="${seat}"]`)?.getBoundingClientRect();
    return r ? { left: r.left + r.width / 2, top: r.top + r.height / 2 } : null;
  };

  const flyCards = (a: Point, b: Point, after?: () => void) => {
    const key = `fly-${Date.now()}-${Math.random()}`;
    setFlights((f) => [
      ...f,
      { key: `${key}-a`, x0: a.left, y0: a.top, x1: b.left, y1: b.top },
      { key: `${key}-b`, x0: b.left, y0: b.top, x1: a.left, y1: a.top },
    ]);
    setTimeout(() => {
      setFlights((f) => f.filter((x) => !x.key.startsWith(key)));
      after?.();
    }, FLIGHT_MS);
  };

  /** 本人动作：先飞牌再提交 */
  const flyThenAct = (a: Point, b: Point, action: PlayerAction) => {
    setBusy(true);
    setMode('idle');
    flyCards(a, b, () => {
      setBusy(false);
      onAction(action);
    });
  };

  // 阶段横幅
  useEffect(() => {
    if (state.phase === 'showdown') return;
    setBanner(t(state.phase === 'arrange' ? 'table.banner.arrange' : 'table.banner.exchange'));
    const timer = setTimeout(() => setBanner(null), 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.round, state.phase]);

  // 换局/换阶段时清空拆分选择
  useEffect(() => {
    setBottomSel([]);
  }, [state.round, state.phase]);

  const toggleBottom = (cardId: string) => {
    setBottomSel((sel) =>
      sel.includes(cardId) ? sel.filter((id) => id !== cardId) : sel.length < 3 ? [...sel, cardId] : sel,
    );
  };

  /** 拆分预览用的迷你牌面标签 */
  const miniCard = (c: Card) => (
    <span
      key={c.id}
      className={`mini-card ${c.suit === 'H' || c.suit === 'D' ? 'mini-red' : c.suit === null ? 'mini-joker' : ''}`}
    >
      {c.suit === null ? '🃏' : `${rankLabel(c.rank)}${SUIT_SYMBOL[c.suit]}`}
    </span>
  );

  // 由结构化日志驱动的飘字与装饰性飞牌（本人的飞牌在交互时已播，跳过）
  const lastLogId = useRef(-1);
  useEffect(() => {
    const fresh = state.log.filter((e) => e.id > lastLogId.current);
    if (state.log.length > 0) {
      lastLogId.current = Math.max(lastLogId.current, state.log[state.log.length - 1].id);
    }
    for (const e of fresh) {
      if (e.seat === undefined) continue;
      switch (e.kind) {
        case 'deckSwap': {
          addFloat(e.seat, t('float.deckSwap'));
          if (e.seat !== myId) {
            const a = seatPoint(e.seat);
            const b = deckPoint();
            if (a && b) flyCards(a, b);
          }
          setTimeout(() => {
            const d = deckPoint();
            if (d) burst(d.left + CARD_W / 2, d.top + CARD_H / 2, { count: 10, spread: 60 });
          }, FLIGHT_MS - 100);
          break;
        }
        case 'request':
          addFloat(e.seat, t('float.request'));
          break;
        case 'accept': {
          addFloat(e.seat, t('float.accept'));
          const p = seatCenter(e.seat);
          if (p) burstGreen(p.left, p.top);
          break;
        }
        case 'refuse': {
          addFloat(e.seat, t('float.refuse'), true);
          shake();
          break;
        }
        case 'swap': {
          const a = seatCenter(e.seat);
          const b = e.seat2 !== undefined ? seatCenter(e.seat2) : null;
          if (a) burstGold(a.left, a.top, 12);
          if (b) burstGold(b.left, b.top, 12);
          break;
        }
        case 'pass':
          addFloat(e.seat, t('float.pass'));
          break;
        case 'arranged':
          addFloat(e.seat, t('float.arranged'));
          break;
        case 'away':
          addFloat(e.seat, t('float.away'));
          break;
        case 'back':
          addFloat(e.seat, t('float.back'));
          break;
        case 'takeover': {
          addFloat(e.seat, t('float.takeover'));
          const p = seatCenter(e.seat);
          if (p) burst(p.left, p.top, { symbols: ['⚡', '✦'], colors: ['#9aa7b3', '#d5dde3'], count: 10 });
          break;
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.log]);

  // 会话双方都选定 → 亮牌窗口：两张被选中的牌互飞（实际互换由驱动方计时提交）
  const animatedReveals = useRef(new Set<string>());
  useEffect(() => {
    for (const ses of state.sessions) {
      if (ses.fromPick === null || ses.toPick === null) continue;
      const key = `${state.round}-${ses.from}-${ses.to}-${ses.fromPick}-${ses.toPick}`;
      if (animatedReveals.current.has(key)) continue;
      animatedReveals.current.add(key);
      setTimeout(() => {
        const a = cardRect(ses.fromPick!);
        const b = cardRect(ses.toPick!);
        if (a && b) flyCards(a, b);
      }, 250);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.sessions]);

  // 手牌出现新牌（换牌堆/互换到手）→ 高亮提示
  const prevHandIds = useRef<{ round: number; ids: string[] }>({ round: 0, ids: [] });
  useEffect(() => {
    const ids = me.hand.map((c) => c.id);
    const prev = prevHandIds.current;
    prevHandIds.current = { round: state.round, ids };
    if (prev.round !== state.round || state.phase !== 'exchange') return;
    const fresh = ids.filter((id) => !prev.ids.includes(id));
    if (fresh.length === 0) return;
    setFreshIds((f) => [...f, ...fresh]);
    setTimeout(() => setFreshIds((f) => f.filter((id) => !fresh.includes(id))), FRESH_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.hand.map((c) => c.id).join(',')]);

  const discardCard = (cardId: string) => {
    if (busy) return;
    const a = cardRect(cardId);
    const b = deckPoint();
    if (a && b) flyThenAct(a, b, { k: 'deckSwap', cardId });
    else {
      setMode('idle');
      onAction({ k: 'deckSwap', cardId });
    }
  };

  const pickCard = (index: number) => {
    if (busy || !iAmPicking) return;
    onAction({ k: 'pick', index });
  };

  const isPicked = (cardId: string) =>
    state.sessions.some((x) => x.fromPick === cardId || x.toPick === cardId);

  /** 座位是否在等待其决定（跳动省略号） */
  const isDeciding = (pid: number): boolean => {
    if (state.phase === 'arrange') return !state.players[pid].arrangedDone;
    if (state.phase !== 'exchange') return false;
    const ses = sessionOf(state, pid);
    if (!ses) return false;
    if (ses.stage === 'pending') return ses.to === pid;
    return (pid === ses.from ? ses.fromPick : ses.toPick) === null;
  };

  const partnerName = (pid: number): string | null => {
    const ses = sessionOf(state, pid);
    if (!ses) return null;
    const partner = pid === ses.from ? ses.to : ses.from;
    return partner === myId ? t('table.you') : state.players[partner].name;
  };

  const phaseText = () => {
    const total = state.players.length;
    if (state.phase === 'showdown') return t('table.phase.showdown');
    if (state.phase === 'arrange') {
      const done = state.players.filter((p) => p.arrangedDone).length;
      return t('table.phase.arrange', { done, total });
    }
    const done = state.players.filter((p) => p.passed).length;
    return t('table.phase.exchange', { done, total });
  };

  return (
    <div className="table-screen">
      <header className="table-header">
        <span className="brand">
          PoCow{t('table.brandSub') && <em> {t('table.brandSub')}</em>}
        </span>
        <span className="round-tag">{t('table.round', { n: state.round })}</span>
        <span className="phase-tag">{phaseText()}</span>
        <button className="btn header-rules" onClick={() => setShowRules(true)}>
          {t('table.rules')}
        </button>
        {!away && (
          <button className="btn header-away" onClick={() => onAction({ k: 'away' })}>
            {t('table.stepAway')}
          </button>
        )}
        <LangSwitch className="header-lang" />
      </header>

      <div className="opponents-row">
        {opponents.map((p) => {
          const swappable = iAmFree && mode === 'idle' && targets.includes(p.id);
          const pickHere = iAmPicking && myPartnerId === p.id;
          const busySeat = state.phase === 'exchange' && isBusy(state, p.id);
          const rippling = state.sessions.some((x) => x.stage === 'pending' && x.to === p.id);
          return (
            <div
              key={p.id}
              data-seat-id={p.id}
              className={`seat ${busySeat ? 'seat-busy' : ''} ${pickHere ? 'seat-picking' : ''} ${rippling ? 'seat-ripple' : ''}`}
            >
              {swappable && (
                <button
                  className="seat-swap-btn"
                  onClick={() => onAction({ k: 'request', to: p.id })}
                >
                  {t('table.swapBtn')}
                  {(me.swapsWith[p.id] ?? 0) > 0 ? t('table.swapBtnLast') : ''}
                </button>
              )}
              <div className="seat-name">
                {p.away ? (
                  <span className="ai-tag away-tag">{t('table.awayTag')}</span>
                ) : (
                  !p.isHuman && <span className="ai-tag">AI</span>
                )}
                {p.name}
                {isDeciding(p.id) && (
                  <span className="think-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </div>
              <div className="seat-score">{t('table.score', { n: fmt(p.score) })}</div>
              <div className="seat-cards">
                {p.hand.map((c, i) => (
                  <CardView
                    key={c.id}
                    card={c}
                    hidden
                    small
                    dataId={c.id}
                    picked={isPicked(c.id)}
                    selectable={pickHere}
                    onClick={() => {
                      if (pickHere) pickCard(i);
                    }}
                  />
                ))}
              </div>
              <div className="seat-status">
                {busySeat && (
                  <span className="chip chip-busy">
                    {t('table.swappingWith', { name: partnerName(p.id) ?? '' })}
                  </span>
                )}
                {p.usedDeckSwap && <span className="chip">{t('table.usedDeck')}</span>}
                {(p.swapsWith[myId] ?? 0) > 0 && (
                  <span className="chip">{t('table.swappedWithYou', { n: p.swapsWith[myId] })}</span>
                )}
                {state.phase === 'arrange' ? (
                  p.arrangedDone && <span className="chip chip-done">{t('table.arrangedChip')}</span>
                ) : (
                  p.passed && <span className="chip chip-done">{t('table.passedChip')}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mid-row">
        <div
          className={`deck-pile ${mode === 'discard' ? 'deck-active' : ''} ${
            iAmFree && canDeckSwap(state, myId) ? 'deck-clickable' : ''
          }`}
          data-deck="true"
          onClick={() => {
            if (iAmFree && canDeckSwap(state, myId)) {
              setMode(mode === 'discard' ? 'idle' : 'discard');
            }
          }}
        >
          <div className="deck-stack">
            <div className="card card-sm card-back" />
            <div className="card card-sm card-back" />
            <div className="card card-sm card-back" />
          </div>
          <span className="deck-count">{t('table.deck', { n: deckSize(state) })}</span>
        </div>
        <div className="log-panel">
          {state.log.slice(-6).map((line) => (
            <div key={line.id} className="log-line">
              {logText(t, line, (seat) => state.players[seat].name)}
            </div>
          ))}
        </div>
      </div>

      <div
        className={`human-area ${iAmFree || iAmPicking || arranging ? 'area-turn' : ''}`}
        data-seat-id={myId}
      >
        <div className="human-info">
          <span className="seat-name">{t('table.mePanel', { name: me.name, score: fmt(me.score) })}</span>
          {state.phase === 'exchange' && (
            <span className="hand-hint">
              {t('table.bestSplit')} {labelText(t, myEval.label)} · {detailText(t, myEval.detail)}
            </span>
          )}
        </div>
        <div className="human-cards">
          {me.hand.map((c) => (
            <div
              key={c.id}
              className="tilt-wrap"
              onMouseMove={(e) => {
                const el = e.currentTarget;
                const r = el.getBoundingClientRect();
                const px = (e.clientX - r.left) / r.width - 0.5;
                const py = (e.clientY - r.top) / r.height - 0.5;
                el.style.transform = `perspective(600px) rotateY(${px * 18}deg) rotateX(${-py * 18}deg) translateY(-4px)`;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = '';
              }}
            >
              <CardView
                card={c}
                dataId={c.id}
                fresh={freshIds.includes(c.id)}
                picked={
                  isPicked(c.id) ||
                  (arranging && bottomSel.includes(c.id)) ||
                  (state.phase === 'arrange' && !!me.chosenBottom?.includes(c.id))
                }
                selectable={(mode === 'discard' && iAmFree) || arranging}
                onClick={() => {
                  if (arranging) toggleBottom(c.id);
                  else if (mode === 'discard' && iAmFree) discardCard(c.id);
                }}
              />
            </div>
          ))}
        </div>

        {away && (
          <div className="action-bar away-bar">
            <span className="bar-hint">{t('table.awayBanner')}</span>
            <button className="btn btn-primary" onClick={() => onAction({ k: 'back' })}>
              {t('table.comeBack')}
            </button>
          </div>
        )}

        {state.phase === 'arrange' &&
          !away &&
          (me.arrangedDone ? (
            <div className="action-bar">
              <span className="bar-hint">{t('table.arrangedWait')}</span>
            </div>
          ) : (
            <>
              <div className="arrange-preview">
                <span className="arrange-group">
                  <b>{t('table.bottom')}</b>
                  {me.hand.filter((c) => bottomSel.includes(c.id)).map(miniCard)}
                  {Array.from({ length: 3 - bottomSel.length }).map((_, i) => (
                    <span key={`slot-${i}`} className="mini-card mini-empty">
                      ？
                    </span>
                  ))}
                  {bottomSel.length > 0 &&
                    (() => {
                      const bottom = me.hand.filter((c) => bottomSel.includes(c.id));
                      const sum = totalPoints(bottom);
                      const niu = isNiuBottom(bottom);
                      return (
                        <span className={`arrange-sum ${niu ? 'sum-niu' : ''}`}>
                          {t('table.sum', { n: sum })}
                          {bottomSel.length === 3 && t(niu ? 'table.isNiu' : 'table.noNiu')}
                        </span>
                      );
                    })()}
                </span>
                <span className="arrange-group">
                  <b>{t('table.kicker')}</b>
                  {bottomSel.length === 3 ? (
                    me.hand.filter((c) => !bottomSel.includes(c.id)).map(miniCard)
                  ) : (
                    <span className="mini-card mini-empty">…</span>
                  )}
                </span>
                {bottomSel.length === 3 &&
                  (() => {
                    const ev = evaluateChosen(me.hand, bottomSel);
                    return (
                      <span className="arrange-eval">
                        {labelText(t, ev.label)} · {detailText(t, ev.detail)}
                      </span>
                    );
                  })()}
              </div>
              <div className="action-bar">
                <span className="mode-hint">{t('table.arrangeHint', { n: bottomSel.length })}</span>
                <button
                  className="btn btn-primary"
                  disabled={bottomSel.length !== 3}
                  onClick={() => onAction({ k: 'arrange', bottomIds: bottomSel })}
                >
                  {t('table.confirmArrange')}
                </button>
              </div>
            </>
          ))}

        {iAmPicking && myPartnerId !== null && (
          <div className="action-bar">
            <span className="mode-hint">
              {t('table.pickHint', { name: state.players[myPartnerId].name })}
            </span>
          </div>
        )}

        {mySession && mySession.stage === 'picking' && myPickDone && (
          <div className="action-bar">
            <span className="bar-hint">{t('table.pickedWait')}</span>
          </div>
        )}

        {iRequested && myPartnerId !== null && (
          <div className="action-bar">
            <span className="bar-hint">
              {t('table.requestWait', { name: state.players[myPartnerId].name })}
            </span>
          </div>
        )}

        {state.phase === 'exchange' && me.passed && (
          <div className="action-bar">
            <span className="bar-hint">{t('table.passedWait')}</span>
          </div>
        )}

        {iAmFree && (
          <div className="action-bar">
            {mode === 'idle' && (
              <>
                <button
                  className="btn"
                  disabled={!canDeckSwap(state, myId)}
                  onClick={() => setMode('discard')}
                >
                  {t('table.deckSwapBtn')}
                </button>
                <button className="btn btn-primary" onClick={() => onAction({ k: 'pass' })}>
                  {t('table.passBtn')}
                </button>
                {targets.length > 0 && (
                  <span className="bar-hint">{t('table.swapTargetHint')}</span>
                )}
              </>
            )}
            {mode === 'discard' && (
              <>
                <span className="mode-hint">{t('table.discardHint')}</span>
                <button className="btn" onClick={() => setMode('idle')}>
                  {t('table.cancel')}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {pendingToMe && mySession && (
        <div className="modal-overlay">
          <div className="modal">
            <p>
              {t('table.requestModal', { name: state.players[mySession.from].name })}
              <br />
              <small>{t('table.requestModalSub')}</small>
            </p>
            <div className="modal-actions">
              <button
                className="btn btn-primary"
                onClick={() => onAction({ k: 'respond', accept: true })}
              >
                {t('table.accept')}
              </button>
              <button className="btn" onClick={() => onAction({ k: 'respond', accept: false })}>
                {t('table.refuse')}
              </button>
            </div>
          </div>
        </div>
      )}

      {banner && state.phase !== 'showdown' && (
        <>
          <div className="turn-banner">{banner}</div>
          <div className="turn-flash" />
        </>
      )}

      {floats.map((f) => (
        <div
          key={f.key}
          className={f.stamp ? 'float-stamp' : 'float-text'}
          style={{ left: f.x, top: f.y }}
        >
          {f.text}
        </div>
      ))}

      {flights.map((f) => (
        <div
          key={f.key}
          className="flight-card"
          style={
            {
              '--x0': `${f.x0}px`,
              '--y0': `${f.y0}px`,
              '--x1': `${f.x1}px`,
              '--y1': `${f.y1}px`,
            } as CSSProperties
          }
        />
      ))}

      {showRules && <RulesModal onClose={() => setShowRules(false)} />}

      {state.phase === 'showdown' && state.result && (
        <ShowdownPanel
          state={state}
          myId={myId}
          canNextRound={canNextRound}
          onNextRound={() => onAction({ k: 'nextRound' })}
          exitLabel={exitLabel}
          onExit={onExit}
        />
      )}
    </div>
  );
}
