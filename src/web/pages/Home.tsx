import { Button, Empty, Input, Pagination, Select, Tabs, Text } from "@cloudflare/kumo";
import { CalendarXIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { CATEGORIES } from "../../shared/schemas";
import { homeMeta } from "../../shared/seo";
import { categoryPath, cityPath, eventPath } from "../../shared/slug";
import type { EventDto } from "../../shared/types";
import { EventCard } from "../components/EventCard";
import { EventCardSkeleton } from "@/components/EventCardSkeleton";
import { SearchBox } from "@/components/SearchBox";
import { Poster } from "../components/Poster";
import { CATEGORY_INFO } from "@shared/categories";
import { CATEGORY_LABEL, formatDateTime, formatPrice } from "../lib/format";
import { usePageMeta } from "../lib/pageMeta";
import { useDiscover, useEvents } from "../lib/queries";

const PER_PAGE = 9;

// Rupee bands in paise. "any" removes both bounds.
const PRICE_BANDS: Record<string, { label: string; min?: number; max?: number }> = {
  any: { label: "Any price" },
  free: { label: "Free", max: 0 },
  low: { label: "Under ₹500", max: 49_900 },
  mid: { label: "₹500 – ₹1,500", min: 50_000, max: 150_000 },
  high: { label: "₹1,500 and above", min: 150_000 },
};

const startOfDay = (d: string) => new Date(`${d}T00:00:00`).toISOString();
const endOfDay = (d: string) => new Date(`${d}T23:59:59`).toISOString();

export function Home() {
  const [sp, setSp] = useSearchParams();
  const q = sp.get("q") ?? "";
  const category = sp.get("category") ?? "all";
  const price = sp.get("price") ?? "any";
  const from = sp.get("from") ?? "";
  const to = sp.get("to") ?? "";
  const sort = sp.get("sort") ?? "date";
  const page = Number(sp.get("page") ?? 1) || 1;

  // Typing updates local state immediately; the URL (and so the query) follows after a pause.
  const [draft, setDraft] = useState(q);
  // Our own push lands in the URL a moment later; copying it back would undo whatever was typed or cleared in between.
  const pushed = useRef<string | null>(null);
  useEffect(() => {
    if (q !== pushed.current) setDraft(q);
    pushed.current = null;
  }, [q]);
  useEffect(() => {
    if (draft === q) return;
    const t = setTimeout(() => {
      pushed.current = draft;
      update({ q: draft });
    }, 300);
    return () => clearTimeout(t);
  });

  function update(changes: Record<string, string>) {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(changes)) {
      if (v && v !== "all" && v !== "any") next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in changes)) next.delete("page");
    setSp(next, { replace: true });
  }

  const band: { min?: number; max?: number } = PRICE_BANDS[price] ?? {};
  const params = new URLSearchParams({ page: String(page), limit: String(PER_PAGE) });
  if (q) params.set("q", q);
  if (sort !== "date") params.set("sort", sort);
  if (category !== "all") params.set("category", category);
  if (from) params.set("from", startOfDay(from));
  if (to) params.set("to", endOfDay(to));
  if (band.min !== undefined) params.set("minPrice", String(band.min));
  if (band.max !== undefined) params.set("maxPrice", String(band.max));

  const { data, isPending, isError, refetch, isPlaceholderData } = useEvents(params.toString());
  const chips = [
    q && { key: "q", label: `“${q}”` },
    category !== "all" && { key: "category", label: CATEGORY_LABEL[category] ?? category },
    price !== "any" && { key: "price", label: PRICE_BANDS[price]?.label ?? price },
    from && { key: "from", label: `From ${from}` },
    to && { key: "to", label: `To ${to}` },
  ].filter((c): c is { key: string; label: string } => Boolean(c));
  const filtered = Boolean(q || sort !== "date" || category !== "all" || price !== "any" || from || to);
  usePageMeta(
    homeMeta(window.location.origin, {
      q,
      sort: sort === "date" ? "" : sort,
      category: category === "all" ? "" : category,
      price: price === "any" ? "" : price,
      from,
      to,
      page: page > 1 ? String(page) : "",
    }),
  );

  // The soonest upcoming event, only when browsing unfiltered, so it is never at odds with the search above it.
  const nextUp = !filtered && page === 1 ? data?.events.find((e) => !e.started && !e.soldOut) : undefined;

  return (
    <div className="flex flex-col gap-8">
      <section className="grid items-center gap-6 pt-2 lg:grid-cols-[1fr_1.05fr] lg:gap-10">
        <div className="flex flex-col gap-4">
          <h1 className="max-w-2xl text-3xl font-bold tracking-tight text-balance sm:text-4xl">Find your next night out.</h1>
          <Text variant="secondary">Concerts, conferences, matches and more. Book in seconds, walk in with a QR code.</Text>
          <div className="max-w-xl">
            <SearchBox value={draft} onChange={setDraft} />
          </div>
          <CityShortcuts />
        </div>
        {nextUp && <NextUp event={nextUp} />}
      </section>

      <section aria-label="Filters" className="flex flex-col gap-4">
        <div className="-mx-4 overflow-x-auto px-4 max-sm:[&_[role=tab]]:min-h-10">
          <Tabs
            variant="underline"
            value={category}
            onValueChange={(v) => update({ category: v })}
            tabs={[{ value: "all", label: "All" }, ...CATEGORIES.map((c) => ({ value: c, label: CATEGORY_INFO[c].plural }))]}
          />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-[calc(50%-0.375rem)] sm:w-44">
            <Input label="From" type="date" value={from} onChange={(e) => update({ from: e.target.value })} />
          </div>
          <div className="w-[calc(50%-0.375rem)] sm:w-44">
            <Input label="To" type="date" value={to} min={from || undefined} onChange={(e) => update({ to: e.target.value })} />
          </div>
          <div className="w-[calc(50%-0.375rem)] sm:w-48">
            <Select
              label="Price"
              value={price}
              onValueChange={(v) => update({ price: String(v) })}
              items={Object.fromEntries(Object.entries(PRICE_BANDS).map(([k, b]) => [k, b.label]))}
            />
          </div>
          <div className="w-[calc(50%-0.375rem)] sm:w-48">
            <Select
              label="Sort by"
              value={sort}
              onValueChange={(v) => update({ sort: String(v) === "date" ? "" : String(v) })}
              items={{ date: "Soonest first", price_asc: "Price: low to high", price_desc: "Price: high to low" }}
            />
          </div>
          {filtered && (
            <Button variant="ghost" onClick={() => setSp({}, { replace: true })}>
              Clear filters
            </Button>
          )}
        </div>
        {chips.length > 0 && (
          <ul aria-label="Active filters" className="m-0 flex list-none flex-wrap gap-2 p-0">
            {chips.map((c) => (
              <li key={c.key}>
                <button
                  type="button"
                  aria-label={`Remove filter: ${c.label}`}
                  onClick={() => update({ [c.key]: "" })}
                  className="flex cursor-pointer items-center gap-1.5 rounded-full bg-kumo-tint px-3 py-1 text-sm hover:bg-kumo-recessed"
                >
                  {c.label}
                  <XIcon aria-hidden className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-live="polite" className={isPlaceholderData ? "opacity-60 transition" : "transition"}>
        {isPending ? (
          <ul aria-label="Loading events" className="m-0 grid list-none gap-x-5 gap-y-8 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: PER_PAGE }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders, never reordered
              <li key={i}>
                <EventCardSkeleton />
              </li>
            ))}
          </ul>
        ) : isError ? (
          <Empty
            icon={<CalendarXIcon size={40} />}
            title="Couldn't load events"
            description="Check your connection and try again."
            contents={<Button onClick={() => refetch()}>Retry</Button>}
          />
        ) : data.events.length === 0 ? (
          <Empty
            icon={<MagnifyingGlassIcon size={40} />}
            title={filtered ? "No events match your filters" : "No upcoming events yet"}
            description={filtered ? "Try a different search or clear the filters." : "Check back soon."}
            contents={filtered ? <Button onClick={() => setSp({}, { replace: true })}>Clear filters</Button> : undefined}
          />
        ) : (
          <>
            <ul className="m-0 grid list-none gap-x-5 gap-y-8 p-0 sm:grid-cols-2 lg:grid-cols-3">
              {data.events.map((e) => (
                <li key={e.id} className="flex">
                  <div className="flex w-full flex-col">
                    <EventCard event={e} />
                  </div>
                </li>
              ))}
            </ul>
            {data.total > PER_PAGE && (
              <div className="mt-8 flex justify-center">
                <Pagination page={page} setPage={(p) => update({ page: String(p) })} perPage={PER_PAGE} totalCount={data.total} />
              </div>
            )}
          </>
        )}
      </section>

      {!filtered && <Discovery />}
    </div>
  );
}

/** The busiest cities as one-tap shortcuts under the search; the full list is in the discovery section below. */
function CityShortcuts() {
  const { data } = useDiscover();
  const cities = data?.cities.slice(0, 5) ?? [];
  if (cities.length === 0) return null;
  return (
    <nav aria-label="Popular cities" className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-kumo-subtle">Popular cities</span>
      {cities.map((c) => (
        <Link key={c.slug} to={cityPath(c.slug)} className="rounded-full px-3 py-2 ring ring-kumo-hairline hover:ring-kumo-line sm:py-1">
          {c.name}
        </Link>
      ))}
    </nav>
  );
}

/** Real links into category and city pages; only categories and cities that have upcoming events appear. */
function Discovery() {
  const { data } = useDiscover();
  if (!data || (data.categories.length === 0 && data.cities.length === 0)) return null;
  return (
    <div className="grid gap-8 border-t border-kumo-hairline pt-8 md:grid-cols-2">
      {data.categories.length > 0 && (
        <nav aria-labelledby="browse-categories" className="flex flex-col gap-3">
          <h2 id="browse-categories" className="text-xl font-semibold">
            Browse by category
          </h2>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {data.categories.map((c) => (
              <li key={c.slug}>
                <Link
                  to={categoryPath(c.slug)}
                  className="inline-block rounded-full px-3.5 py-1.5 text-sm ring ring-kumo-hairline hover:ring-kumo-line"
                >
                  {c.plural} <span className="text-kumo-subtle">({c.count})</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {data.cities.length > 0 && (
        <nav aria-labelledby="browse-cities" className="flex flex-col gap-3">
          <h2 id="browse-cities" className="text-xl font-semibold">
            Cities with upcoming events
          </h2>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {data.cities.map((c) => (
              <li key={c.slug}>
                <Link
                  to={cityPath(c.slug)}
                  className="inline-block rounded-full px-3.5 py-1.5 text-sm ring ring-kumo-hairline hover:ring-kumo-line"
                >
                  Events in {c.name} <span className="text-kumo-subtle">({c.count})</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

function NextUp({ event }: { event: EventDto }) {
  return (
    <Link
      to={eventPath(event)}
      className="group relative hidden aspect-video overflow-hidden rounded-2xl lg:block ring-1 ring-kumo-hairline focus-visible:outline-2"
    >
      <Poster
        event={event}
        priority
        sizes="(min-width: 1024px) 50vw, 100vw"
        className="transition-transform duration-300 group-hover:scale-[1.02]"
      />
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-kumo-contrast/90 via-kumo-contrast/60 to-transparent p-4 pt-14 text-kumo-inverse">
        <p className="text-xs font-semibold tracking-[0.15em] uppercase">Next up</p>
        <p className="mt-1 text-lg leading-tight font-semibold">{event.name}</p>
        <p className="mt-1 hidden text-sm sm:block">
          {formatDateTime(event.startsAt)} · {event.venue} · {formatPrice(event.pricePaise)}
        </p>
      </div>
    </Link>
  );
}
