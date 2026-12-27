import { load, save } from '../storage';

/**
 * 牌桌的声音，全部现场合成，不带音频文件：
 * 牌滑过绒面是一阵沙沙的噪声，翻牌是一声脆响，敲桌子是两下闷响，筹码是一串高音。
 */

let on = load('pocow-sound') !== 'off';
let ctx: AudioContext | null = null;
let hiss: AudioBuffer | null = null;

export const soundOn = () => on;

export function setSound(next: boolean) {
  on = next;
  save('pocow-sound', next ? null : 'off');
}

/** 进了牌桌一定点过按钮，这时才建，浏览器不会拦 */
function audio(): AudioContext | null {
  if (!on || typeof AudioContext === 'undefined' || document.hidden) return null;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** 音量包络：立刻起、很快落 */
function envelope(c: AudioContext, at: number, attack: number, decay: number, peak: number) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  g.connect(c.destination);
  return g;
}

function noise(
  c: AudioContext,
  at: number,
  { from, to = from, q = 0.8, attack = 0.004, decay, peak }: Record<string, number>,
) {
  if (!hiss) {
    hiss = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = c.createBufferSource();
  src.buffer = hiss;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = q;
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(to, at + attack + decay);
  src.connect(f).connect(envelope(c, at, attack, decay, peak));
  // 每次从不同位置取，听着不像同一声
  src.start(at, Math.random() * 0.6, attack + decay + 0.02);
}

function tone(c: AudioContext, at: number, from: number, to: number, decay: number, peak: number) {
  const o = c.createOscillator();
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(to, at + decay);
  o.connect(envelope(c, at, 0.002, decay, peak));
  o.start(at);
  o.stop(at + decay + 0.05);
}

const vary = (x: number, by = 0.12) => x * (1 + (Math.random() * 2 - 1) * by);

/** 一张牌滑过绒面 */
export function slide(delay = 0, volume = 1) {
  const c = audio();
  if (!c) return;
  noise(c, c.currentTime + delay, {
    from: vary(1500),
    to: vary(3600),
    attack: 0.018,
    decay: 0.11,
    peak: 0.16 * volume,
  });
}

/** 翻开一张牌 */
export function flip(delay = 0, volume = 1) {
  const c = audio();
  if (!c) return;
  const at = c.currentTime + delay;
  noise(c, at, { from: vary(3400), q: 1.2, attack: 0.002, decay: 0.03, peak: 0.3 * volume });
  noise(c, at + 0.028, { from: vary(1400), q: 1, attack: 0.002, decay: 0.045, peak: 0.24 * volume });
}

/** 指尖按住一张牌 */
export function tap() {
  const c = audio();
  if (c) noise(c, c.currentTime, { from: vary(1100), q: 1.4, attack: 0.002, decay: 0.03, peak: 0.26 });
}

/** 敲两下桌子：牌桌上的「过」 */
export function knock(volume = 1) {
  const c = audio();
  if (!c) return;
  for (const [delay, v] of [[0, 1], [0.13, 0.8]]) {
    const at = c.currentTime + delay;
    tone(c, at, vary(190, 0.05), 85, 0.09, 0.4 * v * volume);
    noise(c, at, { from: 700, q: 0.7, attack: 0.001, decay: 0.022, peak: 0.3 * v * volume });
  }
}

/** 有人来问：轻轻两声 */
export function ask() {
  const c = audio();
  if (!c) return;
  tone(c, c.currentTime, 660, 650, 0.16, 0.09);
  tone(c, c.currentTime + 0.11, 880, 870, 0.22, 0.08);
}

/** 一把筹码落在一起 */
export function chips(delay = 0, count = 8) {
  const c = audio();
  if (!c) return;
  let at = c.currentTime + delay;
  for (let i = 0; i < count; i++) {
    const f = vary(3900, 0.18);
    tone(c, at, f, f * 0.98, 0.05, 0.07);
    tone(c, at, f * 1.51, f * 1.49, 0.035, 0.045);
    at += 0.028 + Math.random() * 0.05;
  }
}
