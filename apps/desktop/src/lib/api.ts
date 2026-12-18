import {
  CatalogSlot,
  HardwareProfile,
  PreferencePriority,
  Recommendation,
} from "../types/domain";

const MOCK_BASE =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SF_API_URL ||
  "http://127.0.0.1:4177";

export async function fetchHardware(): Promise<{
  profile: HardwareProfile;
  summary: string;
}> {
  const res = await fetch(`${MOCK_BASE}/api/hardware`);
  if (!res.ok) throw new Error(`Hardware fetch failed: ${res.status}`);
  return res.json();
}

export async function fetchRecommendations(
  slot: CatalogSlot,
  priority: PreferencePriority
): Promise<{
  hardware: HardwareProfile;
  summary: string;
  recommendations: Recommendation[];
}> {
  const res = await fetch(
    `${MOCK_BASE}/api/recommend?slot=${encodeURIComponent(slot)}&priority=${encodeURIComponent(priority)}`
  );
  if (!res.ok) throw new Error(`Recommend fetch failed: ${res.status}`);
  return res.json();
}

export async function routeTaskViaDecisionModel(
  decisionModelId: string,
  prompt: string,
  availableModels: string[]
): Promise<{ target_model: string; slot: string; rationale: string }> {
  const res = await fetch(`${MOCK_BASE}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: decisionModelId,
      messages: [
        {
          role: "system",
          content:
            'ROUTE_TASK: Return strict JSON {"target_model": string, "slot": string, "rationale": string}',
        },
        {
          role: "user",
          content: `Available models: ${availableModels.join(", ")}\nUser task: ${prompt}`,
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Routing failed: ${res.status}`);
  const data = await res.json();
  const raw = data?.choices?.[0]?.message?.content ?? "{}";
  return JSON.parse(raw);
}

export async function sendChatCompletion(
  modelId: string,
  prompt: string
): Promise<{ content: string; model: string }> {
  const res = await fetch(`${MOCK_BASE}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: modelId,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Chat completion failed: ${res.status}`);
  const data = await res.json();
  return {
    content: data?.choices?.[0]?.message?.content ?? "",
    model: data?.model ?? modelId,
  };
}

export async function cleanupDictationPassA(raw: string): Promise<string> {
  const res = await fetch(`${MOCK_BASE}/api/dictation/cleanup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      raw,
      custom_dictionary: { superforge: "Super Forge" },
    }),
  });
  if (!res.ok) throw new Error(`Cleanup failed: ${res.status}`);
  const data = await res.json();
  return data.cleaned as string;
}
