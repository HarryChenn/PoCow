import { ReactNode, useEffect, useRef, useState } from 'react';
import {
  availableTargets,
  bestBottomIds,
  canDeckSwap,
  deckSize,
  GameStateLike,
  isBusy,
  LogKind,
  sessionOf,
} from '../engine/game';
import { evaluateChosen, evaluateHand, HandEval, isNiuBottom } from '../engine/scoring';
import { PlayerAction } from '../net/protocol';
import { CardView } from './CardView';
import { ShowdownPanel } from './ShowdownPanel';
import { RulesModal } from './RulesModal';
import { ExitDialog } from './ExitDialog';
import { slotKey, useSwapMotion } from './useSwapMotion';
import { BookIcon, CupIcon, SwapIcon } from './icons';
import { Logo } from './Logo';
import { Score } from './Score';
import { LangSwitch, useI18n } from '../i18n';
import { detailText, labelText, logText, niuText } from '../i18n/format';
import { sumText, toggleBottom } from './ruleExamples';

/** 座位状态已经写明的事件，不再进战报 */
const QUIET_LOGS: LogKind[] = ['pass', 'arranged'];

/** 战报里包住名字的记号：文案拼好后再按它切开，把名字单独加粗 */
const NAME_MARK = '\u0001';

/** 座位上方短暂飘出的字，以视口坐标的中心点定位 */
interface FloatItem {
  key: string;
  text: string;
  x: number;
  y: number;
}

interface Props {
  state: GameStateLike;
  myId: number;
  /** 本人所有交互统一出口（单机直接应用引擎，联机发给房主） */
  onAction: (a: PlayerAction) => void;
  /** 是否能开下一局（客户端为 false，显示等待房主） */
  canNextRound: boolean;
  exitLabel: string;
  /** 中途离开的后果，点 logo 回首页时说明 */
  exitNote: string;
  onExit: () => void;
}

export function GameTable({
  state,
  myId,
  onAction,
  canNextRound,
  exitLabel,
  exitNote,
  onExit,
}: Props) {
  const { t } = useI18n();
  const [mode, setMode] = useState<'idle' | 'discard'>('idle');
  const [floats, setFloats] = useState<FloatItem[]>([]);
  const [showRules, setShowRules] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  /** 拆分阶段：当前点选为底牌的 3 张 */
  const [bottomSel, setBottomSel] = useState<string[]>([]);

  const me = state.players[myId];
  const opponents = [...state.players.slice(myId + 1), ...state.players.slice(0, myId)];
  const mySession = sessionOf(state, myId);
  const myPickDone = mySession
    ? (myId === mySession.from ? mySession.fromPick : mySession.toPick) !== null
    : false;
  const myPartnerId = mySession ? (myId === mySession.from ? mySession.to : mySession.from) : null;
  /** 离桌期间 AI 代打：本人的操作一律收起，只留「回到座位」 */
  const away = me.away;
  const iAmPicking = !!mySession && mySession.stage === 'picking' && !myPickDone && !away;
  const pendingToMe =
    !!mySession && mySession.stage === 'pending' && mySession.to === myId && !away;
  const iRequested = !!mySession && mySession.stage === 'pending' && mySession.from === myId;
  /** 空闲：可自由行动（发起交换 / 换牌堆 / 结束） */
  const iAmFree = state.phase === 'exchange' && !me.passed && !mySession && !away;
  const targets = availableTargets(state, myId);
  const deckOpen = iAmFree && canDeckSwap(state, myId);
  /** 正在选弃牌。期间若接受了别人的换牌，牌堆随即关闭，自动退出 */
  const discarding = mode === 'discard' && deckOpen;
  const best = evaluateHand(me.hand);
  /** 凑不成牛时怎么分都一样，不让玩家白找。（整手牌型由引擎自动提交，走不到选牌） */
  const hopeless = best.kind === 'none';
  const arranging = state.phase === 'arrange' && !me.arrangedDone && !away && !hopeless;

  /** 暗选中的对手：其手牌在桌面中央放大摊开供点选 */
  const pickFrom =
    mySession?.stage === 'picking' && !away && myPartnerId !== null
      ? state.players[myPartnerId]
      : null;
  const { freshIds, inAir, seatInAir, flightLayer } = useSwapMotion(
    state,
    myId,
    pickFrom?.id ?? null,
  );

  // 换局/换阶段时清空未完成的选择
  useEffect(() => {
    setBottomSel([]);
    setMode('idle');
  }, [state.round, state.phase]);

  // 被拒绝时在对方座位上飘字；换牌的飞牌见 useSwapMotion
  const lastLogId = useRef(state.log[state.log.length - 1]?.id ?? -1);
  useEffect(() => {
    for (const e of state.log) {
      if (e.id <= lastLogId.current) continue;
      lastLogId.current = e.id;
      if (e.kind !== 'refuse' || e.seat === undefined || e.seat === myId) continue;
      const r = document.querySelector(`[data-seat-id="${e.seat}"]`)?.getBoundingClientRect();
      if (!r) continue;
      const key = `float-${e.id}`;
      const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      setFloats((f) => [...f, { key, text: t('table.declined'), ...at }]);
      setTimeout(() => setFloats((f) => f.filter((i) => i.key !== key)), 1400);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.log]);

  const discardCard = (cardId: string) => {
    setMode('idle');
    onAction({ k: 'deckSwap', cardId });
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

  const phaseText = (): ReactNode => {
    if (state.phase === 'showdown') return t('table.phase.showdown');
    const total = state.players.length;
    const done = state.players.filter((p) =>
      state.phase === 'arrange' ? p.arrangedDone : p.passed,
    ).length;
    return (
      <>
        <span className="phase-name">{t(`table.phase.${state.phase}`)} · </span>
        {t(`table.phase.${state.phase}Count`, { done, total })}
      </>
    );
  };

  /** 桌上还有别的真人时才需要区分谁是 AI */
  const markAi = opponents.some((p) => p.isHuman || p.away);

  /** 对手座位下方只有一个状态位：换牌按钮 > 当前状态 */
  const seatStatus = (p: (typeof opponents)[number]): ReactNode => {
    const text = (s: string) => <span className="status-text">{s}</span>;
    if (state.phase === 'arrange') return p.arrangedDone && text(t('table.arrangedChip'));
    if (state.phase !== 'exchange') return null;
    const partner = partnerName(p.id);
    if (partner) return text(t('table.swappingWith', { name: partner }));
    if (iAmFree && !discarding && targets.includes(p.id)) {
      return (
        <button
          className="btn btn-small seat-swap"
          onClick={() => onAction({ k: 'request', to: p.id })}
        >
          <SwapIcon />
          {t((me.swapsWith[p.id] ?? 0) > 0 ? 'table.swapAgain' : 'table.swapBtn')}
        </button>
      );
    }
    if (p.passed) return text(t('table.passedChip'));
    if (me.refusedMe.includes(p.id)) return text(t('table.declined'));
    const swapped = me.swapsWith[p.id] ?? 0;
    return swapped > 0 && text(t('table.swappedWithYou', { n: swapped }));
  };

  const bottom = me.hand.filter((c) => bottomSel.includes(c.id));

  /** 手牌上方的读数：换牌时为最佳拆法，拆分时为当前所选 */
  const readout = (): ReactNode => {
    const describe = (ev: HandEval) => (
      <>
        <b>{labelText(t, ev.label)}</b> {detailText(t, ev.detail)}
      </>
    );
    if (state.phase === 'exchange') {
      return (
        <>
          {t('table.bestSplit')} {describe(best)}
        </>
      );
    }
    if (hopeless) return describe(best);
    const chosen = me.arrangedDone ? me.chosenBottom : bottomSel;
    if (me.arrangedDone || chosen?.length === 3) {
      return describe(evaluateChosen(me.hand, chosen));
    }
    return bottom.length > 0 && <b>{sumText(bottom)}</b>;
  };
  const readoutGood = state.phase === 'arrange' && isNiuBottom(bottom);

  /** 手牌下方：一句提示 + 对应按钮，任一时刻只有一组 */
  const dock = (): { prompt?: ReactNode; waiting?: boolean; actions?: ReactNode } => {
    if (away) {
      return {
        prompt: t('table.awayBanner'),
        actions: (
          <button className="btn btn-primary" onClick={() => onAction({ k: 'back' })}>
            {t('table.comeBack')}
          </button>
        ),
      };
    }
    if (pendingToMe && mySession) {
      return {
        prompt: (
          <>
            <b>{t('table.requestAsk', { name: state.players[mySession.from].name })}</b>{' '}
            {t('table.requestAskSub')}
          </>
        ),
        actions: (
          <>
            <button
              className="btn btn-primary"
              onClick={() => onAction({ k: 'respond', accept: true })}
            >
              {t('table.accept')}
            </button>
            <button className="btn" onClick={() => onAction({ k: 'respond', accept: false })}>
              {t('table.refuse')}
            </button>
          </>
        ),
      };
    }
    if (pickFrom && mySession) {
      // 双方都已选定：两张牌正在互飞，无需再提示
      if (mySession.fromPick !== null && mySession.toPick !== null) return {};
      return myPickDone
        ? { prompt: t('table.pickedWait'), waiting: true }
        : { prompt: <b>{t('table.pickHint', { name: pickFrom.name })}</b> };
    }
    if (iRequested && myPartnerId !== null) {
      return {
        prompt: t('table.requestWait', { name: state.players[myPartnerId].name }),
        waiting: true,
      };
    }
    if (state.phase === 'arrange') {
      if (me.arrangedDone) return { prompt: t('table.arrangedWait'), waiting: true };
      if (hopeless) {
        return {
          prompt: t('table.arrangeNone'),
          actions: (
            <button
              className="btn btn-primary"
              onClick={() => onAction({ k: 'arrange', bottomIds: bestBottomIds(me.hand) })}
            >
              {t('table.showHand')}
            </button>
          ),
        };
      }
      return {
        prompt:
          bottom.length === 3 ? (
            <>
              <b>{sumText(bottom)}</b> {niuText(t, bottom)}
            </>
          ) : (
            t('table.arrangeHint')
          ),
        actions: (
          <button
            className="btn btn-primary"
            disabled={bottomSel.length !== 3}
            onClick={() => onAction({ k: 'arrange', bottomIds: bottomSel })}
          >
            {t('table.confirmArrange')}
          </button>
        ),
      };
    }
    if (state.phase !== 'exchange') return {};
    if (me.passed) return { prompt: t('table.passedWait'), waiting: true };
    if (!iAmFree) return {};
    if (discarding) {
      return {
        prompt: t('table.discardHint'),
        actions: (
          <button className="btn" onClick={() => setMode('idle')}>
            {t('table.cancel')}
          </button>
        ),
      };
    }
    return {
      prompt:
        targets.length > 0
          ? t(deckOpen ? 'table.hintBoth' : 'table.hintPlayers')
          : deckOpen && t('table.hintDeck'),
      actions: (
        <>
          <button className="btn" disabled={!deckOpen} onClick={() => setMode('discard')}>
            {t('table.deckSwapBtn')}
          </button>
          <button className="btn btn-primary" onClick={() => onAction({ k: 'pass' })}>
            {t('table.passBtn')}
          </button>
        </>
      ),
    };
  };
  const { prompt, waiting, actions } = dock();

  return (
    <div className="table-screen">
      <header className="table-header">
        <button
          className="brand"
          title={t('showdown.backHome')}
          aria-label={t('showdown.backHome')}
          onClick={() => setConfirmExit(true)}
        >
          <Logo />
          {t('table.brandSub') && <em>{t('table.brandSub')}</em>}
        </button>
        <span className="phase">
          <b>{t('table.round', { n: state.round })}</b>
          <span>{phaseText()}</span>
        </span>
        <nav className="header-actions">
          {!away && (
            <button className="btn btn-small" onClick={() => onAction({ k: 'away' })}>
              <CupIcon />
              {t('table.stepAway')}
            </button>
          )}
          <button className="btn btn-small btn-collapse" onClick={() => setShowRules(true)}>
            <BookIcon />
            <span>{t('table.rules')}</span>
          </button>
          <LangSwitch />
        </nav>
      </header>

      <div className="opponents">
        {opponents.map((p) => {
          const busySeat = state.phase === 'exchange' && isBusy(state, p.id);
          const done = state.phase === 'arrange' ? p.arrangedDone : p.passed;
          const canAsk = targets.includes(p.id);
          return (
            <div
              key={p.id}
              data-seat-id={p.id}
              className={`seat ${busySeat ? 'seat-busy' : ''} ${done && !busySeat && !canAsk && !seatInAir(p.id) ? 'seat-done' : ''}`}
            >
              <div className="seat-head">
                <span className="seat-name" title={p.name}>
                  {p.name}
                </span>
                <Score n={p.score} />
              </div>
              <div className="seat-cards">
                {p.hand.map((c, i) => (
                  <CardView
                    key={c.id}
                    hidden
                    slot={slotKey(p.id, i)}
                    gone={inAir(p.id, i)}
                    // 手牌已摊到桌面中央时，选中标记在那边
                    picked={pickFrom?.id !== p.id && isPicked(c.id)}
                  />
                ))}
                {p.away ? (
                  <span className="tag away-tag">{t('table.awayTag')}</span>
                ) : (
                  markAi && !p.isHuman && <span className="tag">AI</span>
                )}
              </div>
              <div className="seat-status">
                {seatStatus(p)}
                {isDeciding(p.id) && (
                  <span className="think-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="stage">
        {pickFrom ? (
          <div className="stage-cards">
            {pickFrom.hand.map((c, i) => (
              <CardView
                key={c.id}
                hidden
                slot={`stage:${i}`}
                picked={isPicked(c.id)}
                selectable={iAmPicking}
                onClick={() => onAction({ k: 'pick', index: i })}
              />
            ))}
          </div>
        ) : (
          <>
            <button
              className={`deck ${discarding ? 'deck-on' : ''}`}
              disabled={!deckOpen}
              onClick={() => setMode(discarding ? 'idle' : 'discard')}
            >
              <span className="deck-stack">
                <CardView hidden />
                <CardView hidden />
                <CardView hidden slot="deck" />
              </span>
              <span className="deck-count">{t('table.deck', { n: deckSize(state) })}</span>
            </button>
            <div className="feed">
              {state.log
                .filter((e) => !QUIET_LOGS.includes(e.kind))
                .slice(-3)
                .map((e) => (
                  <div key={e.id}>
                    {logText(t, e, (seat) => NAME_MARK + state.players[seat].name + NAME_MARK)
                      .split(NAME_MARK)
                      .map((s, i) => (i % 2 ? <b key={i}>{s}</b> : s))}
                  </div>
                ))}
            </div>
          </>
        )}
      </div>

      <div className="hand-area" data-seat-id={myId}>
        <div className="hand-info">
          <span className="hand-me">
            <span className="hand-name">{me.name}</span>
            <Score n={me.score} withUnit />
          </span>
          {/* 新牌落地翻开之后才报牌型，不提前剧透 */}
          <span
            className={`readout ${readoutGood ? 'readout-good' : ''} ${seatInAir(myId) ? 'readout-hold' : ''}`}
          >
            {readout()}
          </span>
        </div>
        <div className="hand-cards">
          {me.hand.map((c, i) => (
            <CardView
              key={c.id}
              card={c}
              slot={slotKey(myId, i)}
              gone={inAir(myId, i)}
              fresh={freshIds.includes(c.id)}
              picked={
                isPicked(c.id) ||
                (arranging && bottomSel.includes(c.id)) ||
                (state.phase === 'arrange' && !!me.chosenBottom?.includes(c.id))
              }
              selectable={discarding || arranging}
              onClick={() =>
                arranging ? setBottomSel((sel) => toggleBottom(sel, c.id)) : discardCard(c.id)
              }
            />
          ))}
        </div>
        <div className="dock">
          <div className={waiting ? 'prompt prompt-wait' : 'prompt'} aria-live="polite">
            {prompt}
          </div>
          <div className="dock-actions">{actions}</div>
        </div>
      </div>

      {floats.map((f) => (
        <div key={f.key} className="float-text" style={{ left: f.x, top: f.y }}>
          {f.text}
        </div>
      ))}

      {flightLayer}

      {showRules && (
        <RulesModal
          initialTab={state.phase === 'arrange' ? 'win' : 'hands'}
          // 选底牌时不标，免得剧透最佳分法
          hand={state.phase === 'exchange' ? me.hand : undefined}
          onClose={() => setShowRules(false)}
        />
      )}

      {state.phase === 'showdown' && state.result && (
        <ShowdownPanel
          state={state}
          myId={myId}
          canNextRound={canNextRound}
          onNextRound={() => onAction({ k: 'nextRound' })}
          onBack={() => onAction({ k: 'back' })}
          exitLabel={exitLabel}
          onExit={onExit}
        />
      )}

      {confirmExit && (
        <ExitDialog
          note={exitNote}
          exitLabel={exitLabel}
          onExit={onExit}
          onClose={() => setConfirmExit(false)}
        />
      )}
    </div>
  );
}
