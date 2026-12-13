import { Loader } from "@cloudflare/kumo";
import type { ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";
import type { Role } from "../shared/types";
import { Layout } from "./components/Layout";
import { useMe } from "./lib/queries";
import { AdminEvent } from "./pages/AdminEvent";
import { AdminEvents, NewEvent } from "./pages/AdminEvents";
import { Login, Register } from "./pages/AuthPages";
import { BookingDetail } from "./pages/BookingDetail";
import { Bookings } from "./pages/Bookings";
import { EventDetail } from "./pages/EventDetail";
import { Home } from "./pages/Home";
import { NotFound } from "./pages/NotFound";
import { Scanner } from "./pages/Scanner";

/** UX gate only: every API endpoint enforces the same rules server-side. */
function Guard({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { data: user, isPending } = useMe();
  const location = useLocation();
  if (isPending) return <div className="flex justify-center py-24"><Loader size="lg" /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (roles && !roles.includes(user.role)) return <NotFound message="You don't have access to this page." />;
  return children;
}

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="events/:id" element={<EventDetail />} />
        <Route path="login" element={<Login />} />
        <Route path="register" element={<Register />} />
        <Route path="bookings" element={<Guard><Bookings /></Guard>} />
        <Route path="bookings/:id" element={<Guard><BookingDetail /></Guard>} />
        <Route path="scan" element={<Guard roles={["staff", "admin"]}><Scanner /></Guard>} />
        <Route path="admin" element={<Guard roles={["admin"]}><AdminEvents /></Guard>} />
        <Route path="admin/events/new" element={<Guard roles={["admin"]}><NewEvent /></Guard>} />
        <Route path="admin/events/:id" element={<Guard roles={["admin"]}><AdminEvent /></Guard>} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
