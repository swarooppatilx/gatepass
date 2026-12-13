import { Banner, Button, Text } from "@cloudflare/kumo";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "../lib/api";
import { VERIFIED_PATH, useConfig, withToken } from "../lib/auth";
import { Turnstile } from "./Turnstile";

const COOLDOWN_SECONDS = 60;

/**
 * Asks the server to send the verification email again. The countdown is only a courtesy: the server enforces the
 * cooldown and the hourly limits, and answers the same way whether or not the address has an account.
 */
export function ResendVerification({ email, startCooling = false }: { email: string; startCooling?: boolean }) {
  const { data: config } = useConfig();
  const needsToken = Boolean(config?.turnstileSiteKey);
  const [token, setToken] = useState<string | null>(null);
  const onToken = useCallback((t: string | null) => setToken(t), []);
  const [left, setLeft] = useState(startCooling ? COOLDOWN_SECONDS : 0);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  async function resend() {
    setState("sending");
    setMessage(null);
    try {
      await api("/api/auth/send-verification-email", {
        method: "POST",
        body: { email, callbackURL: VERIFIED_PATH },
        headers: withToken(token),
      });
      setState("sent");
      setLeft(COOLDOWN_SECONDS);
    } catch (e) {
      setState("error");
      setMessage(
        e instanceof ApiError && e.status === 429
          ? "Please wait a little before requesting another email."
          : "We couldn't send the email. Please try again shortly.",
      );
      if (e instanceof ApiError && e.status === 429) setLeft(COOLDOWN_SECONDS);
    }
    window.turnstile?.reset();
    setToken(null);
  }

  return (
    <div className="flex flex-col gap-3">
      {needsToken && config && <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} />}
      <div aria-live="polite" className="flex flex-col gap-2">
        {state === "sent" && <Banner variant="default" title="If that address can be verified, a new link is on its way." />}
        {state === "error" && message && <Banner variant="error" title={message} />}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={resend} loading={state === "sending"} disabled={left > 0 || (needsToken && !token)}>
          Resend email
        </Button>
        {left > 0 && (
          <Text variant="secondary" size="sm">
            You can request another in {left}s
          </Text>
        )}
      </div>
    </div>
  );
}
