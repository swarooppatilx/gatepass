import { Empty, Loader, LinkButton, Text } from "@cloudflare/kumo";
import { Link, useParams } from "react-router";
import { CATEGORY_INFO, categoryFromSlug } from "../../shared/categories";
import { categoryMeta, cityMeta } from "../../shared/seo";
import { EventCard } from "../components/EventCard";
import { usePageMeta } from "../lib/pageMeta";
import { useDiscover, useEvents } from "../lib/queries";

type Crumb = { name: string; to?: string };

function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="m-0 flex list-none flex-wrap items-center gap-2 p-0 text-sm text-kumo-subtle">
        {items.map((item, i) => (
          <li key={item.name} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden>/</span>}
            {item.to ? (
              <Link to={item.to} className="inline-block py-1 underline-offset-2 hover:underline">
                {item.name}
              </Link>
            ) : (
              <span aria-current="page">{item.name}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export { Breadcrumbs };

function Listing({ crumbs, heading, intro, query }: { crumbs: Crumb[]; heading: string; intro: string; query: string }) {
  const { data, isPending } = useEvents(query);
  return (
    <div className="flex flex-col gap-6">
      <Breadcrumbs items={crumbs} />
      <header className="flex max-w-2xl flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{heading}</h1>
        <Text variant="secondary">{intro}</Text>
      </header>
      {isPending ? (
        <div className="flex justify-center py-16">
          <Loader size="lg" />
        </div>
      ) : data && data.events.length > 0 ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {data.events.map((e) => (
            <EventCard key={e.id} event={e} />
          ))}
        </div>
      ) : (
        <Empty
          title="No upcoming events here"
          description="Check back soon, or browse everything."
          contents={<LinkButton href="/">All events</LinkButton>}
        />
      )}
    </div>
  );
}

export function CategoryPage() {
  const { slug = "" } = useParams();
  const category = categoryFromSlug(slug);
  const { data } = useEvents(new URLSearchParams({ category: category ?? "other", limit: "24" }).toString());
  const info = category ? CATEGORY_INFO[category] : null;
  usePageMeta(
    category && info
      ? {
          ...categoryMeta(category, window.location.origin, data?.total ?? 0),
          robots: data && data.total === 0 ? "noindex,follow" : "index,follow",
        }
      : { title: "Category not found | Gatepass", description: "This category does not exist.", robots: "noindex,nofollow" },
  );
  if (!category || !info)
    return (
      <Empty
        title="Category not found"
        description="That category does not exist."
        contents={<LinkButton href="/">All events</LinkButton>}
      />
    );
  return (
    <Listing
      crumbs={[{ name: "Home", to: "/" }, { name: info.plural }]}
      heading={info.plural}
      intro={info.intro}
      query={new URLSearchParams({ category, limit: "24" }).toString()}
    />
  );
}

export function CityPage() {
  const { slug = "" } = useParams();
  const { data: discover, isPending } = useDiscover();
  const city = discover?.cities.find((c) => c.slug === slug);
  usePageMeta(
    city
      ? cityMeta(city.name, city.slug, window.location.origin, city.count)
      : { title: "City not found | Gatepass", description: "There are no upcoming events in this city.", robots: "noindex,nofollow" },
  );
  if (isPending)
    return (
      <div className="flex justify-center py-16">
        <Loader size="lg" />
      </div>
    );
  if (!city)
    return (
      <Empty
        title="No events in this city"
        description="There are no upcoming events here right now."
        contents={<LinkButton href="/">All events</LinkButton>}
      />
    );
  return (
    <Listing
      crumbs={[{ name: "Home", to: "/" }, { name: city.name }]}
      heading={`Events in ${city.name}`}
      intro={`Upcoming events in ${city.name}, with dates, venues and ticket prices.`}
      query={new URLSearchParams({ city: city.name, limit: "24" }).toString()}
    />
  );
}
