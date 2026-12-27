import { CSSProperties, ReactNode, useEffect, useState } from 'react';
import { BookOpen, ChevronLeft, Coffee, Play, Volume2, VolumeX } from 'lucide-react';
import { Card } from '../engine/cards';
import {
  availableTargets,
  bestBottomIds,
  canDeckSwap,
  deckSize,
  GameStateLike,
  isBusy,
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
import { useChatter } from './useChatter';
import { setSound, soundOn, tap } from './sound';
import { cardAt, labelAt, winnerAt } from './timing';
import { IconBtn, useTopColor } from './bits';
import { ChipFlights, useSettled } from './Chips';
import { Score } from './Score';
import { LangSwitch, useI18n } from '../i18n';
import { labelText, niuText, scoreText } from '../i18n/format';
import { sumText, toggleBottom } from './ruleExamples';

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
  const said = useChatter(state, myId);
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

  const discardCard = (cardId: string) => {
    setMode('idle');
    onAction({ k: 'deckSwap', cardId });
  };

  const isPicked = (cardId: string) =>
    state.sessions.some((x) => x.fromPick === cardId || x.toPick === cardId);

  /** 座位是否在等待其决定 */
  const isDeciding = (pid: number): boolean => {
    if (state.phase === 'arrange') return !state.players[pid].arrangedDone;
    if (state.phase !== 'exchange') return false;
    const ses = sessionOf(state, pid);
    if (!ses) return false;
    if (ses.stage === 'pending') return ses.to === pid;
    return (pid === ses.from ? ses.fromPick : ses.toPick) === null;
  };

  /** 牌友说的话：正在问人换牌 > 刚说的一句 > 还在想（三个点） */
  const bubble = (pid: number): ReactNode => {
    if (result || dealing) return null;
    const ses = sessionOf(state, pid);
    const line = said[pid];
    if (ses?.stage === 'pending' && ses.from === pid) {
      return ses.to === myId ? (
        <span className="say say-you">{t('say.askYou')}</span>
      ) : (
        <span className="say">{t('say.ask')}</span>
      );
    }
    if (line) {
      return (
        <span key={line} className="say">
          {t(line)}
        </span>
      );
    }
    return (
      isDeciding(pid) && (
        <span className="say think-dots">
          <i />
          <i />
          <i />
        </span>
      )
    );
  };

  /** 桌上还有别的真人时才需要区分谁是 AI */
  const markAi = opponents.some((p) => p.isHuman || p.away);

  /** 对手的牌下面只有一个位置：能换就是按钮，不能换就写为什么 */
  const seatStatus = (p: (typeof opponents)[number]): ReactNode => {
    if (state.phase === 'arrange') return p.arrangedDone && t('table.arrangedChip');
    if (state.phase !== 'exchange' || isBusy(state, p.id)) return null;
    if (iAmFree && !discarding && targets.includes(p.id)) {
      return (
        <button
          className="swap seat-swap"
          aria-label={t('table.swapWith', { name: p.name })}
          onClick={() => onAction({ k: 'request', to: p.id })}
        >
          {t((me.swapsWith[p.id] ?? 0) > 0 ? 'table.swapAgain' : 'table.swapBtn')}
        </button>
      );
    }
    if (p.passed) return t('table.passedChip');
    if (me.refusedMe.includes(p.id)) return t('table.declined');
    return (me.swapsWith[p.id] ?? 0) >= 2 && t('table.swappedOut');
  };

  const bottom = me.hand.filter((c) => bottomSel.includes(c.id));

  /** 手牌上方的读数：这手牌叫什么、赢了值几分。怎么算的看规则和明细 */
  const describe = (ev: HandEval) => {
    const score = scoreText(t, ev.detail.payout);
    return (
      <>
        <b>{labelText(t, ev.label)}</b> {result ? score : t('table.worth', { score })}
      </>
    );
  };
  const readout = (): ReactNode => {
    if (result) return describe(result.evals[myId]);
    if (state.phase === 'exchange' || hopeless) return describe(best);
    const chosen = me.arrangedDone ? me.chosenBottom : bottomSel;
    return (
      (me.arrangedDone || chosen?.length === 3) && describe(evaluateChosen(me.hand, chosen))
    );
  };
  /** 排成几列：手机上一行最多四家，再多就分两行 */
  const perRow = opponents.length > 4 ? Math.ceil(opponents.length / 2) : opponents.length;

  /** 手牌上方：一句话 + 对应按钮，任一时刻只有一组。wait 是「等别人」，写得淡一点 */
  const dock = (): { prompt?: ReactNode; wait?: ReactNode; actions?: ReactNode } => {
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
        prompt: t('table.requestAsk', { name: state.players[mySession.from].name }),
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
        ? { wait: t('table.pickedWait', { name: pickFrom.name }) }
        : { prompt: t('table.pickHint', { name: pickFrom.name }) };
    }
    if (iRequested && myPartnerId !== null) {
      return { wait: t('table.requestWait', { name: state.players[myPartnerId].name }) };
    }
    if (state.phase === 'arrange') {
      if (me.arrangedDone) return { wait: t('table.arrangedWait') };
      const ready = hopeless || bottomSel.length === 3;
      return {
        prompt: hopeless ? (
          t('table.arrangeNone')
        ) : ready ? (
          <>
            {sumText(bottom)} <small>{niuText(t, bottom)}</small>
          </>
        ) : (
          t('table.arrangeHint')
        ),
        actions: (
          <>
            <button
              className="pill"
              disabled={!ready}
              onClick={() =>
                onAction({ k: 'arrange', bottomIds: hopeless ? bestBottomIds(me.hand) : bottomSel })
              }
            >
              {t('table.showHand')}
            </button>
            {!hopeless && (
              <button className="pill light" onClick={() => setBottomSel(bestBottomIds(me.hand))}>
                {t('table.helpMe')}
              </button>
            )}
          </>
        ),
      };
    }
    if (result) {
      return {
        wait: !canNextRound && t('showdown.waitHost'),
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
    if (me.passed) return { wait: t('table.passedWait') };
    if (!iAmFree) return {};
    if (discarding) {
      return {
        prompt: (
          <>
            {t('table.discardHint')} <small>{t('table.discardNote')}</small>
          </>
        ),
        actions: (
          <button className="pill light" onClick={() => setMode('idle')}>
            {t('table.cancel')}
          </button>
        ),
      };
    }
    // 能换的地方都挂着「换牌」，这里只管问一句
    const canSwap = targets.length > 0 || deckOpen;
    return {
      prompt: canSwap && t(me.hasActed ? 'table.hintAgain' : 'table.hint'),
      wait: !canSwap && t('table.hintBusy'),
      actions: (
        <button className="pill" onClick={() => onAction({ k: 'pass' })}>
          {t('table.passBtn')}
        </button>
      ),
    };
  };
  // 牌还没发完，先不催着出手
  const { prompt, wait, actions } = dealing ? {} : dock();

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
        // 手机上分行坐：这一行里靠哪边，气泡就往另一边让，不出屏幕
        const inRow = Math.min(perRow, opponents.length - Math.floor(i / perRow) * perRow);
        const side = inRow > 1 ? ((i % perRow) / (inRow - 1)) * 2 - 1 : 0;
        return (
          <div
            key={p.id}
            data-seat-id={p.id}
            className={cls.join(' ')}
            style={{ '--x': across, '--side': side } as CSSProperties}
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
            <div className="say-spot">{bubble(p.id)}</div>
            <div className="seat-status">
              {ev ? (
                <span className="seat-eval fade-in" style={after(labelAt(rowOf(p.id)))}>
                  <strong>{labelText(t, ev.label)}</strong>
                  <span>{scoreText(t, ev.detail.payout)}</span>
                </span>
              ) : (
                !dealing && seatStatus(p)
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  /** 摊牌时桌面中央：先写「摊牌」，全部亮完才报赢家 */
  const verdict = () => {
    const { winners, evals, payout } = result!;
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
          <b>{labelText(t, evals[winners[0]].label)}</b>{' '}
          {t('showdown.pays', { score: scoreText(t, payout) })}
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
        aria-label={t(deckOpen ? 'table.deckSwap' : 'table.deck', { n: deckLeft })}
        onClick={() => setMode(discarding ? 'idle' : 'discard')}
      >
        <span className="deck-stack">
          {/* 牌越少，摞得越薄 */}
          {Array.from({ length: layers }, (_, i) => (
            <CardView key={i} hidden slot={i === layers - 1 ? 'deck' : undefined} />
          ))}
        </span>
        {deckOpen && !discarding && !dealing && <span className="swap">{t('table.swapBtn')}</span>}
      </button>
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
      {/* 没话说的时候也占着位置，不推动布局 */}
      <div className={pendingToMe ? 'dock dock-ask' : 'dock'}>
        <div className={wait ? 'prompt prompt-wait' : 'prompt'} aria-live="polite">
          {prompt || wait}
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
          <span>{t(away ? 'table.awayTag' : `table.phase.${state.phase}`)}</span>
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
