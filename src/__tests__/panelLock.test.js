import { describe, it, expect } from "vitest";
import { tryLock } from "../panelLock.js";

// A Web Locks double: ifAvailable grants or passes null; a lock is held until the callback's promise settles.
const fakeLocks = () => {
  const held = new Set();
  return {
    held,
    request(name, opts, cb) {
      if (held.has(name)) return Promise.resolve(cb(null));
      held.add(name);
      return Promise.resolve(cb({ name })).finally(() => held.delete(name));
    },
  };
};

describe("lock shared by the Colvio tabs", () => {
  it("one holder per name: a second tab gets null until the first releases", async () => {
    const locks = fakeLocks();
    const a = await tryLock("colvio_script_live:https://dev", locks);
    expect(typeof a).toBe("function");
    expect(await tryLock("colvio_script_live:https://dev", locks)).toBe(null);
    const other = await tryLock("colvio_script_live:https://prod", locks); // another environment: free
    expect(typeof other).toBe("function");
    a();
    await new Promise(r => setTimeout(r, 0));
    const b = await tryLock("colvio_script_live:https://dev", locks);
    expect(typeof b).toBe("function");
    b(); other();
  });
  it("no Web Locks (demo page): no guard", async () => {
    const r = await tryLock("x", undefined);
    expect(typeof r).toBe("function");
    expect(await tryLock("x", {})).toBeTypeOf("function");
  });
  it("a failing request reads as not available", async () => {
    expect(await tryLock("x", { request: () => Promise.reject(new Error("boom")) })).toBe(null);
    expect(await tryLock("x", { request: () => { throw new Error("boom"); } })).toBe(null);
  });
});
