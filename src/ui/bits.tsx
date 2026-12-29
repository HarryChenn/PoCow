import { ButtonHTMLAttributes, ReactNode, useEffect } from 'react';
import { BookOpen, Moon, Sun } from 'lucide-react';
import { LangSwitch, useI18n } from '../i18n';
import { setTheme, useTheme } from '../theme';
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

/** 深色浅色来回切：画的是点下去会变成哪种 */
export function ThemeSwitch() {
  const { t } = useI18n();
  const dark = useTheme() === 'dark';
  return (
    <IconBtn
      className="theme"
      label={t(dark ? 'theme.light' : 'theme.dark')}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      {dark ? <Sun /> : <Moon />}
    </IconBtn>
  );
}

/** 手机状态栏跟着屏幕顶上那一块的颜色走 */
export function useTopColor(light: string, dark: string) {
  const color = useTheme() === 'dark' ? dark : light;
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  }, [color]);
}

interface FrontProps {
  onRules: () => void;
  /** 桌上摆的东西 */
  table: ReactNode;
  /** 点标志回首页；已经在首页就不传 */
  onHome?: () => void;
  children: ReactNode;
}

/** 首页和大厅：左边一张牌桌伸进来（手机上从顶上伸下来），右边写字 */
export function Front({ onRules, table, onHome, children }: FrontProps) {
  const { t } = useI18n();
  useTopColor('#1f5e44', '#113929');
  return (
    <main className="front">
      <div className="tabletop">
        <div className="felt" />
        {table}
      </div>
      <nav className="nav">
        {onHome ? (
          <button
            className="home"
            aria-label={t('showdown.backHome')}
            title={t('showdown.backHome')}
            onClick={onHome}
          >
            <Mark />
          </button>
        ) : (
          <Mark />
        )}
        <div>
          <IconBtn label={t('home.viewRules')} onClick={onRules}>
            <BookOpen />
          </IconBtn>
          <ThemeSwitch />
          <LangSwitch />
        </div>
      </nav>
      <div className="about">{children}</div>
    </main>
  );
}
