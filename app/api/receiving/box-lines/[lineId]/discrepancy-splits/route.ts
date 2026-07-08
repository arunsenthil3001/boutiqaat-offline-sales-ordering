import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiUser } from "@/lib/api-helpers";
import { addDiscrepancySplit } from "@/lib/receiving";

const bodySchema = z.object({
  reason: z.enum(["damaged", "expired", "miscount", "missing", "mis_shipped"]),
  qty: z.number().positive(),
});

export const POST = withApiUser<{ params: Promise<{ lineId: string }> }>(async (userId, req, ctx) => {
  const { lineId } = await ctx.params;
  const { reason, qty } = bodySchema.parse(await req.json());
  const split = await addDiscrepancySplit(userId, lineId, reason, qty);
  return NextResponse.json(split, { status: 201 });
});
