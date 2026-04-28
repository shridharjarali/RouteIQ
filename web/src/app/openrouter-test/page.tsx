import { OpenRouterChatExample } from "~/app/_components/OpenRouterChatExample";

export default function OpenRouterTestPage() {
  return (
    <div className="min-h-screen bg-stone-100 py-8">
      <div className="mx-auto max-w-4xl px-4">
        <h1 className="mb-6 text-3xl font-bold text-stone-900">
          OpenRouter.io Integration Test
        </h1>
        <OpenRouterChatExample />
      </div>
    </div>
  );
}
