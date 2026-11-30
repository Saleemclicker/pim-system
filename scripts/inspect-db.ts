// Dev helper: print a quick summary of a PIM database.
// Usage: npx tsx scripts/inspect-db.ts [file:./e2e.db]
import { createPrisma } from "../packages/db/src/client";

const prisma = createPrisma(process.argv[2] ?? process.env.DATABASE_URL);
const [attributes, logs] = await Promise.all([
  prisma.attribute.findMany({ select: { name: true, slug: true, syncStatus: true, syncError: true } }),
  prisma.syncLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 8,
    select: { entityType: true, method: true, path: true, httpStatus: true, error: true },
  }),
]);
console.log("attributes:", attributes);
console.log("latest calls:", logs);
await prisma.$disconnect();
