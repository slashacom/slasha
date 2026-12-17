import type { SVGProps } from 'react';

export type RamOutline18Props = SVGProps<SVGSVGElement> & {
  size?: number | string;
  strokeWidth?: number | string;
};

export function RamOutline18(props: RamOutline18Props) {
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
        d="m14.25,3.75H3.75c-1.1046,0-2,.8954-2,2v5c0,.5523.4477,1,1,1h12.5c.5523,0,1-.4477,1-1v-5c0-1.1046-.8954-2-2-2Z"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={strokeWidth}
      ></path>
      <path
        d="m15.25,11.75v2c0,.5523-.4477,1-1,1H3.75c-.5523,0-1-.4477-1-1v-2"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={strokeWidth}
      ></path>
      <line
        x1="7.25"
        y1="11.75"
        x2="7.25"
        y2="14.75"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={strokeWidth}
      ></line>
      <line
        x1="7.5833"
        y1="6.75"
        x2="7.5833"
        y2="8.75"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={strokeWidth}
        data-color="color-2"
      ></line>
      <line
        x1="4.75"
        y1="6.75"
        x2="4.75"
        y2="8.75"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={strokeWidth}
        data-color="color-2"
      ></line>
      <line
        x1="10.4167"
        y1="6.75"
        x2="10.4167"
        y2="8.75"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={strokeWidth}
        data-color="color-2"
      ></line>
      <line
        x1="13.25"
        y1="6.75"
        x2="13.25"
        y2="8.75"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={strokeWidth}
        data-color="color-2"
      ></line>
    </svg>
  );
}
