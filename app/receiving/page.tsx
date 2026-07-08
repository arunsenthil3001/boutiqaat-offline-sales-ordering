import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getAllowedStoreIds } from "@/lib/store-access";
import { listReceivingTOs } from "@/lib/receiving";
import { prisma } from "@/lib/prisma";
import ReceivingControls from "@/components/receiving/ReceivingControls";
import type { ReceivingToState } from "@prisma/client";

export default async function ReceivingListPage({
  searchParams,
}: {
  searchParams: Promise<{ store?: string; state?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { store, state } = await searchParams;
  const allowedStoreIds = await getAllowedStoreIds(user.id);
  const states = state ? (state.split(",") as ReceivingToState[]) : undefined;
  const [stores, tos] = await Promise.all([
    prisma.store.findMany({ where: { id: { in: allowedStoreIds } }, orderBy: { name: "asc" } }),
    listReceivingTOs(user.id, { storeId: store || undefined, states }),
  ]);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <h1 className="text-2xl font-semibold text-zinc-900">Receiving</h1>
      <p className="mt-1 text-sm text-zinc-600">Shipments (TOs) awaiting receiving, scoped to your assigned stores.</p>

      <div className="mt-6">
        <ReceivingControls stores={stores} />
      </div>

      <div className="mt-6 overflow-hidden rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-sm text-zinc-900">
          <thead className="bg-zinc-50 text-left text-xs uppercase text-zinc-500">
            <tr>
              <th className="px-4 py-2">Name</th>
              <th className="px-4 py-2">Store</th>
              <th className="px-4 py-2">Boxes</th>
              <th className="px-4 py-2">State</th>
            </tr>
          </thead>
          <tbody>
            {tos.map((to) => (
              <tr key={to.id} className="border-t border-zinc-100 hover:bg-zinc-50">
                <td className="px-4 py-2">
                  <Link href={`/receiving/${to.id}`} className="font-medium text-zinc-900 hover:underline">
                    {to.name}
                  </Link>
                </td>
                <td className="px-4 py-2">{to.store.name}</td>
                <td className="px-4 py-2">{to.boxes.length}</td>
                <td className="px-4 py-2">
                  <StateBadge state={to.state} />
                </td>
              </tr>
            ))}
            {tos.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-zinc-500">
                  No shipments waiting for receiving.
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
    shipped: "bg-zinc-100 text-zinc-700",
    partially_received: "bg-blue-100 text-blue-700",
    completed: "bg-green-100 text-green-700",
    completed_with_discrepancy: "bg-amber-100 text-amber-700",
  };
  return (
    <span className={`rounded px-2 py-0.5 text-xs font-medium ${colors[state] ?? "bg-zinc-100"}`}>
      {state.replace(/_/g, " ")}
    </span>
  );
}
