import { useAvatarSrc } from "@/lib/avatar";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

/** A person's generated picture; initials stand in while it loads, or permanently if generation isn't available. */
export function UserAvatar({ seed, name, size = 32 }: { seed: string | null | undefined; name: string; size?: number }) {
  const src = useAvatarSrc(seed);
  const style = { width: size, height: size };
  if (!src)
    return (
      <span
        aria-hidden
        style={{ ...style, fontSize: size * 0.4 }}
        className="inline-flex shrink-0 items-center justify-center rounded-full bg-kumo-tint font-medium text-kumo-subtle"
      >
        {initials(name)}
      </span>
    );
  return (
    <img
      src={src}
      alt=""
      aria-hidden
      width={size}
      height={size}
      style={style}
      className="shrink-0 rounded-full bg-kumo-tint"
      decoding="async"
    />
  );
}
