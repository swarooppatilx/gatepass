import { Badge, Banner, Button, Dialog, Empty, Input, LinkButton, Loader, Table, Tabs } from "@cloudflare/kumo";
import { QrCodeIcon, TrashIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { EventForm, type EventPayload } from "../components/EventForm";
import { Poster } from "../components/Poster";
import { ApiError, api, errorMessage } from "../lib/api";
import { formatDateTime, formatPrice } from "../lib/format";
import { useAttendees, useOverview } from "../lib/queries";

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-kumo-base p-4 ring ring-kumo-hairline">
      <span className="text-sm text-kumo-subtle">{label}</span>
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
    </div>
  );
}

const STATUS_BADGE = { confirmed: "success", cancelled: "destructive", issued: "success", checked_in: "neutral" } as const;
const STATUS_LABEL = { confirmed: "Confirmed", cancelled: "Cancelled", issued: "Not yet arrived", checked_in: "Checked in" } as const;

export function AdminEvent() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data, isPending, error } = useOverview(id);
  const [tab, setTab] = useState("bookings");
  const refresh = () => void qc.invalidateQueries();

  const update = useMutation({ mutationFn: (p: EventPayload) => api(`/api/events/${id}`, { method: "PUT", body: p }), onSuccess: refresh });
  const addSeats = useMutation({ mutationFn: (seats: number) => api(`/api/events/${id}/add-seats`, { method: "POST", body: { seats } }), onSuccess: refresh });
  const [seatsInput, setSeatsInput] = useState("10");
  const upload = useMutation({ mutationFn: (file: File) => uploadImage(id, file), onSuccess: refresh });
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const remove = useMutation({
    mutationFn: () => api(`/api/events/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      navigate("/admin");
    },
  });

  if (isPending) return <div className="flex justify-center py-24"><Loader size="lg" /></div>;
  if (error || !data) return <Empty title="Couldn't load event" description={errorMessage(error)} contents={<LinkButton href="/admin">Back</LinkButton>} />;
  const { event, stats } = data;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <div className="aspect-[16/10] w-full overflow-hidden rounded-xl sm:w-64 sm:shrink-0">
          <Poster event={event} />
        </div>
        <div className="flex flex-1 flex-col gap-2">
          <h1 className="text-3xl font-bold tracking-tight">{event.name}</h1>
          <p className="text-kumo-subtle">
            {formatDateTime(event.startsAt)} · {event.venue} · {formatPrice(event.pricePaise)}
          </p>
          <span className="font-mono text-xs text-kumo-subtle">{event.code}</span>
          <div className="mt-2 flex flex-wrap gap-2">
            <LinkButton href={`/scan?event=${event.id}`} variant="primary" icon={QrCodeIcon} onClick={(e) => { e.preventDefault(); navigate(`/scan?event=${event.id}`); }}>
              Open check-in
            </LinkButton>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              aria-label="Event image file"
              onChange={(e) => e.target.files?.[0] && upload.mutate(e.target.files[0])}
            />
            <Button variant="secondary" icon={UploadSimpleIcon} loading={upload.isPending} onClick={() => fileRef.current?.click()}>
              {event.imageUrl ? "Replace image" : "Upload image"}
            </Button>
            <Button variant="secondary-destructive" icon={TrashIcon} onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          </div>
          {upload.isError && <Banner variant="error" title={errorMessage(upload.error)} />}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Tickets sold" value={stats.ticketsSold} />
        <Stat label="Checked in" value={`${stats.checkedIn} / ${stats.ticketsSold}`} />
        <Stat label="Seats left" value={`${stats.availableSeats} / ${stats.totalSeats}`} />
        <Stat label="Revenue" value={formatPrice(stats.revenuePaise)} />
      </div>

      <div className="flex items-end gap-2">
        <div className="w-32">
          <Input label="Add seats" type="number" min="1" inputMode="numeric" value={seatsInput} onChange={(e) => setSeatsInput(e.target.value)} />
        </div>
        <Button variant="secondary" loading={addSeats.isPending} disabled={!(Number(seatsInput) >= 1)} onClick={() => addSeats.mutate(Number(seatsInput))}>
          Add seats
        </Button>
      </div>
      {addSeats.isError && <Banner variant="error" title={errorMessage(addSeats.error)} />}

      <Tabs
        variant="underline"
        value={tab}
        onValueChange={setTab}
        tabs={[
          { value: "bookings", label: `Bookings (${data.bookings.length})` },
          { value: "attendees", label: "Attendees" },
          { value: "details", label: "Edit details" },
        ]}
      />
      {tab === "bookings" && <BookingsTable rows={data.bookings} />}
      {tab === "attendees" && <Attendees id={id} />}
      {tab === "details" && (
        <div className="max-w-3xl">
          <EventForm event={event} onSubmit={(p) => update.mutate(p)} error={update.error} submitting={update.isPending} />
          {update.isSuccess && <Banner variant="default" title="Saved" />}
        </div>
      )}

      <Dialog.Root open={confirmDelete} onOpenChange={setConfirmDelete}>
        <Dialog size="sm" className="flex flex-col gap-4 p-6">
          <Dialog.Title className="text-lg font-semibold">Delete “{event.name}”?</Dialog.Title>
          <Dialog.Description className="text-kumo-subtle">Events that already have bookings can't be deleted. This can't be undone.</Dialog.Description>
          {remove.isError && <Banner variant="error" title={remove.error instanceof ApiError ? remove.error.message : "Delete failed"} />}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>Keep event</Button>
            <Button variant="destructive" loading={remove.isPending} onClick={() => remove.mutate()}>Delete</Button>
          </div>
        </Dialog>
      </Dialog.Root>
    </div>
  );
}

/** Raw-body upload: the Content-Type header carries the image type (the API validates it and the file's magic bytes). */
async function uploadImage(id: string, file: File) {
  const res = await fetch(`/api/events/${id}/image`, { method: "PUT", body: file, headers: { "content-type": file.type }, credentials: "same-origin" });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data?.error?.code ?? "UPLOAD_FAILED", data?.error?.message ?? "Upload failed");
  }
}

function BookingsTable({ rows }: { rows: { id: string; user: { name: string; email: string }; quantity: number; totalPricePaise: number; status: "confirmed" | "cancelled"; bookedAt: string }[] }) {
  if (rows.length === 0) return <Empty size="sm" title="No bookings yet" />;
  return (
    <div className="overflow-x-auto rounded-xl ring ring-kumo-hairline">
      <DataTable head={["Attendee", "Tickets", "Total", "Booked", "Status"]}>
        {rows.map((b) => (
          <Table.Row key={b.id}>
            <Table.Cell><div className="font-medium">{b.user.name}</div><div className="text-xs text-kumo-subtle">{b.user.email}</div></Table.Cell>
            <Table.Cell>{b.quantity}</Table.Cell>
            <Table.Cell>{formatPrice(b.totalPricePaise)}</Table.Cell>
            <Table.Cell>{formatDateTime(b.bookedAt)}</Table.Cell>
            <Table.Cell><Badge variant={STATUS_BADGE[b.status]}>{STATUS_LABEL[b.status]}</Badge></Table.Cell>
          </Table.Row>
        ))}
      </DataTable>
    </div>
  );
}

function Attendees({ id }: { id: string }) {
  const { data, isPending, error } = useAttendees(id);
  if (isPending) return <Loader />;
  if (error) return <Banner variant="error" title={errorMessage(error)} />;
  if (data.length === 0) return <Empty size="sm" title="No tickets issued yet" />;
  return (
    <div className="overflow-x-auto rounded-xl ring ring-kumo-hairline">
      <DataTable head={["Holder", "Pass", "Status", "Checked in"]}>
        {data.map((t) => (
          <Table.Row key={t.id}>
            <Table.Cell><div className="font-medium">{t.holder.name}</div><div className="text-xs text-kumo-subtle">{t.holder.email}</div></Table.Cell>
            <Table.Cell><span className="font-mono text-xs">{t.shortCode}</span></Table.Cell>
            <Table.Cell><Badge variant={STATUS_BADGE[t.status === "cancelled" ? "cancelled" : t.status]}>{t.status === "cancelled" ? "Cancelled" : STATUS_LABEL[t.status]}</Badge></Table.Cell>
            <Table.Cell>{t.checkedInAt ? formatDateTime(t.checkedInAt) : "—"}</Table.Cell>
          </Table.Row>
        ))}
      </DataTable>
    </div>
  );
}

function DataTable({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <Table>
      <Table.Header>
        <Table.Row>
          {head.map((h) => (
            <Table.Head key={h}>{h}</Table.Head>
          ))}
        </Table.Row>
      </Table.Header>
      <Table.Body>{children}</Table.Body>
    </Table>
  );
}
