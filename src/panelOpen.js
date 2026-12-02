// The toolbar icon's tab work: find the Colvio panels already open, then focus this environment's
// panel or open a new one. Takes the extension API as a parameter (`api` = chrome) so it runs the
// same in the service worker, in an extension page (tools/browser-panel-reuse.mjs) and against a
// fake in the unit tests. Copied next to background.js at build, like panelRouting.js.
//
// WHY NOT chrome.tabs.query({ url: <panel.html*> }) ALONE. Colvio has no "tabs" permission (it
// would add a "read your browsing history" warning). Without it, Chromium 141 hides the URL of
// every tab from the extension — its own panel.html tabs included — and a query by URL finds
// nothing: every click opened one more panel (reproduced on Chrome for Testing 141.0.7390.122;
// Chromium 158 shows the extension its own pages and the query works). chrome.runtime.getContexts
// (Chrome 116+) lists the extension's OWN documents with their URL, tab and window, permission or
// not: that is the source. The URL query stays as the fallback for 110-115 and as a second source
// (a browser that does show the URLs).
import { pickPanel } from "./panelRouting.js";

// The panel tabs open, as { id, url, windowId, lastAccessed } — the shape pickPanel reads.
export async function listPanels(api) {
  const base = api.runtime.getURL("panel.html");
  const byId = new Map();
  if (typeof api.runtime.getContexts === "function") {
    try {
      const contexts = await api.runtime.getContexts({ contextTypes: ["TAB"] });
      for (const c of contexts || []) {
        if (!c || c.tabId == null || c.tabId < 0 || !String(c.documentUrl || "").startsWith(base)) continue;
        if (c.frameId != null && c.frameId !== 0) continue; // a panel is a whole tab, not a frame
        byId.set(c.tabId, { id: c.tabId, url: c.documentUrl, windowId: c.windowId });
      }
    } catch { /* API refused — the query below still runs */ }
  }
  try {
    const tabs = await api.tabs.query({ url: base + "*" });
    for (const t of tabs || []) {
      if (!t || t.id == null || !String(t.url || "").startsWith(base)) continue; // URL hidden: nothing to match on
      byId.set(t.id, { ...(byId.get(t.id) || {}), id: t.id, url: t.url, windowId: t.windowId, lastAccessed: t.lastAccessed });
    }
  } catch { /* no tab readable this way */ }
  // lastAccessed (to pick among two panels of one org) is not a hidden field: read it per tab
  for (const p of byId.values()) {
    if (p.lastAccessed != null) continue;
    try { const t = await api.tabs.get(p.id); if (t) { p.lastAccessed = t.lastAccessed; if (t.windowId != null) p.windowId = t.windowId; } }
    catch { /* closed meanwhile — pickPanel may still pick it; the focus then falls back to a new one */ }
  }
  return [...byId.values()];
}

// Brings this org's panel next to the clicked D365 tab, or opens one. Returns
// { action: "focused" | "created", tabId }. keepAwake(tabId) pins the panel against the memory saver.
export async function openOrgPanel(api, tab, orgUrl, { keepAwake = () => {} } = {}) {
  const panelUrl = api.runtime.getURL(`panel.html?orgUrl=${encodeURIComponent(orgUrl)}&tabId=${tab.id}`);
  // Always PLACED RIGHT NEXT to the D365 tab (index + 1) instead of the far end of the tab strip;
  // openerTabId makes closing the panel return focus to the D365 tab, and keeps it in the same tab
  // group if the org tab is in one.
  const create = async () => {
    const created = await api.tabs.create({ url: panelUrl, index: tab.index + 1, openerTabId: tab.id });
    if (created?.id != null) keepAwake(created.id);
    return { action: "created", tabId: created?.id ?? null };
  };
  const mine = pickPanel(await listPanels(api), orgUrl, tab.windowId);
  if (!mine) return create();
  try { await api.tabs.move(mine.id, { windowId: tab.windowId, index: tab.index + 1 }); } catch { /* dragged mid-move or pinned — keep it where it is */ }
  try { await api.tabs.update(mine.id, { active: true }); }
  catch { return create(); } // the panel closed between the listing and the focus — a fresh one, not nothing
  keepAwake(mine.id);
  return { action: "focused", tabId: mine.id };
}
