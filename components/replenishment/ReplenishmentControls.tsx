"use client";

import { useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

type Store = { id: string; name: string; code: string };

const STATES = ["draft", "submitted", "confirmed", "rejected"] as const;

export default function ReplenishmentControls({ stores }: { stores: Store[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [newStoreId, setNewStoreId] = useState(stores[0]?.id ?? "");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function updateFilter(key: "store" | "state", value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    router.push(`/replenishment?${params.toString()}`);
  }

  async function createRequest() {
    if (!newStoreId) return;
    setError(null);
    setCreating(true);
    try {
      const res = await fetch("/api/replenishment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId: newStoreId }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? "Could not create request");
        return;
      }
      const created = await res.json();

      // Optional: seed the new request's lines straight from a sku/qty
      // file, so raising a request can be a single action instead of
      // create-then-separately-upload. If this fails, the request still
      // exists (just empty) -- surface the error and land on its page,
      // where the same bulk-upload control is available to retry.
      const file = fileInputRef.current?.files?.[0];
      if (file) {
        const formData = new FormData();
        formData.append("file", file);
        const uploadRes = await fetch(`/api/replenishment/${created.id}/lines/bulk`, {
          method: "POST",
          body: formData,
        });
        if (!uploadRes.ok) {
          const body = await uploadRes.json().catch(() => ({}));
          setError(
            `Request ${created.name} was created, but the file upload failed: ${body.error ?? "unknown error"}. You can retry the upload on its page.`
          );
        }
      }

      router.push(`/replenishment/${created.id}`);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-500">Store</label>
            <select
              defaultValue={searchParams.get("store") ?? ""}
              onChange={(e) => updateFilter("store", e.target.value)}
              className="mt-1 rounded border border-zinc-300 px-2 py-1 text-sm text-zinc-900"
            >
              <option value="">All my stores</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-500">State</label>
            <select
              defaultValue={searchParams.get("state") ?? ""}
              onChange={(e) => updateFilter("state", e.target.value)}
              className="mt-1 rounded border border-zinc-300 px-2 py-1 text-sm text-zinc-900"
            >
              <option value="">All states</option>
              {STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        {stores.length > 0 && (
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-xs font-medium text-zinc-500">New request for</label>
              <select
                value={newStoreId}
                onChange={(e) => setNewStoreId(e.target.value)}
                className="mt-1 rounded border border-zinc-300 px-2 py-1 text-sm text-zinc-900"
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-500">
                Lines from file (optional — sku, qty)
              </label>
              <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" className="mt-1 text-sm text-zinc-900" />
            </div>
            <button
              onClick={createRequest}
              disabled={creating}
              className="rounded bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              {creating ? "Creating..." : "New Request"}
            </button>
          </div>
        )}
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </div>
  );
}
