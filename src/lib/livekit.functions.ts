import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { enforceRateLimit } from "./server-ops";

const TokenInput = z.object({ matchId: z.string().min(1).max(64) });

export const getLiveKitToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => TokenInput.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await enforceRateLimit(supabase, userId, "livekit_token");
    const url = process.env.LIVEKIT_URL;
    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    if (!url || !apiKey || !apiSecret) {
      throw new Error("Voice chat is not configured");
    }

    // Verify caller is a participant in the match.
    const { data: match, error } = await supabase
      .from("matches")
      .select("id, host_id, opponent_id, status")
      .eq("id", data.matchId)
      .maybeSingle();
    if (error || !match) throw new Error("Match not found");
    if (match.host_id !== userId && match.opponent_id !== userId) {
      throw new Error("Not a participant in this match");
    }
    if (match.status === "completed" || match.status === "cancelled") {
      throw new Error("Match is over");
    }

    // Get display name.
    const { data: profile } = await supabase
      .from("profiles")
      .select("username")
      .eq("id", userId)
      .maybeSingle();

    const { AccessToken } = await import("livekit-server-sdk");
    const at = new AccessToken(apiKey, apiSecret, {
      identity: userId,
      name: profile?.username ?? "player",
      ttl: 60 * 30, // 30 min
    });
    at.addGrant({
      room: `match-${data.matchId}`,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
    });
    const token = await at.toJwt();
    return { token, url };
  });
