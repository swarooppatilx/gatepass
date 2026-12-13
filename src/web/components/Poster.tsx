import { cn } from "@cloudflare/kumo";
import {
  ConfettiIcon,
  MaskHappyIcon,
  MicrophoneStageIcon,
  MusicNotesIcon,
  PresentationChartIcon,
  SoccerBallIcon,
  TicketIcon,
  WrenchIcon,
} from "@phosphor-icons/react";
import type { ComponentType } from "react";
import { CATEGORY_INFO } from "../../shared/categories";
import type { EventDto } from "../../shared/types";
import { dayMonth } from "../lib/format";

// Each category gets one semantic Kumo surface and one icon, so listings without a photo still read as distinct.
const FALLBACK = "concert";
const THEME: Record<string, { surface: string; ink: string; icon: ComponentType<{ className?: string; weight?: "duotone" }> }> = {
  concert: { surface: "bg-kumo-brand", ink: "text-kumo-inverse", icon: MusicNotesIcon },
  conference: { surface: "bg-kumo-info", ink: "text-kumo-inverse", icon: PresentationChartIcon },
  sports: { surface: "bg-kumo-success", ink: "text-kumo-inverse", icon: SoccerBallIcon },
  theatre: { surface: "bg-kumo-danger", ink: "text-kumo-inverse", icon: MaskHappyIcon },
  comedy: { surface: "bg-kumo-warning", ink: "text-kumo-inverse", icon: MicrophoneStageIcon },
  workshop: { surface: "bg-kumo-recessed", ink: "text-kumo-default", icon: WrenchIcon },
  other: { surface: "bg-kumo-recessed", ink: "text-kumo-default", icon: TicketIcon },
  festival: { surface: "bg-kumo-contrast", ink: "text-kumo-inverse", icon: ConfettiIcon },
};

// Cloudinary serves a resized, auto-format/quality rendition when transformations are inserted after /upload/.
const rendition = (url: string, width: number) => url.replace("/image/upload/", `/image/upload/f_auto,q_auto,w_${width}/`);
const isCloudinary = (url: string) => url.includes("/image/upload/");
const WIDTHS = [480, 900, 1400];

function DateChip({ startsAt }: { startsAt: string }) {
  const { day, month } = dayMonth(startsAt);
  return (
    <div className="absolute top-3 left-3 rounded-lg bg-kumo-base px-2.5 py-1.5 text-center leading-none text-kumo-default shadow-sm">
      <div className="text-lg font-bold">{day}</div>
      <div className="mt-0.5 text-[10px] font-semibold tracking-[0.15em]">{month}</div>
    </div>
  );
}

/** Event artwork: the uploaded image when there is one, otherwise a typographic date poster. */
export function Poster({
  event,
  className,
  priority = false,
  compact = false,
  sizes = "(min-width: 1024px) 33vw, 100vw",
}: {
  event: Pick<EventDto, "name" | "category" | "startsAt" | "imageUrl">;
  className?: string;
  /** The page's main above-the-fold image: loaded eagerly and first. Everything else is lazy. */
  priority?: boolean;
  /** Thumbnail use: artwork only, without the date badge. */
  compact?: boolean;
  sizes?: string;
}) {
  // The organizer's upload, else the bundled photo for the category, else the typographic poster below.
  const art = CATEGORY_INFO[event.category]?.art;
  const url = event.imageUrl ?? (art ? `/seed/${art}.jpg` : null);
  if (url) {
    const cdn = isCloudinary(url);
    return (
      <div className={cn("relative size-full overflow-hidden", className)}>
        <img
          src={cdn ? rendition(url, 900) : url}
          srcSet={cdn ? WIDTHS.map((w) => `${rendition(url, w)} ${w}w`).join(", ") : undefined}
          sizes={cdn ? sizes : undefined}
          alt={event.imageUrl ? `${event.name} event artwork` : ""}
          width={1200}
          height={675}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          decoding="async"
          className="size-full object-cover"
        />
        {!compact && <DateChip startsAt={event.startsAt} />}
      </div>
    );
  }
  const theme = THEME[event.category] ?? THEME[FALLBACK];
  if (!theme) return null;
  const Icon = theme.icon;
  const { day, month } = dayMonth(event.startsAt);
  return (
    <div aria-hidden className={cn("relative size-full overflow-hidden", theme.surface, theme.ink, className)}>
      <Icon weight="duotone" className="absolute -right-6 -bottom-8 size-44 opacity-25" />
      {!compact && (
        <div className="absolute top-4 left-5 leading-none">
          <div className="text-5xl font-bold tracking-tight">{day}</div>
          <div className="mt-1 text-sm font-semibold tracking-[0.2em]">{month}</div>
        </div>
      )}
    </div>
  );
}
