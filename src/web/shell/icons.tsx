import type { ReactNode } from "react";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width={18}
      height={18}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable={false}
      className="shrink-0"
    >
      {children}
    </svg>
  );
}

export const icons = {
  home: (
    <Icon>
      <path d="m3 11 9-7.5 9 7.5M5.5 9.5V20h13V9.5M10 20v-5.5h4V20" />
    </Icon>
  ),
  orders: (
    <Icon>
      <path d="M5.5 3h13v18l-2.2-1.5-2.1 1.5-2.2-1.5L9.8 21l-2.1-1.5L5.5 21V3ZM9 8h6M9 12h6" />
    </Icon>
  ),
  products: (
    <Icon>
      <path d="M8 4 3 8l2.5 3.5L7 10.5V20h10v-9.5l1.5 1L21 8l-5-4c-.8 1.6-2.2 2.5-4 2.5S8.8 5.6 8 4Z" />
    </Icon>
  ),
  inventory: (
    <Icon>
      <path d="M4 8h16v12H4V8ZM3 4h18v4H3V4ZM10 12h4" />
    </Icon>
  ),
  shipping: (
    <Icon>
      <path d="M3 6h11v10H3V6Zm11 4h4l3 3v3h-7M7 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm10 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />
    </Icon>
  ),
  insights: (
    <Icon>
      <path d="M4 20h16M7 20v-7M12 20V5M17 20v-10" />
    </Icon>
  ),
  more: (
    <Icon>
      <path d="M5 12h.01M12 12h.01M19 12h.01" />
    </Icon>
  ),
  theme: (
    <Icon>
      <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0 0V3" />
    </Icon>
  ),
  expand: (
    <Icon>
      <path d="m6 9 6 6 6-6" />
    </Icon>
  ),
};
