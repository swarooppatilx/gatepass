import { DevicesIcon, LockKeyIcon, UserCircleIcon } from "@phosphor-icons/react";
import { NavLink, Outlet } from "react-router";

const SECTIONS = [
  { to: "/account", label: "Profile", icon: UserCircleIcon, end: true },
  { to: "/account/password", label: "Password", icon: LockKeyIcon, end: false },
  { to: "/account/devices", label: "Devices", icon: DevicesIcon, end: false },
];

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-10 items-center gap-2 whitespace-nowrap rounded-md px-3 text-sm font-medium transition ${isActive ? "bg-kumo-tint text-kumo-default" : "text-kumo-subtle hover:text-kumo-default"}`;

/** Settings split by purpose: each section is its own address, so back, refresh and shared links all land where expected. */
export function AccountLayout() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8">
      <h1 className="text-3xl font-semibold tracking-tight">Account settings</h1>
      <div className="grid gap-8 md:grid-cols-[13rem_1fr] md:gap-12">
        <nav
          aria-label="Account settings"
          className="-mx-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:flex-col md:overflow-visible md:px-0"
        >
          {SECTIONS.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={linkClass}>
              <Icon aria-hidden className="size-4" /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="min-w-0">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
