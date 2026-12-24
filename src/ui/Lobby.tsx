import { useState } from 'react';
import { LobbyView } from '../net/protocol';
import { LangSwitch, useI18n } from '../i18n';
import { LeaveIcon } from './icons';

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
  const full = lobby.players.length >= lobby.maxPlayers;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(lobby.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* 剪贴板不可用时忽略 */
    }
  };

  return (
    <div className="setup-screen">
      <nav className="corner">
        <button className="btn btn-small" onClick={onLeave}>
          <LeaveIcon />
          {leaveLabel}
        </button>
        <LangSwitch />
      </nav>

      <div className="lobby">
        <h1>{t('lobby.title')}</h1>
        <div className="lobby-code-row">
          <span className="lobby-code">{lobby.code}</span>
          <button className="btn" onClick={copyCode}>
            {copied ? t('lobby.copied') : t('lobby.copyCode')}
          </button>
        </div>
        <p className="hint">{t('lobby.shareHint')}</p>

        <ul className="lobby-list">
          {lobby.players.map((p, i) => (
            <li key={i}>
              <span className="lobby-name">{p.name}</span>
              {p.kind !== 'remote' && <span className="tag">{t(`lobby.kind.${p.kind}`)}</span>}
              {!p.connected && <span className="tag away-tag">{t('lobby.disconnected')}</span>}
              {isHost && p.kind !== 'host' && (
                <button className="btn btn-small" onClick={() => onRemove?.(i)}>
                  {t(p.kind === 'ai' ? 'lobby.remove' : 'lobby.kick')}
                </button>
              )}
            </li>
          ))}
          <li className="lobby-seats">
            <span className="lobby-name">
              {t('lobby.seats', { n: lobby.players.length, max: lobby.maxPlayers })}
            </span>
            {isHost && !full && (
              <button className="btn btn-small" onClick={onAddAi}>
                {t('lobby.addAi')}
              </button>
            )}
          </li>
        </ul>

        {isHost ? (
          <button className="btn btn-primary btn-wide" disabled={!lobby.canStart} onClick={onStart}>
            {t('lobby.start')}
          </button>
        ) : (
          <p className="hint">{t('lobby.waitHost')}</p>
        )}
        {isHost && !lobby.canStart && <p className="hint">{t('lobby.needPlayers')}</p>}
      </div>
    </div>
  );
}
