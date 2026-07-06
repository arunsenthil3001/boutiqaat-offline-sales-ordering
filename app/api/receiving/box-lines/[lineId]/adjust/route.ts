import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiUser } from "@/lib/api-helpers";
import { adjustBoxLineQty } from "@/lib/receiving";

const bodySchema = z.object({
  newScannedQty: z.number().nonnegative(),
  reason: z.enum(["damaged", "expired", "miscount", "missing", "mis_shipped"]),
});

export const POST = withApiUser<{ params: Promise<{ lineId: string }> }>(async (userId, req, ctx) => {
  const { lineId } = await ctx.params;
  const { newScannedQty, reason } = bodySchema.parse(await req.json());
  const line = await adjustBoxLineQty(userId, lineId, newScannedQty, reason);
  return NextResponse.json(line);
});
