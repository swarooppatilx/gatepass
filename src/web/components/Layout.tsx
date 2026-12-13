import { Button, LinkButton, Loader } from "@cloudflare/kumo";
import { QrCodeIcon, SignOutIcon, TicketIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { Footer } from "@/components/Footer";
import { NamePrompt } from "@/components/ProfileName";
import { UserAvatar } from "@/components/UserAvatar";
import { api } from "../lib/api";
import { useMe } from "../lib/queries";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `whitespace-nowrap rounded-md px-2 py-1.5 sm:px-3 text-sm font-medium transition ${isActive ? "bg-kumo-tint text-kumo-default" : "text-kumo-subtle hover:text-kumo-default"}`;

export function Layout() {
  const { data: user, isPending } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  // Staff see two or three extra links, so on phones their header trades the brand text and the sign-out label for room.
  const staff = user?.role === "admin" || user?.role === "staff";

  async function signOut() {
    await api("/api/auth/sign-out", { method: "POST", body: {} });
    qc.clear();
    navigate("/", { replace: true });
  }

  const go = (to: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    navigate(to);
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-30 focus:rounded-lg focus:bg-kumo-base focus:px-3 focus:py-2 focus:ring focus:ring-kumo-hairline"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 border-b border-kumo-hairline bg-kumo-base/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:gap-4">
          <Link to="/" className="flex items-center gap-2 font-bold tracking-tight">
            <TicketIcon weight="fill" className="size-6 text-kumo-brand" aria-hidden />
            <span className={staff ? "max-sm:sr-only" : undefined}>Gatepass</span>
          </Link>
          <nav aria-label="Main" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {/* The logo already links home, so phones drop this to leave room for the account links. */}
            <NavLink to="/" end className={(s) => `${navClass(s)} max-sm:hidden`}>
              Discover
            </NavLink>
            {user && (
              <NavLink to="/bookings" className={navClass}>
                My tickets
              </NavLink>
            )}
            {user?.role === "admin" && (
              <NavLink to="/admin" className={navClass}>
                Admin
              </NavLink>
            )}
            {(user?.role === "admin" || user?.role === "staff") && (
              <NavLink to="/scan" className={navClass}>
                <span className="inline-flex items-center gap-1">
                  <QrCodeIcon aria-hidden className="size-4" /> Check-in
                </span>
              </NavLink>
            )}
          </nav>
          {isPending ? (
            <Loader size="sm" />
          ) : user ? (
            <div className="flex items-center gap-2">
              <NavLink to="/account" className={navClass}>
                <span className="inline-flex items-center gap-2">
                  <UserAvatar seed={user.avatarSeed} name={user.name} size={24} />
                  <span className="hidden sm:inline">{user.name}</span>
                  <span className="sr-only sm:hidden">Account</span>
                </span>
              </NavLink>
              <Button variant="ghost" size="sm" icon={SignOutIcon} onClick={signOut}>
                <span className={staff ? "max-sm:sr-only" : undefined}>Sign out</span>
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <LinkButton href="/login" variant="ghost" size="sm" onClick={go("/login")}>
                Sign in
              </LinkButton>
              <LinkButton href="/register" variant="primary" size="sm" onClick={go("/register")}>
                Sign up
              </LinkButton>
            </div>
          )}
        </div>
      </header>
      {user && <NamePrompt user={user} />}
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
