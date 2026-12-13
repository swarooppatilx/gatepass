import { zodResolver } from "@hookform/resolvers/zod";
import { Banner, Button, Input, InputArea, Select } from "@cloudflare/kumo";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { CATEGORIES } from "../../shared/schemas";
import type { EventDto } from "../../shared/types";
import { errorMessage } from "../lib/api";
import { CATEGORY_LABEL, fromLocalInput, toLocalInput } from "../lib/format";

// The form edits rupees and a local datetime; submit converts to the API's paise + UTC ISO.
const formSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{2,24}$/, "2-24 letters, digits or hyphens"),
  name: z.string().trim().min(3, "At least 3 characters").max(120),
  description: z.string().max(4000),
  venue: z.string().trim().min(2, "Enter a venue").max(160),
  city: z.string().trim().max(80),
  category: z.enum(CATEGORIES),
  startsAt: z.string().min(1, "Pick a date and time"),
  price: z.number("Enter a price").min(0, "Price can't be negative").max(1_000_000),
  totalSeats: z.number("Enter seats").int("Whole seats only").min(1, "At least 1").max(100_000),
});
type FormValues = z.infer<typeof formSchema>;

export type EventPayload = {
  code: string;
  name: string;
  description: string;
  venue: string;
  city: string;
  category: string;
  startsAt: string;
  pricePaise: number;
  totalSeats?: number;
};

export function EventForm({
  event,
  onSubmit,
  error,
  submitting,
}: {
  event?: EventDto;
  onSubmit: (p: EventPayload) => void;
  error?: unknown;
  submitting: boolean;
}) {
  const { register, control, handleSubmit, formState } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: event
      ? {
          code: event.code,
          name: event.name,
          description: event.description,
          venue: event.venue,
          city: event.city ?? "",
          category: event.category,
          startsAt: toLocalInput(event.startsAt),
          price: event.pricePaise / 100,
          totalSeats: event.totalSeats,
        }
      : { category: "concert", description: "", city: "" },
  });
  const e = formState.errors;

  return (
    <form
      noValidate
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={handleSubmit((v) =>
        onSubmit({
          code: v.code,
          name: v.name,
          description: v.description,
          venue: v.venue,
          city: v.city,
          category: v.category,
          startsAt: fromLocalInput(v.startsAt),
          pricePaise: Math.round(v.price * 100),
          ...(event ? {} : { totalSeats: v.totalSeats }),
        }),
      )}
    >
      <Input label="Event code" description="Unique, e.g. BLR-JAZZ-01" error={e.code?.message} {...register("code")} />
      <Input label="Name" error={e.name?.message} {...register("name")} />
      <Input label="Venue" error={e.venue?.message} {...register("venue")} />
      <Input label="City" description="Optional. Powers the city page and search listings." error={e.city?.message} {...register("city")} />
      <Controller
        control={control}
        name="category"
        render={({ field }) => (
          <Select label="Category" value={field.value} onValueChange={(v) => field.onChange(v)} items={CATEGORY_LABEL} />
        )}
      />
      <Input label="Starts" type="datetime-local" error={e.startsAt?.message} {...register("startsAt")} />
      <Input
        label="Ticket price (₹)"
        type="number"
        step="0.01"
        min="0"
        inputMode="decimal"
        description="0 for a free event"
        error={e.price?.message}
        {...register("price", { valueAsNumber: true })}
      />
      {!event && (
        <Input
          label="Total seats"
          type="number"
          min="1"
          inputMode="numeric"
          error={e.totalSeats?.message}
          {...register("totalSeats", { valueAsNumber: true })}
        />
      )}
      <div className="sm:col-span-2">
        <InputArea label="Description" minRows={3} error={e.description?.message} {...register("description")} />
      </div>
      {error ? (
        <div className="sm:col-span-2">
          <Banner variant="error" title={errorMessage(error)} />
        </div>
      ) : null}
      <div className="sm:col-span-2">
        <Button type="submit" variant="primary" loading={submitting}>
          {event ? "Save changes" : "Create event"}
        </Button>
      </div>
    </form>
  );
}
