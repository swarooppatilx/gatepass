import { describe, expect, it } from "vitest";
import { safeRedirect } from "../src/shared/redirect";

describe("safeRedirect", () => {
  it.each([
    ["/bookings", "/bookings"],
    ["/events/x-12345678?utm=1#top", "/events/x-12345678?utm=1#top"],
    [undefined, "/"],
    [null, "/"],
    ["", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["https://evil.example/", "/"],
    ["javascript:alert(1)", "/"],
    ["bookings", "/"],
    ["/login", "/"],
    ["/register", "/"],
    ["/reset-password?token=abc", "/"],
    ["/%2F%2Fevil.example", "/"],
    ["/ok\nSet-Cookie: x=1", "/"],
  ])("%j -> %j", (input, expected) => expect(safeRedirect(input)).toBe(expected));
});
