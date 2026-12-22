import type { ReactNode } from "react";
import { cx } from "./cx.js";

export interface CardProps {
  as?: "div" | "section" | "article" | "header" | "aside";
  className?: string;
  children: ReactNode;
  "aria-labelledby"?: string;
  id?: string;
  tabIndex?: -1;
}

export function Card({ as: Tag = "div", className, children, ...rest }: CardProps) {
  return (
    <Tag className={cx("card", className)} {...rest}>
      {children}
    </Tag>
  );
}
