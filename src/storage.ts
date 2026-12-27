/** localStorage 可能整个不让用（无痕模式、禁了 Cookie），一碰就抛错：存不了就算了，不能白屏 */
export function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** 传 null 删除 */
export function save(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* 本次会话照常用，只是下次不记得 */
  }
}
