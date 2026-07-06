import { NextResponse } from "next/server";
import { statusForError } from "@/lib/errors";
import { requireCurrentUser } from "@/lib/auth";

/** Wraps an API route handler: resolves the current user (401 if absent)
 * and maps thrown errors to the right HTTP status uniformly. */
export function withApiUser<T>(
  handler: (userId: string, req: Request, ctx: T) => Promise<NextResponse>
) {
  return async (req: Request, ctx: T) => {
    try {
      const user = await requireCurrentUser();
      return await handler(user.id, req, ctx);
    } catch (err) {
      const status = statusForError(err);
      const message = err instanceof Error ? err.message : "Unexpected error";
      return NextResponse.json({ error: message }, { status });
    }
  };
}
