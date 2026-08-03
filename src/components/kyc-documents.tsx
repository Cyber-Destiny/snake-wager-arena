import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Loader2, Upload, Clock, AlertTriangle, FileCheck2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  submitKycDocuments,
  getKycReviewStatus,
  KYC_BUCKET,
} from "@/lib/kyc-documents.functions";

const ID_TYPES = [
  { value: "nin", label: "National ID (NIN slip)" },
  { value: "drivers_license", label: "Driver's licence" },
  { value: "passport", label: "International passport" },
  { value: "voters_card", label: "Voter's card" },
] as const;

const MAX_BYTES = 8 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

function extensionFor(file: File) {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  if (fromName && /^[a-z0-9]{2,5}$/.test(fromName)) return fromName;
  return file.type === "application/pdf" ? "pdf" : "jpg";
}

/**
 * Government ID + selfie submission, and the review state that follows it.
 *
 * Files go straight from the browser to a private bucket; the server only ever
 * sees the resulting object paths.
 */
export function KycDocuments({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const statusFn = useServerFn(getKycReviewStatus);
  const submitFn = useServerFn(submitKycDocuments);

  const reviewQ = useQuery({
    queryKey: ["kycReview"],
    queryFn: () => statusFn(),
    // While a review is outstanding the page should notice when it clears.
    refetchInterval: (q) => (q.state.data?.status === "pending" ? 30_000 : false),
  });

  const [idType, setIdType] = useState<string>("nin");
  const [idFile, setIdFile] = useState<File | null>(null);
  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const idInput = useRef<HTMLInputElement>(null);
  const selfieInput = useRef<HTMLInputElement>(null);

  const pick = (file: File | null, setter: (f: File | null) => void) => {
    if (!file) return setter(null);
    if (!ACCEPTED.includes(file.type)) {
      toast.error("Use a JPG, PNG, WEBP or PDF file");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("File must be under 8MB");
      return;
    }
    setter(file);
  };

  const upload = async (file: File, kind: "id" | "selfie") => {
    const path = `${userId}/${Date.now()}-${kind}.${extensionFor(file)}`;
    const { error } = await supabase.storage.from(KYC_BUCKET).upload(path, file, {
      contentType: file.type,
      upsert: false,
    });
    if (error) throw new Error(error.message);
    return path;
  };

  const submit = async () => {
    if (!idFile || !selfieFile) {
      toast.error("Attach both your ID and a selfie");
      return;
    }
    setBusy(true);
    try {
      const [idPath, selfiePath] = await Promise.all([
        upload(idFile, "id"),
        upload(selfieFile, "selfie"),
      ]);
      await submitFn({ data: { idType: idType as any, idPath, selfiePath } });
      toast.success("Documents submitted for review");
      setIdFile(null);
      setSelfieFile(null);
      qc.invalidateQueries({ queryKey: ["kycReview"] });
      qc.invalidateQueries({ queryKey: ["me"] });
    } catch (e: any) {
      // The bucket not existing yet is the most likely failure in a fresh
      // environment, and "Bucket not found" alone would baffle a player.
      const msg = String(e?.message ?? "Upload failed");
      toast.error(
        /bucket/i.test(msg)
          ? "Document upload isn't available yet — please contact support"
          : msg,
      );
    } finally {
      setBusy(false);
    }
  };

  if (reviewQ.isLoading) {
    return (
      <div className="grid h-24 place-items-center">
        <Loader2 className="size-5 animate-spin text-primary" />
      </div>
    );
  }

  const review = reviewQ.data;

  // Under review — this is the state the player lands in right after submitting.
  if (review?.status === "pending") {
    return (
      <section
        className={`rounded-2xl border p-5 ${
          review.overdue ? "border-amber-500/40 bg-amber-500/10" : "border-secondary/40 bg-secondary/10"
        }`}
      >
        <div className="flex items-center gap-3">
          {review.overdue ? (
            <AlertTriangle className="size-6 text-amber-500" />
          ) : (
            <Clock className="size-6 text-secondary" />
          )}
          <div>
            <p className="text-display text-lg font-black">
              {review.overdue ? "Taking longer than usual" : "Verification in progress"}
            </p>
            <p className="text-mono text-[10px] uppercase text-muted-foreground">
              Submitted {review.minutesWaiting < 1 ? "just now" : `${review.minutesWaiting} min ago`}
            </p>
          </div>
        </div>

        {review.overdue ? (
          <>
            <p className="mt-3 text-sm text-muted-foreground">
              Your documents have been in review for more than {review.reviewMinutes} minutes. Please contact
              support and we'll finish it for you.
            </p>
            <Link
              to="/support"
              className="mt-4 block rounded-xl bg-primary py-3 text-center text-sm font-bold uppercase text-primary-foreground"
            >
              Contact support
            </Link>
          </>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            We're checking your documents now. This is usually done within {review.reviewMinutes} minutes. If it
            takes longer than that, contact support and we'll look into it.
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-border bg-muted/20 p-5">
      <h2 className="text-display text-lg font-black">Upload your documents</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        A government-issued ID and a selfie. Both are stored privately and only seen by our review team.
      </p>

      <label className="mt-4 block text-mono text-[10px] uppercase tracking-widest text-muted-foreground">
        ID type
      </label>
      <select
        value={idType}
        onChange={(e) => setIdType(e.target.value)}
        className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm"
      >
        {ID_TYPES.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </select>

      <FilePicker
        label="Government-issued ID"
        hint="Clear photo or PDF, all four corners visible"
        file={idFile}
        inputRef={idInput}
        onPick={(f) => pick(f, setIdFile)}
      />

      <FilePicker
        label="Selfie"
        hint="Face clearly visible, no hat or sunglasses"
        file={selfieFile}
        inputRef={selfieInput}
        accept="image/*"
        capture="user"
        onPick={(f) => pick(f, setSelfieFile)}
      />

      <button
        onClick={submit}
        disabled={busy || !idFile || !selfieFile}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold uppercase text-primary-foreground disabled:opacity-50"
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
        {busy ? "Uploading…" : "Submit for verification"}
      </button>

      <p className="mt-3 text-center text-xs text-muted-foreground">
        Reviewed within 15 minutes in most cases.
      </p>
    </section>
  );
}

function FilePicker({
  label,
  hint,
  file,
  onPick,
  inputRef,
  accept = "image/*,application/pdf",
  capture,
}: {
  label: string;
  hint: string;
  file: File | null;
  onPick: (f: File | null) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  accept?: string;
  capture?: "user" | "environment";
}) {
  return (
    <div className="mt-4">
      <label className="block text-mono text-[10px] uppercase tracking-widest text-muted-foreground">
        {label}
      </label>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        capture={capture}
        className="hidden"
        onChange={(e) => onPick(e.target.files?.[0] ?? null)}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className={`mt-1 flex w-full items-center gap-3 rounded-xl border p-3 text-left ${
          file ? "border-primary/40 bg-primary/10" : "border-dashed border-border bg-background"
        }`}
      >
        {file ? (
          <FileCheck2 className="size-5 shrink-0 text-primary" />
        ) : (
          <Upload className="size-5 shrink-0 text-muted-foreground" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold">{file ? file.name : "Choose file"}</span>
          <span className="block text-xs text-muted-foreground">
            {file ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : hint}
          </span>
        </span>
      </button>
    </div>
  );
}
