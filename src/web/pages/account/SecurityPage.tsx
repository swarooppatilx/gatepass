import { zodResolver } from "@hookform/resolvers/zod";
import { Banner, Button, SensitiveInput, Text } from "@cloudflare/kumo";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@shared/schemas";
import { ApiError, api } from "@/lib/api";
import { usePrivateMeta } from "@/lib/pageMeta";

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z.string().min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`).max(MAX_PASSWORD_LENGTH),
    revokeOtherSessions: z.boolean(),
  })
  .refine((v) => v.newPassword !== v.currentPassword, { path: ["newPassword"], message: "Choose a password you haven't used here" });

export function SecurityPage() {
  usePrivateMeta("Password");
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
      <div>
        <h2 id="pw-heading" className="text-xl font-semibold">
          Password
        </h2>
        <Text variant="secondary" size="sm">
          Choose a new password for signing in to Gatepass.
        </Text>
      </div>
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
