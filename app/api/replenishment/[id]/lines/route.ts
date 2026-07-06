import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiUser } from "@/lib/api-helpers";
import { addRequestLine } from "@/lib/replenishment";

const bodySchema = z.object({
  productId: z.string().min(1),
  requestedQty: z.number().positive(),
  priorityWeight: z.enum(["offline_only", "combined"]).optional(),
});

export const POST = withApiUser<{ params: Promise<{ id: string }> }>(async (userId, req, ctx) => {
  const { id } = await ctx.params;
  const input = bodySchema.parse(await req.json());
  const line = await addRequestLine(userId, id, input);
  return NextResponse.json(line, { status: 201 });
});
