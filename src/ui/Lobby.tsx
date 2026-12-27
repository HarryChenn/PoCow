import { CSSProperties, useState } from 'react';
import { Check, Copy, LogOut, Play, Plus, X } from 'lucide-react';
import { LobbyView } from '../net/protocol';
import { useI18n } from '../i18n';
import { Suit } from '../engine/cards';
import { Front, IconBtn } from './bits';
import { SUIT_PATH } from './CardFace';
import { RulesPanel } from './RulesPanel';

interface Props {
  lobby: LobbyView;
  isHost: boolean;
  onAddAi?: () => void;
  /** 移除座位：AI 或踢出远端玩家（仅房主） */
  onRemove?: (index: number) => void;
  onStart?: () => void;
  onLeave: () => void;
  leaveLabel: string;
}

/** 房间码正好五位，就像发到桌上的一手牌 */
const CODE_SUITS: Suit[] = ['S', 'H', 'C', 'D', 'S'];

function CodeCard({ char, suit, i }: { char: string; suit: Suit; i: number }) {
  const mark = (
    <svg className="card-suit" viewBox="0 0 24 24" aria-hidden="true">
      <path d={SUIT_PATH[suit]} fill="currentColor" />
    </svg>
  );
  return (
    <span
      className={`card ${suit === 'H' || suit === 'D' ? 'card-red' : 'card-black'}`}
      style={{ '--i': i - 2 } as CSSProperties}
    >
      <span className="card-index">{mark}</span>
      <span className="card-letter">{char}</span>
      <span className="card-index card-index-low">{mark}</span>
    </span>
  );
}

export function Lobby({ lobby, isHost, onAddAi, onRemove, onStart, onLeave, leaveLabel }: Props) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const full = lobby.players.length >= lobby.maxPlayers;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(lobby.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* 剪贴板不可用时忽略：房间码能直接选中 */
    }
  };

  return (
    <>
      <Front
        onRules={() => setShowRules(true)}
        nav={
          <IconBtn label={leaveLabel} onClick={onLeave}>
            <LogOut />
          </IconBtn>
        }
        table={
          <div className="spread">
            <p>{t('home.roomCode')}</p>
            <div className="lobby-code" role="img" aria-label={lobby.code}>
              {[...lobby.code].map((c, i) => (
                <CodeCard key={i} char={c} suit={CODE_SUITS[i % 5]} i={i} />
              ))}
            </div>
            <button className="pill light" onClick={copyCode}>
              {copied ? <Check /> : <Copy />}
              {t(copied ? 'lobby.copied' : 'lobby.copyCode')}
            </button>
            <p>{t('lobby.shareHint')}</p>
          </div>
        }
      >
        <div className="bar">
          <h1 className="title">
            {t('lobby.seats', { n: lobby.players.length, max: lobby.maxPlayers })}
          </h1>
          {isHost && !full && (
            <button className="text" onClick={onAddAi}>
              <Plus />
              {t('lobby.addAi')}
            </button>
          )}
        </div>
        <ul className="players">
          {lobby.players.map((p, i) => (
            <li key={i}>
              <strong>{p.name}</strong>
              {p.kind !== 'remote' && <span className="tag">{t(`lobby.kind.${p.kind}`)}</span>}
              {!p.connected && <span className="tag">{t('lobby.disconnected')}</span>}
              {isHost && p.kind !== 'host' && (
                <IconBtn
                  label={`${t(p.kind === 'ai' ? 'lobby.remove' : 'lobby.kick')} ${p.name}`}
                  onClick={() => onRemove?.(i)}
                >
                  <X />
                </IconBtn>
              )}
            </li>
          ))}
        </ul>
        {isHost && (
          <button className="start" disabled={!lobby.canStart} onClick={onStart}>
            <span className="go">
              <Play />
            </span>
            {t('lobby.start')}
          </button>
        )}
        <p className="note" aria-live="polite">
          {isHost ? !lobby.canStart && t('lobby.needPlayers') : t('lobby.waitHost')}
        </p>
      </Front>
      {showRules && <RulesPanel onClose={() => setShowRules(false)} />}
    </>
  );
}
