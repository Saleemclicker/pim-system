import { describe, expect, it } from "vitest";
import { MAX_CSV_BYTES, SERVER_ACTION_BODY_LIMIT } from "./limits";

describe("upload limits", () => {
  it("lets a maximum-size CSV through the server-action body limit", () => {
    const mb = Number(/^(\d+)mb$/.exec(SERVER_ACTION_BODY_LIMIT)?.[1]);
    expect(mb * 1024 * 1024).toBeGreaterThan(MAX_CSV_BYTES);
  });
});
