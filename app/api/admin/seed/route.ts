import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { seedDemoData } from "@/lib/seed-data";

/**
 * One-time deployment bootstrap: seeds demo users/stores/products against
 * whatever DATABASE_URL this deployment is already running with, so it
 * works even when the connection string itself is a write-only Sensitive
 * env var that can't be copied out of the Vercel dashboard.
 *
 * Protected by AUTH_SECRET (already required in this deployment) via the
 * `x-seed-secret` header -- not by a login session, since the whole point
 * is to run this before any user exists yet.
 */
export async function POST(req: Request) {
  const provided = req.headers.get("x-seed-secret");
  const expected = process.env.AUTH_SECRET;
  if (!expected || provided !== expected) {
    return NextResponse.json({ error: "Not authorized" }, { status: 401 });
  }

  await seedDemoData(prisma);
  return NextResponse.json({ ok: true });
}
