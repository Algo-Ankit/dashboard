import { useState } from "react";
import { cx } from "./cx.js";
import { BoxIcon } from "./icons.js";

function Picture({ url, alt, size }: { url: string; alt: string; size: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <NoPhoto size={size} />;
  return (
    <img
      src={url}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      className={cx(size, "shrink-0 rounded-md border border-outline-subtle object-cover")}
      onError={() => {
        setBroken(true);
      }}
    />
  );
}

function NoPhoto({ size }: { size: string }) {
  return (
    <span
      role="img"
      aria-label="No photo"
      className={cx(
        size,
        "flex shrink-0 items-center justify-center rounded-md border border-outline-subtle bg-surface-subtle text-muted [&>svg]:size-5",
      )}
    >
      <BoxIcon />
    </span>
  );
}

export function Photo({
  url,
  alt,
  size = "size-10",
}: {
  url: string | null;
  alt: string;
  size?: string;
}) {
  if (!url) return <NoPhoto size={size} />;
  return <Picture key={url} url={url} alt={alt} size={size} />;
}
