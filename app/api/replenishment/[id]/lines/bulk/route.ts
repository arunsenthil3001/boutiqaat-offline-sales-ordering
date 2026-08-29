import { NextResponse } from "next/server";
import { withApiUser } from "@/lib/api-helpers";
import { addRequestLinesBulk } from "@/lib/replenishment";
import { parseBulkLinesFile } from "@/lib/excel";
import { ValidationError } from "@/lib/errors";

export const POST = withApiUser<{ params: Promise<{ id: string }> }>(async (userId, req, ctx) => {
  const { id } = await ctx.params;

  const formData = await req.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    throw new ValidationError("A CSV/Excel file is required");
  }

  const rows = parseBulkLinesFile(await file.arrayBuffer());
  const lines = await addRequestLinesBulk(userId, id, rows);
  return NextResponse.json(lines, { status: 201 });
});
