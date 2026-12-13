import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AttendeeTicket, BookingDto, CheckInResult, EventDto, EventOverview, EventPage, SessionUser } from "../../shared/types";
import { ApiError, api } from "./api";

export const keys = {
  me: ["me"] as const,
  events: (qs: string) => ["events", qs] as const,
  event: (id: string) => ["event", id] as const,
  bookings: ["bookings"] as const,
  booking: (id: string) => ["booking", id] as const,
  overview: (id: string) => ["overview", id] as const,
  attendees: (id: string) => ["attendees", id] as const,
};

/** null = signed out. A 401 is an expected state, not an error. */
export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      try {
        return (await api<{ user: SessionUser }>("/api/me")).user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 60_000,
  });
}

export const useEvents = (qs: string) => useQuery({ queryKey: keys.events(qs), queryFn: () => api<EventPage>(`/api/events/search?${qs}`), placeholderData: (prev) => prev });
export const useEvent = (id: string) => useQuery({ queryKey: keys.event(id), queryFn: async () => (await api<{ event: EventDto }>(`/api/events/${id}`)).event });
export const useBookings = () => useQuery({ queryKey: keys.bookings, queryFn: async () => (await api<{ bookings: BookingDto[] }>("/api/bookings/me")).bookings });
export const useBooking = (id: string) => useQuery({ queryKey: keys.booking(id), queryFn: async () => (await api<{ booking: BookingDto }>(`/api/bookings/${id}`)).booking });
export const useOverview = (id: string) => useQuery({ queryKey: keys.overview(id), queryFn: () => api<EventOverview>(`/api/admin/events/${id}/overview`) });
export const useAttendees = (id: string) => useQuery({ queryKey: keys.attendees(id), queryFn: async () => (await api<{ tickets: AttendeeTicket[] }>(`/api/admin/events/${id}/tickets`)).tickets });

/** Book with a per-attempt idempotency key: a network retry of the same attempt can never double-book. */
export function useBook(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ tickets, key }: { tickets: number; key: string }) =>
      api<{ booking: BookingDto }>(`/api/events/${eventId}/book`, { method: "POST", body: { tickets }, headers: { "idempotency-key": key } }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.event(eventId) });
      void qc.invalidateQueries({ queryKey: keys.bookings });
      void qc.invalidateQueries({ queryKey: ["events"] });
    },
  });
}

export function useCancel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (bookingId: string) => api<{ booking: BookingDto }>(`/api/bookings/${bookingId}/cancel`, { method: "POST" }),
    onSettled: () => void qc.invalidateQueries(),
  });
}

export const useCheckIn = () =>
  useMutation({ mutationFn: (v: { credential: string; eventId: string }) => api<CheckInResult>("/api/check-in", { method: "POST", body: v }) });
