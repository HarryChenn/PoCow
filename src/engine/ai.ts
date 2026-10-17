import { Card, combinations, makeDeck } from './cards';
import { evalSpecials, evaluateChosen, evaluateHand, HandEval, isNiuBottom } from './scoring';
import { compareHands } from './compare';
import {
  availableTargets,
  bestBottomIds,
  canDeckSwap,
  deckSize,
  eligibleTargets,
  GameState,
  isBusy,
  sessionOf,
} from './game';

/**
 * 蒙特卡洛 AI：每个决策点列出所有合法动作，在同一批「可能世界」里
 * （从 AI 看不见的牌中随机发给对手、随机摸牌）逐一模拟到摊牌，
 * 取期望得分最高的动作。AI 只用自己能看到的信息：自己的手牌、
 * 公开的动作，以及 BotMemory 记住的「我给出去的牌落在谁手里第几张」。
 */

export type AiAction =
  | { type: 'deckSwap'; cardId: string }
  | { type: 'request'; to: number }
  | { type: 'pass' }
  /** 想换但目标都在忙：等一等（下次状态变化再决策） */
  | { type: 'wait' };

export interface AiOptions {
  /** 每个决策采样的世界数 */
  samples?: number;
  rng?: () => number;
}

const DEFAULT_SAMPLES = 300;
/** 换牌的期望收益要超过这个分差才动手，避免为采样噪声来回折腾 */
const MARGIN = 0.15;

/**
 * AI 的记忆（只存公开可推断的信息）：互换时双方选中的位置会亮出来，
 * 所以被拿走牌的一方知道「我那张牌现在在对方手里第几张」。
 * 之后谁再动了那个位置，就忘掉。由驱动方持有，不进 GameState（不广播给客户端）。
 */
export class BotMemory {
  private round = -1;
  private seq = -1;
  /** `${知情者}:${持牌者}:${位置}` → 牌 */
  private facts = new Map<string, Card>();

  /** 新的一局 / 新的一盘：清空 */
  sync(s: GameState): void {
    if (s.round !== this.round || s.logSeq < this.seq) {
      this.facts.clear();
      this.round = s.round;
    }
    this.seq = s.logSeq;
  }

  /** 在 doPickCommit 之前调用：记下这次互换双方各自送出的牌落在哪里（幂等） */
  recordSwap(s: GameState, from: number): void {
    this.sync(s);
    const ses = s.sessions.find(
      (x) => x.from === from && x.fromPick !== null && x.toPick !== null,
    );
    if (!ses) return;
    const pf = s.players[ses.from];
    const pt = s.players[ses.to];
    const idxInTo = pt.hand.findIndex((c) => c.id === ses.fromPick);
    const idxInFrom = pf.hand.findIndex((c) => c.id === ses.toPick);
    if (idxInTo < 0 || idxInFrom < 0) return;
    // 这两个位置的牌换了：所有人关于它们的旧记忆作废
    for (const key of [...this.facts.keys()]) {
      const [, holder, idx] = key.split(':').map(Number);
      if ((holder === ses.to && idx === idxInTo) || (holder === ses.from && idx === idxInFrom)) {
        this.facts.delete(key);
      }
    }
    // 换来的牌放在被换走那张的原位置：from 送出的牌落在 to 的 idxInTo，反之亦然
    this.facts.set(`${ses.from}:${ses.to}:${idxInTo}`, pf.hand[idxInFrom]);
    this.facts.set(`${ses.to}:${ses.from}:${idxInFrom}`, pt.hand[idxInTo]);
  }

  /** knower 知道的 holder 手牌：位置 → 牌 */
  known(knower: number, holder: number): Map<number, Card> {
    const out = new Map<number, Card>();
    for (const [key, card] of this.facts) {
      const [k, h, idx] = key.split(':').map(Number);
      if (k === knower && h === holder) out.set(idx, card);
    }
    return out;
  }
}

interface Entry {
  eval: HandEval;
  cards: Card[];
}

function entry(cards: Card[]): Entry {
  return { eval: evaluateHand(cards), cards };
}

/** 对手里的最强者（可能并列）：我的手牌只需和它比 */
interface Field {
  best: Entry;
  tied: number;
  tiedPayout: number;
}

function fieldOf(opps: Entry[]): Field {
  let best = opps[0];
  for (const o of opps.slice(1)) if (compareHands(o, best) > 0) best = o;
  let tied = 0;
  let tiedPayout = 0;
  for (const o of opps) {
    if (compareHands(o, best) === 0) {
      tied++;
      tiedPayout = Math.max(tiedPayout, o.eval.payout);
    }
  }
  return { best, tied, tiedPayout };
}

/** 我拿 me 摊牌时的得分，与 showdown 的结算规则一致 */
function scoreVs(me: Entry, f: Field, n: number): number {
  const c = compareHands(me, f.best);
  if (c > 0) return me.eval.payout * (n - 1);
  if (c < 0) return -f.tiedPayout;
  const winners = f.tied + 1;
  const payout = Math.max(me.eval.payout, f.tiedPayout);
  return (payout * (n - winners)) / winners;
}

/** AI 视角：自己的手牌、各对手已知的牌、以及所有看不见的牌 */
interface View {
  pid: number;
  n: number;
  hand: Card[];
  opps: number[];
  known: Map<number, Map<number, Card>>;
  /** 看不见的牌（牌堆 + 对手未知的牌 + 弃掉的牌） */
  pool: Card[];
}

function viewOf(s: GameState, pid: number, mem?: BotMemory): View {
  const hand = s.players[pid].hand;
  const mine = new Set(hand.map((c) => c.id));
  const opps = s.players.filter((p) => p.id !== pid).map((p) => p.id);
  const known = new Map<number, Map<number, Card>>();
  const seen = new Set(mine);
  for (const o of opps) {
    const k = mem?.known(pid, o) ?? new Map<number, Card>();
    for (const [idx, c] of k) {
      if (seen.has(c.id)) k.delete(idx);
      else seen.add(c.id);
    }
    known.set(o, k);
  }
  return {
    pid,
    n: s.players.length,
    hand,
    opps,
    known,
    pool: makeDeck().filter((c) => !seen.has(c.id)),
  };
}

/** 一个采样世界：对手手牌 + 一张备用牌（从牌堆摸到的牌） */
interface World {
  spare: Card;
  oppHands: Map<number, Card[]>;
  oppEntries: Map<number, Entry>;
  field: Field;
}

function sampleWorld(v: View, rng: () => number): World {
  const pool = v.pool.slice();
  let i = 0;
  const take = (): Card => {
    const j = i + Math.floor(rng() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
    return pool[i++];
  };
  const spare = take();
  const oppHands = new Map<number, Card[]>();
  const oppEntries = new Map<number, Entry>();
  for (const o of v.opps) {
    const k = v.known.get(o)!;
    const cards: Card[] = [];
    for (let idx = 0; idx < 5; idx++) cards.push(k.get(idx) ?? take());
    oppHands.set(o, cards);
    oppEntries.set(o, entry(cards));
  }
  return { spare, oppHands, oppEntries, field: fieldOf([...oppEntries.values()]) };
}

type Option = (w: World) => number;

/** 在同一批采样世界上比较多个候选（公共随机数：差值比各自的绝对值稳得多） */
function estimate(v: View, options: Option[], opts: AiOptions): number[] {
  const rng = opts.rng ?? Math.random;
  const samples = opts.samples ?? DEFAULT_SAMPLES;
  const totals = options.map(() => 0);
  for (let t = 0; t < samples; t++) {
    const w = sampleWorld(v, rng);
    options.forEach((opt, i) => {
      totals[i] += opt(w);
    });
  }
  return totals.map((x) => x / samples);
}

function replaced(hand: Card[], idx: number, card: Card): Card[] {
  const h = hand.slice();
  h[idx] = card;
  return h;
}

const stayOption =
  (v: View): Option =>
  (w) =>
    scoreVs(entry(v.hand), w.field, v.n);

/** 弃第 idx 张、从牌堆摸一张 */
const deckOption =
  (v: View, idx: number): Option =>
  (w) =>
    scoreVs(entry(replaced(v.hand, idx, w.spare)), w.field, v.n);

/**
 * 与 target 互换：我暗选 target 的第 pos 张（已知则是那张牌，否则是一张看不见的牌），
 * 对方暗选我的牌——看不见牌面，等价于随机拿走我 5 张中的一张，故对 5 种可能取平均。
 * target 拿到我的牌后手牌也变了，重新评估它。
 */
const swapOption =
  (v: View, target: number, pos: number | null): Option =>
  (w) => {
    const theirs = w.oppHands.get(target)!;
    // 未知位置：取 target 一张采样出来的未知牌（对 target 而言哪一张都等价）
    const slot = pos ?? firstUnknownSlot(v, target);
    const gain = theirs[slot];
    const others = [...w.oppEntries].filter(([o]) => o !== target).map(([, e]) => e);
    let total = 0;
    for (let lose = 0; lose < 5; lose++) {
      const me = entry(replaced(v.hand, lose, gain));
      const field = fieldOf([...others, entry(replaced(theirs, slot, v.hand[lose]))]);
      total += scoreVs(me, field, v.n);
    }
    return total / 5;
  };

function firstUnknownSlot(v: View, target: number): number {
  const k = v.known.get(target)!;
  let idx = 0;
  while (k.has(idx)) idx++;
  return idx;
}

/** 我在与 target 的互换里能暗选的位置：每个已知位置各算一项，未知位置等价只算一项 */
function pickCandidates(v: View, target: number): (number | null)[] {
  const k = v.known.get(target)!;
  const out: (number | null)[] = [...k.keys()].sort((a, b) => a - b);
  if (k.size < 5) out.push(null);
  return out;
}

function randomOf<T>(arr: T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

/** 未知位置 → 随机挑一个未知位置 */
function resolvePos(v: View, target: number, pos: number | null, rng: () => number): number {
  if (pos !== null) return pos;
  const k = v.known.get(target)!;
  return randomOf(
    [0, 1, 2, 3, 4].filter((i) => !k.has(i)),
    rng,
  );
}

function argmax(xs: number[]): number {
  let best = 0;
  for (let i = 1; i < xs.length; i++) if (xs[i] > xs[best]) best = i;
  return best;
}

export function aiChooseAction(
  s: GameState,
  pid: number,
  mem?: BotMemory,
  opts: AiOptions = {},
): AiAction {
  const rng = opts.rng ?? Math.random;
  const p = s.players[pid];
  // 特殊胜利已到手：谁也换不走更好的了
  if (evalSpecials(p.hand).length > 0) return { type: 'pass' };

  const v = viewOf(s, pid, mem);
  const actions: AiAction[] = [{ type: 'pass' }];
  const options: Option[] = [stayOption(v)];

  if (canDeckSwap(s, pid)) {
    p.hand.forEach((c, idx) => {
      actions.push({ type: 'deckSwap', cardId: c.id });
      options.push(deckOption(v, idx));
    });
  }

  // 对手互换：未知位置对所有对手等价，只算一次；已知位置按对手分别算
  const avail = availableTargets(s, pid);
  const busy = p.passed ? [] : eligibleTargets(s, pid).filter((o) => isBusy(s, o));
  const swapTargets: number[] = [];
  const firstAnon = [...avail, ...busy].find((o) => v.known.get(o)!.size < 5);
  if (firstAnon !== undefined) {
    swapTargets.push(-1);
    options.push(swapOption(v, firstAnon, null));
  }
  for (const o of [...avail, ...busy]) {
    for (const pos of v.known.get(o)!.keys()) {
      swapTargets.push(o);
      options.push(swapOption(v, o, pos));
    }
  }

  const q = estimate(v, options, opts);
  // 不换对手时的最好选择：摸牌要比不动强出一截才做
  const nonSwap = actions.length;
  let stay = 0;
  for (let i = 1; i < nonSwap; i++) if (q[i] > q[stay]) stay = i;
  if (stay > 0 && q[stay] < q[0] + MARGIN) stay = 0;
  if (swapTargets.length === 0) return actions[stay];
  const best = nonSwap + argmax(q.slice(nonSwap));
  if (q[best] < q[stay] + MARGIN) return actions[stay];

  const tgt = swapTargets[best - nonSwap];
  if (tgt === -1) {
    // 换未知牌：找谁都一样，优先还在换牌的人（已结束的多半牌好、更可能拒绝）
    const pool = avail.filter((o) => !s.players[o].passed);
    const pick = pool.length > 0 ? pool : avail;
    if (pick.length > 0) return { type: 'request', to: randomOf(pick, rng) };
    return { type: 'wait' };
  }
  return avail.includes(tgt) ? { type: 'request', to: tgt } : { type: 'wait' };
}

/** AI 选牌阶段：已知位置按期望挑；其余位置看不见牌面，等价随机 */
export function aiPickFromOpponent(
  s: GameState,
  pickerId: number,
  mem?: BotMemory,
  opts: AiOptions = {},
): string {
  const rng = opts.rng ?? Math.random;
  const ses = sessionOf(s, pickerId)!;
  const otherId = pickerId === ses.from ? ses.to : ses.from;
  const other = s.players[otherId];
  const v = viewOf(s, pickerId, mem);
  const cands = pickCandidates(v, otherId);
  let pos: number | null = null;
  if (cands.length > 1) {
    const q = estimate(
      v,
      cands.map((c) => swapOption(v, otherId, c)),
      opts,
    );
    pos = cands[argmax(q)];
  } else {
    pos = cands[0];
  }
  return other.hand[resolvePos(v, otherId, pos, rng)].id;
}

/** 是否接受别人发来的交换请求：换了的期望得分是否高于不换（含之后还能摸牌） */
export function aiRespond(
  s: GameState,
  pid: number,
  mem?: BotMemory,
  opts: AiOptions = {},
): boolean {
  const p = s.players[pid];
  if (evalSpecials(p.hand).length > 0) return false;
  const ses = s.sessions.find((x) => x.stage === 'pending' && x.to === pid);
  if (!ses) return false;
  const v = viewOf(s, pid, mem);

  const options: Option[] = [stayOption(v)];
  // 拒绝后若还没行动过，仍可与牌堆换牌
  if (!p.hasActed && !p.passed && deckSize(s) > 0) {
    p.hand.forEach((_, idx) => options.push(deckOption(v, idx)));
  }
  const declineCount = options.length;
  for (const c of pickCandidates(v, ses.from)) options.push(swapOption(v, ses.from, c));

  const q = estimate(v, options, opts);
  const decline = Math.max(...q.slice(0, declineCount));
  const accept = Math.max(...q.slice(declineCount));
  return accept > decline + MARGIN;
}

/** AI 拆分：在所有成牛拆法里挑期望得分最高的（牌力高不一定赔得多：倍率也算进去） */
export function aiArrange(
  s: GameState,
  pid: number,
  mem?: BotMemory,
  opts: AiOptions = {},
): string[] {
  const hand = s.players[pid].hand;
  const fallback = bestBottomIds(hand);
  if (evalSpecials(hand).length > 0) return fallback;
  const cands = combinations(hand, 3)
    .filter(isNiuBottom)
    .map((b) => b.map((c) => c.id));
  if (cands.length <= 1) return fallback;
  const v = viewOf(s, pid, mem);
  const q = estimate(
    v,
    cands.map((ids) => {
      const me: Entry = { eval: evaluateChosen(hand, ids), cards: hand };
      return (w: World) => scoreVs(me, w.field, v.n);
    }),
    opts,
  );
  return cands[argmax(q)];
}
