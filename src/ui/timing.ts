/** 牌桌上的节奏：动画、声音和 AI 都按同一套时间走 */

/* ---------- 发牌（毫秒） ---------- */

/** 一张牌从牌堆滑到手里 */
export const DEAL_MS = 360;
/** 相邻两张隔多久；人多就快一点，八个人也不到两秒 */
export const dealStep = (players: number) => Math.min(62, 1500 / (players * 5));
/** 发完一轮要多久 */
export const dealTime = (players: number) => players * 5 * dealStep(players) + DEAL_MS;

/* ---------- 摊牌（秒）：逐家亮牌，每家内部逐张翻，最后揭晓赢家 ---------- */

const BASE = 0.35;
const ROW_STEP = 0.55;
const CARD_STEP = 0.09;

/** 第 row 家什么时候开始亮牌 */
export const rowAt = (row: number) => BASE + row * ROW_STEP;
/** 第 row 家的第 i 张什么时候翻 */
export const cardAt = (row: number, i: number) => rowAt(row) + 0.12 + i * CARD_STEP;
/** 牌型什么时候报出来 */
export const labelAt = (row: number) => rowAt(row) + 0.55;
/** 几个人的桌子，多久后揭晓赢家 */
export const winnerAt = (players: number) => rowAt(players) + 0.25;
