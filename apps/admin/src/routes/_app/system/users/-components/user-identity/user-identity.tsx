import type { User } from "@tenon/contracts";
type UserIdentityProps = { user: User };
// Confirmation repeats the target identity before a disruptive account operation.
export function UserIdentity({ user }: UserIdentityProps) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-lg bg-muted/60 px-3 py-2.5">
      <span
        className="grid size-7 shrink-0 place-items-center rounded-full bg-tn-panel text-xs"
        aria-hidden="true"
      >
        {user.name.charAt(0)}
      </span>
      <div className="grid min-w-0 text-sm">
        <span className="truncate">{user.name}</span>
        <span className="truncate text-muted-foreground">{user.email}</span>
      </div>
    </div>
  );
}
