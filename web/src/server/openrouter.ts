/**
 * OpenRouter API integration for Next.js backend.
 * Keeps OpenRouter-compatible helper functions used by existing routes.
 */

const BASE_URL = "https://openrouter.ai/api/v1";
const API_KEY = process.env.OPENROUTER_API_KEY;

if (!API_KEY) {
  throw new Error("OPENROUTER_API_KEY environment variable is required");
}

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

const assistantPrompts = new Map<string, string>();
const threadMessages = new Map<string, ChatMessage[]>();
const MODEL_FROM_ENV = process.env.MODEL?.trim();
export const DEFAULT_OPENROUTER_MODEL =
  MODEL_FROM_ENV && MODEL_FROM_ENV.length > 0
    ? MODEL_FROM_ENV
    : "nvidia/nemotron-3-super-120b-a12b:free";

function createId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function resolveModel(model: string) {
  return model;
}

function extractContent(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") {
          return part;
        }
        if (
          part &&
          typeof part === "object" &&
          "type" in part &&
          "text" in part &&
          (part as { type?: string }).type === "text"
        ) {
          return String((part as { text?: unknown }).text ?? "");
        }
        return "";
      })
      .join("");
  }
  return "";
}

async function callOpenRouter(
  messages: ChatMessage[],
  model: string,
  maxTokens: number,
  stream: boolean,
) {
  return fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
      "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
      "X-Title": "Transit Planner",
    },
    body: JSON.stringify({
      model: resolveModel(model),
      messages,
      max_tokens: maxTokens,
      stream,
    }),
  });
}

/**
 * Default system prompt for transit route planning
 */
export const DEFAULT_SYSTEM_PROMPT = `You are a transit route planning assistant for Bengaluru.

You help urban planners design new transit lines. When the user describes a route requirement,
respond conversationally and helpfully. If they ask you to generate a specific route, also output
a JSON block at the end of your message in this exact format:

\`\`\`route
{
  "name": "Route Name",
  "type": "subway" | "streetcar" | "bus",
  "color": "#hexcolor",
  "stops": [
    { "name": "Stop Name", "coords": [77.5946, 12.9716] }
  ]
}
\`\`\`

Coordinates are [longitude, latitude] in WGS84. Only include the JSON block when generating
an actual route. Use realistic Bengaluru coordinates. Keep stop names concise.`;

/**
 * Create a new assistant descriptor (stored in-memory).
 */
export async function createAssistant(
  _name: string,
  systemPrompt: string = DEFAULT_SYSTEM_PROMPT,
): Promise<string> {
  const assistantId = createId();
  assistantPrompts.set(assistantId, systemPrompt);
  return assistantId;
}

/**
 * Create a new conversation thread for an assistant
 */
export async function createThread(assistantId: string): Promise<string> {
  const threadId = createId();
  const systemPrompt = assistantPrompts.get(assistantId) ?? DEFAULT_SYSTEM_PROMPT;
  threadMessages.set(threadId, [{ role: "system", content: systemPrompt }]);
  return threadId;
}

/**
 * Send a message to a thread and get a streaming response
 * Returns an async iterator that yields text chunks
 */
export async function* streamMessage(
  threadId: string,
  content: string,
  model: string = DEFAULT_OPENROUTER_MODEL,
  maxTokens: number = 600,
): AsyncGenerator<string, void, unknown> {
  const history = threadMessages.get(threadId) ?? [
    { role: "system" as const, content: DEFAULT_SYSTEM_PROMPT },
  ];
  const messages: ChatMessage[] = [...history, { role: "user", content }];

  const response = await callOpenRouter(messages, model, maxTokens, true);

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to send message: ${response.status} ${error}`);
  }

  if (!response.body) {
    throw new Error("Response body is null");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let assistantText = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith("data:")) continue;

        const payload = trimmed.slice(5).trim();
        if (payload === "[DONE]") break;

        try {
          const data = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: unknown } }>;
          };

          const text = extractContent(data.choices?.[0]?.delta?.content);
          if (text) {
            assistantText += text;
            yield text;
          }
        } catch {
          // Plain text chunk fallback
          if (payload) {
            assistantText += payload;
            yield payload;
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  threadMessages.set(threadId, [
    ...history,
    { role: "user", content },
    { role: "assistant", content: assistantText },
  ]);
}

/**
 * Send a message and get the complete response (non-streaming)
 */
export async function sendMessage(
  threadId: string,
  content: string,
  model: string = DEFAULT_OPENROUTER_MODEL,
  maxTokens: number = 600,
): Promise<string> {
  const history = threadMessages.get(threadId) ?? [
    { role: "system" as const, content: DEFAULT_SYSTEM_PROMPT },
  ];
  const messages: ChatMessage[] = [...history, { role: "user", content }];

  const response = await callOpenRouter(messages, model, maxTokens, false);

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to send message: ${response.status} ${error}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: unknown } }>;
  };
  const reply = extractContent(data.choices?.[0]?.message?.content);

  threadMessages.set(threadId, [
    ...history,
    { role: "user", content },
    { role: "assistant", content: reply },
  ]);

  return reply;
}
