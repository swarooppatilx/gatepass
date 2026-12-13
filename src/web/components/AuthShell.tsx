import { Banner, Text } from "@cloudflare/kumo";
import { CheckCircleIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { usePrivateMeta } from "@/lib/pageMeta";

const PERKS = ["One QR pass for every seat you book", "Cancel any time before the event starts", "All your tickets in one place"];

/** Understated link style for the secondary actions around the forms. */
export const AUTH_LINK =
  "font-medium text-kumo-default underline decoration-kumo-line underline-offset-4 transition hover:decoration-kumo-default";

/** Artwork beside the form on wider screens; phones go straight to the form. */
function AuthArt() {
  return (
    <div className="relative hidden overflow-hidden rounded-2xl bg-kumo-contrast md:block">
      <img src="/seed/concert.jpg" alt="" decoding="async" className="absolute inset-0 size-full object-cover" />
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-kumo-contrast/90 via-kumo-contrast/60 to-transparent p-8 pt-28 text-kumo-inverse">
        <p className="m-0 text-2xl font-semibold tracking-tight">Your ticket to the night out.</p>
        <ul className="m-0 mt-4 flex list-none flex-col gap-2 p-0 text-sm">
          {PERKS.map((perk) => (
            <li key={perk} className="flex items-start gap-2">
              <CheckCircleIcon weight="fill" aria-hidden className="mt-0.5 size-4 shrink-0" />
              {perk}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Shared frame for every sign-in, sign-up and recovery screen. */
export function AuthShell({
  title,
  subtitle,
  notice,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  notice?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  usePrivateMeta(title);
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-10 md:min-h-[34rem] md:grid-cols-[1.05fr_1fr] lg:gap-16">
      <AuthArt />
      <div className="mx-auto flex w-full max-w-sm flex-col justify-center gap-7">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
          <Text variant="secondary">{subtitle}</Text>
        </div>
        {notice && <Banner variant="default" title={notice} />}
        {children}
        {footer && (
          <Text variant="secondary" size="sm">
            {footer}
          </Text>
        )}
      </div>
    </div>
  );
}
