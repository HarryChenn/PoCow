import { ButtonHTMLAttributes, ReactNode, useEffect } from 'react';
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

/** 手机状态栏跟着屏幕顶上那一块的颜色走 */
export function useTopColor(color: string) {
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  }, [color]);
}

interface FrontProps {
  onRules: () => void;
  /** 桌上摆的东西 */
  table: ReactNode;
  /** 顶栏多出来的按钮 */
  nav?: ReactNode;
  children: ReactNode;
}

/** 首页和大厅：左边一张牌桌伸进来（手机上从顶上伸下来），右边白底写字 */
export function Front({ onRules, table, nav, children }: FrontProps) {
  const { t } = useI18n();
  useTopColor('#1f5e44');
  return (
    <main className="front">
      <div className="tabletop">
        <div className="felt" />
        {table}
      </div>
      <nav className="nav">
        <Mark />
        <div>
          {nav}
          <IconBtn label={t('home.viewRules')} onClick={onRules}>
            <BookOpen />
          </IconBtn>
          <LangSwitch />
        </div>
      </nav>
      <div className="about">{children}</div>
    </main>
  );
}
