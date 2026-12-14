import { execSync } from "node:child_process";
import { resolve } from "node:path";

/** Applies the schema (non-destructively) to the isolated integration-test database; tests use unique per-run prefixes, so no reset is needed. */
export default function setup() {
  execSync("npx prisma db push --skip-generate", {
    cwd: resolve(import.meta.dirname, "..", "packages", "db"),
    env: { ...process.env, DATABASE_URL: "file:./test.db" },
    stdio: "pipe",
  });
}
