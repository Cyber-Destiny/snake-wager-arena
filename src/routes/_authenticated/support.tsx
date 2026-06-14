import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Mail, MessageCircle, Phone, HelpCircle, Send } from "lucide-react";
import { toast } from "sonner";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { createSupportTicket, listMyTickets } from "@/lib/support.functions";
import {
  SUPPORT_EMAIL,
  SUPPORT_PHONE,
  supportEmailHref,
  supportWhatsAppHref,
} from "@/lib/support-config";

export const Route = createFileRoute("/_authenticated/support")({
  head: () => ({ meta: [{ title: "Contact Support — Esnaked" }] }),
  component: SupportPage,
});

const CATEGORIES = [
  { value: "deposit", label: "Deposit" },
  { value: "withdrawal", label: "Withdrawal" },
  { value: "match", label: "Match / Game" },
  { value: "account", label: "Account" },
  { value: "other", label: "Other" },
] as const;

function SupportPage() {
  const qc = useQueryClient();
  const createFn = useServerFn(createSupportTicket);
  const listFn = useServerFn(listMyTickets);

  const ticketsQ = useQuery({ queryKey: ["support-tickets"], queryFn: () => listFn() });

  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]["value"]>("other");
  const [message, setMessage] = useState("");

  const submit = useMutation({
    mutationFn: () => createFn({ data: { subject, category, message } }),
    onSuccess: () => {
      toast.success("Ticket submitted — we'll get back to you soon");
      setSubject("");
      setMessage("");
      setCategory("other");
      qc.invalidateQueries({ queryKey: ["support-tickets"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not submit ticket"),
  });

  const canSubmit = subject.trim().length > 0 && message.trim().length > 0 && !submit.isPending;

  return (
    <MobileFrame withNav={false}>
      <div className="space-y-6 px-5 py-4">
        <div className="flex items-center gap-3">
          <Link to="/settings" className="grid size-10 place-items-center rounded-full border border-border">
            <ArrowLeft className="size-4" />
          </Link>
          <h1 className="text-display text-2xl font-black">Support</h1>
        </div>

        <section>
          <SectionLabel>Quick contact</SectionLabel>
          <div className="space-y-2">
            <a
              href={supportWhatsAppHref()}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-xl border border-border bg-muted/20 p-4"
            >
              <span className="flex items-center gap-3 text-sm font-bold">
                <MessageCircle className="size-4 text-secondary" /> Chat on WhatsApp
              </span>
              <span className="text-mono text-[10px] uppercase text-muted-foreground">Open</span>
            </a>
            <a
              href={supportEmailHref()}
              className="flex items-center justify-between rounded-xl border border-border bg-muted/20 p-4"
            >
              <span className="flex items-center gap-3 text-sm font-bold">
                <Mail className="size-4 text-primary" /> Email {SUPPORT_EMAIL}
              </span>
              <span className="text-mono text-[10px] uppercase text-muted-foreground">Send</span>
            </a>
            {SUPPORT_PHONE && (
              <a
                href={`tel:${SUPPORT_PHONE}`}
                className="flex items-center justify-between rounded-xl border border-border bg-muted/20 p-4"
              >
                <span className="flex items-center gap-3 text-sm font-bold">
                  <Phone className="size-4 text-muted-foreground" /> Call {SUPPORT_PHONE}
                </span>
                <span className="text-mono text-[10px] uppercase text-muted-foreground">Dial</span>
              </a>
            )}
            <Link
              to="/faq"
              className="flex items-center justify-between rounded-xl border border-border bg-muted/20 p-4"
            >
              <span className="flex items-center gap-3 text-sm font-bold">
                <HelpCircle className="size-4 text-muted-foreground" /> Browse FAQ
              </span>
              <span className="text-mono text-[10px] uppercase text-muted-foreground">Open</span>
            </Link>
          </div>
        </section>

        <section>
          <SectionLabel>Submit a ticket</SectionLabel>
          <div className="space-y-3 rounded-xl border border-border bg-muted/10 p-4">
            <div>
              <label className="text-mono text-[10px] uppercase text-muted-foreground">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as typeof category)}
                className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-primary"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-mono text-[10px] uppercase text-muted-foreground">Subject</label>
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value.slice(0, 120))}
                placeholder="Short summary"
                maxLength={120}
                className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="text-mono text-[10px] uppercase text-muted-foreground">Message</label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value.slice(0, 2000))}
                placeholder="Tell us what's happening. Include match IDs or payment references if relevant."
                rows={5}
                maxLength={2000}
                className="mt-1 w-full resize-none rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-primary"
              />
              <p className="mt-1 text-right text-[11px] text-muted-foreground">{message.length}/2000</p>
            </div>
            <button
              onClick={() => submit.mutate()}
              disabled={!canSubmit}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold uppercase text-primary-foreground disabled:opacity-50"
            >
              <Send className="size-4" />
              {submit.isPending ? "Sending…" : "Submit ticket"}
            </button>
          </div>
        </section>

        <section>
          <SectionLabel>My tickets</SectionLabel>
          {ticketsQ.isLoading ? (
            <p className="rounded-xl border border-border bg-muted/10 p-4 text-sm text-muted-foreground">Loading…</p>
          ) : !ticketsQ.data || ticketsQ.data.length === 0 ? (
            <p className="rounded-xl border border-border bg-muted/10 p-4 text-sm text-muted-foreground">
              You haven't submitted any tickets yet.
            </p>
          ) : (
            <div className="space-y-2">
              {ticketsQ.data.map((t) => (
                <div key={t.id} className="rounded-xl border border-border bg-muted/10 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold">{t.subject}</p>
                    <StatusBadge status={t.status} />
                  </div>
                  <p className="mt-1 text-mono text-[10px] uppercase text-muted-foreground">
                    {t.category} · {new Date(t.created_at).toLocaleDateString()}
                  </p>
                  <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{t.message}</p>
                  {t.admin_response && (
                    <div className="mt-3 rounded-lg border border-primary/30 bg-primary/5 p-3">
                      <p className="text-mono text-[10px] uppercase text-primary">Support reply</p>
                      <p className="mt-1 text-sm">{t.admin_response}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </MobileFrame>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    open: "bg-secondary/20 text-secondary",
    in_progress: "bg-primary/20 text-primary",
    resolved: "bg-muted text-muted-foreground",
  };
  const label = status === "in_progress" ? "In progress" : status.charAt(0).toUpperCase() + status.slice(1);
  return (
    <span className={`rounded-full px-2 py-0.5 text-mono text-[10px] uppercase ${styles[status] ?? "bg-muted text-muted-foreground"}`}>
      {label}
    </span>
  );
}
