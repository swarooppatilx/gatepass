import { Banner, Text } from "@cloudflare/kumo";
import { CheckCircleIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

const PERKS = ["One QR pass for every seat you book", "Cancel any time before the event starts", "All your tickets in one place"];

/** Brand panel beside the form; on phones it collapses to a short banner. */
function AuthArt() {
  return (
    <div className="relative min-h-28 bg-kumo-contrast md:min-h-[26rem]">
      <img src="/seed/concert.jpg" alt="" decoding="async" className="absolute inset-0 size-full object-cover" />
      <div className="absolute inset-x-0 bottom-0 hidden bg-gradient-to-t from-kumo-contrast/90 via-kumo-contrast/60 to-transparent p-6 pt-14 text-kumo-inverse md:block">
        <p className="text-lg font-semibold">Your ticket to the night out.</p>
        <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0 text-sm">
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

/** Two-column frame shared by every sign-in, sign-up and recovery screen. */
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
  return (
    <div className="mx-auto grid max-w-4xl overflow-hidden rounded-2xl border border-kumo-hairline bg-kumo-base md:grid-cols-[1fr_1.1fr]">
      <AuthArt />
      <div className="flex flex-col gap-6 p-6 sm:p-10">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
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
