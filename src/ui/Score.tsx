import { useI18n } from '../i18n';
import { scoreText, signed } from '../i18n/format';
import { Chip } from './Chips';

interface Props {
  seat: number;
  n: number;
  /** 刚揭晓的这一局输赢，先盖过累计分 */
  delta?: number;
  /** 带上「分 / pts」；对手座位窄，只放数字 */
  withUnit?: boolean;
}

/** 面前的筹码：累计分数。筹码飞来飞去也以这里为起落点 */
export function Score({ seat, n, delta, withUnit }: Props) {
  const { t } = useI18n();
  const [num, unit] = scoreText(t, n).split(' ');
  return (
    <span className="score" data-chips={seat}>
      <Chip color={delta !== undefined && delta > 0 ? 'gold' : 'red'} />
      {delta !== undefined && <b className={delta > 0 ? 'delta gain' : 'delta'}>{signed(delta)}</b>}
      {delta === undefined ? (
        <span>
          <b>{num}</b>
          {withUnit && <small> {unit}</small>}
        </span>
      ) : (
        withUnit && <small>{t('showdown.total', { n: num })}</small>
      )}
    </span>
  );
}
