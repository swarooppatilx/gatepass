import { zodResolver } from "@hookform/resolvers/zod";
import { Banner, Button, Loader, SensitiveInput, Text } from "@cloudflare/kumo";
import { DesktopIcon, DeviceMobileIcon, SealCheckIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router";
import { z } from "zod";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "../../shared/schemas";
import { AvatarPicker } from "@/components/AvatarPicker";
import { ProfileNameForm } from "@/components/ProfileName";
import { ResendVerification } from "../components/ResendVerification";
import { ApiError, api } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { usePageMeta } from "../lib/pageMeta";
import { useMe } from "../lib/queries";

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

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z.string().min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`).max(MAX_PASSWORD_LENGTH),
    revokeOtherSessions: z.boolean(),
  })
  .refine((v) => v.newPassword !== v.currentPassword, { path: ["newPassword"], message: "Choose a password you haven't used here" });

function ChangePassword() {
  const { register, handleSubmit, reset, formState } = useForm<z.infer<typeof passwordSchema>>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { revokeOtherSessions: true },
    mode: "onTouched",
  });
  const qc = useQueryClient();
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit(values: z.infer<typeof passwordSchema>) {
    setStatus(null);
    try {
      await api("/api/auth/change-password", { method: "POST", body: values });
      reset({ currentPassword: "", newPassword: "", revokeOtherSessions: true });
      setStatus({ ok: true, text: "Password changed. We've emailed you a confirmation." });
      await qc.invalidateQueries({ queryKey: ["auth-sessions"] });
    } catch (e) {
      setStatus({
        ok: false,
        text:
          e instanceof ApiError && e.status === 429
            ? "Too many attempts. Please wait a minute."
            : "That didn't work. Check your current password and try again.",
      });
    }
  }

  return (
    <section aria-labelledby="pw-heading" className="flex flex-col gap-4">
      <h2 id="pw-heading" className="text-xl font-semibold">
        Change password
      </h2>
      <form onSubmit={handleSubmit(onSubmit)} className="flex max-w-md flex-col gap-4" noValidate>
        <SensitiveInput
          label="Current password"
          autoComplete="current-password"
          error={formState.errors.currentPassword?.message}
          {...register("currentPassword")}
        />
        <SensitiveInput
          label="New password"
          autoComplete="new-password"
          description={`At least ${MIN_PASSWORD_LENGTH} characters.`}
          error={formState.errors.newPassword?.message}
          {...register("newPassword")}
        />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4" {...register("revokeOtherSessions")} /> Sign out of my other devices
        </label>
        <div aria-live="polite">{status && <Banner variant={status.ok ? "default" : "error"} title={status.text} />}</div>
        <div>
          <Button type="submit" variant="primary" loading={formState.isSubmitting}>
            Update password
          </Button>
        </div>
      </form>
    </section>
  );
}

function Sessions({ currentToken }: { currentToken: string | undefined }) {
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

export function Account() {
  usePageMeta({
    title: "Account | Gatepass",
    description: "Manage your Gatepass sign-in, password and devices.",
    robots: "noindex,nofollow",
  });
  const { data: user } = useMe();
  const current = useQuery({
    queryKey: ["auth-current"],
    queryFn: () => api<{ session: { token: string } } | null>("/api/auth/get-session"),
  });
  if (!user) return null;
  const verified = user.emailVerified;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">Account</h1>
        <dl className="m-0 grid gap-x-8 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-kumo-subtle">Name</dt>
          <dd className="m-0">{user.name}</dd>
          <dt className="text-kumo-subtle">Email</dt>
          <dd className="m-0 flex flex-wrap items-center gap-2">
            {user.email}
            {!verified ? (
              <span className="inline-flex items-center gap-1 text-kumo-danger">
                <WarningCircleIcon aria-hidden className="size-4" /> Not verified
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-kumo-success">
                <SealCheckIcon aria-hidden weight="fill" className="size-4" /> Verified
              </span>
            )}
          </dd>
        </dl>
        {!verified && <ResendVerification email={user.email} />}
      </header>
      <section aria-labelledby="name-heading" className="flex max-w-md flex-col gap-3">
        <h2 id="name-heading" className="text-xl font-semibold">
          Display name
        </h2>
        <ProfileNameForm key={user.name} initial={user.name} label="Name" />
      </section>
      <AvatarPicker key={user.avatarSeed} name={user.name} current={user.avatarSeed} />
      <Sessions currentToken={current.data?.session.token} />
      <ChangePassword />
    </div>
  );
}
