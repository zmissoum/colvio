import { describe, it, expect } from "vitest";
import { listPanels, openOrgPanel } from "../panelOpen.js";

const EXT = "chrome-extension://abc/";
const DEV = "https://contoso-dev.crm4.dynamics.com", PROD = "https://contoso.crm4.dynamics.com";

// A browser as Chromium 141 shows it to an extension WITHOUT the "tabs" permission: no tab URL,
// a query by URL finds nothing — only runtime.getContexts lists the extension's own pages.
// hideUrls: false = a browser that shows the extension its own tabs (Chromium 158).
function fakeBrowser({ hideUrls = true, getContexts = true } = {}) {
  let nextId = 10;
  const tabs = new Map(); // id → { id, url, windowId, index, active, lastAccessed }
  const visible = (t) => {
    const out = { id: t.id, windowId: t.windowId, index: t.index, active: t.active, lastAccessed: t.lastAccessed };
    if (!hideUrls) out.url = t.url;
    return out;
  };
  const api = {
    runtime: {
      getURL: (p) => EXT + p,
      ...(getContexts ? {
        getContexts: async ({ contextTypes }) => contextTypes.includes("TAB")
          ? [...tabs.values()].filter(t => t.url.startsWith(EXT)).map(t => ({ contextType: "TAB", tabId: t.id, windowId: t.windowId, frameId: 0, documentUrl: t.url }))
          : [],
      } : {}),
    },
    tabs: {
      query: async ({ url } = {}) => {
        if (hideUrls) return url ? [] : [...tabs.values()].map(visible);
        const prefix = url ? url.replace(/\*$/, "") : "";
        return [...tabs.values()].filter(t => t.url.startsWith(prefix)).map(visible);
      },
      get: async (id) => { const t = tabs.get(id); if (!t) throw new Error(`No tab with id: ${id}.`); return visible(t); },
      create: async ({ url, index }) => { const t = { id: nextId++, url, windowId: 1, index, active: true, lastAccessed: Date.now() }; tabs.set(t.id, t); return visible(t); },
      move: async (id, { windowId, index }) => { const t = tabs.get(id); if (!t) throw new Error("gone"); Object.assign(t, { windowId, index }); return visible(t); },
      update: async (id, props) => { const t = tabs.get(id); if (!t) throw new Error("gone"); Object.assign(t, props); return visible(t); },
    },
  };
  const openD365 = (org) => { const t = { id: nextId++, url: `${org}/main.aspx`, windowId: 1, index: tabs.size, active: true, lastAccessed: Date.now() }; tabs.set(t.id, t); return t; };
  const panels = () => [...tabs.values()].filter(t => t.url.startsWith(EXT + "panel.html"));
  return { api, tabs, openD365, panels };
}

const click = (b, d365) => openOrgPanel(b.api, { id: d365.id, url: d365.url, windowId: d365.windowId, index: d365.index }, new URL(d365.url).origin);

describe("toolbar icon: the environment's Colvio tab already open is reused", () => {
  it("a second click on the same org focuses the first panel — no new tab (Chromium 141, no tabs permission)", async () => {
    const b = fakeBrowser();
    const dev = b.openD365(DEV);
    const first = await click(b, dev);
    expect(first.action).toBe("created");
    b.tabs.get(first.tabId).active = false;
    const second = await click(b, dev);
    expect(second).toEqual({ action: "focused", tabId: first.tabId });
    expect(b.panels()).toHaveLength(1);
    expect(b.tabs.get(first.tabId).active).toBe(true);
  });
  it("another tab of the same org reuses the panel too; another org gets its own", async () => {
    const b = fakeBrowser();
    const dev1 = b.openD365(DEV), dev2 = b.openD365(DEV), prod = b.openD365(PROD);
    const a = await click(b, dev1);
    expect((await click(b, dev2)).tabId).toBe(a.tabId);
    const p = await click(b, prod);
    expect(p.action).toBe("created");
    expect((await click(b, prod)).tabId).toBe(p.tabId);
    expect((await click(b, dev1)).tabId).toBe(a.tabId);
    expect(b.panels()).toHaveLength(2);
  });
  it("still works where the browser shows the URLs, and without getContexts (Chrome 110-115)", async () => {
    for (const opts of [{ hideUrls: false }, { hideUrls: false, getContexts: false }]) {
      const b = fakeBrowser(opts);
      const dev = b.openD365(DEV);
      const first = await click(b, dev);
      expect((await click(b, dev)).tabId).toBe(first.tabId);
      expect(b.panels()).toHaveLength(1);
    }
  });
  it("a panel closed between the listing and the focus: a new one, not nothing", async () => {
    const b = fakeBrowser();
    const dev = b.openD365(DEV);
    const first = await click(b, dev);
    const realUpdate = b.api.tabs.update;
    b.api.tabs.update = async (id, props) => { if (id === first.tabId) { b.tabs.delete(id); throw new Error("No tab"); } return realUpdate(id, props); };
    const again = await click(b, dev);
    expect(again.action).toBe("created");
    expect(again.tabId).not.toBe(first.tabId);
  });
  it("lists panels with the window and last use pickPanel needs, never the D365 tabs or frames", async () => {
    const b = fakeBrowser();
    const dev = b.openD365(DEV);
    const { tabId } = await click(b, dev);
    b.api.runtime.getContexts = async () => [
      { contextType: "TAB", tabId, windowId: 1, frameId: 0, documentUrl: `${EXT}panel.html?orgUrl=${encodeURIComponent(DEV)}&tabId=${dev.id}` },
      { contextType: "TAB", tabId: dev.id, windowId: 1, frameId: 3, documentUrl: `${EXT}sandbox.html` },
      { contextType: "TAB", tabId: 99, windowId: 1, frameId: 7, documentUrl: `${EXT}panel.html?orgUrl=x` },
    ];
    const list = await listPanels(b.api);
    expect(list).toEqual([{ id: tabId, url: expect.stringContaining("panel.html?orgUrl="), windowId: 1, lastAccessed: expect.any(Number) }]);
  });
});
