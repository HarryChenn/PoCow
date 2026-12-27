import { Mark } from './icons';

/** 字标：P●Cow，第一个「o」就是标志那枚筹码；尺寸跟随 font-size */
export function Logo() {
  return (
    <span className="logo" role="img" aria-label="PoCow">
      <span aria-hidden="true">P</span>
      <Mark />
      <span aria-hidden="true">Cow</span>
    </span>
  );
}
