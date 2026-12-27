import { useI18n } from '../i18n';
import { scoreText } from '../i18n/format';

interface Props {
  n: number;
  /** 带上「分 / pts」；对手座位窄，只放数字 */
  withUnit?: boolean;
}

/** 累计分数：还是 0 分时不抢眼 */
export function Score({ n, withUnit }: Props) {
  const { t } = useI18n();
  const [num, unit] = scoreText(t, n).split(' ');
  return (
    <span className={n === 0 ? 'score score-zero' : 'score'}>
      <b>{num}</b>
      {withUnit && <small> {unit}</small>}
    </span>
  );
}
