import fs from "node:fs";
import path from "node:path";

// Vitest doesn't load .env by default (unlike `next dev`) -- parse it
// manually so tests hit the same local DATABASE_URL/AUTH_SECRET.
const envPath = path.resolve(__dirname, ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf-8").split("\n")) {
    const match = line.match(/^([A-Z_]+)=(.*)$/);
    if (match) {
      const [, key, rawValue] = match;
      if (!process.env[key]) {
        process.env[key] = rawValue.replace(/^"|"$/g, "");
      }
    }
  }
}
