import { NextResponse } from "next/server";
import { withApiUser } from "@/lib/api-helpers";
import { getScanLogRows } from "@/lib/receiving-reports";
import { buildXlsxBuffer } from "@/lib/excel";

export const GET = withApiUser<{ params: Promise<{ id: string }> }>(async (userId, req, ctx) => {
  const { id } = await ctx.params;
  const rows = await getScanLogRows(userId, id);

  if (new URL(req.url).searchParams.get("format") === "xlsx") {
    const buffer = buildXlsxBuffer(rows, "Scan Log");
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="scan-log-${id}.xlsx"`,
      },
    });
  }

  return NextResponse.json(rows);
});
