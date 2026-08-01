/** Esnaked glyph — a coiled snake reading as an "e". Shared by the landing
 *  header, the app shell, and the create-duel button so the brand is one mark. */
export function BrandGlyph({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4 17c0-2.2 1.8-4 4-4h8c2.2 0 4-1.8 4-4s-1.8-4-4-4H9"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="19.4" cy="17.2" r="2.1" fill="currentColor" />
    </svg>
  );
}

/** The glyph in its tinted, ringed container. */
export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-grid place-items-center rounded-xl bg-primary/12 text-primary ring-1 ring-primary/30 ${className}`}>
      <BrandGlyph className="size-[62%]" />
    </span>
  );
}
