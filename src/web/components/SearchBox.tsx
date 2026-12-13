import { useQuery } from "@tanstack/react-query";
import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { eventPath } from "@shared/slug";
import type { EventDto, EventPage } from "@shared/types";
import { Poster } from "@/components/Poster";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

const MIN_CHARS = 2;
const PAUSE_MS = 250;

/** Bold the part of `text` that matches the query, so people see why a suggestion appeared. */
function Highlight({ text, query }: { text: string; query: string }) {
  const at = text.toLowerCase().indexOf(query.toLowerCase());
  if (at < 0 || !query) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="bg-transparent font-semibold text-inherit">{text.slice(at, at + query.length)}</mark>
      {text.slice(at + query.length)}
    </>
  );
}

/**
 * Search field with live event suggestions. The page's own results follow `value` (debounced by the caller), while the
 * list here is fetched separately and only shown once it matches what's currently typed, so it can never go stale.
 */
export function SearchBox({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const navigate = useNavigate();
  const listId = useId();
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [settled, setSettled] = useState(value.trim());

  useEffect(() => {
    const t = setTimeout(() => setSettled(value.trim()), PAUSE_MS);
    return () => clearTimeout(t);
  }, [value]);

  const wanted = settled.length >= MIN_CHARS ? settled : null;
  const { data, isFetching, isError } = useQuery({
    queryKey: ["suggest", wanted],
    queryFn: () => api<EventPage>(`/api/events/search?${new URLSearchParams({ q: wanted ?? "", limit: "5" })}`),
    enabled: wanted !== null,
    staleTime: 30_000,
  });
  const current = value.trim() === settled && wanted !== null;
  const suggestions: EventDto[] = current ? (data?.events ?? []) : [];
  const showPanel = open && wanted !== null && value.trim().length >= MIN_CHARS;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function pick(event: EventDto) {
    setOpen(false);
    navigate(eventPath(event));
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (suggestions.length === 0) return;
      e.preventDefault();
      setOpen(true);
      setActive((i) => (e.key === "ArrowDown" ? (i + 1) % suggestions.length : (i - 1 + suggestions.length) % suggestions.length));
    } else if (e.key === "Enter") {
      const chosen = showPanel ? suggestions[active] : undefined;
      if (chosen) {
        e.preventDefault();
        pick(chosen);
      } else setOpen(false); // plain Enter: the page's results already follow the typed text
    } else if (e.key === "Escape") {
      if (open) setOpen(false);
      else onChange("");
    }
  }

  return (
    <div ref={root} className="relative">
      <MagnifyingGlassIcon aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-kumo-subtle" />
      <input
        type="text"
        role="combobox"
        aria-label="Search events"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 && showPanel ? `${listId}-${active}` : undefined}
        autoComplete="off"
        enterKeyHint="search"
        placeholder="Search events, venues or codes"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setActive(-1);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className="h-12 w-full rounded-xl bg-kumo-base pl-11 pr-11 text-base ring ring-kumo-hairline placeholder:text-kumo-subtle focus-visible:outline-2 "
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onChange("");
            setOpen(false);
          }}
          className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-kumo-subtle hover:bg-kumo-tint"
        >
          <XIcon aria-hidden className="size-4" />
        </button>
      )}
      <div
        id={listId}
        role="listbox"
        aria-label="Matching events"
        hidden={!showPanel}
        className="absolute inset-x-0 top-full z-20 mt-2 max-h-96 overflow-auto rounded-xl bg-kumo-base p-1 shadow-lg ring ring-kumo-hairline"
      >
        {showPanel && suggestions.length === 0 && (
          <div role="status" className="px-3 py-3 text-sm text-kumo-subtle">
            {isError ? "Couldn't load suggestions." : isFetching || !current ? "Searching…" : `No events match “${settled}”.`}
          </div>
        )}
        {suggestions.map((event, i) => (
          <div key={event.id} id={`${listId}-${i}`} role="option" tabIndex={-1} aria-selected={i === active}>
            <button
              type="button"
              tabIndex={-1}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(event)}
              className={`flex w-full cursor-pointer items-center gap-3 rounded-lg p-2 text-left ${i === active ? "bg-kumo-tint" : ""}`}
            >
              <span className="size-11 shrink-0 overflow-hidden rounded-lg">
                <Poster event={event} compact sizes="44px" />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  <Highlight text={event.name} query={settled} />
                </span>
                <span className="block truncate text-sm text-kumo-subtle">
                  {formatDateTime(event.startsAt)} · <Highlight text={event.venue} query={settled} />
                </span>
              </span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
