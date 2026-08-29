import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import LogoutButton from "@/components/LogoutButton";

export default async function NavBar() {
  const user = await getCurrentUser();
  if (!user) return null;

  return (
    <header className="bg-zinc-900 text-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-3">
        <div className="flex items-center gap-6">
          <Link href="/" className="font-semibold">
            Boutiqaat Offline Sales
          </Link>
          <Link href="/replenishment" className="text-sm text-zinc-300 hover:text-white">
            Replenishment
          </Link>
          <Link href="/receiving" className="text-sm text-zinc-300 hover:text-white">
            Receiving
          </Link>
          <Link href="/products" className="text-sm text-zinc-300 hover:text-white">
            Products
          </Link>
          {user.isSuperuser && (
            <Link href="/admin/store-access" className="text-sm text-zinc-300 hover:text-white">
              Store Access
            </Link>
          )}
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm text-zinc-400">{user.name}</span>
          <LogoutButton />
        </div>
      </div>
    </header>
  );
}
