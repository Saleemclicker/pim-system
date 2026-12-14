/** Largest CSV the import accepts. The framework's request body limit must stay above it (see next.config.ts). */
export const MAX_CSV_BYTES = 5 * 1024 * 1024;
/** Next.js server-action body limit: the CSV plus multipart overhead. */
export const SERVER_ACTION_BODY_LIMIT = "6mb";
