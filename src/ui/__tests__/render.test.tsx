import { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nProvider } from '../../i18n';
import { HomeScreen } from '../HomeScreen';
import { RulesPanel } from '../RulesPanel';
import { GameTable } from '../GameTable';
import { ExitDialog } from '../ExitDialog';
import { CardView } from '../CardView';
import { Lobby } from '../Lobby';
import { ResultPanel } from '../ResultPanel';
import {
  createGame,
  doArrange,
  doDeckSwap,
  doPass,
  doRequest,
  doRespond,
  doStepAway,
  GameState,
} from '../../engine/game';
import { evaluateHand } from '../../engine/scoring';

// 纯 node 环境（无 jsdom）：只需补一个 localStorage，effect 在 SSR 下不执行
const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
});

function setLang(l: string) {
  localStorage.setItem('pocow-lang', l);
}
const noop = () => {};

function html(node: ReactNode) {
  return renderToStaticMarkup(<I18nProvider>{node}</I18nProvider>);
}

/** 语言切换键上写的是另一种语言，查残留中文时要排除 */
function withoutSwitcher(out: string) {
  return out.replace(/<button class="ic lang"[\s\S]*?<\/button>/g, '');
}

/** 走到摊牌：全员结束换牌 → 每人提交前 3 张作底牌 */
function toShowdown(): GameState {
  let g = createGame(['Ann', 'Bob', 'Cid'], [0, 1, 2]);
  for (let i = 0; i < 3; i++) g = doPass(g, i);
  expect(g.phase).toBe('arrange');
  for (let i = 0; i < 3; i++) {
    g = doArrange(g, i, g.players[i].hand.slice(0, 3).map((c) => c.id));
  }
  expect(g.phase).toBe('showdown');
  return g;
}

const count = (out: string, needle: string) => out.split(needle).length - 1;

describe('整屏渲染双语快照', () => {
  const table = (g: GameState) =>
    html(
      <GameTable state={g} myId={0} onAction={noop} canNextRound exitLabel="Back" exitNote="note" onExit={noop} />,
    );

  for (const [lang, probe, absent] of [
    ['en', ['Start Solo', 'Play with Friends', 'How to Play'], /[一-鿿]/],
    ['zh', ['单机开局', '和朋友联机', '查看规则'], /Start Solo/],
  ] as const) {
    it(`首页 ${lang}`, () => {
      setLang(lang);
      const out = html(<HomeScreen onSolo={noop} onCreate={noop} onJoin={noop} busy={null} error={null} />);
      for (const p of probe) expect(out).toContain(p);
      expect(withoutSwitcher(out)).not.toMatch(absent);
    });
  }

  it('规则三页 en 无中文残留、无未翻译键名，粗体标记已解析', () => {
    setLang('en');
    for (const [tab, probe] of [
      ['win', 'Winner takes all'],
      ['hands', 'Four of a kind'],
      ['swap', 'Discard 1'],
    ] as const) {
      const out = html(<RulesPanel onClose={noop} initialTab={tab} />);
      expect(out).toContain(probe);
      expect(out).toContain('<b>');
      expect(out).not.toContain('**');
      expect(out).not.toMatch(/[一-鿿]/);
      expect(out).not.toMatch(/(rules|niu|eval|detail)\.[a-zA-Z]/);
    }
  });

  it('牌型表标出自己的牌在哪一行；不传手牌就不标', () => {
    setLang('zh');
    const hand = createGame(['Ann', 'Bob', 'Cid'], [0]).players[0].hand;
    const out = html(<RulesPanel onClose={noop} initialTab="hands" hand={hand} />);
    expect(out.split('你的牌').length - 1).toBe(1);
    expect(html(<RulesPanel onClose={noop} initialTab="hands" />)).not.toContain('你的牌');
  });

  it('选底牌：凑不成牛就不让人白找，直接亮牌', () => {
    setLang('en');
    const start = createGame(['Ann', 'Bob', 'Cid'], [0]);
    start.players[0].hand = [2, 3, 4, 6, 8].map((rank, i) => ({
      id: `x${rank}`,
      rank,
      suit: 'SHDCS'[i] as 'S',
    }));
    let g = start;
    for (let i = 0; i < 3; i++) g = doPass(g, i);
    const out = table(g);
    expect(out).toContain('Show Hand');
    expect(out).not.toContain('selectable');
  });

  it('牌桌 + 摊牌面板 en 无中文残留、无未翻译键名', () => {
    setLang('en');
    const g = toShowdown();
    const out = html(
      <GameTable state={g} myId={0} onAction={noop} canNextRound exitLabel="Back" exitNote="note" onExit={noop} />,
    );
    expect(out).toContain('Showdown');
    expect(withoutSwitcher(out)).not.toMatch(/[一-鿿]/);
    expect(out).not.toMatch(/(table|log|eval|detail|showdown)\.[a-zA-Z]/);
  });

  it('牌桌 zh 正常显示中文', () => {
    setLang('zh');
    const g = toShowdown();
    const out = html(
      <GameTable state={g} myId={0} onAction={noop} canNextRound exitLabel="返回" exitNote="note" onExit={noop} />,
    );
    expect(out).toContain('摊牌');
    expect(out).not.toMatch(/(table|log|eval|detail|showdown)\.[a-zA-Z]/);
  });

  it('摊牌：对手的牌在座位上翻开，揭晓之前不给看明细、分数不动', () => {
    setLang('en');
    const out = table(toShowdown());
    // 两家各 5 张，正反两面
    expect(count(out, 'flip-inner')).toBe(10);
    expect(out).toMatch(/<button class="pill light" disabled=""[^>]*>Breakdown/);
    expect(out).toMatch(/data-chips="1".*?<b>0<\/b>/);
  });

  it('本局明细：每家的拆法、算法和累计分，双语无残留', () => {
    const g = toShowdown();
    for (const [lang, title] of [['en', 'Breakdown'], ['zh', '本局明细']]) {
      setLang(lang);
      const out = html(<ResultPanel state={g} myId={0} onClose={noop} />);
      expect(out).toContain(title);
      expect(count(out, '<li')).toBe(3);
      expect(count(out, 'class="won"')).toBe(g.result!.winners.length);
      expect(out).not.toMatch(/(eval|detail|showdown|rules)\.[a-zA-Z]/);
      if (lang === 'en') expect(out).not.toMatch(/[一-鿿]/);
    }
  });

  it('本局明细：两家都是对子，写明凭什么一家赢；没打平的不写', () => {
    const g = toShowdown();
    const card = (rank: number, suit: 'S' | 'H' | 'D' | 'C') => ({ id: `${rank}${suit}`, rank, suit });
    const hands = [
      [card(13, 'S'), card(4, 'S'), card(6, 'H'), card(2, 'S'), card(2, 'H')],
      [card(13, 'H'), card(4, 'D'), card(6, 'C'), card(3, 'S'), card(3, 'H')],
      [card(1, 'S'), card(3, 'D'), card(5, 'D'), card(7, 'C'), card(9, 'H')],
    ];
    g.players.forEach((p, i) => (p.hand = hands[i]));
    g.result = { ...g.result!, evals: hands.map((h) => evaluateHand(h)), winners: [1] };
    setLang('zh');
    const rows = html(<ResultPanel state={g} myId={0} onClose={noop} />).split('<li').slice(1);
    expect(rows[0]).toContain('打平，再比整手 5 张：<strong>一对 2</strong>');
    expect(rows[1]).toContain('打平，再比整手 5 张：<strong>一对 3</strong>');
    expect(rows[2]).not.toContain('打平');
  });

  it('牌面：数字牌几点就几颗点子，对角各一个牌角；王没有花色', () => {
    const art = (rank: number, suit: 'S' | null) =>
      html(<CardView card={{ id: 'x', rank, suit }} />);
    for (let n = 2; n <= 10; n++) {
      const out = art(n, 'S');
      expect(count(out.split('card-art')[1].split('</svg>')[0], '<path')).toBe(n);
      expect(count(out, 'class="card-rank"')).toBe(2);
    }
    expect(art(14, null)).toContain('aria-label="Joker"');
    expect(art(14, null)).not.toContain('card-suit');
  });

  it('大厅：房间码发成五张牌，读屏读到的是整串', () => {
    setLang('en');
    const out = html(
      <Lobby
        lobby={{
          code: 'K7QX2',
          players: [{ name: 'Ann', kind: 'host', connected: true }],
          maxPlayers: 8,
          canStart: false,
        }}
        isHost
        onLeave={noop}
        onStart={noop}
        onAddAi={noop}
        onRemove={noop}
      />,
    );
    expect(out).toContain('aria-label="K7QX2"');
    expect(count(out, 'class="card-letter"')).toBe(5);
    // 点标志回首页
    expect(out).toMatch(/<button class="home" aria-label="Back to Home"/);
  });

  it('收到换牌请求：在手牌上方应答，不弹窗遮挡手牌；结束换牌后仍可应答', () => {
    setLang('en');
    const start = createGame(['Ann', 'Bob', 'Cid'], [0]);
    for (const g of [doRequest(start, 1, 0), doRequest(doPass(start, 0), 1, 0)]) {
      const out = table(g);
      expect(out).toContain('Bob wants to swap');
      expect(out).toContain('No Thanks');
      expect(out).not.toContain('dialog');
      expect(out).not.toContain('I’m Done');
    }
  });

  it('暗选：对手 5 张暗牌在桌面中央可点，且每个牌位的定位标识不重复', () => {
    setLang('en');
    const g = doRespond(doRequest(createGame(['Ann', 'Bob', 'Cid'], [0]), 0, 1), 1, true);
    const out = table(g);
    expect(count(out, 'card selectable card-back')).toBe(5);
    for (let i = 0; i < 5; i++) {
      expect(count(out, `data-slot="stage:${i}"`)).toBe(1);
      expect(count(out, `data-slot="1:${i}"`)).toBe(1);
    }
  });

  it('能换牌的地方都挂着「换牌」：对手和牌堆；选弃牌要先点牌堆', () => {
    setLang('en');
    const out = table(createGame(['Ann', 'Bob', 'Cid'], [0]));
    expect(count(out, 'class="swap seat-swap"')).toBe(2);
    expect(count(out, 'class="swap"')).toBe(1);
    expect(out).toContain('aria-label="Swap with the deck, 39 left"');
  });

  it('桌上只有中间那块说话：对手座位上只有「换牌」或「不换了」', () => {
    setLang('en');
    // 我问 Bob，Bob 不换：中间告诉我，Bob 座位上改成不换了
    const g = doRespond(doRequest(createGame(['Ann', 'Bob', 'Cid'], [0]), 0, 1), 1, false);
    const out = table(g);
    expect(out).toContain('Bob said no. Ask someone else?');
    expect(count(out, 'class="swap seat-swap"')).toBe(1);
    expect(out).toMatch(/<div class="seat-status">Done<\/div>/);
    // 之后我又做了别的事，就不再提
    expect(table(doPass(g, 0))).not.toContain('said no');
  });

  it('凑牛：自己挑，也可以点「帮我挑」；没挑满 3 张不能亮牌', () => {
    setLang('en');
    const g = createGame(['Ann', 'Bob', 'Cid'], [0]);
    g.players[0].hand = [2, 3, 5, 6, 8].map((rank, i) => ({
      id: `x${rank}`,
      rank,
      suit: 'SHDCS'[i] as 'S',
    }));
    const out = table([0, 1, 2].reduce(doPass, g));
    expect(out).toContain('Pick 3 that make 10, 20 or 30');
    expect(out).toContain('Pick for Me');
    expect(out).toMatch(/<button class="pill" disabled="">Show Hand/);
  });

  it('座位状态：可换的显示按钮，换过牌堆的只显示已结束', () => {
    setLang('en');
    const start = createGame(['Ann', 'Bob', 'Cid'], [0]);
    const out = table(doDeckSwap(start, 1, start.players[1].hand[0].id));
    expect(count(out, 'seat-swap')).toBe(1);
    expect(count(out, 'seat-done')).toBe(1);
  });

  it('点左上角返回：确认框写明后果并可留下', () => {
    setLang('en');
    expect(table(createGame(['Ann', 'Bob', 'Cid'], [0]))).toMatch(
      /<button class="ic glass"[^>]*aria-label="Back to Home"/,
    );
    const out = html(
      <ExitDialog note="Room closes." exitLabel="Close Room" stayLabel="Keep Playing" onExit={noop} onClose={noop} />,
    );
    for (const s of ['Room closes.', 'Close Room', 'Keep Playing']) expect(out).toContain(s);
  });

  it('离桌：操作收起，只留「回到座位」，对手看到离桌标记', () => {
    setLang('en');
    const g = doStepAway(createGame(['Ann', 'Bob', 'Cid'], [0, 1]), 0);
    const mine = html(
      <GameTable state={g} myId={0} onAction={noop} canNextRound exitLabel="Back" exitNote="note" onExit={noop} />,
    );
    expect(mine).toContain('I’m Back');
    expect(mine).not.toContain('Step Away');
    expect(mine).not.toContain('class="swap');
    const theirs = html(
      <GameTable state={g} myId={1} onAction={noop} canNextRound exitLabel="Back" exitNote="note" onExit={noop} />,
    );
    expect(theirs).toContain('Step Away');
    expect(theirs).toContain('away-tag');
  });
});
