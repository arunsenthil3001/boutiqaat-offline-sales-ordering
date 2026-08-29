import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { neonConfig } from "@neondatabase/serverless";
import ws from "ws";

// Standard Next.js singleton pattern: avoids exhausting DB connections from
// hot-reloaded module instances in dev.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// A plain TCP PrismaClient pays real latency on every serverless
// invocation: cold Vercel function -> fresh TCP+TLS+Postgres-auth
// handshake against Neon's pooler -> (if Neon's compute had scaled to
// zero) a compute cold-start on top. That's the dominant cost behind
// "every click takes 5-10 seconds" on this stack, not application code --
// it was showing up as ~2-3s even on repeat requests against a warm
// compute, purely from connection setup.
//
// Neon's serverless driver talks to Neon over its HTTP/WebSocket proxy
// instead of raw TCP, which avoids that per-invocation connection-setup
// cost. It only works against actual Neon infrastructure, so it's used
// conditionally: Neon in any real deployment, plain TCP for local dev
// against a non-Neon Postgres (e.g. `prisma dev`'s local proxy).
function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL ?? "";
  const isNeon = connectionString.includes(".neon.tech");

  if (isNeon) {
    neonConfig.webSocketConstructor = ws;
    const adapter = new PrismaNeon({ connectionString });
    return new PrismaClient({ adapter });
  }

  return new PrismaClient();
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
