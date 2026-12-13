import { Empty, LinkButton } from "@cloudflare/kumo";
import { usePageMeta } from "../lib/pageMeta";

export const NotFound = ({ message = "That page doesn't exist." }: { message?: string }) => {
  usePageMeta({ title: "Page not found | Gatepass", description: message, robots: "noindex,nofollow" });
  return (
    <Empty
      title="Nothing here"
      description={message}
      contents={
        <LinkButton href="/" variant="primary">
          Back to events
        </LinkButton>
      }
    />
  );
};
