import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getReceivingTO } from "@/lib/receiving";
import BoxScanner from "@/components/receiving/BoxScanner";
import Breadcrumbs from "@/components/Breadcrumbs";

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

  const boxIndex = to.boxes.findIndex((b) => b.id === boxId);
  const box = to.boxes[boxIndex];
  if (!box) notFound();

  const prevBox = boxIndex > 0 ? to.boxes[boxIndex - 1] : null;
  const nextBox = boxIndex < to.boxes.length - 1 ? to.boxes[boxIndex + 1] : null;

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <Breadcrumbs
        items={[
          { label: "Receiving", href: "/receiving" },
          { label: to.name, href: `/receiving/${to.id}` },
          { label: box.boxCode },
        ]}
      />
      {to.boxes.length > 1 && (
        <div className="mb-4 flex items-center justify-between text-sm">
          {prevBox ? (
            <Link href={`/receiving/${to.id}/box/${prevBox.id}`} className="text-zinc-600 hover:text-zinc-900 hover:underline">
              &larr; {prevBox.boxCode}
            </Link>
          ) : (
            <span />
          )}
          {nextBox ? (
            <Link href={`/receiving/${to.id}/box/${nextBox.id}`} className="text-zinc-600 hover:text-zinc-900 hover:underline">
              {nextBox.boxCode} &rarr;
            </Link>
          ) : (
            <span />
          )}
        </div>
      )}
      <BoxScanner box={box} />
    </main>
  );
}
