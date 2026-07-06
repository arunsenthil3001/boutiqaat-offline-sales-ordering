import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getAllowedStoreIds } from "@/lib/store-access";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ user: null }, { status: 200 });

  const allowedStoreIds = await getAllowedStoreIds(user.id);
  return NextResponse.json({
    user: { id: user.id, email: user.email, name: user.name, isSuperuser: user.isSuperuser },
    allowedStoreIds,
  });
}
