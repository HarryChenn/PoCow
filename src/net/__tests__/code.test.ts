import { describe, expect, it } from 'vitest';
import { CODE_LENGTH, makeRoomCode, normalizeCode } from '../code';

describe('房间码', () => {
  it('粘贴时带着空格、标点或一整句话，也能取出那 5 位', () => {
    for (const s of [' abcde', 'ABCDE\n', 'AB-CDE', '房间码：ABCDE', 'Room code: abcde', '来玩！ABCDE，快点']) {
      expect(normalizeCode(s), s).toBe('ABCDE');
    }
  });

  it('一个个打：没打完的留着，打多了截掉', () => {
    expect(normalizeCode('ab')).toBe('AB');
    expect(normalizeCode('abcdef')).toBe('ABCDE');
    expect(normalizeCode('中文')).toBe('');
  });

  it('自己生成的码原样通过', () => {
    for (let i = 0; i < 50; i++) {
      const code = makeRoomCode();
      expect(code).toHaveLength(CODE_LENGTH);
      expect(normalizeCode(code)).toBe(code);
    }
  });
});
