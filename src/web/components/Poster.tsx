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
const optimized = (url: string) => url.replace("/image/upload/", "/image/upload/f_auto,q_auto,w_900/");

/** Event artwork: the uploaded image when there is one, otherwise a typographic date poster. */
export function Poster({ event, className }: { event: Pick<EventDto, "name" | "category" | "startsAt" | "imageUrl">; className?: string }) {
  if (event.imageUrl) {
    return (
      <img src={optimized(event.imageUrl)} alt="" loading="lazy" decoding="async" className={cn("size-full object-cover", className)} />
    );
  }
  const theme = THEME[event.category] ?? THEME[FALLBACK];
  if (!theme) return null;
  const Icon = theme.icon;
  const { day, month } = dayMonth(event.startsAt);
  return (
    <div aria-hidden className={cn("relative size-full overflow-hidden", theme.surface, theme.ink, className)}>
      <Icon weight="duotone" className="absolute -right-6 -bottom-8 size-44 opacity-25" />
      <div className="absolute top-4 left-5 leading-none">
        <div className="text-5xl font-bold tracking-tight">{day}</div>
        <div className="mt-1 text-sm font-semibold tracking-[0.2em]">{month}</div>
      </div>
    </div>
  );
}
