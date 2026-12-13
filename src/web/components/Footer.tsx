import { TicketIcon } from "@phosphor-icons/react";
import { Link } from "react-router";
import { categoryPath, cityPath } from "@shared/slug";
import { useDiscover, useMe } from "@/lib/queries";

type Item = { to: string; label: string };

function FooterList({ title, items }: { title: string; items: Item[] }) {
  return (
    <nav aria-label={title} className="flex flex-col gap-3">
      <h2 className="m-0 text-sm font-semibold">{title}</h2>
      <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm text-kumo-subtle">
        {items.map((item) => (
          <li key={item.to}>
            <Link to={item.to} className="transition hover:text-kumo-default">
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Every link points at a real page: categories and cities appear only while they have upcoming events. */
export function Footer() {
  const { data } = useDiscover();
  const { data: user, isPending } = useMe();
  const categories = (data?.categories ?? []).map((c) => ({ to: categoryPath(c.slug), label: c.plural }));
  const cities = (data?.cities ?? []).slice(0, 6).map((c) => ({ to: cityPath(c.slug), label: c.name }));
  const account: Item[] = user
    ? [
        { to: "/bookings", label: "My tickets" },
        { to: "/account", label: "Account settings" },
      ]
    : [
        { to: "/login", label: "Sign in" },
        { to: "/register", label: "Create account" },
      ];

  return (
    <footer className="mt-8 border-t border-kumo-hairline">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-10 px-4 py-10 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div className="col-span-2 flex flex-col gap-3 lg:col-span-1">
          <Link to="/" className="flex min-h-9 items-center gap-2 self-start font-bold tracking-tight">
            <TicketIcon weight="fill" className="size-6 text-kumo-brand" aria-hidden />
            Gatepass
          </Link>
          <p className="m-0 max-w-xs text-sm text-kumo-subtle">Find an event, book in seconds and walk in with a QR pass.</p>
        </div>
        {categories.length > 0 && <FooterList title="Categories" items={categories} />}
        {cities.length > 0 && <FooterList title="Cities" items={cities} />}
        {!isPending && <FooterList title="Account" items={account} />}
      </div>
      <div className="border-t border-kumo-hairline">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-x-6 gap-y-1 px-4 py-4 text-xs text-kumo-subtle">
          <span>© {new Date().getFullYear()} Gatepass</span>
          <span>Sample events are marked “Sample” and are not real listings.</span>
        </div>
      </div>
    </footer>
  );
}
