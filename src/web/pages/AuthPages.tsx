import { zodResolver } from "@hookform/resolvers/zod";
import { Banner, Button, Input, SensitiveInput, Text } from "@cloudflare/kumo";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { z } from "zod";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "../../shared/schemas";
import { defaultDisplayName } from "@shared/displayName";
import { safeRedirect } from "../../shared/redirect";
import { useMe } from "@/lib/queries";
import { AUTH_LINK, AuthShell } from "../components/AuthShell";
import { ResendVerification } from "../components/ResendVerification";
import { Turnstile } from "../components/Turnstile";
import { ApiError, api } from "../lib/api";
import { VERIFIED_PATH, useConfig, withToken } from "../lib/auth";

const loginSchema = z.object({ email: z.email("Enter a valid email address"), password: z.string().min(1, "Enter your password") });
const registerSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`).max(MAX_PASSWORD_LENGTH),
});

type Values = { email: string; password: string };
type Mode = "login" | "register";

/** Same wording for a wrong password and an unknown address: the form must not reveal which accounts exist. */
function failureMessage(e: unknown, mode: Mode): string {
  if (e instanceof ApiError) {
    if (e.code === "TURNSTILE_FAILED") return "The bot check didn't complete. Please try again.";
    if (e.status === 429) return "Too many attempts. Please wait a few minutes and try again.";
    if (e.status === 400 && mode === "register") return "Check your details and try again.";
  }
  return mode === "login" ? "Incorrect email or password." : "We couldn't create that account. Please try again.";
}

const NOTICES: Record<string, string> = {
  expired: "Your session ended. Sign in again to continue.",
  reset: "Your password was changed. Sign in with the new one.",
  "signed-out": "You were signed out.",
};

function AuthForm({ mode }: { mode: Mode }) {
  const isLogin = mode === "login";
  const { register, handleSubmit, formState, getValues } = useForm<Values>({
    resolver: zodResolver(isLogin ? loginSchema : registerSchema),
    mode: "onTouched",
  });
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const state = location.state as { from?: string; reason?: string } | null;
  const from = safeRedirect(state?.from ?? params.get("next"));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null); // address awaiting verification
  const [token, setToken] = useState<string | null>(null);
  const onToken = useCallback((t: string | null) => setToken(t), []);
  const { data: config } = useConfig();
  const { data: user } = useMe();
  const needsToken = Boolean(config?.turnstileSiteKey);

  // Someone already signed in has no use for these forms; send them where they were headed.
  useEffect(() => {
    if (user && !pending) navigate(from, { replace: true });
  }, [user, pending, from, navigate]);

  async function onSubmit(values: Values) {
    setError(null);
    try {
      const res = await api<{ token: string | null }>(`/api/auth/${mode}`, {
        method: "POST",
        // Sign-up asks for nothing but credentials; the name starts as a placeholder the person replaces after signing in.
        body: isLogin ? values : { name: defaultDisplayName(values.email), ...values, callbackURL: VERIFIED_PATH },
        headers: withToken(token),
      });
      // Sign-up only starts a session when verification isn't required; otherwise the user has to open the emailed link.
      if (isLogin || res.token) {
        await qc.invalidateQueries({ queryKey: ["me"] });
        navigate(from, { replace: true });
      } else {
        setPending(values.email);
      }
    } catch (e) {
      if (isLogin && e instanceof ApiError && e.status === 403) setPending(values.email);
      else setError(failureMessage(e, mode));
      window.turnstile?.reset();
      setToken(null);
    }
  }

  if (pending) {
    return (
      <AuthShell
        title="Check your email"
        subtitle={`We sent a verification link to ${pending}. Open it to ${isLogin ? "finish signing in" : "activate your account"}.`}
        footer={
          <>
            Wrong address?{" "}
            <button type="button" className={AUTH_LINK} onClick={() => setPending(null)}>
              Go back
            </button>
          </>
        }
      >
        <Text variant="secondary" size="sm">
          The link works once and expires after an hour. Check your spam folder if it doesn't arrive.
        </Text>
        <ResendVerification email={pending} startCooling />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={isLogin ? "Welcome back" : "Create your account"}
      subtitle={isLogin ? "Sign in to see your tickets." : "Book events and keep every ticket in one place."}
      notice={
        isLogin && state?.reason ? NOTICES[state.reason] : params.get("verified") ? "Email verified. Sign in to continue." : undefined
      }
      footer={
        <>
          {isLogin ? "New here? " : "Already registered? "}
          <Link className={AUTH_LINK} to={isLogin ? "/register" : "/login"} state={{ from }}>
            {isLogin ? "Create an account" : "Sign in"}
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <Input
          label="Email"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          inputMode="email"
          error={formState.errors.email?.message}
          {...register("email")}
        />
        <SensitiveInput
          label="Password"
          autoComplete={isLogin ? "current-password" : "new-password"}
          description={isLogin ? undefined : `At least ${MIN_PASSWORD_LENGTH} characters. A short phrase works well.`}
          error={formState.errors.password?.message}
          {...register("password")}
        />
        {isLogin && (
          <Text size="sm">
            <Link className={AUTH_LINK} to="/forgot-password" state={{ email: getValues("email") }}>
              Forgot your password?
            </Link>
          </Text>
        )}
        {needsToken && config && <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} />}
        <div aria-live="assertive">{error && <Banner variant="error" title={error} />}</div>
        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full"
          loading={formState.isSubmitting}
          disabled={needsToken && !token}
        >
          {isLogin ? "Sign in" : "Create account"}
        </Button>
      </form>
    </AuthShell>
  );
}

export const Login = () => <AuthForm mode="login" />;
export const Register = () => <AuthForm mode="register" />;
