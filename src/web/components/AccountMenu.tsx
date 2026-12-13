import { Button, DropdownMenu } from "@cloudflare/kumo";
import { CaretDownIcon, GearSixIcon, SignOutIcon } from "@phosphor-icons/react";
import { useNavigate } from "react-router";
import { UserAvatar } from "@/components/UserAvatar";

/** Everything about the signed-in person lives behind their avatar, so Sign out is never mistaken for a page action. */
export function AccountMenu({
  user,
  onSignOut,
}: {
  user: { name: string; email: string; avatarSeed: string | null };
  onSignOut: () => void;
}) {
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={
          <Button variant="ghost" aria-label="Account menu">
            <UserAvatar seed={user.avatarSeed} name={user.name} size={24} />
            <span className="hidden max-w-32 truncate sm:inline">{user.name}</span>
            <CaretDownIcon aria-hidden className="size-3" />
          </Button>
        }
      />
      <DropdownMenu.Content align="end">
        <DropdownMenu.Group>
          <DropdownMenu.Label>
            <span className="block max-w-56 truncate text-sm font-semibold text-kumo-default">{user.name}</span>
            <span className="block max-w-56 truncate text-xs font-normal text-kumo-subtle">{user.email}</span>
          </DropdownMenu.Label>
        </DropdownMenu.Group>
        <DropdownMenu.Separator />
        <DropdownMenu.Item icon={GearSixIcon} onClick={() => navigate("/account")}>
          Account settings
        </DropdownMenu.Item>
        <DropdownMenu.Item icon={SignOutIcon} onClick={onSignOut}>
          Sign out
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
}
