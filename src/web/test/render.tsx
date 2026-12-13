import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { vi } from "vitest";

type Handler = (req: { url: URL; method: string; body: unknown; headers: Headers }) => { status?: number; json?: unknown };

/** Replaces fetch with a route table so components run against the real API contract, minus the network. */
export function mockApi(routes: Record<string, Handler>) {
  const calls: { method: string; path: string; body: unknown; headers: Headers }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://localhost");
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      const headers = new Headers(init?.headers);
      calls.push({ method, path: url.pathname + url.search, body, headers });
      const handler = routes[`${method} ${url.pathname}`];
      if (!handler)
        return Response.json({ error: { code: "NOT_FOUND", message: `no mock for ${method} ${url.pathname}` } }, { status: 404 });
      const out = handler({ url, method, body, headers });
      return out.status === 204 ? new Response(null, { status: 204 }) : Response.json(out.json ?? {}, { status: out.status ?? 200 });
    }),
  );
  return calls;
}

export function renderAt(path: string, routePattern: string, element: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={routePattern} element={element} />
          <Route path="*" element={<div data-testid="navigated" />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

export const sampleEvent = (over: Record<string, unknown> = {}) => ({
  id: "e1a2b3c4-0000-4000-8000-000000000001",
  code: "EVT-1",
  name: "Sunset Sessions",
  description: "Live music",
  venue: "Open Grounds",
  city: null,
  category: "concert",
  startsAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
  pricePaise: 50_000,
  totalSeats: 100,
  availableSeats: 40,
  soldOut: false,
  started: false,
  imageUrl: null,
  isSeed: false,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...over,
});
