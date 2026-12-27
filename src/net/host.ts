import Peer, { DataConnection } from 'peerjs';
import { createGame, doReturn, GameState, markSeatAi, startRound } from '../engine/game';
import { applyAction } from './apply';
import { makeRoomCode, peerIdForCode } from './code';
import { ClientMsg, HostMsg, LobbyView, NetMsgKey } from './protocol';
import { viewFor } from './view';

const MAX_PLAYERS = 8;
const MIN_PLAYERS = 3;
/** 建房等这么久还没连上信令服务器，就当作连不上 */
const OPEN_TIMEOUT_MS = 12000;
/** 信令断开后隔多久重连：每次翻倍，封顶 */
const RETRY_MS = 1000;
const RETRY_MAX_MS = 15000;

export interface HostEvents {
  onOpen: (code: string) => void;
  onLobby: (lobby: LobbyView) => void;
  onState: (state: GameState) => void;
  onError: (msg: NetMsgKey) => void;
}

interface Seat {
  name: string;
  kind: 'host' | 'remote' | 'ai';
  conn?: DataConnection;
  connected: boolean;
  /** 远端座位凭证：掉线后凭它重回原座位（只发给该座位本人） */
  token?: string;
}

function makeToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

/** 房主会话：权威游戏状态、连接管理、动作校验、脱敏广播 */
export class HostSession {
  code = '';
  state: GameState | null = null;
  private peer: Peer | null = null;
  private seats: Seat[];
  private ev: HostEvents;
  private closed = false;
  /** AI 昵称与无名玩家的兜底昵称：按房主当前语言给一套 */
  private aiNames: string[];
  private fallbackName: string;

  constructor(hostName: string, ev: HostEvents, names: { ai: string[]; fallback: string }) {
    this.ev = ev;
    this.aiNames = names.ai;
    this.fallbackName = names.fallback;
    this.seats = [{ name: hostName, kind: 'host', connected: true }];
    this.open(0);
  }

  /** PeerJS id 撞车时换码重试 */
  private open(attempt: number) {
    const code = makeRoomCode();
    const peer = new Peer(peerIdForCode(code));
    this.peer = peer;
    let retry = RETRY_MS;
    const giveUp = () => {
      if (this.closed || this.code || this.peer !== peer) return;
      this.closed = true; // 迟到的「连上了」不能再把人拉进一个已经放弃的房间
      peer.destroy();
      this.ev.onError('net.serviceFail');
    };
    const timer = setTimeout(giveUp, OPEN_TIMEOUT_MS);
    peer.on('open', () => {
      clearTimeout(timer);
      if (this.closed) return;
      retry = RETRY_MS;
      if (this.code) return; // 断线重连成功：房间照旧
      this.code = code;
      this.ev.onOpen(code);
      this.ev.onLobby(this.lobbyView());
    });
    peer.on('error', (err) => {
      if (this.code) return; // 房间已开：信令断了由下面的 disconnected 重连
      clearTimeout(timer);
      const type = (err as { type?: string }).type;
      if (type === 'unavailable-id' && attempt < 3 && !this.closed) {
        peer.destroy();
        this.open(attempt + 1);
        return;
      }
      giveUp();
    });
    // 信令只管「介绍认识」，断了不影响已经连上的人；但不接回来，新朋友进不来、
    // 掉线的人也回不来。手机上切出去发个房间码就会断，所以要一直重试
    peer.on('disconnected', () => {
      if (!this.code || this.closed) return;
      setTimeout(() => {
        if (!this.closed && peer.disconnected && !peer.destroyed) peer.reconnect();
      }, retry);
      retry = Math.min(retry * 2, RETRY_MAX_MS);
    });
    peer.on('connection', (conn) => {
      conn.on('data', (d) => this.handleMsg(conn, d as ClientMsg));
      conn.on('close', () => this.handleDrop(conn));
      conn.on('error', () => this.handleDrop(conn));
    });
  }

  private seatOf(conn: DataConnection): number {
    return this.seats.findIndex((s) => s.conn === conn);
  }

  private handleMsg(conn: DataConnection, msg: ClientMsg) {
    if (this.closed) return; // 解散后还在路上的消息
    if (msg.t === 'hello') {
      if (this.seatOf(conn) >= 0) return;
      if (this.state) return this.rejoin(conn, msg.token);
      if (this.seats.length >= MAX_PLAYERS) return this.reject(conn, 'net.roomFull');
      const base = String(msg.name || this.fallbackName).slice(0, 12);
      let name = base;
      for (let n = 2; this.seats.some((s) => s.name === name); n++) name = `${base}${n}`;
      const token = makeToken();
      this.seats.push({ name, kind: 'remote', conn, connected: true, token });
      this.send(conn, { t: 'welcome', seat: this.seats.length - 1, token });
      this.pushLobby();
      return;
    }
    if (msg.t === 'action') {
      const seat = this.seatOf(conn);
      if (seat < 0 || !this.state) return;
      if (msg.a.k === 'nextRound') return; // 开下一局仅限房主
      const a = msg.a;
      this.apply((g) => applyAction(g, seat, a));
    }
  }

  /** 开局后只接受凭证有效的老玩家：接回原座位，收回 AI 代打 */
  private rejoin(conn: DataConnection, token?: string) {
    const seat = token ? this.seats.findIndex((x) => x.kind === 'remote' && x.token === token) : -1;
    if (seat < 0) return this.reject(conn, 'net.started');
    const old = this.seats[seat].conn;
    if (old) {
      // 同一凭证在别处还连着（比如开了新标签页）：新的接手，旧的断开
      this.seats[seat].conn = undefined;
      this.send(old, { t: 'roomClosed', msg: 'net.replaced' });
      setTimeout(() => old.close(), 300);
    }
    this.seats[seat].conn = conn;
    this.seats[seat].connected = true;
    this.send(conn, { t: 'welcome', seat, token: token! });
    this.apply((g) => doReturn(g, seat));
  }

  private reject(conn: DataConnection, msg: NetMsgKey) {
    this.send(conn, { t: 'error', msg });
    setTimeout(() => conn.close(), 300);
  }

  private handleDrop(conn: DataConnection) {
    const seat = this.seatOf(conn);
    if (seat < 0 || this.closed) return;
    if (!this.state) {
      // 大厅阶段直接移除
      this.seats.splice(seat, 1);
      this.pushLobby();
      return;
    }
    // 局中掉线：AI 接管
    this.seats[seat].connected = false;
    this.seats[seat].conn = undefined;
    this.apply((g) => markSeatAi(g, seat));
  }

  private send(conn: DataConnection, msg: HostMsg) {
    if (conn.open) conn.send(msg);
  }

  private remotes(): { seat: number; conn: DataConnection }[] {
    return this.seats.flatMap((s, i) => (s.conn ? [{ seat: i, conn: s.conn }] : []));
  }

  lobbyView(): LobbyView {
    return {
      code: this.code,
      players: this.seats.map((s) => ({ name: s.name, kind: s.kind, connected: s.connected })),
      canStart: this.seats.length >= MIN_PLAYERS && this.seats.length <= MAX_PLAYERS,
      maxPlayers: MAX_PLAYERS,
    };
  }

  private pushLobby() {
    const lobby = this.lobbyView();
    this.ev.onLobby(lobby);
    for (const { conn } of this.remotes()) this.send(conn, { t: 'lobby', lobby });
  }

  addAi() {
    if (this.state || this.seats.length >= MAX_PLAYERS) return;
    const used = new Set(this.seats.map((s) => s.name));
    const name = this.aiNames.find((n) => !used.has(n)) ?? `AI-${this.seats.length}`;
    this.seats.push({ name, kind: 'ai', connected: true });
    this.pushLobby();
  }

  /** 大厅中移除座位：AI 直接移除；远端玩家通知后踢出 */
  removeSeat(index: number) {
    if (this.state) return;
    const seat = this.seats[index];
    if (!seat || seat.kind === 'host') return;
    if (seat.kind === 'remote' && seat.conn) {
      this.send(seat.conn, { t: 'roomClosed', msg: 'net.kicked' });
      const conn = seat.conn;
      seat.conn = undefined; // 防止 close 事件触发 handleDrop 重复处理
      setTimeout(() => conn.close(), 300);
    }
    this.seats.splice(index, 1);
    this.pushLobby();
  }

  startGame() {
    if (this.state || this.seats.length < MIN_PLAYERS) return;
    const humanSeats = this.seats.flatMap((s, i) => (s.kind === 'ai' ? [] : [i]));
    this.state = createGame(
      this.seats.map((s) => s.name),
      humanSeats,
    );
    this.broadcast();
  }

  nextRound() {
    if (this.state?.phase === 'showdown') this.apply(startRound);
  }

  /** 房主本地动作与 AI 驱动的统一入口：应用后广播 */
  apply(fn: (g: GameState) => GameState) {
    if (!this.state) return;
    this.state = fn(this.state);
    this.broadcast();
  }

  private broadcast() {
    if (!this.state) return;
    this.ev.onState(this.state);
    for (const { seat, conn } of this.remotes()) {
      this.send(conn, { t: 'state', seat, view: viewFor(this.state, seat) });
    }
  }

  close() {
    this.closed = true;
    for (const { conn } of this.remotes()) {
      this.send(conn, { t: 'roomClosed', msg: 'net.hostDisbanded' });
    }
    setTimeout(() => this.peer?.destroy(), 300);
  }
}
