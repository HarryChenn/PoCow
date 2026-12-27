import { Card, combinations, makeDeck } from './cards';
import { evalSpecials, evaluateChosen, isNiuBottom } from './scoring';
import { encode, evalFast, FastValue, POWER_UNIT } from './fastEval';
import {
  availableTargets,
  bestBottomIds,
  canDeckSwap,
  eligibleTargets,
  GameState,
  sessionOf,
} from './game';

/**
 * 电脑玩家。每个决策点都在回答同一个问题：「这样做，摊牌时平均能得多少分？」
 *
 * 1. 读桌面：按每个对手的公开行动推断牌力（一张没换就停手或拒绝别人 → 多半
 *    牌好；其余的人 → 不够好就会换掉一张），据此采样出「最强对手」的分布。
 * 2. 算价值：对每种走法枚举所有可能到手的牌，查上面的分布得到期望得分。
 * 3. 多想几步：和人换牌换得不满意还能再换，这份「还能再来」的价值也算进去。
 *
 * AI 只用自己能看到的信息：自己的手牌、公开的行动，以及 BotMemory 记住的
 * 「我给出去的牌落在谁手里第几张」，不偷看暗牌。
 */

export type AiAction =
  | { type: 'deckSwap'; cardId: string }
  | { type: 'request'; to: number }
  | { type: 'pass' }
  /** 想换但目标都在忙：等一等（下次状态变化再决策） */
  | { type: 'wait' };

export interface AiOptions {
  /** 采样多少个「最强对手」 */
  samples?: number;
  rng?: () => number;
}

/** 少了噪声会盖过分差：400 时约每 250 次就有一次拿着对子大牌还去换 */
const DEFAULT_SAMPLES = 2000;
/** 换牌的期望收益要超过这个分差才动手，避免为采样噪声来回折腾 */
const MARGIN = 0.1;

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

/** 从公开行动看出来的状态 */
type Stance =
  /** 还没表态 */
  | 'open'
  /** 主动求换过，或换过牌还想继续：牌不满意 */
  | 'hunting'
  /** 没换过就停手，或拒绝过别人：对手里的牌满意 */
  | 'content'
  /** 和人换过之后停手或开始拒绝：换到满意了 */
  | 'settled'
  /** 与牌堆换过一张，已退出换牌 */
  | 'redrawn';

/** 向这种状态的人求换，对方答应的可能性（取自 AI 自我对局的统计） */
const ACCEPT: Record<Stance, number> = {
  open: 0.7,
  hunting: 0.8,
  content: 0.05,
  settled: 0.02,
  redrawn: 0,
};

function stanceOf(s: GameState, pid: number): Stance {
  const p = s.players[pid];
  if (p.usedDeckSwap) return 'redrawn';
  let asked = false;
  let refused = false;
  for (let i = s.log.length - 1; i >= 0 && s.log[i].kind !== 'round'; i--) {
    const e = s.log[i];
    // 只看最近一次互换之后的表态：换过牌，之前的态度就不作数了
    if (e.kind === 'swap' && (e.seat === pid || e.seat2 === pid)) break;
    if (e.seat !== pid) continue;
    if (e.kind === 'request') asked = true;
    if (e.kind === 'refuse') refused = true;
  }
  const swapped = Object.values(p.swapsWith).some((n) => n > 0);
  if (p.passed || refused) return swapped ? 'settled' : 'content';
  return swapped || asked ? 'hunting' : 'open';
}

/** AI 视角：自己的手牌、各对手已知的牌与状态、以及所有看不见的牌 */
interface View {
  pid: number;
  n: number;
  hand: number[];
  opps: number[];
  known: Map<number, Map<number, number>>;
  stance: Map<number, Stance>;
  /** 看不见的牌（牌堆 + 对手未知的牌 + 弃掉的牌） */
  pool: number[];
}

function viewOf(s: GameState, pid: number, mem?: BotMemory): View {
  const hand = s.players[pid].hand;
  const seen = new Set(hand.map((c) => c.id));
  const opps = s.players.filter((p) => p.id !== pid).map((p) => p.id);
  const known = new Map<number, Map<number, number>>();
  for (const o of opps) {
    const k = new Map<number, number>();
    for (const [idx, c] of mem?.known(pid, o) ?? []) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      k.set(idx, encode(c));
    }
    known.set(o, k);
  }
  return {
    pid,
    n: s.players.length,
    hand: hand.map(encode),
    opps,
    known,
    stance: new Map(opps.map((o) => [o, stanceOf(s, o)])),
    pool: makeDeck()
      .filter((c) => !seen.has(c.id))
      .map(encode),
  };
}

const JOKER = encode({ id: '', rank: 14, suit: null });

const V: FastValue = { strength: 0, power: 0, payout: 0 };

/** 一般人拿到多大的牌力就不再换：人越多，赢下来需要的牌越大 */
function keepAt(n: number): number {
  return n <= 3 ? 3 : n <= 5 ? 4 : 5;
}

/** 从牌池里随机抽一张 */
function drawFrom(pool: number[], rng: () => number): number {
  return pool[Math.floor(rng() * pool.length)];
}

/**
 * 推测对手摊牌时的手牌，写进 h。
 * strong（一张没换就满意）：多半真有好牌，重抽几次直到够好。
 * 其余的人不管是摸牌堆还是找人换，最后都相当于「不够好就挑一张换掉」。
 */
function guessHand(
  h: number[],
  strong: boolean,
  pool: number[],
  keep: number,
  rng: () => number,
): void {
  let good = false;
  for (let tries = strong ? 7 : 1; tries > 0 && !good; tries--) {
    for (let i = 0; i < 5; i++) {
      let c = drawFrom(pool, rng);
      // 同一手里不重复（两张 Joker 编码相同，允许并存）
      while (c >> 3 !== 14 && h.indexOf(c) >= 0 && h.indexOf(c) < i) c = drawFrom(pool, rng);
      h[i] = c;
    }
    good = evalFast(h, V).power >= keep;
  }
  if (good || strong) return;

  // 弃掉「换掉后平均最好」的那张
  let bestIdx = 0;
  let best = -1;
  for (let i = 0; i < 5; i++) {
    const old = h[i];
    let sum = 0;
    for (let k = 0; k < 8; k++) {
      h[i] = drawFrom(pool, rng);
      sum += Math.min(20, evalFast(h, V).power);
    }
    h[i] = old;
    if (sum > best) {
      best = sum;
      bestIdx = i;
    }
  }
  h[bestIdx] = drawFrom(pool, rng);
}

/** 预先推测好的一批手牌：决策时直接抽，抽到含有我已看见的牌就换一手 */
interface Bank {
  strength: Float64Array;
  payout: Float64Array;
  cards: Uint8Array;
}

const BANK_SIZE = 6000;
const banks = new Map<string, Bank>();

function bankFor(strong: boolean, keep: number): Bank {
  const key = `${strong}:${keep}`;
  let bank = banks.get(key);
  if (!bank) {
    const pool = makeDeck().map(encode);
    bank = {
      strength: new Float64Array(BANK_SIZE),
      payout: new Float64Array(BANK_SIZE),
      cards: new Uint8Array(BANK_SIZE * 5),
    };
    const h = [0, 0, 0, 0, 0];
    for (let i = 0; i < BANK_SIZE; i++) {
      guessHand(h, strong, pool, keep, Math.random);
      evalFast(h, V);
      bank.strength[i] = V.strength;
      bank.payout[i] = V.payout;
      bank.cards.set(h, i * 5);
    }
    banks.set(key, bank);
  }
  return bank;
}

/** 最强对手的分布：给定我的牌，直接查出摊牌的期望得分 */
interface Field {
  n: number;
  /** 升序 */
  strength: Float64Array;
  /** 第 i 名及更强者的赔分之和 */
  payFrom: Float64Array;
}

function fieldOf(v: View, opts: AiOptions): Field {
  const rng = opts.rng ?? Math.random;
  const samples = opts.samples ?? DEFAULT_SAMPLES;
  const keep = keepAt(v.n);
  /** 每种牌还剩几张没露面 */
  const unseen = new Uint8Array(128);
  for (const c of v.pool) unseen[c]++;
  const h = [0, 0, 0, 0, 0];
  const worlds = Array.from({ length: samples }, () => ({ strength: -1, payout: 0 }));
  for (const o of v.opps) {
    const known = v.known.get(o)!;
    const bank = bankFor(v.stance.get(o) === 'content', keep);
    for (const top of worlds) {
      let at = 0;
      let clear = false;
      while (!clear) {
        at = Math.floor(rng() * BANK_SIZE) * 5;
        clear = true;
        let jokers = 0;
        for (let k = at; k < at + 5; k++) {
          const c = bank.cards[k];
          if (c === JOKER) jokers++;
          if (unseen[c] === 0 || jokers > unseen[JOKER]) clear = false;
        }
      }
      if (known.size > 0) {
        // 记得他手里某几张是什么：换上去重新估
        for (let k = 0; k < 5; k++) h[k] = known.get(k) ?? bank.cards[at + k];
        evalFast(h, V);
      } else {
        V.strength = bank.strength[at / 5];
        V.payout = bank.payout[at / 5];
      }
      if (V.strength > top.strength) {
        top.strength = V.strength;
        top.payout = V.payout;
      }
    }
  }
  worlds.sort((a, b) => a.strength - b.strength);
  const payFrom = new Float64Array(samples + 1);
  for (let i = samples - 1; i >= 0; i--) payFrom[i] = payFrom[i + 1] + worlds[i].payout;
  return { n: v.n, strength: Float64Array.from(worlds, (w) => w.strength), payFrom };
}

/** 以这样的大小和赔分摊牌，平均得多少分 */
function score(f: Field, strength: number, payout: number): number {
  let lo = 0;
  let hi = f.strength.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (f.strength[mid] < strength) lo = mid + 1;
    else hi = mid;
  }
  return (lo * payout * (f.n - 1) - f.payFrom[lo]) / f.strength.length;
}

function valueOf(f: Field, h: number[]): number {
  evalFast(h, V);
  return score(f, V.strength, V.payout);
}

/** 弃第 idx 张、从牌堆摸一张：看不见的牌等可能摸到，逐张算平均 */
function deckValue(v: View, f: Field, idx: number): number {
  const h = v.hand.slice();
  let sum = 0;
  for (const c of v.pool) {
    h[idx] = c;
    sum += valueOf(f, h);
  }
  return sum / v.pool.length;
}

/**
 * 换到不满意时还能再换 k 次的价值，下标为 k（reruns[0] 不存在后续）。
 * 做法：从我现在的牌出发随机换两步，得到一批「半路上的手牌」，再逐层回推
 * 「满意就停、不满意就继续」。
 */
function rerunValues(v: View, f: Field, max: number, rng: () => number): number[] {
  const us: number[] = [];
  const h = v.hand.slice();
  const any = () => v.pool[Math.floor(rng() * v.pool.length)];
  for (let t = 0; t < 300; t++) {
    for (let i = 0; i < 5; i++) h[i] = v.hand[i];
    h[Math.floor(rng() * 5)] = any();
    h[Math.floor(rng() * 5)] = any();
    us.push(valueOf(f, h));
  }
  const out = [-Infinity];
  for (let k = 1; k <= max; k++) {
    out.push(us.reduce((sum, u) => sum + Math.max(u, out[k - 1]), 0) / us.length);
  }
  return out;
}

/** 耐心：每局最多和人换几次。再换下去多半还能更好，但真人没耐心看 */
const PATIENCE = 4;

/** 本局还愿意和人换几次 */
function patienceLeft(s: GameState, pid: number): number {
  return PATIENCE - Object.values(s.players[pid].swapsWith).reduce((a, b) => a + b, 0);
}

/** 这次换完之后，还能指望再换成几次：每个对手剩余次数 × 答应的可能性 */
function swapsAfter(s: GameState, v: View): number {
  // 已结束的人不能再主动找人，只能等别人来找
  if (s.players[v.pid].passed) return 0;
  let sum = -1;
  for (const o of eligibleTargets(s, v.pid)) {
    sum += (2 - (s.players[v.pid].swapsWith[o] ?? 0)) * ACCEPT[v.stance.get(o)!];
  }
  return Math.max(0, Math.min(patienceLeft(s, v.pid) - 1, sum));
}

/**
 * 与人互换一次的价值。我拿到 gains 中的一张（已知位置就是那一张，否则等可能），
 * 对方看不见我的牌，等于随机拿走 5 张中的一张。换完不满意，还能继续换 left 次。
 */
function swapValue(v: View, f: Field, gains: number[], reruns: number[], left: number): number {
  const whole = Math.floor(left);
  const part = left - whole;
  const h = v.hand.slice();
  let sum = 0;
  for (let lose = 0; lose < 5; lose++) {
    for (const c of gains) {
      h[lose] = c;
      const u = valueOf(f, h);
      const a = Math.max(u, reruns[whole]);
      sum += part > 0 ? a + part * (Math.max(u, reruns[whole + 1]) - a) : a;
    }
    h[lose] = v.hand[lose];
  }
  return sum / (5 * gains.length);
}

/** 我从 target 手里能暗选的位置：已知位置各算一项；未知位置都一样，只算一项（null） */
function pickCandidates(v: View, target: number): (number | null)[] {
  const k = v.known.get(target)!;
  const out: (number | null)[] = [...k.keys()].sort((a, b) => a - b);
  if (k.size < 5) out.push(null);
  return out;
}

function gainsAt(v: View, target: number, pos: number | null): number[] {
  return pos === null ? v.pool : [v.known.get(target)!.get(pos)!];
}

function randomOf<T>(arr: T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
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
  const v = viewOf(s, pid, mem);
  const f = fieldOf(v, opts);

  // 不找人：停手，或弃一张去牌堆摸
  let alone: AiAction = { type: 'pass' };
  let aloneValue = valueOf(f, v.hand);
  if (canDeckSwap(s, pid)) {
    const q = v.hand.map((_, i) => deckValue(v, f, i));
    const i = argmax(q);
    if (q[i] > aloneValue + MARGIN) {
      alone = { type: 'deckSwap', cardId: p.hand[i].id };
      aloneValue = q[i];
    }
  }

  // 找人换：被拒绝没有损失（牌堆还能用），所以只要换成了更好就值得问
  const targets = eligibleTargets(s, pid);
  if (targets.length === 0 || patienceLeft(s, pid) <= 0) return alone;
  const left = swapsAfter(s, v);
  const reruns = rerunValues(v, f, Math.ceil(left) + 1, rng);
  const blind = swapValue(v, f, v.pool, reruns, left);
  const free = new Set(availableTargets(s, pid));
  const best = targets
    .map((o) => {
      const values = pickCandidates(v, o).map((pos) =>
        pos === null ? blind : swapValue(v, f, gainsAt(v, o, pos), reruns, left),
      );
      return { o, gain: Math.max(...values) - aloneValue, yes: ACCEPT[v.stance.get(o)!] };
    })
    // 明显不会答应的人不去打扰
    .filter((x) => x.gain > MARGIN && x.yes >= 0.1)
    .map((x) => ({ ...x, rank: x.gain * x.yes * (1 + rng() * 0.2) }))
    .sort((a, b) => b.rank - a.rank);
  if (best.length === 0) return alone;
  const now = best.find((x) => free.has(x.o));
  return now ? { type: 'request', to: now.o } : { type: 'wait' };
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
  let pos = cands[0];
  if (cands.length > 1) {
    const f = fieldOf(v, opts);
    const left = swapsAfter(s, v);
    const reruns = rerunValues(v, f, Math.ceil(left) + 1, rng);
    pos = cands[argmax(cands.map((c) => swapValue(v, f, gainsAt(v, otherId, c), reruns, left)))];
  }
  if (pos === null) {
    const k = v.known.get(otherId)!;
    pos = randomOf(
      [0, 1, 2, 3, 4].filter((i) => !k.has(i)),
      rng,
    );
  }
  return other.hand[pos].id;
}

/** 是否接受别人发来的交换请求：接受后的期望得分是否高于拒绝（拒绝后还能摸牌） */
export function aiRespond(
  s: GameState,
  pid: number,
  mem?: BotMemory,
  opts: AiOptions = {},
): boolean {
  const p = s.players[pid];
  const ses = s.sessions.find((x) => x.stage === 'pending' && x.to === pid);
  if (!ses || patienceLeft(s, pid) <= 0) return false;
  const v = viewOf(s, pid, mem);
  const f = fieldOf(v, opts);

  let decline = valueOf(f, v.hand);
  if (!p.hasActed && !p.passed && s.deck.length > 0) {
    decline = Math.max(decline, ...v.hand.map((_, i) => deckValue(v, f, i)));
  }
  const left = swapsAfter(s, v);
  const reruns = rerunValues(v, f, Math.ceil(left) + 1, opts.rng ?? Math.random);
  const accept = Math.max(
    ...pickCandidates(v, ses.from).map((c) =>
      swapValue(v, f, gainsAt(v, ses.from, c), reruns, left),
    ),
  );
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
  const f = fieldOf(v, opts);
  // 平局时比的是整手 5 张，与拆法无关：只替换大小里的牌力部分
  evalFast(v.hand, V);
  const tieBreak = V.strength % POWER_UNIT;
  const q = cands.map((ids) => {
    const ev = evaluateChosen(hand, ids);
    return score(f, ev.power * POWER_UNIT + tieBreak, ev.payout);
  });
  return cands[argmax(q)];
}
