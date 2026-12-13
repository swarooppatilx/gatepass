import { Banner, Button, Loader, Text } from "@cloudflare/kumo";
import { DesktopIcon, DeviceMobileIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { usePrivateMeta } from "@/lib/pageMeta";

type AuthSession = { token: string; userAgent: string | null; createdAt: string; expiresAt: string; ipAddress: string | null };

/** Turns a raw user-agent into something a person recognises ("Chrome on Linux") without shipping a parser. */
function describeDevice(ua: string | null): { label: string; mobile: boolean } {
  if (!ua) return { label: "Unknown device", mobile: false };
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser";
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "device";
  return { label: `${browser} on ${os}`, mobile: /Android|iPhone|iPad/.test(ua) };
}

export function DevicesPage() {
  usePrivateMeta("Devices");
  const current = useQuery({
    queryKey: ["auth-current"],
    queryFn: () => api<{ session: { token: string } } | null>("/api/auth/get-session"),
  });
  const currentToken = current.data?.session.token;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const sessions = useQuery({ queryKey: ["auth-sessions"], queryFn: () => api<AuthSession[]>("/api/auth/list-sessions") });
  const refresh = () => qc.invalidateQueries({ queryKey: ["auth-sessions"] });
  const revoke = useMutation({
    mutationFn: (token: string) => api("/api/auth/revoke-session", { method: "POST", body: { token } }),
    onSettled: refresh,
  });
  const revokeOthers = useMutation({
    mutationFn: () => api("/api/auth/revoke-other-sessions", { method: "POST", body: {} }),
    onSettled: refresh,
  });
  const signOutEverywhere = useMutation({
    mutationFn: () => api("/api/auth/revoke-sessions", { method: "POST", body: {} }),
    onSuccess: () => {
      qc.clear();
      navigate("/login", { state: { reason: "signed-out" } });
    },
  });
  const failed = revoke.isError || revokeOthers.isError || signOutEverywhere.isError;

  return (
    <section aria-labelledby="sess-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="sess-heading" className="text-xl font-semibold">
            Where you're signed in
          </h2>
          <Text variant="secondary" size="sm">
            Sign out of any device you don't recognise.
          </Text>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => revokeOthers.mutate()}
            loading={revokeOthers.isPending}
            disabled={(sessions.data?.length ?? 0) < 2}
          >
            Sign out other devices
          </Button>
          <Button
            variant="secondary-destructive"
            size="sm"
            onClick={() => signOutEverywhere.mutate()}
            loading={signOutEverywhere.isPending}
          >
            Sign out everywhere
          </Button>
        </div>
      </div>
      <div aria-live="polite">{failed && <Banner variant="error" title="We couldn't update your sessions. Please try again." />}</div>
      {sessions.isPending && <Loader />}
      {sessions.isError && <Banner variant="error" title="We couldn't load your sessions." />}
      <ul className="m-0 flex list-none flex-col divide-y divide-kumo-hairline rounded-xl border border-kumo-hairline p-0">
        {sessions.data?.map((s) => {
          const { label, mobile } = describeDevice(s.userAgent);
          const current = s.token === currentToken;
          const Icon = mobile ? DeviceMobileIcon : DesktopIcon;
          return (
            <li key={s.token} className="flex items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 items-center gap-3">
                <Icon aria-hidden className="size-6 shrink-0 text-kumo-subtle" />
                <div className="min-w-0">
                  <p className="m-0 font-medium">
                    {label}
                    {current && <span className="ml-2 rounded-full bg-kumo-tint px-2 py-0.5 text-xs font-medium">This device</span>}
                  </p>
                  <Text variant="secondary" size="sm">
                    Signed in {formatDateTime(s.createdAt)}
                  </Text>
                </div>
              </div>
              {!current && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => revoke.mutate(s.token)}
                  loading={revoke.isPending && revoke.variables === s.token}
                  aria-label={`Sign out ${label}`}
                >
                  Sign out
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
