import { zodResolver } from "@hookform/resolvers/zod";
import { Banner, Button, Input, LinkButton, SensitiveInput, Text } from "@cloudflare/kumo";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { z } from "zod";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "../../shared/schemas";
import { AuthShell } from "../components/AuthShell";
import { ResendVerification } from "../components/ResendVerification";
import { Turnstile } from "../components/Turnstile";
import { ApiError, api } from "../lib/api";
import { useConfig, withToken } from "../lib/auth";

const newPassword = z.string().min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`).max(MAX_PASSWORD_LENGTH);

/** Step one of recovery. The answer is the same whether or not the address has an account. */
export function ForgotPassword() {
  const initial = (useLocation().state as { email?: string } | null)?.email ?? "";
  const { register, handleSubmit, formState } = useForm<{ email: string }>({
    resolver: zodResolver(z.object({ email: z.email("Enter a valid email address") })),
    defaultValues: { email: initial },
    mode: "onTouched",
  });
  const { data: config } = useConfig();
  const needsToken = Boolean(config?.turnstileSiteKey);
  const [token, setToken] = useState<string | null>(null);
  const onToken = useCallback((t: string | null) => setToken(t), []);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit({ email }: { email: string }) {
    setError(null);
    try {
      await api("/api/auth/request-password-reset", {
        method: "POST",
        body: { email, redirectTo: "/reset-password" },
        headers: withToken(token),
      });
      setSentTo(email);
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 429
          ? "Too many requests. Please wait a while before trying again."
          : "We couldn't process that request. Please try again.",
      );
      window.turnstile?.reset();
      setToken(null);
    }
  }

  if (sentTo) {
    return (
      <AuthShell
        title="Check your email"
        subtitle={`If an account exists for ${sentTo}, we've sent a link to choose a new password.`}
        footer={
          <Link className="font-medium text-kumo-link underline" to="/login">
            Back to sign in
          </Link>
        }
      >
        <Text variant="secondary" size="sm">
          The link works once and expires after an hour. If nothing arrives, check your spam folder or try again with another address.
        </Text>
      </AuthShell>
    );
  }
  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="Enter your email and we'll send you a link to choose a new one."
      footer={
        <Link className="font-medium text-kumo-link underline" to="/login">
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <Input
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          error={formState.errors.email?.message}
          {...register("email")}
        />
        {needsToken && config && <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} />}
        <div aria-live="assertive">{error && <Banner variant="error" title={error} />}</div>
        <Button type="submit" variant="primary" size="lg" loading={formState.isSubmitting} disabled={needsToken && !token}>
          Send reset link
        </Button>
      </form>
    </AuthShell>
  );
}

const resetSchema = z
  .object({ password: newPassword, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The passwords don't match" });

/** Step two: the emailed link lands here with a short-lived token, which only the server can validate. */
export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const navigate = useNavigate();
  const { register, handleSubmit, formState } = useForm<{ password: string; confirm: string }>({
    resolver: zodResolver(resetSchema),
    mode: "onTouched",
  });
  const [error, setError] = useState<string | null>(null);

  if (!token || params.get("error")) {
    return (
      <AuthShell
        title="This link has expired"
        subtitle="Reset links work once and last for an hour."
        footer={
          <Link className="font-medium text-kumo-link underline" to="/login">
            Back to sign in
          </Link>
        }
      >
        <LinkButton href="/forgot-password" variant="primary" size="lg">
          Request a new link
        </LinkButton>
      </AuthShell>
    );
  }

  async function onSubmit(values: { password: string }) {
    setError(null);
    try {
      await api("/api/auth/reset-password", { method: "POST", body: { token, newPassword: values.password } });
      navigate("/login", { replace: true, state: { reason: "reset" } });
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 400
          ? "This link is no longer valid. Request a new one and try again."
          : "We couldn't change your password. Please try again.",
      );
    }
  }

  return (
    <AuthShell title="Choose a new password" subtitle="You'll be signed out everywhere and asked to sign in again.">
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <SensitiveInput
          label="New password"
          autoComplete="new-password"
          description={`At least ${MIN_PASSWORD_LENGTH} characters.`}
          error={formState.errors.password?.message}
          {...register("password")}
        />
        <SensitiveInput
          label="Confirm new password"
          autoComplete="new-password"
          error={formState.errors.confirm?.message}
          {...register("confirm")}
        />
        <div aria-live="assertive">{error && <Banner variant="error" title={error} />}</div>
        <Button type="submit" variant="primary" size="lg" loading={formState.isSubmitting}>
          Change password
        </Button>
      </form>
    </AuthShell>
  );
}

/** Where a verification link sends the browser: success (and, signed in), or an expired/invalid-token state. */
export function EmailVerified() {
  const [params] = useSearchParams();
  const failed = Boolean(params.get("error"));
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  useEffect(() => {
    // Verification signs the user in, so refresh who the app thinks is signed in.
    if (!failed) void qc.invalidateQueries({ queryKey: ["me"] });
  }, [failed, qc]);

  if (!failed) {
    return (
      <AuthShell
        title="Email verified"
        subtitle="Your account is ready. You're signed in."
        footer={
          <Link className="font-medium text-kumo-link underline" to="/login">
            Sign in on another device
          </Link>
        }
      >
        <LinkButton href="/" variant="primary" size="lg">
          Browse events
        </LinkButton>
      </AuthShell>
    );
  }
  return (
    <AuthShell
      title="That link didn't work"
      subtitle="Verification links work once and expire after an hour. Enter your email to get a fresh one."
    >
      <Input label="Email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <ResendVerification email={email} />
    </AuthShell>
  );
}
