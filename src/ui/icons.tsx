/** 牛头：王的图案，也是标志的图案。底色由 --cow-bg 决定（眼睛、口鼻、额头那几块） */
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

/**
 * 标志：一枚黑筹码，中间是牛头。和 Vinyl_Player_Simulator 的黑胶圆标是一对：
 * 同样 32 格的画布、同样大的黑圆，唱片的纹路换成筹码边上的八个白格。
 * 放在绿绒上黑的看不清，换成一枚奶白底红格的，颜色见 .mark。
 */
export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 32 32" aria-hidden="true">
      <circle className="mark-disc" cx="16" cy="16" r="15" />
      {/* 周长 2π × 13.6 ≈ 85.45，分成 8 份 */}
      <circle
        className="mark-spots"
        cx="16"
        cy="16"
        r="13.6"
        fill="none"
        strokeWidth="1.7"
        strokeDasharray="3.2 7.481"
      />
      <g transform="translate(6.8 6.6) scale(.46)">
        <CowHead />
      </g>
    </svg>
  );
}
