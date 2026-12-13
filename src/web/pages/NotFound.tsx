import { LinkButton } from "@cloudflare/kumo";
import { usePageMeta } from "../lib/pageMeta";

export const NotFound = ({ message = "That page doesn't exist." }: { message?: string }) => {
  usePageMeta({ title: "Page not found | Gatepass", description: message, robots: "noindex,nofollow" });
  return (
    <div className="flex flex-col items-center gap-3 py-20 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Nothing here</h1>
      <p className="m-0 text-kumo-subtle">{message}</p>
      <LinkButton href="/" variant="primary">
        Back to events
      </LinkButton>
    </div>
  );
};
