"use client";

import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";

function LoginForm() {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? "Login failed");
        return;
      }
      // Hard navigation rather than router.push + router.refresh: the two
      // together can race under the App Router (refresh re-rendering the
      // still-current /login route before the push's navigation lands),
      // which was leaving the login form on screen after a successful
      // login until an unrelated link click forced a real navigation.
      // A full navigation guarantees the destination is requested fresh
      // with the new session cookie.
      window.location.href = searchParams.get("next") || "/";
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="w-full max-w-sm rounded-lg border border-zinc-200 bg-white p-8 shadow-sm">
      <h1 className="text-xl font-semibold text-zinc-900">Boutiqaat Offline Sales</h1>
      <p className="mt-1 text-sm text-zinc-600">Sign in to continue</p>

      <label className="mt-6 block text-sm font-medium text-zinc-700">Email</label>
      <input
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="mt-1 w-full rounded border border-zinc-300 px-3 py-2 text-sm text-zinc-900"
        placeholder="salmiya.user@boutiqaat.test"
      />

      <label className="mt-4 block text-sm font-medium text-zinc-700">Password</label>
      <input
        type="password"
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="mt-1 w-full rounded border border-zinc-300 px-3 py-2 text-sm text-zinc-900"
        placeholder="password123"
      />

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={loading}
        className="mt-6 w-full rounded bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
      >
        {loading ? "Signing in..." : "Sign in"}
      </button>

      <p className="mt-4 text-xs text-zinc-500">
        Seeded users: salmiya.user@boutiqaat.test, hawally.user@boutiqaat.test,
        noaccess.user@boutiqaat.test (all password123), admin@boutiqaat.test / admin123.
      </p>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center bg-zinc-50 px-6 py-10">
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
