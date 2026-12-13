import { Empty, LinkButton } from "@cloudflare/kumo";

export const NotFound = ({ message = "That page doesn't exist." }: { message?: string }) => (
  <Empty title="Nothing here" description={message} contents={<LinkButton href="/">Back to events</LinkButton>} />
);
