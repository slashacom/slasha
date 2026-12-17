import type { SVGProps } from 'react';

export type ChevronLeftOutline18Props = SVGProps<SVGSVGElement> & {
  size?: number | string;
  strokeWidth?: number | string;
};

export function ChevronLeftOutline18(props: ChevronLeftOutline18Props) {
  const { size = 18, strokeWidth = 1.5, ...rest } = props;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 18 18"
      {...rest}
    >
      <polyline
        points="11.5 15.25 5.25 9 11.5 2.75"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={strokeWidth}
      ></polyline>
    </svg>
  );
}
