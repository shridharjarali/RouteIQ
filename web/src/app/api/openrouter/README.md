# OpenRouter.io Integration

This directory contains the OpenRouter.io API integration for the Next.js backend.

## Overview

OpenRouter.io is an AI assistant service that allows you to create custom AI agents with specific system prompts. This integration provides:

- **Server-side API client** (`~/server/openrouter.ts`)
- **Next.js API routes** (`/api/openrouter/*`)
- **React hooks** (`useOpenRouter`) for easy client-side usage
- **Example component** (`OpenRouterChatExample`)

## Environment Setup

Add your OpenRouter API key to `.env`:

```bash
OPENROUTER_API_KEY=your_api_key_here
MODEL=arcee-ai/trinity-large-preview:free
```

## API Endpoints

### POST `/api/openrouter/assistant`

Create a new assistant with a custom prompt.

**Request:**
```json
{
  "name": "My Assistant",
  "systemPrompt": "You are a helpful assistant..." // optional
}
```

**Response:**
```json
{
  "assistantId": "ast_..."
}
```

### POST `/api/openrouter/message`

Send a message and get a complete response (non-streaming).

**Request:**
```json
{
  "message": "Hello, world!",
  "assistantId": "ast_...",  // optional, will create if not provided
  "threadId": "thread_...",  // optional, will create if not provided
  "systemPrompt": "...",     // optional, custom system prompt
  "model": "arcee-ai/trinity-large-preview:free",  // optional
  "maxTokens": 600           // optional
}
```

**Response:**
```json
{
  "response": "Hello! How can I help you?",
  "assistantId": "ast_...",
  "threadId": "thread_..."
}
```

### POST `/api/openrouter/chat`

Send a message and get a streaming response (Server-Sent Events).

**Request:** Same as `/api/openrouter/message`

**Response:** Text/event-stream with the following event types:

```
data: {"type":"metadata","assistantId":"ast_...","threadId":"thread_..."}

data: {"type":"content","text":"Hello"}

data: {"type":"content","text":"! How can"}

data: {"type":"content","text":" I help you?"}

data: [DONE]
```

## Usage in React Components

### Using the Hook

```tsx
import { useOpenRouter } from "~/app/_components/useOpenRouter";

export function MyComponent() {
  const { messages, isLoading, sendMessage, sendMessageStreaming } = useOpenRouter();

  // Send a message (non-streaming)
  const handleSend = async () => {
    const response = await sendMessage("Hello!");
    console.log(response);
  };

  // Send a message (streaming)
  const handleSendStreaming = async () => {
    await sendMessageStreaming("Hello!", {
      onChunk: (chunk) => {
        console.log("Received chunk:", chunk);
      },
    });
  };

  return (
    <div>
      {messages.map((msg, idx) => (
        <div key={idx}>
          <strong>{msg.role}:</strong> {msg.content}
        </div>
      ))}
      <button onClick={handleSend} disabled={isLoading}>
        Send Message
      </button>
    </div>
  );
}
```

### Using Custom System Prompts

```tsx
const customPrompt = `You are a transit planning expert for Bengaluru.
Help users design efficient public transit routes.`;

const { sendMessage } = useOpenRouter(customPrompt);
```

### Direct API Usage (without hook)

```tsx
const response = await fetch("/api/openrouter/message", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    message: "Design a new subway line",
    systemPrompt: "You are a transit expert...",
  }),
});

const data = await response.json();
console.log(data.response);
```

## Server-Side Usage

```tsx
import { createAssistant, createThread, sendMessage } from "~/server/openrouter";

// In an API route or server component
export async function POST(request: Request) {
  const assistantId = await createAssistant("My Agent", "Custom prompt");
  const threadId = await createThread(assistantId);
  const response = await sendMessage(threadId, "Hello!");
  
  return Response.json({ response });
}
```

## Example Component

See `OpenRouterChatExample.tsx` for a complete example with:
- Custom system prompts
- Message history
- Streaming and non-streaming modes
- Error handling

To use it:

```tsx
import { OpenRouterChatExample } from "~/app/_components/OpenRouterChatExample";

export default function TestPage() {
  return <OpenRouterChatExample />;
}
```

## Features

- ✅ Create custom AI assistants with any system prompt
- ✅ Maintain conversation threads
- ✅ Streaming and non-streaming responses
- ✅ Type-safe API with TypeScript
- ✅ React hooks for easy integration
- ✅ Server-side and client-side support
- ✅ Error handling and loading states

## Models

Default model: `MODEL` from env (fallback: `arcee-ai/trinity-large-preview:free`)

You can specify different models when sending messages:

```tsx
await sendMessage("Hello", { model: "arcee-ai/trinity-large-preview:free" });
```
