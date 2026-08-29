import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getAllowedStoreIds } from "@/lib/store-access";
import { listReplenishmentRequests } from "@/lib/replenishment";
import { prisma } from "@/lib/prisma";
import ReplenishmentControls from "@/components/replenishment/ReplenishmentControls";
import DeleteRequestButton from "@/components/replenishment/DeleteRequestButton";
import type { ReplenishmentState } from "@prisma/client";

export default async function ReplenishmentListPage({
  searchParams,
}: {
  searchParams: Promise<{ store?: string; state?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { store, state } = await searchParams;
  const allowedStoreIds = await getAllowedStoreIds(user.id);
  const [stores, requests] = await Promise.all([
    prisma.store.findMany({ where: { id: { in: allowedStoreIds } }, orderBy: { name: "asc" } }),
    listReplenishmentRequests(user.id, {
      storeId: store || undefined,
      state: (state as ReplenishmentState | undefined) || undefined,
    }),
  ]);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <h1 className="text-2xl font-semibold text-zinc-900">Replenishment Requests</h1>
      <p className="mt-1 text-sm text-zinc-600">Store replenishment requests (PO), scoped to your assigned stores.</p>

      <div className="mt-6">
        <ReplenishmentControls stores={stores} />
      </div>

      <div className="mt-6 overflow-hidden rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-sm text-zinc-900">
          <thead className="bg-zinc-50 text-left text-xs uppercase text-zinc-500">
            <tr>
              <th className="px-4 py-2">Name</th>
              <th className="px-4 py-2">Store</th>
              <th className="px-4 py-2">Request Date</th>
              <th className="px-4 py-2">State</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            {requests.map((r) => (
              <tr key={r.id} className="border-t border-zinc-100 hover:bg-zinc-50">
                <td className="px-4 py-2">
                  <Link href={`/replenishment/${r.id}`} className="font-medium text-zinc-900 hover:underline">
                    {r.name}
                  </Link>
                </td>
                <td className="px-4 py-2">{r.store.name}</td>
                <td className="px-4 py-2">{new Date(r.requestDate).toLocaleString()}</td>
                <td className="px-4 py-2">
                  <StateBadge state={r.state} />
                </td>
                <td className="px-4 py-2 text-right">
                  {r.state === "draft" && <DeleteRequestButton requestId={r.id} requestName={r.name} />}
                </td>
              </tr>
            ))}
            {requests.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-zinc-500">
                  No replenishment requests match this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}

function StateBadge({ state }: { state: string }) {
  const colors: Record<string, string> = {
    draft: "bg-zinc-100 text-zinc-700",
    submitted: "bg-blue-100 text-blue-700",
    confirmed: "bg-green-100 text-green-700",
    rejected: "bg-red-100 text-red-700",
  };
  return (
    <span className={`rounded px-2 py-0.5 text-xs font-medium ${colors[state] ?? "bg-zinc-100"}`}>{state}</span>
  );
}
