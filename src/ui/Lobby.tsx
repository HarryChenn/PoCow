import { useState } from 'react';
import { Check, Copy, LogOut, Play, Plus, X } from 'lucide-react';
import { LobbyView } from '../net/protocol';
import { useI18n } from '../i18n';
import { IconBtn, Nav } from './bits';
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
    <main className="page">
      <Nav onRules={() => setShowRules(true)}>
        <IconBtn label={leaveLabel} onClick={onLeave}>
          <LogOut />
        </IconBtn>
      </Nav>

      <div className="split lobby">
        <div className="about">
          <p className="lead">{t('home.roomCode')}</p>
          <h1 className="title">
            <span className="lobby-code">{lobby.code}</span>
            <IconBtn label={t(copied ? 'lobby.copied' : 'lobby.copyCode')} onClick={copyCode}>
              {copied ? <Check /> : <Copy />}
            </IconBtn>
          </h1>
          <p className="lead">{t('lobby.shareHint')}</p>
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
        </div>

        <section>
          <div className="bar">
            <h2>{t('lobby.seats', { n: lobby.players.length, max: lobby.maxPlayers })}</h2>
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
        </section>
      </div>

      {showRules && <RulesPanel onClose={() => setShowRules(false)} />}
    </main>
  );
}
