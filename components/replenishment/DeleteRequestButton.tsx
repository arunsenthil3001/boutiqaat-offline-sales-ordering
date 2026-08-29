"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function DeleteRequestButton({ requestId, requestName }: { requestId: string; requestName: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function deleteDraft() {
    if (!confirm(`Delete ${requestName}? This can't be undone.`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/replenishment/${requestId}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        alert(body.error ?? "Could not delete request");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button onClick={deleteDraft} disabled={busy} className="text-xs text-red-600 hover:underline disabled:opacity-50">
      Delete
    </button>
  );
}
