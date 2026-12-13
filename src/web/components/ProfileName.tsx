import { Button, Input } from "@cloudflare/kumo";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { updateProfileSchema, defaultDisplayName } from "@shared/displayName";
import { api, errorMessage } from "@/lib/api";

const DISMISSED_KEY = "gatepass:name-prompt-dismissed";

/** A name field with its own Save button; the account page and the first-run prompt both use it. */
export function ProfileNameForm({ initial, label, onSaved }: { initial: string; label: string; onSaved?: () => void }) {
  const qc = useQueryClient();
  const { register, handleSubmit, formState } = useForm<{ name: string }>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: { name: initial },
  });
  const save = useMutation({
    mutationFn: (name: string) => api("/api/me/profile", { method: "PUT", body: { name } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["me"] });
      onSaved?.();
    },
  });
  return (
    <form onSubmit={handleSubmit(({ name }) => save.mutate(name))} className="flex items-start gap-2" noValidate>
      <div className="min-w-0 flex-1 [&_input]:w-full">
        <Input
          aria-label={label}
          autoComplete="name"
          placeholder="Full name"
          error={formState.errors.name?.message ?? (save.isError ? errorMessage(save.error) : undefined)}
          {...register("name")}
        />
      </div>
      <Button type="submit" variant="primary" loading={save.isPending}>
        Save
      </Button>
    </form>
  );
}

/**
 * Sign-up only asks for an email and a password, so a new account's name is a placeholder taken from its address.
 * Until the person picks their own, this strip asks once, outside the booking flow, and "Not now" hides it for the session.
 */
export function NamePrompt({ user }: { user: { name: string; email: string } }) {
  const [dismissed, setDismissed] = useState(() => sessionStorage.getItem(DISMISSED_KEY) === "1");
  if (dismissed || user.name !== defaultDisplayName(user.email)) return null;
  const hide = () => {
    sessionStorage.setItem(DISMISSED_KEY, "1");
    setDismissed(true);
  };
  return (
    <section aria-label="Finish your profile" className="border-b border-kumo-hairline bg-kumo-tint">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-3 px-4 py-3">
        <div className="min-w-0 flex-1 basis-64">
          <p className="m-0 font-medium">What should we call you?</p>
          <p className="m-0 text-sm text-kumo-subtle">Event hosts see your name next to your bookings.</p>
        </div>
        <div className="w-full sm:w-96">
          <ProfileNameForm initial="" label="Your name" />
        </div>
        <Button variant="ghost" size="sm" onClick={hide}>
          Not now
        </Button>
      </div>
    </section>
  );
}
