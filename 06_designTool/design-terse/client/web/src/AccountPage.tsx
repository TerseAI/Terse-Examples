import "@radix-ui/themes/styles.css";
import "@workos-inc/widgets/styles.css";
import { UserProfile, UsersManagement, WorkOsWidgets, type WorkOsWidgetsProps } from "@workos-inc/widgets";
import { ArrowLeftIcon } from "lucide-react";
import backend from "@/backend";
import { Button } from "@/components/ui/button";
import { widgetTokenSchema } from "@design-terse/schemas";

const theme: WorkOsWidgetsProps["theme"] = {
  appearance: "dark",
  accentColor: "blue",
  grayColor: "gray",
  radius: "medium",
  hasBackground: false,
  fontFamily: "'Geist Variable', sans-serif",
};

/** The widgets call this for a token, and again whenever theirs expires. */
const getToken = () => backend.get("/widgets/token").then((res) => widgetTokenSchema.parse(res.data).token);

/** The user's WorkOS profile and, for team admins, their team's members. */
export default function AccountPage({ canManageTeam }: { canManageTeam: boolean }) {
  return (
    <>
      <title>Account · Design Terse</title>
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-3xl items-center gap-3 px-4 sm:px-6">
          <Button asChild variant="ghost" size="icon-lg" className="max-sm:size-11">
            <a href="/" aria-label="Back to Canvases">
              <ArrowLeftIcon />
            </a>
          </Button>
          <h1 className="text-sm font-medium">Account</h1>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <WorkOsWidgets theme={theme}>
          <div className="flex flex-col gap-12">
            <section aria-labelledby="profile-heading" className="flex flex-col gap-4">
              <h2 id="profile-heading" className="text-xl font-semibold tracking-tight">
                Profile
              </h2>
              <UserProfile authToken={getToken} />
            </section>
            <section aria-labelledby="team-heading" className="flex flex-col gap-4">
              <h2 id="team-heading" className="text-xl font-semibold tracking-tight">
                Team
              </h2>
              {canManageTeam ? (
                <UsersManagement authToken={getToken} />
              ) : (
                <p className="text-sm text-muted-foreground">Only team admins can invite & manage members.</p>
              )}
            </section>
          </div>
        </WorkOsWidgets>
      </main>
    </>
  );
}
