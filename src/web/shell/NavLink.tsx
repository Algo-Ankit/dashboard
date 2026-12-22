import { Link } from "@tanstack/react-router";
import { countBadge } from "../../shared/count.js";
import { cx } from "../components/cx.js";
import { icons } from "./icons.js";
import type { Section } from "./sections.js";

const layouts = {
  rail: "flex-col gap-gutter-xs px-gutter-xs py-gutter-sm lg:flex-row lg:gap-gutter-md lg:px-gutter-md",
  bar: "flex-col justify-center gap-0.5 px-0.5 py-1.5",
  row: "gap-gutter-md px-gutter-md py-gutter-sm",
};

interface Props {
  section: Section;
  layout: keyof typeof layouts;
  toPack?: number | undefined;
  replace?: boolean;
}

export function NavLink({ section, layout, toPack, replace = false }: Props) {
  const badge = section.screen === "orders" ? countBadge(toPack) : null;
  return (
    <Link
      to={section.to}
      replace={replace}
      activeOptions={{ exact: section.to === "/" }}
      className={cx("nav-item relative flex min-w-0 items-center text-label-lg", layouts[layout])}
    >
      {icons[section.screen]}
      <span
        className={cx("max-w-full truncate", layout !== "row" && "text-label-md lg:text-label-lg")}
      >
        {section.label}
      </span>
      {badge ? (
        <span
          className={cx(
            "text-label-md tabular-nums",
            layout === "bar" ? "absolute top-0.5 right-0.5" : "lg:ml-auto",
          )}
        >
          {badge}
          <span className="sr-only"> to pack</span>
        </span>
      ) : null}
    </Link>
  );
}
