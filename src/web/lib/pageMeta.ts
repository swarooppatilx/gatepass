import { useEffect } from "react";
import type { PageMeta } from "../../shared/seo";

type Tag = { selector: string; create: () => HTMLElement };

function ensure({ selector, create }: Tag): HTMLElement {
  const found = document.head.querySelector<HTMLElement>(selector);
  if (found) return found;
  const el = create();
  document.head.append(el);
  return el;
}

const metaTag = (name: string) => ({
  selector: `meta[name="${name}"]`,
  create: () => Object.assign(document.createElement("meta"), { name }),
});

/**
 * Keeps the tab title, description, canonical and robots tags in step with the current route after client-side
 * navigation. The first response already carries correct tags from the Worker; this covers every later route change.
 */
export function usePageMeta(meta: Pick<PageMeta, "title" | "description" | "robots"> & { canonical?: string }) {
  const { title, description, robots, canonical } = meta;
  useEffect(() => {
    document.title = title;
    ensure(metaTag("description")).setAttribute("content", description);
    ensure(metaTag("robots")).setAttribute("content", robots);
    const link = ensure({
      selector: 'link[rel="canonical"]',
      create: () => Object.assign(document.createElement("link"), { rel: "canonical" }),
    });
    if (canonical) link.setAttribute("href", canonical);
    else link.remove();
  }, [title, description, robots, canonical]);
}

/** Tab title for signed-in and account screens: stays out of search results and replaces the previous page's title. */
export function usePrivateMeta(title: string) {
  usePageMeta({ title: `${title} | Gatepass`, description: `${title} on Gatepass.`, robots: "noindex,nofollow" });
}
