import type { Category } from "./schemas";

export type Role = "user" | "staff" | "admin";
export type SessionUser = { id: string; name: string; email: string; role: Role; emailVerified: boolean; avatarSeed: string | null };

export type EventDto = {
  id: string;
  code: string;
  name: string;
  description: string;
  venue: string;
  /** Optional: powers city pages and structured-data addresses. */
  city: string | null;
  category: Category;
  startsAt: string;
  pricePaise: number;
  totalSeats: number;
  availableSeats: number;
  soldOut: boolean;
  started: boolean;
  imageUrl: string | null;
  isSeed: boolean;
  createdAt: string;
  updatedAt: string;
};

export type TicketStatus = "issued" | "checked_in" | "cancelled";
export type TicketDto = { id: string; status: TicketStatus; checkedInAt: string | null; credential: string };

export type BookingDto = {
  id: string;
  eventId: string;
  quantity: number;
  unitPricePaise: number;
  totalPricePaise: number;
  status: "confirmed" | "cancelled";
  bookedAt: string;
  cancelledAt: string | null;
  event: EventDto;
  tickets: TicketDto[];
};

export type EventPage = { events: EventDto[]; total: number; page: number; limit: number };

export type CheckInResult = {
  outcome: "valid";
  ticket: {
    id: string;
    shortCode: string;
    holder: string;
    bookingId: string;
    event: { id: string; name: string; venue: string; startsAt: string };
    checkedInAt: string | null;
  };
};

export type EventOverview = {
  event: EventDto;
  stats: { bookings: number; ticketsSold: number; checkedIn: number; revenuePaise: number; totalSeats: number; availableSeats: number };
  bookings: {
    id: string;
    user: { name: string; email: string; avatarSeed: string | null };
    quantity: number;
    totalPricePaise: number;
    status: "confirmed" | "cancelled";
    bookedAt: string;
  }[];
};

export type AttendeeTicket = {
  id: string;
  shortCode: string;
  holder: { name: string; email: string; avatarSeed: string | null };
  bookingId: string;
  status: TicketStatus;
  checkedInAt: string | null;
};
