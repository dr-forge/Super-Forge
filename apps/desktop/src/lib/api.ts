import {
  CatalogSlot,
  HardwareProfile,
  McpPluginItem,
  PreferencePriority,
  Recommendation,
  WorkspaceRulesItem,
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

export async function fetchMcpPlugins(): Promise<McpPluginItem[]> {
  const res = await fetch(`${MOCK_BASE}/api/mcp/plugins`);
  if (!res.ok) throw new Error(`MCP plugins fetch failed: ${res.status}`);
  const data = await res.json();
  return (data.plugins ?? []) as McpPluginItem[];
}

export async function fetchWorkspaceRules(): Promise<WorkspaceRulesItem> {
  const res = await fetch(`${MOCK_BASE}/api/workspace/rules`);
  if (!res.ok) throw new Error(`Workspace rules fetch failed: ${res.status}`);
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

export async function streamChatCompletion(
  modelId: string,
  prompt: string,
  onToken: (delta: string) => void
): Promise<{ content: string; model: string; totalTokens: number }> {
  const res = await fetch(`${MOCK_BASE}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: modelId,
      stream: true,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Chat completion failed: ${res.status}`);

  if (!res.body) {
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content ?? "";
    onToken(content);
    return {
      content,
      model: data?.model ?? modelId,
      totalTokens: data?.usage?.total_tokens ?? 32,
    };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let assembled = "";
  let model = modelId;
  let totalTokens = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const parsed = JSON.parse(payload);
        if (parsed.model) model = parsed.model;
        const delta = parsed?.choices?.[0]?.delta?.content;
        if (typeof delta === "string" && delta.length > 0) {
          assembled += delta;
          onToken(delta);
        }
        if (typeof parsed?.usage?.total_tokens === "number") {
          totalTokens = parsed.usage.total_tokens;
        }
      } catch {
        // Ignore partial non-JSON keepalive lines
      }
    }
  }

  return {
    content: assembled,
    model,
    totalTokens: totalTokens || Math.max(24, assembled.split(/\s+/).length + 24),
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
