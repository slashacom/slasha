import type { SVGProps } from 'react';

export type RefreshClockwiseOutline18Props = SVGProps<SVGSVGElement> & {
  size?: number | string;
  strokeWidth?: number | string;
};

export function RefreshClockwiseOutline18(
  props: RefreshClockwiseOutline18Props
) {
  const { size = 18, strokeWidth = 1.5, ...rest } = props;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 18 18"
      {...rest}
    >
      <path
        d="M16.2472 9.20422C16.1391 13.1138 12.9357 16.25 8.99998 16.25C5.98368 16.25 3.39809 14.408 2.30579 11.7883"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        data-color="color-2"
        fill="none"
      ></path>{' '}
      <path
        d="M1.88 14.6949L2.28799 11.75L5.23199 12.157"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        data-color="color-2"
        fill="none"
      ></path>{' '}
      <path
        d="M1.75281 8.79724C1.86021 4.88694 5.0638 1.75 9 1.75C12.0051 1.75 14.5826 3.5784 15.6819 6.1825"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      ></path>{' '}
      <path
        d="M16.12 3.30505L15.712 6.25L12.768 5.84302"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      ></path>
    </svg>
  );
}
