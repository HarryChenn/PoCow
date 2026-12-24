import { useI18n } from '../i18n';

interface Props {
  /** 离开的后果：单机、房主、加入者各不相同 */
  note: string;
  exitLabel: string;
  onExit: () => void;
  onClose: () => void;
}

/** 牌局中点 logo 回首页前的确认：误点一下不该丢掉整盘牌 */
export function ExitDialog({ note, exitLabel, onExit, onClose }: Props) {
  const { t } = useI18n();
  return (
    <div
      className="overlay"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div
        className="dialog exit"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="exit-title"
        aria-describedby="exit-note"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="exit-title">{t('exit.title')}</h2>
        <p id="exit-note">{note}</p>
        <div className="dialog-actions">
          <button className="btn" onClick={onExit}>
            {exitLabel}
          </button>
          <button className="btn btn-primary" autoFocus onClick={onClose}>
            {t('exit.stay')}
          </button>
        </div>
      </div>
    </div>
  );
}
