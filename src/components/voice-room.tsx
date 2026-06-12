import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useLocalParticipant,
  useParticipants,
} from "@livekit/components-react";
import { Mic, MicOff, PhoneOff } from "lucide-react";
import { getLiveKitToken } from "@/lib/livekit.functions";
import "@livekit/components-styles";

type Props = { matchId: string; onLeave: () => void };

export function VoiceRoom({ matchId, onLeave }: Props) {
  const fetchToken = useServerFn(getLiveKitToken);
  const [creds, setCreds] = useState<{ token: string; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetchToken({ data: { matchId } });
        if (!cancelled) setCreds(res);
      } catch (e: any) {
        if (!cancelled) setError(e?.message ?? "Voice unavailable");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [matchId, fetchToken]);

  if (error) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-mono text-[10px] text-danger">
        <span>Voice unavailable</span>
        <button onClick={onLeave} className="underline">close</button>
      </div>
    );
  }
  if (!creds) {
    return (
      <div className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-mono text-[10px] text-muted-foreground">
        Connecting voice…
      </div>
    );
  }

  return (
    <LiveKitRoom
      token={creds.token}
      serverUrl={creds.url}
      connect
      audio
      video={false}
      onDisconnected={onLeave}
      className="contents"
    >
      <RoomAudioRenderer />
      <VoiceBar onLeave={onLeave} />
    </LiveKitRoom>
  );
}

function VoiceBar({ onLeave }: { onLeave: () => void }) {
  const { localParticipant } = useLocalParticipant();
  const participants = useParticipants();
  const [muted, setMuted] = useState(true);

  // Start muted by default
  useEffect(() => {
    localParticipant?.setMicrophoneEnabled(false).catch(() => {});
  }, [localParticipant]);

  const toggle = async () => {
    const next = !muted;
    setMuted(next);
    try {
      await localParticipant?.setMicrophoneEnabled(!next);
    } catch {
      setMuted(!next);
    }
  };

  return (
    <div className="flex items-center justify-between rounded-xl border border-primary/40 bg-primary/5 px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="size-2 rounded-full bg-primary animate-pulse" />
        <span className="text-mono text-[10px] uppercase text-muted-foreground">
          voice · {participants.length} in room
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={toggle}
          className={`grid size-8 place-items-center rounded-full border ${
            muted
              ? "border-border bg-muted text-muted-foreground"
              : "border-primary bg-primary/20 text-primary"
          }`}
          aria-label={muted ? "Unmute" : "Mute"}
        >
          {muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
        </button>
        <button
          onClick={onLeave}
          className="grid size-8 place-items-center rounded-full border border-danger/50 bg-danger/10 text-danger"
          aria-label="Leave voice"
        >
          <PhoneOff className="size-4" />
        </button>
      </div>
    </div>
  );
}
