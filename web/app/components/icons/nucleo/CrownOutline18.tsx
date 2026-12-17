import type { SVGProps } from 'react';

export type CrownOutline18Props = SVGProps<SVGSVGElement> & {
  size?: number | string;
  strokeWidth?: number | string;
};

export function CrownOutline18(props: CrownOutline18Props) {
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
        d="M9 3.25C9.552 3.25 10 2.8023 10 2.25C10 1.6977 9.552 1.25 9 1.25C8.448 1.25 8 1.6977 8 2.25C8 2.8023 8.448 3.25 9 3.25Z"
        fill="currentColor"
        data-color="color-2"
        data-stroke="none"
      ></path>{' '}
      <path
        d="M2 6C2.552 6 3 5.5523 3 5C3 4.4477 2.552 4 2 4C1.448 4 1 4.4477 1 5C1 5.5523 1.448 6 2 6Z"
        fill="currentColor"
        data-color="color-2"
        data-stroke="none"
      ></path>{' '}
      <path
        d="M16 6C16.552 6 17 5.5523 17 5C17 4.4477 16.552 4 16 4C15.448 4 15 4.4477 15 5C15 5.5523 15.448 6 16 6Z"
        fill="currentColor"
        data-color="color-2"
        data-stroke="none"
      ></path>{' '}
      <path
        d="M14.155 11.937L15 7.5L11.75 9.5L9 5L6.25 9.5L3 7.5L3.845 11.937C3.935 12.409 4.347 12.75 4.827 12.75H13.172C13.652 12.75 14.065 12.409 14.155 11.937Z"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      ></path>{' '}
      <path
        d="M14 15.75H4"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        data-color="color-2"
        fill="none"
      ></path>
    </svg>
  );
}
