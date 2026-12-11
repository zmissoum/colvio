// A lock shared by every Colvio panel of the browser (Web Locks: one extension origin) — PURE
// (locks injected), unit-tested. Several Colvio tabs can be open on one environment: what must
// not run twice at once there (a Script Console live run or rollback writes the environment's one
// rollback journal) takes this lock first. Released by calling what it returns, or by the browser
// when the panel closes.
//
// Resolves to a release function, or null when another panel holds the lock. No Web Locks (demo
// page, test runner): no guard — a release that does nothing.
export async function tryLock(name, locks = globalThis.navigator?.locks) {
  if (!locks || typeof locks.request !== "function") return () => {};
  let release = () => {};
  const held = new Promise((r) => { release = r; });
  const got = await new Promise((resolve) => {
    try {
      Promise.resolve(locks.request(name, { ifAvailable: true }, (lock) => {
        resolve(!!lock);
        return lock ? held : null;
      })).catch(() => resolve(false));
    } catch { resolve(false); }
  });
  return got ? () => release() : null;
}
