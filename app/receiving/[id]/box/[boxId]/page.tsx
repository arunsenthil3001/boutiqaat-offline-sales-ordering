import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getReceivingTO } from "@/lib/receiving";
import BoxScanner from "@/components/receiving/BoxScanner";

export default async function BoxPage({
  params,
}: {
  params: Promise<{ id: string; boxId: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { id, boxId } = await params;
  const to = await getReceivingTO(user.id, id).catch(() => null);
  if (!to) notFound();

  const box = to.boxes.find((b) => b.id === boxId);
  if (!box) notFound();

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <p className="mb-4 text-sm text-zinc-500">
        {to.name} &middot; {to.store.name}
      </p>
      <BoxScanner box={box} />
    </main>
  );
}
