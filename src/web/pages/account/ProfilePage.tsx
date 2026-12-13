import { SealCheckIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { AvatarPicker } from "@/components/AvatarPicker";
import { ProfileNameForm } from "@/components/ProfileName";
import { ResendVerification } from "@/components/ResendVerification";
import { usePrivateMeta } from "@/lib/pageMeta";
import { useMe } from "@/lib/queries";

export function ProfilePage() {
  usePrivateMeta("Profile");
  const { data: user } = useMe();
  if (!user) return null;

  return (
    <div className="flex flex-col gap-12">
      <section aria-labelledby="profile-heading" className="flex max-w-md flex-col gap-6">
        <h2 id="profile-heading" className="text-xl font-semibold">
          Profile
        </h2>
        <div className="flex flex-col gap-2">
          <h3 className="m-0 text-sm font-medium">Display name</h3>
          <ProfileNameForm key={user.name} initial={user.name} label="Display name" />
        </div>
        <div className="flex flex-col gap-2">
          <h3 className="m-0 text-sm font-medium">Email</h3>
          <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1">
            {user.email}
            {user.emailVerified ? (
              <span className="inline-flex items-center gap-1 text-sm text-kumo-success">
                <SealCheckIcon aria-hidden weight="fill" className="size-4" /> Verified
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-sm text-kumo-danger">
                <WarningCircleIcon aria-hidden className="size-4" /> Not verified
              </span>
            )}
          </p>
          {!user.emailVerified && <ResendVerification email={user.email} />}
        </div>
      </section>
      <AvatarPicker key={user.avatarSeed} name={user.name} current={user.avatarSeed} />
    </div>
  );
}
