const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export const formatPrice = (paise: number) => (paise === 0 ? "Free" : inr.format(paise / 100));

const dateTime = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const longDate = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZoneName: "short" });

export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
export const formatLongDate = (iso: string) => longDate.format(new Date(iso));
export const formatTime = (iso: string) => time.format(new Date(iso));
export const dayMonth = (iso: string) => {
  const d = new Date(iso);
  return { day: String(d.getDate()), month: d.toLocaleString("en-IN", { month: "short" }).toUpperCase() };
};

export const CATEGORY_LABEL: Record<string, string> = {
  concert: "Concert",
  conference: "Conference",
  sports: "Sports",
  theatre: "Theatre",
  comedy: "Comedy",
  workshop: "Workshop",
  festival: "Festival",
  other: "Other",
};

/** datetime-local input value (local time) <-> ISO UTC. */
export const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};
export const fromLocalInput = (v: string) => new Date(v).toISOString();
