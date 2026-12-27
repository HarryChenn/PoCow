import { useEffect, useRef } from 'react';

/** 开着的弹层，后开的在上 */
const open: object[] = [];

/** 按 Esc 关掉最上面一层。听整个窗口：点过弹层里的文字后焦点会跑掉，只听弹层自己就收不到了 */
export function useEscape(onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const me = {};
    open.push(me);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open[open.length - 1] === me) close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      open.splice(open.indexOf(me), 1);
    };
  }, []);
}
