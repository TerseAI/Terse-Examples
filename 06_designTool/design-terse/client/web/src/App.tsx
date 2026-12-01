import { lazy, Suspense } from "react";
import { backendUrl } from "@/backend";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import CanvasView from "@/CanvasView";
import Home from "@/Home";
import { useMe } from "@/hooks/useMe";

// Loaded on demand, since the WorkOS widgets and their styles are large.
const AccountPage = lazy(() => import("@/AccountPage"));

const canvasId = location.pathname.match(/^\/canvases\/([^/]+)\/?$/)?.[1];
const isAccountPage = /^\/account\/?$/.test(location.pathname);

function App() {
  const me = useMe();

  if (me === undefined) return null;
  if (me) {
    if (canvasId) return <CanvasView id={canvasId} />;
    if (isAccountPage) {
      return (
        <Suspense>
          <AccountPage canManageTeam={me.canManageTeam} />
        </Suspense>
      );
    }
    return <Home user={me.user} />;
  }

  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <title>Log In · Design Terse</title>
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl font-semibold tracking-tight" translate="no">
              Design Terse
            </h1>
          </CardTitle>
          <CardDescription>Log in to create & open your canvases.</CardDescription>
        </CardHeader>
        <CardFooter className="pb-(--card-spacing)">
          <Button asChild size="lg" className="w-full max-sm:h-11">
            <a href={`${backendUrl}/login`}>Log In</a>
          </Button>
        </CardFooter>
      </Card>
    </main>
  );
}

export default App;
