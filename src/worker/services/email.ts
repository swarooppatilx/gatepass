import { eventIcs } from "../../shared/calendar";
import { formatPrice } from "../../shared/money";
import type { BookingDto, SessionUser } from "../../shared/types";

type Mail = { to: string; subject: string; text: string; html: string; attachments?: { filename: string; content: string }[] };

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const when = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
  timeZoneName: "short",
});

const base64 = (text: string) => {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
};

/**
 * Email is a courtesy on top of a booking, never part of it: it runs after the response (waitUntil)
 * and swallows every failure. Only the status code is logged, never recipients or content.
 */
export async function sendEmail(env: Env, mail: Mail): Promise<void> {
  if (!env.RESEND_API_KEY) return;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: env.RESEND_FROM,
        to: [mail.to],
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        attachments: mail.attachments,
      }),
    });
    if (!res.ok) console.warn("email send failed", res.status);
  } catch {
    console.warn("email send unreachable");
  }
}

function layout(heading: string, rows: [string, string][], note: string, link: { href: string; label: string }) {
  const body = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:4px 16px 4px 0;color:#6b7280">${escapeHtml(k)}</td><td style="padding:4px 0">${escapeHtml(v)}</td></tr>`,
    )
    .join("");
  return `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;color:#111827"><h1 style="font-size:20px">${escapeHtml(heading)}</h1><table style="font-size:14px;border-collapse:collapse">${body}</table><p style="font-size:14px">${escapeHtml(note)}</p><p><a href="${escapeHtml(link.href)}" style="display:inline-block;background:#2563eb;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">${escapeHtml(link.label)}</a></p></div>`;
}

function details(booking: BookingDto): [string, string][] {
  return [
    ["Event", booking.event.name],
    ["When", when.format(new Date(booking.event.startsAt))],
    ["Where", booking.event.venue],
    ["Tickets", String(booking.quantity)],
    ["Total", formatPrice(booking.totalPricePaise)],
  ];
}

const plain = (intro: string, rows: [string, string][], note: string, url: string) =>
  [intro, "", ...rows.map(([k, v]) => `${k}: ${v}`), "", note, url].join("\n");

/** Carries the booking link, never ticket credentials: the QR codes stay behind the sign-in. */
export function bookingConfirmation(env: Env, user: Pick<SessionUser, "name" | "email">, booking: BookingDto): Mail {
  const url = `${env.APP_URL}/bookings/${booking.id}`;
  const rows = details(booking);
  const note = "Open your tickets at the gate and show one QR code per person.";
  return {
    to: user.email,
    subject: `Booking confirmed: ${booking.event.name}`,
    text: plain(`Hi ${user.name}, your booking is confirmed.`, rows, note, url),
    html: layout(`You're booked, ${user.name}`, rows, note, { href: url, label: "View my tickets" }),
    attachments: [{ filename: "event.ics", content: base64(eventIcs(booking.event)) }],
  };
}

export function bookingCancellation(env: Env, user: Pick<SessionUser, "name" | "email">, booking: BookingDto): Mail {
  const url = `${env.APP_URL}/`;
  const rows = details(booking);
  const note = "Your tickets for this booking are no longer valid and the seats were released.";
  return {
    to: user.email,
    subject: `Booking cancelled: ${booking.event.name}`,
    text: plain(`Hi ${user.name}, your booking was cancelled.`, rows, note, url),
    html: layout("Your booking was cancelled", rows, note, { href: url, label: "Find another event" }),
  };
}

type Recipient = { email: string; name: string };

function accountMail(to: string, subject: string, heading: string, paragraphs: string[], link?: { href: string; label: string }): Mail {
  const text = [...paragraphs, ...(link ? [link.href] : [])].join("\n\n");
  const html = `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;color:#111827"><h1 style="font-size:20px">${escapeHtml(heading)}</h1>${paragraphs
    .map((p) => `<p style="font-size:14px">${escapeHtml(p)}</p>`)
    .join(
      "",
    )}${link ? `<p><a href="${escapeHtml(link.href)}" style="display:inline-block;background:#2563eb;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">${escapeHtml(link.label)}</a></p>` : ""}</div>`;
  return { to, subject, text, html };
}

export const verificationMail = (user: Recipient, url: string) =>
  accountMail(
    user.email,
    "Verify your Gatepass email",
    "Confirm your email address",
    [
      `Hi ${user.name}, confirm this address to finish creating your account. The link works once and expires in 1 hour.`,
      "If you didn't sign up, you can ignore this email.",
    ],
    { href: url, label: "Verify email" },
  );

export const passwordResetMail = (user: Recipient, url: string) =>
  accountMail(
    user.email,
    "Reset your Gatepass password",
    "Reset your password",
    [
      "We received a request to reset your password. The link works once and expires in 1 hour.",
      "If you didn't ask for this, ignore this email: your password stays as it is.",
    ],
    { href: url, label: "Choose a new password" },
  );

export const passwordChangedMail = (user: Recipient) =>
  accountMail(user.email, "Your Gatepass password was changed", "Your password was changed", [
    "The password for your account was just changed, and any other devices were signed out.",
    "If this wasn't you, reset your password straight away from the sign-in page.",
  ]);

export const existingAccountMail = (user: Recipient, signInUrl: string) =>
  accountMail(
    user.email,
    "You already have a Gatepass account",
    "Someone tried to sign up with your email",
    [
      "Someone just tried to create an account with this email address, but you already have one.",
      "If it was you, sign in or reset your password. If not, you can ignore this email.",
    ],
    { href: signInUrl, label: "Sign in" },
  );
