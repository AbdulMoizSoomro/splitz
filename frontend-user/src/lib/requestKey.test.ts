import { afterEach, describe, expect, it, vi } from "vitest";
import { newRequestKey } from "./requestKey";

afterEach(() => vi.unstubAllGlobals());

describe("newRequestKey", () => {
  it("returns a different 32-digit hex key each time", () => {
    const keys = Array.from({ length: 100 }, newRequestKey);
    for (const key of keys) expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(new Set(keys).size).toBe(100);
  });

  it("works without randomUUID, which plain-HTTP pages do not have", () => {
    const real = globalThis.crypto;
    vi.stubGlobal("crypto", { getRandomValues: real.getRandomValues.bind(real) });
    expect(newRequestKey()).toMatch(/^[0-9a-f]{32}$/);
  });
});
