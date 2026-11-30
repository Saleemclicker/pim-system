import { existsSync } from "node:fs";
import { resolve } from "node:path";

// Loads the repo-root .env into process.env for integration tests / scripts.
const envPath = resolve(import.meta.dirname, "..", ".env");
if (existsSync(envPath)) process.loadEnvFile(envPath);
