import { usePrivateMeta } from "@/lib/pageMeta";
import { Badge, Button, Empty, LinkButton, Loader, Table } from "@cloudflare/kumo";
import { PlusIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import type { EventDto } from "../../shared/types";
import { EventForm, type EventPayload } from "../components/EventForm";
import { api, errorMessage } from "../lib/api";
import { formatDateTime, formatPrice } from "../lib/format";

export function AdminEvents() {
  usePrivateMeta("Manage events");
  const navigate = useNavigate();
  const { data, isPending, error } = useQuery({
    queryKey: ["admin-events"],
    queryFn: async () => {
      const { events } = await api<{ events: EventDto[] }>("/api/admin/events");
      // Upcoming events first with the soonest on top; events that have started follow, most recent first.
      const upcoming = events.filter((e) => !e.started).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
      const started = events.filter((e) => e.started).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
      return [...upcoming, ...started];
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">Events</h1>
        <LinkButton
          href="/admin/events/new"
          variant="primary"
          icon={PlusIcon}
          onClick={(e) => {
            e.preventDefault();
            navigate("/admin/events/new");
          }}
        >
          New event
        </LinkButton>
      </div>
      {isPending ? (
        <div className="flex justify-center py-20">
          <Loader size="lg" />
        </div>
      ) : error ? (
        <Empty title="Couldn't load events" description={errorMessage(error)} />
      ) : data.length === 0 ? (
        <Empty title="No events yet" description="Create your first event to start selling tickets." />
      ) : (
        <div className="overflow-x-auto rounded-xl ring ring-kumo-hairline">
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.Head>Event</Table.Head>
                <Table.Head>Starts</Table.Head>
                <Table.Head>Price</Table.Head>
                <Table.Head>Seats left</Table.Head>
                <Table.Head>
                  <span className="sr-only">Actions</span>
                </Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {data.map((ev) => (
                <Table.Row key={ev.id}>
                  <Table.Cell>
                    <div className="flex flex-col">
                      <span className="font-medium">{ev.name}</span>
                      <span className="font-mono text-xs text-kumo-subtle">{ev.code}</span>
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    {formatDateTime(ev.startsAt)} {ev.started && <Badge variant="neutral">Started</Badge>}
                  </Table.Cell>
                  <Table.Cell>{formatPrice(ev.pricePaise)}</Table.Cell>
                  <Table.Cell>
                    {ev.availableSeats} / {ev.totalSeats}
                  </Table.Cell>
                  <Table.Cell>
                    <LinkButton
                      href={`/admin/events/${ev.id}`}
                      variant="secondary"
                      size="sm"
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(`/admin/events/${ev.id}`);
                      }}
                    >
                      Manage
                    </LinkButton>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </div>
      )}
    </div>
  );
}

export function NewEvent() {
  usePrivateMeta("New event");
  const navigate = useNavigate();
  const qc = useQueryClient();
  const create = useMutation({
    mutationFn: (p: EventPayload) => api<{ event: EventDto }>("/api/events", { method: "POST", body: p }),
    onSuccess: ({ event }) => {
      void qc.invalidateQueries();
      navigate(`/admin/events/${event.id}`);
    },
  });
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">New event</h1>
      <EventForm onSubmit={(p) => create.mutate(p)} error={create.error} submitting={create.isPending} />
      <Button variant="ghost" onClick={() => navigate("/admin")}>
        Cancel
      </Button>
    </div>
  );
}
