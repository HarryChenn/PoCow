/** 房间码字母表：去掉易混淆的 0/O/1/I/L */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const CODE_LENGTH = 5;

export function makeRoomCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return code;
}

/** 整理输入：去掉空格标点、转大写。粘贴一整句「房间码：ABCDE」时，只取里面那 5 位 */
export function normalizeCode(input: string): string {
  const words = input.toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  const whole = words.filter((w) => w.length === CODE_LENGTH).pop();
  return whole ?? words.join('').slice(0, CODE_LENGTH);
}

/** 房主的 PeerJS id（全局唯一命名空间） */
export function peerIdForCode(code: string): string {
  return `pocow-deniu-${code}`;
}
