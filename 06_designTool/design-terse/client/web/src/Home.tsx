import { useEffect, useRef, useState, type FormEvent } from "react";
import { FileIcon, WifiOffIcon } from "lucide-react";
import backend, { backendUrl } from "@/backend";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Item, ItemActions, ItemContent, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import DeleteCanvasButton from "@/DeleteCanvasButton";
import AccountButton from "@/AccountButton";
import { canvasSchema, createCanvasSchema, type Canvas, type User } from "@design-terse/schemas";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const listClass = "gap-0 rounded-xl border bg-card";
const rowClass = "h-16 flex-nowrap rounded-none px-4 not-last:border-b-border";

export default function Home({ user }: { user: User }) {
  const [canvases, setCanvases] = useState<Canvas[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [nameError, setNameError] = useState("");
  const [creating, setCreating] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);

  function load() {
    backend
      .get("/canvases")
      .then((res) => setCanvases(canvasSchema.array().parse(res.data.canvases)))
      .catch(() => setLoadFailed(true));
  }

  function retry() {
    setLoadFailed(false);
    load();
  }

  useEffect(() => {
    document.title = "Canvases · Design Terse";
    load();
  }, []);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const parsed = createCanvasSchema.safeParse(Object.fromEntries(new FormData(form)));
    if (!parsed.success) {
      setNameError(parsed.error.issues[0].message);
      nameInput.current?.focus();
      return;
    }
    setNameError("");
    setCreating(true);
    try {
      const res = await backend.post("/canvases", parsed.data);
      const canvas = canvasSchema.parse(res.data.canvas);
      setCanvases((current) => [canvas, ...(current ?? [])]);
      form.reset();
    } catch {
      setNameError("Something went wrong—try again.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <>
      <a
        href="#main"
        className="sr-only rounded-md bg-background px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-10"
      >
        Skip to Content
      </a>
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <span className="font-semibold tracking-tight" translate="no">
            Design Terse
          </span>
          <form method="post" action={`${backendUrl}/logout`} className="flex min-w-0 items-center gap-3">
            <span className="hidden truncate text-sm text-muted-foreground sm:block" translate="no">
              {user.email}
            </span>
            <Button type="submit" variant="outline" size="lg" className="max-sm:h-11">
              Log Out
            </Button>
          </form>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-5xl px-4 pt-10 pb-24 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">Canvases</h1>
          <form onSubmit={create} noValidate className="flex w-full items-start gap-2 sm:w-auto">
            <Field data-invalid={nameError !== ""} className="min-w-0 flex-1 gap-1.5 sm:w-64 sm:flex-none">
              <FieldLabel htmlFor="canvas-name" className="sr-only">
                Canvas Name
              </FieldLabel>
              <Input
                ref={nameInput}
                id="canvas-name"
                name="name"
                autoComplete="off"
                placeholder="Landing Page…"
                aria-invalid={nameError !== ""}
                className="h-9 max-sm:h-11"
              />
              <FieldError>{nameError}</FieldError>
            </Field>
            <Button type="submit" size="lg" disabled={creating} className="max-sm:h-11">
              {creating && <Spinner aria-hidden className="motion-reduce:animate-none" />}
              Create Canvas
            </Button>
          </form>
        </div>

        <section aria-label="Your canvases" aria-busy={canvases === null && !loadFailed} className="mt-8">
          {loadFailed ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <WifiOffIcon />
                </EmptyMedia>
                <EmptyTitle>Your Canvases Couldn’t Load</EmptyTitle>
                <EmptyDescription>Check your connection & try again.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="outline" size="lg" onClick={retry}>
                  Try Again
                </Button>
              </EmptyContent>
            </Empty>
          ) : canvases === null ? (
            <ItemGroup className={`${listClass} delayed-appear`} aria-hidden>
              {[0, 1, 2].map((i) => (
                <Item key={i} role="listitem" className={rowClass}>
                  <ItemContent>
                    <Skeleton className="h-4 w-40 motion-reduce:animate-none" />
                  </ItemContent>
                  <Skeleton className="h-3.5 w-28 motion-reduce:animate-none" />
                </Item>
              ))}
            </ItemGroup>
          ) : canvases.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FileIcon />
                </EmptyMedia>
                <EmptyTitle>No Canvases Yet</EmptyTitle>
                <EmptyDescription>Name your first canvas to start designing.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="outline" size="lg" onClick={() => nameInput.current?.focus()}>
                  Create Canvas
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <ItemGroup className={listClass}>
              {canvases.map((canvas) => (
                <Item
                  key={canvas.id}
                  role="listitem"
                  className={`${rowClass} relative hover:bg-muted/50 has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50`}
                >
                  <ItemContent className="min-w-0">
                    <ItemTitle className="block w-full truncate">
                      <a href={`/canvases/${canvas.id}`} className="outline-none after:absolute after:inset-0">
                        {canvas.name}
                      </a>
                    </ItemTitle>
                  </ItemContent>
                  <ItemActions className="relative">
                    <time dateTime={canvas.updatedAt.toISOString()} className="text-sm text-muted-foreground tabular-nums">
                      {dateFormat.format(canvas.updatedAt)}
                    </time>
                    <DeleteCanvasButton
                      canvas={canvas}
                      onDeleted={(id) => setCanvases((current) => current?.filter((c) => c.id !== id) ?? null)}
                    />
                  </ItemActions>
                </Item>
              ))}
            </ItemGroup>
          )}
        </section>
      </main>
      <AccountButton user={user} />
    </>
  );
}
