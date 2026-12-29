import { useI18n } from '../i18n';
import { useEscape } from './useEscape';

interface Props {
  /** 离开的后果：单机、房主、加入者各不相同 */
  note: string;
  exitLabel: string;
  stayLabel: string;
  onExit: () => void;
  onClose: () => void;
}

/** 回首页前的确认：误点一下不该丢掉整盘牌，也不该把一屋子人都赶走 */
export function ExitDialog({ note, exitLabel, stayLabel, onExit, onClose }: Props) {
  const { t } = useI18n();
  useEscape(onClose);
  return (
    <div className="scrim" onClick={onClose}>
      <div
        className="sheet"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="exit-title"
        aria-describedby="exit-note"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="exit-title">{t('exit.title')}</h2>
        <p id="exit-note">{note}</p>
        <div className="row">
          <button className="pill" autoFocus onClick={onClose}>
            {stayLabel}
          </button>
          <button className="pill light" onClick={onExit}>
            {exitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
