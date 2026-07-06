import { NextResponse } from "next/server";
import { withApiUser } from "@/lib/api-helpers";
import { getBoxLineCorrections } from "@/lib/receiving";

// Read-only. There is deliberately no PATCH/DELETE route for corrections --
// see boutiqaat.receiving.correction: create-only, append-only audit trail.
export const GET = withApiUser<{ params: Promise<{ lineId: string }> }>(async (userId, _req, ctx) => {
  const { lineId } = await ctx.params;
  const corrections = await getBoxLineCorrections(userId, lineId);
  return NextResponse.json(corrections);
});
