"use client";

import { useRouter, useSearchParams } from "next/navigation";

type Store = { id: string; name: string; code: string };

export default function ReceivingControls({ stores }: { stores: Store[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  function updateFilter(key: "store" | "state", value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    router.push(`/receiving?${params.toString()}`);
  }

  return (
    <div className="flex flex-wrap gap-4 rounded-lg border border-zinc-200 bg-white p-4">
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
        <label className="block text-xs font-medium text-zinc-500">Status</label>
        <select
          defaultValue={searchParams.get("state") ?? ""}
          onChange={(e) => updateFilter("state", e.target.value)}
          className="mt-1 rounded border border-zinc-300 px-2 py-1 text-sm text-zinc-900"
        >
          <option value="">Waiting for receiving (default)</option>
          <option value="shipped,partially_received,completed,completed_with_discrepancy">All</option>
          <option value="completed,completed_with_discrepancy">Completed</option>
        </select>
      </div>
    </div>
  );
}
