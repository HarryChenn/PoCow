import { useI18n } from '../i18n';
import { scoreText } from '../i18n/format';

interface Props {
  n: number;
  /** 带上「分 / pts」；对手座位窄，只放数字 */
  withUnit?: boolean;
}

/** 累计分数：数字用牌面字体，赢绿输红，0 分不抢眼 */
export function Score({ n, withUnit }: Props) {
  const { t } = useI18n();
  const [num, unit] = scoreText(t, n).split(' ');
  return (
    <span className={`score ${n > 0 ? 'plus' : n < 0 ? 'minus' : ''}`}>
      <b>{num}</b>
      {withUnit && <small> {unit}</small>}
    </span>
  );
}
