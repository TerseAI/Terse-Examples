import Avatar from "@/Avatar";
import { Button } from "@/components/ui/button";
import type { User } from "@design-terse/schemas";

/** Shows who's signed in and opens their account page, from the bottom-left corner. */
export default function AccountButton({ user }: { user: User }) {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
  return (
    <Button asChild variant="outline" size="lg" className="fixed bottom-4 left-4 max-w-64 rounded-full ps-1 max-sm:h-11">
      <a href="/account" aria-label={`Account: ${name}`}>
        <Avatar name={name} src={user.profilePictureUrl} />
        <span className="truncate" translate="no">
          {name}
        </span>
      </a>
    </Button>
  );
}
