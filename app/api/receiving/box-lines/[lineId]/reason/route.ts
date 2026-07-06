import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiUser } from "@/lib/api-helpers";
import { setLineDiscrepancyReason } from "@/lib/receiving";

const bodySchema = z.object({
  reason: z.enum(["damaged", "expired", "miscount", "missing", "mis_shipped"]).nullable(),
});

export const POST = withApiUser<{ params: Promise<{ lineId: string }> }>(async (userId, req, ctx) => {
  const { lineId } = await ctx.params;
  const { reason } = bodySchema.parse(await req.json());
  const line = await setLineDiscrepancyReason(userId, lineId, reason);
  return NextResponse.json(line);
});
