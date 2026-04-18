import { type NextRequest } from "next/server";

const ELEVENLABS_KEY = process.env.ELEVENLABS_KEY ?? "";

// Voice IDs per agent character
const VOICE_MAP: Record<string, string> = {
  "Ananya Rao":          "nPczCjzI2devNBz1zQrb", // Brian - calm, analytical
  "Kiran Nair":        "TxGEqnHWrfWFTfGW9XjX", // Josh - measured, critical
  "Savitha Murthy":  "EXAVITQu4vr4xnSDxMaL", // Bella - sharp, concerned
  "Devon Walsh":        "VR6AewLTigWG4xSOukaG", // Arnold - PR polished
  "Ananya & Kiran":      "pNInz6obpgDQGcFmaJgB", // Adam - confident, decisive
  "Planning Commission":"onwK4e9ZLuTAKqWW03F9", // Daniel - authoritative
};

export async function POST(req: NextRequest) {
  if (!ELEVENLABS_KEY) {
    return new Response(null, { status: 204 });
  }

  const { text, agent } = await req.json() as { text: string; agent: string };
  const voiceId = VOICE_MAP[agent] ?? VOICE_MAP["Ananya Rao"]!;

  const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
    method: "POST",
    headers: {
      "xi-api-key": ELEVENLABS_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      text,
      model_id: "eleven_turbo_v2_5",
      voice_settings: { stability: 0.45, similarity_boost: 0.75, style: 0.3 },
    }),
  });

  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      return new Response(null, { status: 204 });
    }
    return new Response("TTS failed", { status: resp.status });
  }

  return new Response(resp.body, {
    headers: { "Content-Type": "audio/mpeg" },
  });
}
