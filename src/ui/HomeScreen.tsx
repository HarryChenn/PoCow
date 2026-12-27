import { CSSProperties, FormEvent, useState } from 'react';
import { Card } from '../engine/cards';
import { CODE_LENGTH, normalizeCode } from '../net/code';
import { loadRejoin } from '../net/client';
import { load, save } from '../storage';
import { CardView } from './CardView';
import { BookIcon } from './icons';
import { Logo } from './Logo';
import { RulesModal } from './RulesModal';
import { LangSwitch, useI18n } from '../i18n';

/** 开屏装饰：一手 10-J-Q-K-Joker */
const TITLE_CARDS: Card[] = [
  { id: 'title-10', rank: 10, suit: 'H' },
  { id: 'title-j', rank: 11, suit: 'S' },
  { id: 'title-q', rank: 12, suit: 'D' },
  { id: 'title-k', rank: 13, suit: 'C' },
  { id: 'title-joker', rank: 14, suit: null },
];

interface Props {
  onSolo: (name: string, aiCount: number) => void;
  onCreate: (name: string) => void;
  onJoin: (name: string, code: string) => void;
  busy: string | null;
  error: string | null;
}

export function HomeScreen({ onSolo, onCreate, onJoin, busy, error }: Props) {
  const { t } = useI18n();
  const [name, setName] = useState(() => load('pocow-name') ?? '');
  const [aiCount, setAiCount] = useState(3);
  /** 上次中途离开的房间：一键回到原座位。每次现查，房间没了就不再显示 */
  const rejoin = loadRejoin();
  const [code, setCode] = useState('');
  const [showRules, setShowRules] = useState(false);

  const finalName = () => {
    // 没填就用当前语言的「玩家」，但不存：否则下次昵称框里会冒出一个没填过的名字
    const n = name.trim().slice(0, 12);
    save('pocow-name', n || null);
    return n || t('home.playerDefault');
  };

  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    if (!busy && code.length === CODE_LENGTH) onJoin(finalName(), code);
  };

  return (
    <div className="setup-screen">
      <nav className="corner">
        <button className="btn btn-small" onClick={() => setShowRules(true)}>
          <BookIcon />
          {t('home.viewRules')}
        </button>
        <LangSwitch />
      </nav>

      <div className="title-cards" aria-hidden="true">
        {TITLE_CARDS.map((c, i) => (
          <div key={c.id} style={{ '--i': i } as CSSProperties}>
            <CardView card={c} />
          </div>
        ))}
      </div>
      <h1 className="game-title">
        <Logo />
        {t('home.subtitle') && <small>{t('home.subtitle')}</small>}
      </h1>

      <label className="field name-field">
        <span>{t('home.nickname')}</span>
        <input
          className="text-input"
          value={name}
          maxLength={12}
          placeholder={t('home.playerDefault')}
          onChange={(e) => setName(e.target.value)}
        />
      </label>

      <div className="modes">
        <section className="mode">
          <h2>{t('home.soloSection')}</h2>
          <div className="field">
            <span id="ai-count">{t('home.aiOpponents')}</span>
            <div className="segments" role="group" aria-labelledby="ai-count">
              {[2, 3, 4, 5, 6, 7].map((n) => (
                <button
                  key={n}
                  className={aiCount === n ? 'on' : ''}
                  aria-pressed={aiCount === n}
                  onClick={() => setAiCount(n)}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <button
            className="btn btn-primary btn-wide"
            disabled={!!busy}
            onClick={() => onSolo(finalName(), aiCount)}
          >
            {t('home.startSolo')}
          </button>
        </section>

        <section className="mode">
          <h2>{t('home.onlineSection')}</h2>
          <form className="field" onSubmit={submitCode}>
            <label htmlFor="room-code">{t('home.roomCode')}</label>
            <div className="join-row">
              <input
                id="room-code"
                className="text-input code-input"
                value={code}
                autoComplete="off"
                autoCapitalize="characters"
                // 输入法选字途中不能改写内容，否则打 abcde 会变成 AABABC…；等选完再整理
                onChange={(e) =>
                  setCode(
                    (e.nativeEvent as InputEvent).isComposing
                      ? e.target.value
                      : normalizeCode(e.target.value),
                  )
                }
                onCompositionEnd={(e) => setCode(normalizeCode(e.currentTarget.value))}
              />
              <button className="btn" disabled={!!busy || code.length !== CODE_LENGTH}>
                {t('home.joinRoom')}
              </button>
            </div>
          </form>
          <button
            className="btn btn-primary btn-wide"
            disabled={!!busy}
            onClick={() => onCreate(finalName())}
          >
            {t('home.createRoom')}
          </button>
        </section>
      </div>

      <div className="home-foot" aria-live="polite">
        {busy && <span className="home-status">{busy}</span>}
        {error && !busy && <span className="home-error">{error}</span>}
        {rejoin && !busy && (
          <button className="btn" onClick={() => onJoin(finalName(), rejoin.code)}>
            {t('home.rejoin', { code: rejoin.code })}
          </button>
        )}
      </div>

      {showRules && <RulesModal onClose={() => setShowRules(false)} />}
    </div>
  );
}
