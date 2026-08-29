"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Product = { id: string; sku: string; name: string };
type Line = {
  id: string;
  requestedQty: number;
  confirmedQty: number;
  product: { id: string; sku: string; name: string };
};
type ReceivingTo = { id: string; name: string };
type RequestData = {
  id: string;
  name: string;
  state: "draft" | "submitted" | "confirmed" | "rejected";
  requestDate: string;
  store: { id: string; name: string };
  lines: Line[];
  receivingTOs: ReceivingTo[];
};

const STATE_COLORS: Record<string, string> = {
  draft: "bg-zinc-100 text-zinc-700",
  submitted: "bg-blue-100 text-blue-700",
  confirmed: "bg-green-100 text-green-700",
  rejected: "bg-red-100 text-red-700",
};

export default function RequestDetail({
  request,
  products,
}: {
  request: RequestData;
  products: Product[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isDraft = request.state === "draft";
  const isSubmitted = request.state === "submitted";

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/replenishment/${request.id}/submit`, { method: "POST" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? "Could not submit request");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function deleteDraft() {
    if (!confirm(`Delete ${request.name}? This can't be undone.`)) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/replenishment/${request.id}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? "Could not delete request");
        return;
      }
      router.push("/replenishment");
    } finally {
      setBusy(false);
    }
  }

  const confirmFileRef = useRef<HTMLInputElement>(null);
  async function confirmWithExcel() {
    setError(null);
    const file = confirmFileRef.current?.files?.[0];
    if (!file) {
      setError("Choose the WMS confirmation file first");
      return;
    }
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/replenishment/${request.id}/confirm`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? "Could not confirm request");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function removeLine(lineId: string) {
    setBusy(true);
    try {
      await fetch(`/api/replenishment/${request.id}/lines/${lineId}`, { method: "DELETE" });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-zinc-200 bg-white p-4">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">{request.name}</h1>
          <p className="text-sm text-zinc-600">{request.store.name}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`rounded px-2 py-1 text-xs font-medium ${STATE_COLORS[request.state]}`}>
            {request.state}
          </span>
          {isDraft && (
            <>
              <button
                onClick={deleteDraft}
                disabled={busy}
                className="rounded border border-red-200 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                Delete
              </button>
              <button
                onClick={submit}
                disabled={busy || request.lines.length === 0}
                className="rounded bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                Submit
              </button>
            </>
          )}
        </div>
      </div>

      {isSubmitted && (
        <div className="mt-6 rounded-lg border border-blue-200 bg-blue-50 p-4">
          <p className="text-sm text-blue-900">
            Awaiting OFS confirmation email. Once received, upload the WMS confirmation file (`.xlsx` or `.csv`,
            columns: Item No, Barcode, QTY, Box, Transfer Order No, Expiry Date) to confirm this request and
            generate the receiving shipment(s).
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <input ref={confirmFileRef} type="file" accept=".xlsx,.xls,.csv" className="text-sm text-zinc-900" />
            <button
              onClick={confirmWithExcel}
              disabled={busy}
              className="rounded bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              Confirm
            </button>
          </div>
        </div>
      )}

      {request.state === "confirmed" && request.receivingTOs.length > 0 && (
        <div className="mt-6 rounded-lg border border-green-200 bg-green-50 p-4">
          <p className="text-sm text-green-900">
            Confirmed. Receiving shipment{" "}
            {request.receivingTOs.map((to, i) => (
              <span key={to.id}>
                {i > 0 && ", "}
                <Link href={`/receiving/${to.id}`} className="font-medium underline">
                  {to.name}
                </Link>
              </span>
            ))}{" "}
            was generated automatically.
          </p>
        </div>
      )}

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      <div className="mt-6 overflow-hidden rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-sm text-zinc-900">
          <thead className="bg-zinc-50 text-left text-xs uppercase text-zinc-500">
            <tr>
              <th className="px-4 py-2">Product</th>
              <th className="px-4 py-2 text-right">Requested Qty</th>
              <th className="px-4 py-2 text-right">Confirmed Qty</th>
              {isDraft && <th className="px-4 py-2" />}
            </tr>
          </thead>
          <tbody>
            {request.lines.map((line) => {
              const gap = line.requestedQty - line.confirmedQty;
              return (
                <tr key={line.id} className="border-t border-zinc-100">
                  <td className="px-4 py-2">
                    {line.product.name} <span className="text-zinc-400">({line.product.sku})</span>
                  </td>
                  <td className="px-4 py-2 text-right">{line.requestedQty}</td>
                  <td className="px-4 py-2 text-right">
                    <span className={gap > 0 ? "font-medium text-amber-600" : ""}>{line.confirmedQty}</span>
                    {gap > 0 && <span className="ml-2 text-xs text-amber-600">(short by {gap})</span>}
                  </td>
                  {isDraft && (
                    <td className="px-4 py-2 text-right">
                      <button
                        onClick={() => removeLine(line.id)}
                        disabled={busy}
                        className="text-xs text-red-600 hover:underline disabled:opacity-50"
                      >
                        Remove
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
            {request.lines.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-zinc-500">
                  No lines yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {isDraft && <AddLines requestId={request.id} products={products} onChanged={() => router.refresh()} />}
    </div>
  );
}

function AddLines({
  requestId,
  products,
  onChanged,
}: {
  requestId: string;
  products: Product[];
  onChanged: () => void;
}) {
  const [mode, setMode] = useState<"manual" | "file">("manual");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [requestedQty, setRequestedQty] = useState(1);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function addLine() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/replenishment/${requestId}/lines`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, requestedQty: Number(requestedQty) }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? "Could not add line");
        return;
      }
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function uploadFile() {
    setError(null);
    const file = fileInputRef.current?.files?.[0];
    if (!file) {
      setError("Choose a file first");
      return;
    }
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/replenishment/${requestId}/lines/bulk`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? "Could not upload lines");
        return;
      }
      if (fileInputRef.current) fileInputRef.current.value = "";
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 rounded-lg border border-zinc-200 bg-white p-4">
      <div className="flex items-center justify-between">
        <div className="flex gap-1">
          <button
            onClick={() => setMode("manual")}
            className={`rounded px-3 py-1.5 text-sm font-medium ${
              mode === "manual" ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"
            }`}
          >
            Add one SKU
          </button>
          <button
            onClick={() => setMode("file")}
            className={`rounded px-3 py-1.5 text-sm font-medium ${
              mode === "file" ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"
            }`}
          >
            Upload a file
          </button>
        </div>
        <Link href="/products" className="text-xs text-zinc-500 hover:underline">
          Don&apos;t see your SKU? Manage the SKU list &rarr;
        </Link>
      </div>

      {mode === "manual" && (
        <div className="mt-4 flex flex-wrap items-end gap-3">
          {products.length === 0 ? (
            <p className="text-sm text-zinc-500">
              No SKUs in the catalog yet. <Link href="/products" className="underline">Upload one</Link> first.
            </p>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-zinc-500">Product</label>
                <select
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="mt-1 rounded border border-zinc-300 px-2 py-1 text-sm text-zinc-900"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-500">Requested Qty</label>
                <input
                  type="number"
                  min={1}
                  value={requestedQty}
                  onChange={(e) => setRequestedQty(Number(e.target.value))}
                  className="mt-1 w-24 rounded border border-zinc-300 px-2 py-1 text-sm text-zinc-900"
                />
              </div>
              <button
                onClick={addLine}
                disabled={busy || !productId}
                className="rounded bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                Add Line
              </button>
            </>
          )}
        </div>
      )}

      {mode === "file" && (
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-medium text-zinc-500">File (columns: sku, qty)</label>
            <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" className="mt-1 text-sm text-zinc-900" />
          </div>
          <button
            onClick={uploadFile}
            disabled={busy}
            className="rounded bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            Upload
          </button>
          <span className="text-xs text-zinc-500">
            A SKU that already has a line adds to its requested qty instead of duplicating it.
          </span>
        </div>
      )}

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </div>
  );
}
