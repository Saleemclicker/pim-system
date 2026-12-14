import { existsSync } from "node:fs";
import { resolve } from "node:path";

// Integration tests: real WooCommerce credentials from .env, but an isolated SQLite file.
const envPath = resolve(import.meta.dirname, "..", ".env");
if (existsSync(envPath)) process.loadEnvFile(envPath);
process.env.DATABASE_URL = "file:./test.db";
