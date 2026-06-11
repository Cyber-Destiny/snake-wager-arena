import { useMemo } from "react";

const palette = ["#32ff7e", "#7d5fff", "#facc15", "#f97316", "#22d3ee", "#ec4899"];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function AvatarMark({ seed, size = 40, className }: { seed: string; size?: number; className?: string }) {
  const { c1, c2, initials } = useMemo(() => {
    const h = hash(seed || "x");
    return {
      c1: palette[h % palette.length],
      c2: palette[(h >> 3) % palette.length],
      initials: (seed || "??").replace(/[^a-zA-Z]/g, "").slice(0, 2).toUpperCase() || "??",
    };
  }, [seed]);
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full text-display font-bold text-background ${className ?? ""}`}
      style={{
        width: size,
        height: size,
        background: `linear-gradient(135deg, ${c1}, ${c2})`,
        fontSize: size * 0.4,
      }}
      aria-hidden
    >
      {initials}
    </div>
  );
}