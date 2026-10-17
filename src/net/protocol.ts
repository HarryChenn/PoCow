import { GameState } from '../engine/game';
import { Key } from '../i18n/dict';

/** 联机提示用文案键：跨网络传键而非文案，收到的一方按自己的语言渲染 */
export type NetMsgKey = Extract<Key, `net.${string}`>;

/** 玩家动作（客户端 → 房主；本地模式也用同一套） */
export type PlayerAction =
  | { k: 'pass' }
  | { k: 'deckSwap'; cardId: string }
  | { k: 'request'; to: number }
  | { k: 'respond'; accept: boolean }
  /** 选对方的牌按位置索引（对方手牌是暗的，避免泄露真实牌面 id） */
  | { k: 'pick'; index: number }
  /** 拆分阶段：提交自选的 3 张底牌（自己的牌，真实 id） */
  | { k: 'arrange'; bottomIds: string[] }
  | { k: 'nextRound' }
  /** 暂时离桌（AI 代打）/ 回到座位 */
  | { k: 'away' }
  | { k: 'back' };

export interface LobbyPlayer {
  name: string;
  kind: 'host' | 'remote' | 'ai';
  connected: boolean;
}

export interface LobbyView {
  code: string;
  players: LobbyPlayer[];
  canStart: boolean;
  maxPlayers: number;
}

/** 客户端收到的脱敏视图：与 GameState 同构，deck 换成 deckCount，他人手牌为掩码牌 */
export type GameView = Omit<GameState, 'deck'> & { deckCount: number };

export type ClientMsg =
  /** token：之前在这个房间拿到的座位凭证，带上即可在开局后重回原座位 */
  | { t: 'hello'; name: string; token?: string }
  | { t: 'action'; a: PlayerAction };

export type HostMsg =
  | { t: 'welcome'; seat: number; token: string }
  | { t: 'lobby'; lobby: LobbyView }
  | { t: 'state'; seat: number; view: GameView }
  | { t: 'error'; msg: NetMsgKey }
  | { t: 'roomClosed'; msg: NetMsgKey };
