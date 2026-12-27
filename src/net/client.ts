import Peer, { DataConnection } from 'peerjs';
import { normalizeCode, peerIdForCode } from './code';
import { ClientMsg, GameView, HostMsg, LobbyView, NetMsgKey, PlayerAction } from './protocol';

export interface ClientEvents {
  onLobby: (lobby: LobbyView) => void;
  onState: (seat: number, view: GameView) => void;
  /** 加入失败 / 被拒 / 房主断开，均回到首页并展示原因（文案键，由 UI 本地化） */
  onClosed: (msg: NetMsgKey) => void;
}

const JOIN_TIMEOUT_MS = 12000;
const REJOIN_KEY = 'pocow-rejoin';
/** 凭证保留时长：超过就当作这局早已结束 */
const REJOIN_TTL_MS = 12 * 60 * 60 * 1000;

/** 上次加入的房间与座位凭证：中途离开或掉线后，凭它回到原座位 */
export interface RejoinTicket {
  code: string;
  token: string;
  at: number;
}

export function loadRejoin(): RejoinTicket | null {
  try {
    const t = JSON.parse(localStorage.getItem(REJOIN_KEY) ?? 'null') as RejoinTicket | null;
    if (t && Date.now() - t.at < REJOIN_TTL_MS) return t;
  } catch {
    // 存储不可用或内容损坏：当作没有
  }
  return null;
}

function saveRejoin(t: RejoinTicket | null) {
  try {
    if (t) localStorage.setItem(REJOIN_KEY, JSON.stringify(t));
    else localStorage.removeItem(REJOIN_KEY);
  } catch {
    // 存不了就只是不能断线重连，不影响本局
  }
}

/** 这些原因说明座位已经不存在了，凭证作废 */
const TICKET_DEAD: NetMsgKey[] = ['net.kicked', 'net.hostDisbanded', 'net.noRoom', 'net.started'];

/** 加入者会话：连接房主、发动作、收脱敏视图 */
export class ClientSession {
  seat = -1;
  private peer: Peer;
  private conn: DataConnection | null = null;
  private ev: ClientEvents;
  private welcomed = false;
  private ended = false;

  constructor(code: string, name: string, ev: ClientEvents) {
    this.ev = ev;
    this.peer = new Peer();
    const timer = setTimeout(() => {
      if (!this.welcomed) this.fail('net.timeout');
    }, JOIN_TIMEOUT_MS);

    const roomCode = normalizeCode(code);
    const ticket = loadRejoin();
    const token = ticket?.code === roomCode ? ticket.token : undefined;
    // 只连一次：信令断开重连也会再触发 open，不能重复报到
    this.peer.once('open', () => {
      const conn = this.peer.connect(peerIdForCode(roomCode), { reliable: true });
      this.conn = conn;
      conn.on('open', () => conn.send({ t: 'hello', name, token } satisfies ClientMsg));
      conn.on('data', (d) => {
        const m = d as HostMsg;
        if (m.t === 'welcome') {
          this.welcomed = true;
          clearTimeout(timer);
          this.seat = m.seat;
          saveRejoin({ code: roomCode, token: m.token, at: Date.now() });
          return;
        }
        if (m.t === 'lobby') return this.ev.onLobby(m.lobby);
        if (m.t === 'state') {
          this.seat = m.seat;
          return this.ev.onState(m.seat, m.view);
        }
        if (m.t === 'error' || m.t === 'roomClosed') this.fail(m.msg);
      });
      conn.on('close', () => this.fail('net.hostClosed'));
      conn.on('error', () => this.fail('net.connError'));
    });
    this.peer.on('error', (err) => {
      // 入座以后牌局走点对点连接，信令断了照样能打；真断线由 conn 的 close / error 报
      if (this.welcomed) return;
      const type = (err as { type?: string }).type;
      this.fail(
        type === 'peer-unavailable' ? 'net.noRoom' : 'net.serviceFail',
      );
    });
  }

  private fail(msg: NetMsgKey) {
    if (this.ended) return;
    this.ended = true;
    if (TICKET_DEAD.includes(msg)) saveRejoin(null);
    this.ev.onClosed(msg);
    this.peer.destroy();
  }

  send(a: PlayerAction) {
    if (this.conn?.open) this.conn.send({ t: 'action', a });
  }

  leave() {
    this.ended = true;
    this.peer.destroy();
  }
}
