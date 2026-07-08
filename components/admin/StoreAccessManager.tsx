"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type User = { id: string; name: string; email: string };
type Store = { id: string; name: string; code: string };
type Grant = {
  id: string;
  ticketReference: string;
  active: boolean;
  createdAt: string;
  user: User;
  store: Store;
};

export default function StoreAccessManager({
  grants,
  users,
  stores,
}: {
  grants: Grant[];
  users: User[];
  stores: Store[];
}) {
  const router = useRouter();
  const [userId, setUserId] = useState(users[0]?.id ?? "");
  const [storeId, setStoreId] = useState(stores[0]?.id ?? "");
  const [ticketReference, setTicketReference] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function grant() {
    setError(null);
    if (!ticketReference.trim()) {
      setError("A ticket reference is required to authorize access");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/store-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, storeId, ticketReference }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ?? "Could not grant access");
        return;
      }
      setTicketReference("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function revoke(grantId: string) {
    setBusy(true);
    try {
      await fetch(`/api/admin/store-access/${grantId}`, { method: "PATCH" });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-zinc-200 bg-white p-4">
        <div>
          <label className="block text-xs font-medium text-zinc-500">User</label>
          <select value={userId} onChange={(e) => setUserId(e.target.value)} className="mt-1 rounded border border-zinc-300 px-2 py-1 text-sm text-zinc-900">
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-zinc-500">Store</label>
          <select value={storeId} onChange={(e) => setStoreId(e.target.value)} className="mt-1 rounded border border-zinc-300 px-2 py-1 text-sm text-zinc-900">
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-zinc-500">Ticket reference</label>
          <input
            value={ticketReference}
            onChange={(e) => setTicketReference(e.target.value)}
            placeholder="TICKET-1234"
            className="mt-1 rounded border border-zinc-300 px-2 py-1 text-sm text-zinc-900"
          />
        </div>
        <button
          onClick={grant}
          disabled={busy}
          className="rounded bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
        >
          Grant access
        </button>
      </div>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      <div className="mt-6 overflow-hidden rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-sm text-zinc-900">
          <thead className="bg-zinc-50 text-left text-xs uppercase text-zinc-500">
            <tr>
              <th className="px-4 py-2">User</th>
              <th className="px-4 py-2">Store</th>
              <th className="px-4 py-2">Ticket</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            {grants.map((g) => (
              <tr key={g.id} className="border-t border-zinc-100">
                <td className="px-4 py-2">{g.user.name}</td>
                <td className="px-4 py-2">{g.store.name}</td>
                <td className="px-4 py-2">{g.ticketReference}</td>
                <td className="px-4 py-2">
                  {g.active ? (
                    <span className="rounded bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">active</span>
                  ) : (
                    <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-500">revoked</span>
                  )}
                </td>
                <td className="px-4 py-2 text-right">
                  {g.active && (
                    <button onClick={() => revoke(g.id)} disabled={busy} className="text-xs text-red-600 hover:underline">
                      Revoke
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
