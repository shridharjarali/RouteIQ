"use client";

export function UserButton() {
  return (
    <a
      href="/auth/login"
      className="pointer-events-auto flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 shadow-sm transition-colors hover:bg-stone-50"
    >
      <svg viewBox="0 0 16 16" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="8" cy="5" r="3" />
        <path d="M2 13.5c0-2.5 2.7-4.5 6-4.5s6 2 6 4.5" />
      </svg>
      Sign in
    </a>
  );
}
