/**
 * TypeScript types for OpenRouter.io API
 */

export type OpenRouterAssistantResponse = {
  assistantId: string;
};

export type OpenRouterThreadResponse = {
  threadId: string;
};

export type OpenRouterMessageResponse = {
  response: string;
  assistantId: string;
  threadId: string;
};

export type OpenRouterStreamEvent =
  | {
      type: "metadata";
      assistantId: string;
      threadId: string;
    }
  | {
      type: "content";
      text: string;
    }
  | {
      type: "error";
      error: string;
    };

export type OpenRouterMessageRequest = {
  message: string;
  assistantId?: string;
  threadId?: string;
  systemPrompt?: string;
  model?: string;
  maxTokens?: number;
};

export type OpenRouterAssistantRequest = {
  name: string;
  systemPrompt?: string;
};
