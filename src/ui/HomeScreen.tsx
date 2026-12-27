import { CSSProperties, FormEvent, useState } from 'react';
import { ArrowRight, Play, Plus } from 'lucide-react';
import { Card } from '../engine/cards';
import { CODE_LENGTH, normalizeCode } from '../net/code';
import { loadRejoin } from '../net/client';
import { load, save } from '../storage';
import { Front, IconBtn } from './bits';
import { CardView } from './CardView';
import { ChipStack } from './Chips';
import { Logo } from './Logo';
import { RulesPanel } from './RulesPanel';
import { useI18n } from '../i18n';

/** 首页桌上摊着的一手：10-J-Q-K-王，最大的五张顺子 */
const COVER: Card[] = [
  { id: 'cover-10', rank: 10, suit: 'H' },
  { id: 'cover-j', rank: 11, suit: 'S' },
  { id: 'cover-q', rank: 12, suit: 'D' },
  { id: 'cover-k', rank: 13, suit: 'C' },
  { id: 'cover-joker', rank: 14, suit: null },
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
    <>
      <Front
        onRules={() => setShowRules(true)}
        table={
          <div className="spread" aria-hidden="true">
            <div className="fan">
              {COVER.map((c, i) => (
                <div key={c.id} style={{ '--i': i - 2 } as CSSProperties}>
                  <CardView card={c} />
                </div>
              ))}
            </div>
            <div className="bets">
              <ChipStack color="black" count={6} />
              <ChipStack color="red" count={9} />
              <ChipStack color="gold" count={4} />
            </div>
          </div>
        }
      >
        <h1 className="title">
          <Logo />
          {t('home.subtitle') && <small>{t('home.subtitle')}</small>}
        </h1>
        <p className="lead">{t('home.lead')}</p>

        <label className="field">
          <span>{t('home.nickname')}</span>
          <input
            value={name}
            maxLength={12}
            autoComplete="off"
            placeholder={t('home.playerDefault')}
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <section className="solo">
          <button
            className="start"
            disabled={!!busy}
            onClick={() => onSolo(finalName(), aiCount)}
          >
            <span className="go">
              <Play />
            </span>
            {t('home.startSolo')}
          </button>
          <div className="count">
            <span id="ai-count">{t('home.aiOpponents')}</span>
            <div className="seg" role="group" aria-labelledby="ai-count">
              {[2, 3, 4, 5, 6, 7].map((n) => (
                <button key={n} aria-pressed={aiCount === n} onClick={() => setAiCount(n)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="online">
          <h2>{t('home.onlineSection')}</h2>
          <div className="row">
            <form className="field" onSubmit={submitCode}>
              <label htmlFor="room-code">{t('home.roomCode')}</label>
              <input
                id="room-code"
                className="code-input"
                value={code}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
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
              <IconBtn
                label={t('home.joinRoom')}
                disabled={!!busy || code.length !== CODE_LENGTH}
              >
                <ArrowRight />
              </IconBtn>
            </form>
            <button className="pill" disabled={!!busy} onClick={() => onCreate(finalName())}>
              <Plus />
              {t('home.createRoom')}
            </button>
          </div>
          <div className="note" aria-live="polite">
            {busy && <span>{busy}</span>}
            {error && !busy && <span className="bad">{error}</span>}
            {rejoin && !busy && (
              <button className="text" onClick={() => onJoin(finalName(), rejoin.code)}>
                {t('home.rejoin', { code: rejoin.code })}
                <ArrowRight />
              </button>
            )}
          </div>
        </section>
      </Front>
      {showRules && <RulesPanel onClose={() => setShowRules(false)} />}
    </>
  );
}
