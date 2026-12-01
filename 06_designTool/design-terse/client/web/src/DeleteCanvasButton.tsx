import { useState, type MouseEvent } from "react";
import { Trash2Icon } from "lucide-react";
import backend from "@/backend";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { Canvas } from "@design-terse/schemas";

export default function DeleteCanvasButton({ canvas, onDeleted }: { canvas: Canvas; onDeleted: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  function changeOpen(next: boolean) {
    if (deleting) return;
    setOpen(next);
    setError("");
  }

  async function confirm(event: MouseEvent) {
    event.preventDefault();
    setDeleting(true);
    setError("");
    try {
      await backend.delete(`/canvases/${canvas.id}`);
      setOpen(false);
      onDeleted(canvas.id);
    } catch {
      setError("Something went wrong—try again.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={changeOpen}>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Delete ${canvas.name}`}
          className="text-muted-foreground hover:text-destructive max-sm:size-11"
        >
          <Trash2Icon />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete Canvas?</AlertDialogTitle>
          <AlertDialogDescription className="[overflow-wrap:anywhere]">
            This permanently deletes “<span className="font-medium text-foreground">{canvas.name}</span>” for everyone
            with access.
          </AlertDialogDescription>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={deleting} onClick={confirm}>
            {deleting && <Spinner aria-hidden className="motion-reduce:animate-none" />}
            Delete Canvas
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
