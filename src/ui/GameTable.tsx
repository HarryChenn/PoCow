import { CSSProperties, ReactNode, useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, BookOpen, ChevronLeft, Coffee, Play, Volume2, VolumeX } from 'lucide-react';
import { Card } from '../engine/cards';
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
import { evaluateChosen, evaluateHand, HandEval } from '../engine/scoring';
import { PlayerAction } from '../net/protocol';
import { CardView } from './CardView';
import { ResultPanel } from './ResultPanel';
import { RulesPanel } from './RulesPanel';
import { ExitDialog } from './ExitDialog';
import { DISCARD, slotKey, useSwapMotion } from './useSwapMotion';
import { useTableSound } from './useTableSound';
import { setSound, soundOn, tap } from './sound';
import { cardAt, labelAt, winnerAt } from './timing';
import { IconBtn, useTopColor } from './bits';
import { ChipFlights, useSettled } from './Chips';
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
  /** 中途离开的后果，点返回键时说明 */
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
  /** 右边的面板一次只开一个 */
  const [panel, setPanel] = useState<'rules' | 'result' | null>(null);
  const [loud, setLoud] = useState(soundOn);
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
  const { freshIds, inAir, seatInAir, dealing, discarding: dropping, flightLayer } = useSwapMotion(
    state,
    myId,
    pickFrom?.id ?? null,
  );
  useTableSound(state, myId);
  useTopColor('#e9e4da');

  const seats = state.players.length;
  const result = state.phase === 'showdown' ? state.result : null;
  const settled = useSettled(!!result, state.round, seats);
  /** 揭晓之前，分数停在这一局开始的时候 */
  const scoreOf = (pid: number) =>
    state.players[pid].score - (result && !settled ? result.deltas[pid] : 0);
  const deltaOf = (pid: number) => (settled ? result?.deltas[pid] : undefined);
  /** 亮牌从自己开始，顺着座位转一圈 */
  const rowOf = (pid: number) => (pid - myId + seats) % seats;
  const after = (s: number): CSSProperties => ({ animationDelay: `${s}s` });

  // 换局/换阶段时清空未完成的选择
  useEffect(() => {
    setBottomSel([]);
    setMode('idle');
    setPanel((p) => (p === 'result' ? null : p));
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
    if (away) return t('table.awayTag');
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
        <button className="seat-swap" onClick={() => onAction({ k: 'request', to: p.id })}>
          <ArrowLeftRight />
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
  const describe = (ev: HandEval) => (
    <>
      <b>{labelText(t, ev.label)}</b> {detailText(t, ev.detail)}
    </>
  );
  const readout = (): ReactNode => {
    if (result) return describe(result.evals[myId]);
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
  /** 排成几列：手机上一行最多四家，再多就分两行 */
  const perRow = opponents.length > 4 ? Math.ceil(opponents.length / 2) : opponents.length;

  /** 手牌下方：一句提示 + 对应按钮，任一时刻只有一组 */
  const dock = (): { prompt?: ReactNode; waiting?: boolean; actions?: ReactNode } => {
    if (away) {
      return {
        prompt: t('table.awayBanner'),
        actions: (
          <button className="pill" onClick={() => onAction({ k: 'back' })}>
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
            <button className="pill" onClick={() => onAction({ k: 'respond', accept: true })}>
              {t('table.accept')}
            </button>
            <button className="pill light" onClick={() => onAction({ k: 'respond', accept: false })}>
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
              className="pill"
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
            className="pill"
            disabled={bottomSel.length !== 3}
            onClick={() => onAction({ k: 'arrange', bottomIds: bottomSel })}
          >
            {t('table.confirmArrange')}
          </button>
        ),
      };
    }
    if (result) {
      return {
        prompt: !canNextRound && t('showdown.waitHost'),
        waiting: true,
        actions: (
          <>
            {canNextRound && (
              <button className="pill" onClick={() => onAction({ k: 'nextRound' })}>
                <Play />
                {t('showdown.next')}
              </button>
            )}
            <button
              className="pill light"
              // 揭晓之前不让看，免得剧透
              disabled={!settled}
              aria-pressed={panel === 'result'}
              onClick={() => setPanel((p) => (p === 'result' ? null : 'result'))}
            >
              {t('showdown.details')}
            </button>
          </>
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
          <button className="pill light" onClick={() => setMode('idle')}>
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
          <button className="pill light" disabled={!deckOpen} onClick={() => setMode('discard')}>
            {t('table.deckSwapBtn')}
          </button>
          <button className="pill" onClick={() => onAction({ k: 'pass' })}>
            {t('table.passBtn')}
          </button>
        </>
      ),
    };
  };
  // 牌还没发完，先不催着出手
  const { prompt, waiting, actions } = dealing ? {} : dock();

  /** 对手亮出来的牌：底牌在前、踢脚在后，中间隔开 */
  const shown = (pid: number): Card[] => {
    const split = result!.evals[pid].split;
    return split ? [...split.bottom, ...split.kicker] : state.players[pid].hand;
  };

  const opponentsRow = (
    <div
      className={perRow > 3 ? 'opponents tight' : 'opponents'}
      style={{ '--n': opponents.length, '--row': perRow } as CSSProperties}
    >
      {opponents.map((p, i) => {
        const busySeat = state.phase === 'exchange' && isBusy(state, p.id);
        const done = state.phase === 'arrange' ? p.arrangedDone : p.passed;
        const canAsk = targets.includes(p.id);
        const ev = result?.evals[p.id];
        const cls = ['seat'];
        if (busySeat) cls.push('seat-busy');
        if (!result && done && !busySeat && !canAsk && !seatInAir(p.id)) cls.push('seat-done');
        if (settled) cls.push(result!.winners.includes(p.id) ? 'winner' : 'loser');
        // 座位沿桌边排成一道弧：中间的靠上，两边的靠下、往里歪
        const middle = (opponents.length - 1) / 2;
        const across = middle ? (i - middle) / middle : 0;
        return (
          <div
            key={p.id}
            data-seat-id={p.id}
            className={cls.join(' ')}
            style={{ '--x': across } as CSSProperties}
          >
            <div className="seat-head">
              <strong title={p.name}>{p.name}</strong>
              <Score seat={p.id} n={scoreOf(p.id)} delta={deltaOf(p.id)} />
            </div>
            <div className={ev?.split ? 'seat-cards seat-split' : 'seat-cards'}>
              {result
                ? shown(p.id).map((c, k) => (
                    <div key={c.id} className="flip">
                      <div
                        className="two-sided flip-inner"
                        style={after(cardAt(rowOf(p.id), k))}
                      >
                        <CardView hidden />
                        <CardView card={c} />
                      </div>
                    </div>
                  ))
                : p.hand.map((c, k) => (
                    <CardView
                      key={c.id}
                      hidden
                      slot={slotKey(p.id, k)}
                      gone={inAir(p.id, k)}
                      // 手牌已摊到桌面中央时，选中标记在那边
                      picked={pickFrom?.id !== p.id && isPicked(c.id)}
                    />
                  ))}
              {/* 亮牌时不贴，别挡着牌面 */}
              {!result &&
                (p.away ? (
                  <span className="tag away-tag">{t('table.awayTag')}</span>
                ) : (
                  markAi && !p.isHuman && <span className="tag">AI</span>
                ))}
            </div>
            <div className="seat-status">
              {ev ? (
                <span className="seat-eval fade-in" style={after(labelAt(rowOf(p.id)))}>
                  <strong>{labelText(t, ev.label)}</strong>
                  <span>{detailText(t, ev.detail)}</span>
                </span>
              ) : (
                !dealing && seatStatus(p)
              )}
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
  );

  /** 摊牌时桌面中央：先写「摊牌」，全部亮完才报赢家 */
  const verdict = () => {
    const { winners, evals } = result!;
    const iWin = winners.length === 1 && winners[0] === myId;
    const names = winners.map((w) => state.players[w].name).join(t('join.names'));
    return (
      <div className="verdict">
        <h1 className="title">
          <span className="until" style={after(winnerAt(seats))} aria-hidden="true">
            {t('table.phase.showdown')}
          </span>
          <span className="fade-in" style={after(winnerAt(seats))}>
            {iWin
              ? t('showdown.youWin')
              : t(winners.length > 1 ? 'showdown.split' : 'showdown.wins', { names })}
          </span>
        </h1>
        <p className="fade-in" style={after(winnerAt(seats))}>
          {describe(evals[winners[0]])}
        </p>
      </div>
    );
  };

  const deckLeft = deckSize(state);
  const layers = Math.min(6, Math.ceil(deckLeft / 6));
  const discards = 54 - seats * 5 - deckLeft - dropping;

  const pile = (
    <div className="pile">
      {/* 弃牌堆：扔得有点乱，只露最上面几张 */}
      <div className="discards" aria-hidden="true">
        <span className="gone">
          <CardView hidden slot={DISCARD} />
        </span>
        {Array.from({ length: Math.min(discards, 5) }, (_, i) => (
          <CardView key={i} hidden />
        ))}
      </div>
      <button
        className={discarding ? 'deck deck-on' : 'deck'}
        disabled={!deckOpen || dealing}
        onClick={() => setMode(discarding ? 'idle' : 'discard')}
      >
        <span className="deck-stack">
          {/* 牌越少，摞得越薄 */}
          {Array.from({ length: layers }, (_, i) => (
            <CardView key={i} hidden slot={i === layers - 1 ? 'deck' : undefined} />
          ))}
        </span>
        <span className="deck-count">{t('table.deck', { n: deckLeft })}</span>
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
    </div>
  );

  const stage = (
    <div className="stage">
      {result ? (
        verdict()
      ) : pickFrom ? (
        <div className="stage-cards">
          {pickFrom.hand.map((c, i) => (
            <CardView
              key={c.id}
              hidden
              slot={`stage:${i}`}
              label={t('card.back', { n: i + 1 })}
              picked={isPicked(c.id)}
              selectable={iAmPicking}
              onClick={() => {
                tap();
                onAction({ k: 'pick', index: i });
              }}
            />
          ))}
        </div>
      ) : (
        pile
      )}
    </div>
  );

  const myHand = (
    <div
      className={settled && result!.winners.includes(myId) ? 'hand-area winner' : 'hand-area'}
      data-seat-id={myId}
    >
      {/* 有人来问时浮起一张白卡，别的时候只占位，不推动布局 */}
      <div className={pendingToMe ? 'dock dock-ask' : 'dock'}>
        <div className={waiting ? 'prompt prompt-wait' : 'prompt'} aria-live="polite">
          {prompt}
        </div>
        <div className="row">{actions}</div>
      </div>
      <div className="hand-info">
        <span className="hand-me">
          <strong>{me.name}</strong>
          <Score seat={myId} n={scoreOf(myId)} delta={deltaOf(myId)} withUnit />
        </span>
        {/* 新牌落地翻开之后才报牌型，不提前剧透 */}
        <span className={seatInAir(myId) ? 'readout readout-hold' : 'readout'}>{readout()}</span>
      </div>
      {/* 握在手里的一把牌 */}
      <div className={result ? 'hand-cards shown' : 'hand-cards'}>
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
              (state.phase !== 'exchange' && !!me.chosenBottom?.includes(c.id))
            }
            selectable={discarding || arranging}
            onClick={() => {
              tap();
              if (arranging) setBottomSel((sel) => toggleBottom(sel, c.id));
              else discardCard(c.id);
            }}
          />
        ))}
      </div>
    </div>
  );

  const toggleSound = () => {
    setSound(!loud);
    setLoud(!loud);
    tap();
  };

  return (
    <div className={panel ? 'table-screen beside' : 'table-screen'}>
      <div className="felt" />
      <header className="top">
        <IconBtn
          className="glass"
          label={t('showdown.backHome')}
          onClick={() => setConfirmExit(true)}
        >
          <ChevronLeft />
        </IconBtn>
        <div className="info glass">
          <strong>{t('table.round', { n: state.round })}</strong>
          <span>{phaseText()}</span>
        </div>
        <div className="cluster glass">
          {!away && (
            <IconBtn label={t('table.stepAway')} onClick={() => onAction({ k: 'away' })}>
              <Coffee />
            </IconBtn>
          )}
          <IconBtn label={t(loud ? 'table.mute' : 'table.unmute')} onClick={toggleSound}>
            {loud ? <Volume2 /> : <VolumeX />}
          </IconBtn>
          <IconBtn
            label={t('table.rules')}
            aria-pressed={panel === 'rules'}
            onClick={() => setPanel((p) => (p === 'rules' ? null : 'rules'))}
          >
            <BookOpen />
          </IconBtn>
          <LangSwitch />
        </div>
      </header>

      {opponentsRow}
      {stage}
      {myHand}

      {floats.map((f) => (
        <div key={f.key} className="float-text" style={{ left: f.x, top: f.y }}>
          {f.text}
        </div>
      ))}

      {flightLayer}
      {settled && <ChipFlights key={state.round} deltas={result!.deltas} />}

      {panel === 'rules' && (
        <RulesPanel
          initialTab={state.phase === 'arrange' ? 'win' : 'hands'}
          // 选底牌时不标，免得剧透最佳分法
          hand={state.phase === 'exchange' ? me.hand : undefined}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'result' && result && (
        <ResultPanel state={state} myId={myId} onClose={() => setPanel(null)} />
      )}

      {confirmExit && (
        <ExitDialog
          note={exitNote}
          exitLabel={exitLabel}
          stayLabel={t('exit.stay')}
          onExit={onExit}
          onClose={() => setConfirmExit(false)}
        />
      )}
    </div>
  );
}
