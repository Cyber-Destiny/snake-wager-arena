import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Bell } from "lucide-react";
import { MobileFrame } from "@/components/shell";
import { useStore } from "@/lib/store";

export const Route = createFileRoute("/_authenticated/notifications")({
  head: () => ({ meta: [{ title: "Notifications — Snake Duel" }] }),
  component: NotificationsPage,
});

function NotificationsPage() {
  const { state } = useStore();
  return (
    <MobileFrame withNav={false}>
      <div className="space-y-4 px-5 py-4">
        <div className="flex items-center gap-3">
          <Link to="/home" className="grid size-10 place-items-center rounded-full border border-border">
            <ArrowLeft className="size-4" />
          </Link>
          <h1 className="text-display text-2xl font-black">Notifications</h1>
        </div>
        <div className="space-y-2">
          {state.notifications.length === 0 && (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              You're all caught up.
            </div>
          )}
          {state.notifications.map((n) => (
            <div key={n.id} className="flex gap-3 rounded-xl border border-border bg-muted/20 p-4">
              <div className={`grid size-9 shrink-0 place-items-center rounded-full ${n.read ? "bg-muted" : "bg-primary/15 text-primary"}`}>
                <Bell className="size-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{n.title}</p>
                <p className="text-xs text-muted-foreground">{n.body}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </MobileFrame>
  );
}