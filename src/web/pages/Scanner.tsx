import { usePrivateMeta } from "@/lib/pageMeta";
import { Banner, Button, Empty, Input, Loader, Select } from "@cloudflare/kumo";
import { CameraIcon, CameraSlashIcon, CheckCircleIcon, WarningCircleIcon, XCircleIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import type { CheckInResult, EventDto } from "../../shared/types";
import { useQrScanner } from "../components/useQrScanner";
import { ApiError, api } from "../lib/api";
import { formatDateTime } from "../lib/format";

type Outcome = { tone: "ok" | "warn" | "bad"; title: string; detail?: string };

// Every outcome comes from the server's verdict; the UI only chooses how to present it.
const TITLES: Record<string, { tone: Outcome["tone"]; title: string }> = {
  ALREADY_CHECKED_IN: { tone: "warn", title: "Already checked in" },
  TICKET_CANCELLED: { tone: "bad", title: "Ticket cancelled" },
  INVALID_TICKET: { tone: "bad", title: "Invalid ticket" },
  WRONG_EVENT: { tone: "warn", title: "Wrong event" },
  ADMISSION_CLOSED: { tone: "bad", title: "Admission closed" },
  FORBIDDEN: { tone: "bad", title: "Not authorised to scan" },
  UNAUTHENTICATED: { tone: "bad", title: "Signed out: please sign in again" },
};

function describe(err: unknown): Outcome {
  if (err instanceof ApiError) {
    const known = TITLES[err.code];
    const checkedInAt = (err.details as { checkedInAt?: string } | undefined)?.checkedInAt;
    return {
      ...(known ?? { tone: "bad", title: "Couldn't check in" }),
      detail: checkedInAt ? `Used ${formatDateTime(checkedInAt)}` : err.message,
    };
  }
  return { tone: "bad", title: "Network problem", detail: "Nothing was changed. Scan again." };
}

const TONE = {
  ok: { box: "bg-kumo-success/15 ring-kumo-success", Icon: CheckCircleIcon, color: "text-kumo-success" },
  warn: { box: "bg-kumo-warning/15 ring-kumo-warning", Icon: WarningCircleIcon, color: "text-kumo-warning" },
  bad: { box: "bg-kumo-danger/15 ring-kumo-danger", Icon: XCircleIcon, color: "text-kumo-danger" },
};

export function Scanner() {
  usePrivateMeta("Check-in");
  const [sp, setSp] = useSearchParams();
  const { data: events, isPending } = useQuery({
    queryKey: ["gate-events"],
    queryFn: async () => (await api<{ events: EventDto[] }>("/api/check-in/events")).events,
  });
  const eventId = sp.get("event") ?? events?.[0]?.id ?? "";
  const [camera, setCamera] = useState(false);
  const [manual, setManual] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busy, setBusy] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const eventIdRef = useRef(eventId);
  eventIdRef.current = eventId;
  const busyRef = useRef(false);

  const submit = useCallback(async (credential: string) => {
    if (busyRef.current || !eventIdRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await api<CheckInResult>("/api/check-in", {
        method: "POST",
        body: { credential: credential.trim(), eventId: eventIdRef.current },
      });
      setOutcome({ tone: "ok", title: "Admit", detail: `${res.ticket.holder} · pass ${res.ticket.shortCode}` });
      navigator.vibrate?.(60);
    } catch (e) {
      setOutcome(describe(e));
      navigator.vibrate?.([80, 60, 80]);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const cameraError = useQrScanner(videoRef, camera, submit);

  if (isPending)
    return (
      <div className="flex justify-center py-24">
        <Loader size="lg" />
      </div>
    );
  if (!events?.length)
    return <Empty title="No events to check in" description="Events appear here from 24 hours before they start until 24 hours after." />;

  const tone = outcome && TONE[outcome.tone];
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-5">
      <h1 className="text-3xl font-bold tracking-tight">Check-in</h1>
      <Select
        label="Event"
        value={eventId}
        onValueChange={(v) => {
          setSp({ event: String(v) }, { replace: true });
          setOutcome(null);
        }}
        items={Object.fromEntries(events.map((e) => [e.id, `${e.name} · ${formatDateTime(e.startsAt)}`]))}
      />

      <div className="relative aspect-square overflow-hidden rounded-xl bg-kumo-recessed ring ring-kumo-hairline">
        <video ref={videoRef} muted playsInline className={camera ? "size-full object-cover" : "hidden"} aria-label="Camera preview" />
        {!camera && (
          <div className="flex size-full flex-col items-center justify-center gap-3 p-6 text-center text-kumo-subtle">
            <CameraSlashIcon className="size-10" aria-hidden />
            Camera is off
          </div>
        )}
      </div>
      {cameraError && camera && <Banner variant="alert" title={cameraError} />}
      <Button size="lg" variant={camera ? "secondary" : "primary"} icon={CameraIcon} onClick={() => setCamera((c) => !c)}>
        {camera ? "Stop camera" : "Start scanning"}
      </Button>

      <div role="status" aria-live="assertive" className="min-h-28">
        {busy ? (
          <div className="flex justify-center py-8">
            <Loader />
          </div>
        ) : outcome && tone ? (
          <div className={`flex items-center gap-4 rounded-xl p-5 ring-2 ${tone.box}`}>
            <tone.Icon weight="fill" className={`size-14 shrink-0 ${tone.color}`} aria-hidden />
            <div className="flex flex-col">
              <span className="text-2xl font-bold">{outcome.title}</span>
              {outcome.detail && <span className="text-kumo-strong">{outcome.detail}</span>}
            </div>
          </div>
        ) : (
          <p className="py-8 text-center text-kumo-subtle">Point the camera at a ticket QR code.</p>
        )}
      </div>

      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (manual.trim()) void submit(manual).then(() => setManual(""));
        }}
      >
        <div className="flex-1">
          <Input
            label="Or enter ticket code"
            placeholder="TKT1.…"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
          />
        </div>
        <Button type="submit" variant="secondary" disabled={!manual.trim() || busy}>
          Check in
        </Button>
      </form>
    </div>
  );
}
