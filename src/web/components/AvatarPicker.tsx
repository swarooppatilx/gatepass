import { Banner, Button } from "@cloudflare/kumo";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { newAvatarSeed } from "@shared/avatar";
import { UserAvatar } from "@/components/UserAvatar";
import { api } from "@/lib/api";

const CHOICES = 8;
const freshChoices = () => Array.from({ length: CHOICES }, () => newAvatarSeed());

/** Choose a generated picture: the current one stays first, shuffling offers new candidates, saving stores only the seed. */
export function AvatarPicker({ name, current }: { name: string; current: string | null }) {
  const qc = useQueryClient();
  const [selected, setSelected] = useState(current);
  const [choices, setChoices] = useState(() => [...(current ? [current] : []), ...freshChoices()].slice(0, CHOICES));
  const save = useMutation({
    mutationFn: (seed: string) => api("/api/me/avatar", { method: "PUT", body: { seed } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
  const changed = selected !== null && selected !== current;

  return (
    <section aria-labelledby="avatar-heading" className="flex flex-col gap-4">
      <div>
        <h2 id="avatar-heading" className="text-xl font-semibold">
          Profile picture
        </h2>
        <p className="m-0 text-sm text-kumo-subtle">
          A generated picture, so you never have to upload a photo. Others see it next to your name.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-6">
        <UserAvatar seed={selected} name={name} size={96} />
        <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0">
          <legend className="sr-only">Choose a picture</legend>
          {choices.map((seed, i) => (
            <button
              key={seed}
              type="button"
              aria-pressed={seed === selected}
              aria-label={`Picture ${i + 1}`}
              onClick={() => setSelected(seed)}
              className={`cursor-pointer rounded-full p-0.5 ring-2 transition ${seed === selected ? "ring-kumo-brand" : "ring-transparent hover:ring-kumo-hairline"}`}
            >
              <UserAvatar seed={seed} name={name} size={44} />
            </button>
          ))}
        </fieldset>
      </div>
      <div aria-live="polite">
        {save.isError && <Banner variant="error" title="We couldn't save your picture. Please try again." />}
        {save.isSuccess && !changed && <Banner variant="default" title="Picture updated." />}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          icon={ArrowsClockwiseIcon}
          onClick={() => setChoices([...(selected ? [selected] : []), ...freshChoices()].slice(0, CHOICES))}
        >
          Shuffle
        </Button>
        <Button variant="primary" disabled={!changed} loading={save.isPending} onClick={() => selected && save.mutate(selected)}>
          Save picture
        </Button>
      </div>
    </section>
  );
}
