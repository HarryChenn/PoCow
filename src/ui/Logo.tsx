import { CowHead } from './icons';

/** 字标：P●Cow，第一个「o」是一枚印着牛头的扑克筹码；尺寸跟随 font-size */
export function Logo() {
  return (
    <span className="logo" role="img" aria-label="PoCow">
      <span aria-hidden="true">P</span>
      <svg className="logo-chip" viewBox="0 0 48 48" aria-hidden="true">
        <circle className="chip-body" cx="24" cy="24" r="24" />
        <circle className="chip-spots" cx="24" cy="24" r="20.5" />
        <circle className="chip-face" cx="24" cy="24" r="15.5" />
        <g transform="translate(11.6 11.4) scale(.62)">
          <CowHead />
        </g>
      </svg>
      <span aria-hidden="true">Cow</span>
    </span>
  );
}
