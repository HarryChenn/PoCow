import { useSyncExternalStore } from 'react';
import { load, save } from './storage';

export type Theme = 'light' | 'dark';

const KEY = 'pocow-theme';
const night =
  typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
const watchers = new Set<() => void>();

const system = (): Theme => (night?.matches ? 'dark' : 'light');

/** 现在是哪种，以 <html data-theme> 为准：第一次由 index.html 里那几行写上，免得先闪一下白 */
const current = (): Theme =>
  document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  watchers.forEach((f) => f());
}

// 没自己选过就一直跟着系统
night?.addEventListener('change', () => {
  if (!load(KEY)) apply(system());
});

/** 选的正好和系统一样就不存，等于回到跟随系统 */
export function setTheme(theme: Theme) {
  save(KEY, theme === system() ? null : theme);
  apply(theme);
}

function watch(f: () => void) {
  watchers.add(f);
  return () => void watchers.delete(f);
}

export function useTheme(): Theme {
  return useSyncExternalStore(watch, current, () => 'light');
}
