import { ButtonHTMLAttributes, ReactNode } from 'react';
import { BookOpen } from 'lucide-react';
import { LangSwitch, useI18n } from '../i18n';
import { Mark } from './icons';

/** 只有图标的圆按钮：含义写在 aria-label 和悬停提示里 */
export function IconBtn({
  label,
  className = '',
  children,
  ...rest
}: { label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={`ic ${className}`.trim()} aria-label={label} title={label} {...rest}>
      {children}
    </button>
  );
}

/** 首页和大厅的顶栏：左边标志，右边图标 */
export function Nav({ onRules, children }: { onRules: () => void; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <nav className="nav">
      <Mark />
      <div>
        {children}
        <IconBtn label={t('home.viewRules')} onClick={onRules}>
          <BookOpen />
        </IconBtn>
        <LangSwitch />
      </div>
    </nav>
  );
}
