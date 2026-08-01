import { createFileRoute } from "@tanstack/react-router";
import { Bell, BellOff } from "lucide-react";
import { MobileFrame } from "@/components/shell";
import { PageHeader, EmptyState } from "@/components/ui-kit";
import { useStore } from "@/lib/store";

export const Route = createFileRoute("/_authenticated/notifications")({
  head: () => ({ meta: [{ title: "Notifications — Esnaked" }] }),
  component: NotificationsPage,
});

function NotificationsPage() {
  const { state } = useStore();
  const unread = state.notifications.filter((n) => !n.read).length;

  return (
    <MobileFrame withNav={false}>
      <div className="px-4 py-4">
        <PageHeader
          title="Notifications"
          subtitle={unread > 0 ? `${unread} unread` : undefined}
          backTo="/home"
        />

        {state.notifications.length === 0 ? (
          <EmptyState
            icon={<BellOff className="size-7" />}
            title="You're all caught up"
            body="Match invites, results, and payout confirmations will land here."
          />
        ) : (
          <div className="space-y-2">
            {state.notifications.map((n) => (
              <div
                key={n.id}
                className={`flex gap-3 rounded-2xl border p-4 ${
                  n.read ? "border-border bg-muted/15" : "border-primary/25 bg-primary/[0.06]"
                }`}
              >
                <div
                  className={`grid size-9 shrink-0 place-items-center rounded-full ${
                    n.read ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary"
                  }`}
                >
                  <Bell className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-bold">
                    <span className="min-w-0 truncate">{n.title}</span>
                    {!n.read && <span className="size-1.5 shrink-0 rounded-full bg-primary" />}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{n.body}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </MobileFrame>
  );
}
