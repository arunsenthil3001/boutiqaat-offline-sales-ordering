import { PrismaClient } from "@prisma/client";
import { seedDemoData } from "../lib/seed-data";

const prisma = new PrismaClient();

async function main() {
  await seedDemoData(prisma);

  console.log("Seed complete.");
  console.log("Login as:");
  console.log("  admin@boutiqaat.test / admin123 (superuser, access to Salmiya + Hawally)");
  console.log("  salmiya.user@boutiqaat.test / password123 (access to Salmiya only)");
  console.log("  hawally.user@boutiqaat.test / password123 (access to Hawally only)");
  console.log("  noaccess.user@boutiqaat.test / password123 (no store access -- everything should be empty)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
