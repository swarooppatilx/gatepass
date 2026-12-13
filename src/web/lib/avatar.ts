import { useQuery } from "@tanstack/react-query";

/**
 * The avatar library and the Sprouts style (CC0 1.0, by DiceBear) are fetched as a separate chunk the first time an
 * avatar is drawn, so they never weigh on the initial page load. Rendering happens in the browser: nothing about the
 * user is sent to a third-party avatar service, and the Worker spends no CPU on it.
 */
async function loadGenerator() {
  const [{ Avatar, Style }, { default: definition }] = await Promise.all([
    import("@dicebear/core"),
    import("@dicebear/styles/sprouts.json"),
  ]);
  const style = new Style(definition);
  return (seed: string) => `data:image/svg+xml;utf8,${encodeURIComponent(new Avatar(style, { seed, size: 128 }).toString())}`;
}

let generator: ReturnType<typeof loadGenerator> | undefined;
async function generate(seed: string) {
  generator ??= loadGenerator();
  return (await generator)(seed);
}

/** The picture for a seed, or undefined while it loads or if generation fails (callers then show initials). */
export function useAvatarSrc(seed: string | null | undefined) {
  return useQuery({
    queryKey: ["avatar", seed],
    queryFn: () => generate(seed as string),
    enabled: Boolean(seed),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  }).data;
}
