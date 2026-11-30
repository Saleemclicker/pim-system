import { execSync } from "node:child_process";
import { resolve } from "node:path";

/** Applies the Prisma schema (non-destructively) to the isolated e2e database. */
export default function globalSetup() {
  execSync("npx prisma db push --skip-generate", {
    cwd: resolve(__dirname, "..", "..", "..", "packages", "db"),
    env: { ...process.env, DATABASE_URL: "file:./e2e.db" },
    stdio: "pipe",
  });
}
