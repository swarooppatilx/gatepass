import { Banner, Button, Empty, LinkButton, Loader, Text } from "@cloudflare/kumo";
import { CalendarBlankIcon, MapPinIcon, MinusIcon, PencilSimpleIcon, PlusIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { MAX_TICKETS_PER_BOOKING } from "../../shared/schemas";
import { CATEGORY_INFO } from "../../shared/categories";
import { eventMeta } from "../../shared/seo";
import { categoryPath, eventPath } from "../../shared/slug";
import type { EventDto } from "../../shared/types";
import { AddToCalendar } from "../components/AddToCalendar";
import { AvailabilityBadge, EventCard } from "../components/EventCard";
import { Poster } from "../components/Poster";
import { ApiError, errorMessage } from "../lib/api";
import { CATEGORY_LABEL, formatLongDate, formatPrice, formatTime } from "../lib/format";
import { usePageMeta } from "../lib/pageMeta";
import { useBook, useDiscover, useEvent, useEvents, useMe } from "../lib/queries";
import { Breadcrumbs } from "./Landing";

export function EventDetail() {
  const { id: ref = "" } = useParams();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { data: event, isPending, error } = useEvent(ref);
  const { data: user } = useMe();
  const { data: discover } = useDiscover();
  const book = useBook(event?.id ?? "");
  const [quantity, setQuantity] = useState(1);
  // One key per (event, quantity) attempt: retrying the same click can never create a second booking.
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());

  // Old links (a previous name, or the bare id) settle on the canonical URL without adding a history entry.
  const canonicalPath = event ? eventPath(event) : null;
  useEffect(() => {
    if (canonicalPath && pathname !== canonicalPath) navigate(canonicalPath, { replace: true });
  }, [canonicalPath, pathname, navigate]);
  // On phones the booking panel sits below the fold; the sticky bar shows only while the panel itself is off-screen.
  const panel = useRef<HTMLElement>(null);
  const [panelVisible, setPanelVisible] = useState(false);
  const eventId = event?.id;
  useEffect(() => {
    if (!eventId || !panel.current || typeof IntersectionObserver === "undefined") return;
    // "Visible" means the whole panel is on screen: the Book button is at its bottom edge, so a partly shown panel isn't enough.
    const watcher = new IntersectionObserver(([entry]) => setPanelVisible((entry?.intersectionRatio ?? 0) >= 0.95), {
      threshold: [0, 0.95, 1],
    });
    watcher.observe(panel.current);
    return () => watcher.disconnect();
  }, [eventId]);
  usePageMeta(
    event
      ? { ...eventMeta(event, window.location.origin, Date.now()) }
      : {
          title: error ? "Event not found | Gatepass" : "Event | Gatepass",
          description: "Event details and tickets.",
          robots: "noindex,nofollow",
        },
  );

  if (isPending)
    return (
      <div className="flex justify-center py-24">
        <Loader size="lg" />
      </div>
    );
  if (error || !event) {
    const missing = error instanceof ApiError && error.status === 404;
    return (
      <Empty
        title={missing ? "Event not found" : "Couldn't load this event"}
        description={missing ? "It may have been removed." : errorMessage(error)}
        contents={
          <LinkButton href="/" variant="primary">
            Back to events
          </LinkButton>
        }
      />
    );
  }

  const here = eventPath(event);
  const max = Math.max(1, Math.min(MAX_TICKETS_PER_BOOKING, event.availableSeats));
  const closed = event.soldOut || event.started;
  const total = event.pricePaise * quantity;

  const change = (q: number) => {
    setQuantity(q);
    setAttempt(crypto.randomUUID());
  };

  async function submit() {
    if (!user) return navigate("/login", { state: { from: here } });
    try {
      const { booking } = await book.mutateAsync({ tickets: quantity, key: attempt });
      navigate(`/bookings/${booking.id}`, { state: { justBooked: true } });
    } catch {
      setAttempt(crypto.randomUUID()); // a definite failure: the next click is a new attempt
    }
  }

  return (
    // Source order is the reading and tab order: details, then the booking panel, then related events. On large screens
    // the panel moves to its own column beside both.
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
      <div className="flex flex-col gap-6 lg:col-start-1 lg:row-start-1">
        <Breadcrumbs
          items={[
            { name: "Home", to: "/" },
            ...(discover?.categories.some((c) => c.category === event.category)
              ? [{ name: CATEGORY_INFO[event.category].plural, to: categoryPath(CATEGORY_INFO[event.category].slug) }]
              : []),
            { name: event.name },
          ]}
        />
        <div className="aspect-[16/8] overflow-hidden rounded-xl">
          <Poster event={event} priority sizes="(min-width: 1024px) 66vw, 100vw" />
        </div>
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Text variant="secondary" size="xs" bold>
              {CATEGORY_LABEL[event.category]?.toUpperCase()}
            </Text>
            <AvailabilityBadge event={event} />
            {event.isSeed && (
              <Text variant="secondary" size="xs">
                Sample event
              </Text>
            )}
          </div>
          <h1 className="text-3xl font-bold tracking-tight">{event.name}</h1>
          <div className="flex flex-col gap-1.5 text-kumo-strong">
            <span className="flex items-start gap-2">
              <CalendarBlankIcon className="mt-0.5 size-5 shrink-0 text-kumo-subtle" aria-hidden />
              <span>
                <span className="block font-medium">{formatLongDate(event.startsAt)}</span>
                <span className="block text-kumo-subtle">{formatTime(event.startsAt)}</span>
              </span>
            </span>
            <span className="flex items-center gap-2">
              <MapPinIcon className="size-5 text-kumo-subtle" aria-hidden />
              {event.venue}
            </span>
          </div>
          {event.description && <p className="max-w-prose whitespace-pre-line text-kumo-strong">{event.description}</p>}
          <div>
            <AddToCalendar event={event} />
          </div>
          <span className="font-mono text-xs text-kumo-subtle">Event code {event.code}</span>
        </div>
      </div>

      <aside
        id="booking"
        ref={panel}
        className="scroll-mt-20 lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start"
      >
        <div className="flex flex-col gap-4 rounded-xl bg-kumo-base p-5 ring ring-kumo-hairline">
          <div className="flex items-baseline justify-between">
            <p className="text-2xl font-semibold">{formatPrice(event.pricePaise)}</p>
            <Text variant="secondary" size="sm">
              per ticket
            </Text>
          </div>

          {closed ? (
            <Banner variant="secondary" title={event.started ? "This event has already started" : "This event is sold out"} />
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span id="qty-label" className="text-sm font-medium">
                  Tickets
                </span>
                <fieldset aria-labelledby="qty-label" className="m-0 flex items-center gap-3 border-0 p-0">
                  <Button
                    variant="secondary"
                    shape="square"
                    icon={MinusIcon}
                    aria-label="Fewer tickets"
                    disabled={quantity <= 1}
                    onClick={() => change(quantity - 1)}
                  />
                  <span aria-live="polite" className="w-6 text-center text-lg font-semibold tabular-nums">
                    {quantity}
                  </span>
                  <Button
                    variant="secondary"
                    shape="square"
                    icon={PlusIcon}
                    aria-label="More tickets"
                    disabled={quantity >= max}
                    onClick={() => change(quantity + 1)}
                  />
                </fieldset>
              </div>
              <div className="flex items-baseline justify-between border-t border-kumo-hairline pt-3">
                <span className="text-sm text-kumo-subtle">Total</span>
                <span className="text-lg font-semibold">{formatPrice(total)}</span>
              </div>
            </>
          )}

          {book.isError && <Banner variant="error" title="Booking failed" description={errorMessage(book.error)} />}
          <Button variant="primary" size="lg" disabled={closed} loading={book.isPending} onClick={submit}>
            {closed
              ? event.started
                ? "Event started"
                : "Sold out"
              : user
                ? `Book ${quantity} ticket${quantity > 1 ? "s" : ""}`
                : "Sign in to book"}
          </Button>
          {user?.role === "admin" && (
            <LinkButton href={`/admin/events/${event.id}`} variant="ghost" icon={PencilSimpleIcon}>
              Manage event
            </LinkButton>
          )}
        </div>
      </aside>
      <MoreLikeThis event={event} />
      {!closed && !panelVisible && (
        <div className="fixed inset-x-0 bottom-0 z-10 flex items-center justify-between gap-3 border-t border-kumo-hairline bg-kumo-base px-4 py-3 lg:hidden">
          <div>
            <p className="m-0 text-lg font-semibold leading-tight">{formatPrice(event.pricePaise)}</p>
            <Text variant="secondary" size="xs">
              per ticket
            </Text>
          </div>
          <LinkButton href="#booking" variant="primary" size="lg">
            Choose tickets
          </LinkButton>
        </div>
      )}
    </div>
  );
}

/** Other upcoming events in the same category, from the same search API the home page uses. */
function MoreLikeThis({ event }: { event: EventDto }) {
  const { data } = useEvents(new URLSearchParams({ category: event.category, limit: "4" }).toString());
  const others = data?.events.filter((e) => e.id !== event.id).slice(0, 3) ?? [];
  if (others.length === 0) return null;
  return (
    <section aria-labelledby="more-like-this" className="flex flex-col gap-4 border-t border-kumo-hairline pt-6 lg:col-start-1">
      <h2 id="more-like-this" className="text-xl font-semibold">
        More like this
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {others.map((e) => (
          <EventCard key={e.id} event={e} heading="h3" />
        ))}
      </div>
    </section>
  );
}
