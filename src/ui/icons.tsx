import { ReactNode } from 'react';

/** 线条图标：跟随文字颜色，尺寸由 .icon 决定；含义由旁边的文字或 aria-label 表达 */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

/** 暂时离桌：一杯咖啡 */
export const CupIcon = () => (
  <Icon>
    <path d="M4 10h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 11h1.5a2.75 2.75 0 0 1 0 5.5H17M8.5 3.5v3M12.5 3.5v3" />
  </Icon>
);

export const BookIcon = () => (
  <Icon>
    <path d="M12 6.5C10 5 7 4.5 3.5 4.5v14C7 18.5 10 19 12 20.5c2-1.5 5-2 8.5-2v-14C17 4.5 14 5 12 6.5zM12 6.5v14" />
  </Icon>
);

export const GlobeIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17" />
  </Icon>
);

export const SwapIcon = () => (
  <Icon>
    <path d="M4 8.5h15M15 4.5l4 4-4 4M20 15.5H5M9 11.5l-4 4 4 4" />
  </Icon>
);

export const LeaveIcon = () => (
  <Icon>
    <path d="M10 4.5H5.5v15H10M10.5 12H20M16 8l4 4-4 4" />
  </Icon>
);

export const CloseIcon = () => (
  <Icon>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
);

/** 牛头：Joker 的图案，也是 logo 的图案 */
export function CowHead() {
  return (
    <>
      <g fill="currentColor">
        <path d="M11 11C7 10 5.5 6.5 6.5 3c1.5 3 4 4 8 5.5zM29 11c4-1 5.5-4.5 4.5-8-1.5 3-4 4-8 5.5z" />
        <ellipse cx="5.5" cy="16" rx="5" ry="2.8" transform="rotate(14 5.5 16)" />
        <ellipse cx="34.5" cy="16" rx="5" ry="2.8" transform="rotate(-14 34.5 16)" />
        <path d="M20 7c7 0 10.5 3.5 10.5 9 0 4-1.5 6.5-1.5 11 0 5.5-4 9.5-9 9.5s-9-4-9-9.5c0-4.5-1.5-7-1.5-11C9.5 10.5 13 7 20 7z" />
      </g>
      <g className="cow-light">
        <ellipse cx="20" cy="29" rx="7.5" ry="5.5" />
        <path d="M20 7c2.5 4 2.5 9 0 14-2.5-5-2.5-10 0-14z" />
        <circle cx="14.5" cy="18" r="1.7" />
        <circle cx="25.5" cy="18" r="1.7" />
      </g>
      <g fill="currentColor">
        <ellipse cx="17" cy="29" rx="1.2" ry="1.7" />
        <ellipse cx="23" cy="29" rx="1.2" ry="1.7" />
      </g>
    </>
  );
}
