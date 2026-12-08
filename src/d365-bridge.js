/**
 * d365-bridge.js — Colvio Bridge API — panel React <-> Dataverse
 *
 * Two modes:
 *   1. Chrome Extension (panel.html opened in a tab)
 *      -> chrome.runtime.sendMessage -> background.js -> content.js -> fetch D365
 *
 *   2. Standalone (npm run dev)
 *      -> Mock data built into the app, no network calls
 */

import { optionSetsFrom } from "./dataDictionary.js";
import { FLDS, ENTS } from "./shared.jsx";
import { demoApiResponse } from "./apiDemo.js";
import { demoFields } from "./schemaDemo.js";
import { normalizeDeps, itemsToResolve } from "./deleteImpact.js";
import { demoComponentDependencies } from "./deleteImpactDemo.js";
import { demoAccessContext } from "./accessDemo.js";
import { demoComponentLayers } from "./solutionLayersDemo.js";
import { demoOptionSetInfo, demoOptionSetChange } from "./optionSetEditDemo.js";
import { demoWebResources, demoWebResourceContents, demoUpdateWebResource } from "./webResourcesDemo.js";
import { demoSearchConfig } from "./searchConfigDemo.js";
import { demoSolutionHistory, demoImportJobLog } from "./solutionHistoryDemo.js";
import { scriptDemoOrg } from "./scriptDemo.js";
import { demoAssociation } from "./associationDemo.js";
// One Script Console demo org per page load: a demo run stays written until rollback or reload.
let scriptDemo = null;
const getScriptDemo = () => scriptDemo || (scriptDemo = scriptDemoOrg());
import { createDemoViews } from "./explorerDemo.js";
// Explorer › Save as view in demo: each view checked against the demo tables' columns
// (schemaDemo.js) the way the server checks a userquery, kept for the page load.
let demoViews = null;
const getDemoViews = () => demoViews || (demoViews = createDemoViews((table) => demoFields(table)?.map(f => f.logical) || null));
// ObjectTypeCode of the demo tables (a view's layoutxml carries it).
const DEMO_OTC = { account: 1, contact: 2, opportunity: 3, lead: 4, incident: 112, systemuser: 8, team: 9, businessunit: 10, list: 4300 };
import { DEMO_USERS, DEMO_REFS, DEMO_INSTANCES, DEMO_FLOW_DEFS, DEMO_XAML_DEFS, DEMO_IDENT } from "./identitiesDemo.js";
import { demoBusinessRuleDefs, demoFormNames, DEMO_RULE_SAP } from "./businessRulesDemo.js";

// ── Demo constants shared by several mocks ──
// Views: the account ones the Apps demo exposes, plus the contact view the Account form's
// Contacts subgrid renders (it used to point at an ACCOUNT view).
const DEMO_VIEWS = [
  { id: "v-active", name: "Active Accounts", entity: "account" },
  { id: "v-my", name: "My Accounts", entity: "account",
    fetchxml: `<fetch version="1.0" output-format="xml-platform" mapping="logical"><entity name="account"><attribute name="name" /><attribute name="telephone1" /><attribute name="address1_city" /><order attribute="name" descending="false" /><filter type="and"><condition attribute="ownerid" operator="eq-userid" /><condition attribute="statecode" operator="eq" value="0" /></filter></entity></fetch>`,
    layoutxml: `<grid name="resultset" object="1" jump="name" select="1"><row name="result" id="accountid"><cell name="name" width="300" /><cell name="telephone1" width="120" /><cell name="address1_city" width="150" /></row></grid>` },
  { id: "v-contacts", name: "Active Contacts", entity: "contact",
    fetchxml: `<fetch version="1.0" output-format="xml-platform" mapping="logical"><entity name="contact"><attribute name="fullname" /><attribute name="emailaddress1" /><attribute name="telephone1" /><order attribute="fullname" descending="false" /><filter type="and"><condition attribute="statecode" operator="eq" value="0" /></filter></entity></fetch>`,
    layoutxml: `<grid name="resultset" object="2" jump="fullname" select="1"><row name="result" id="contactid"><cell name="fullname" width="300" /><cell name="emailaddress1" width="200" /><cell name="telephone1" width="120" /></row></grid>` },
];
// Roles per demo user (getAllUsers ids), matching their title and access mode — every user used to
// hold the same three roles, System Administrator included for the read-only analyst.
const DEMO_ROLE_NAMES = { r1: "System Administrator", r2: "Sales Manager", r3: "Basic User", r4: "Custom CRM Admin", r5: "Custom Sales Rep", r6: "Marketing User" };
const DEMO_USER_ROLES = {
  u1: ["r1", "r4"],       // CRM Admin
  u2: ["r2", "r3"],       // Sales Manager
  u3: ["r5", "r3"],       // Sales Rep
  u4: ["r6", "r3"],       // Consultant (disabled)
  u5: ["r3"],             // Analyst, read-only access
  u6: ["r5", "r3"],       // Account Exec (disabled)
  u7: ["r4"],             // integration service account
  u8: ["r1"],             // System Admin
};

// ── Detection ────────────────────────────────────────────────
const isExtension = typeof chrome !== "undefined" && !!chrome?.runtime?.id && !!chrome?.runtime?.sendMessage;

// Get D365 tabId from panel URL params
function getD365TabId() {
  try {
    const params = new URLSearchParams(window.location.search);
    return parseInt(params.get("tabId"), 10) || null;
  } catch { return null; }
}

function getOrgUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get("orgUrl") || null;
  } catch { return null; }
}

// ── Metadata Cache (chrome.storage.local) ───────────────────
// TTL: entities=2h, fields/lookups=1h, entitySet=24h
const CACHE_TTL = { entities: 7200000, fields: 3600000, lookups: 3600000, entitySet: 86400000 };
const memCache = {}; // In-memory fast cache (per session)

async function cacheGet(key) {
  // 1. In-memory (instant)
  if (memCache[key] && Date.now() < memCache[key].exp) return memCache[key].data;
  // 2. chrome.storage.local (persistent)
  if (isExtension && chrome.storage?.local) {
    try {
      const result = await new Promise(r => chrome.storage.local.get([key], r));
      if (result[key] && Date.now() < result[key].exp) {
        memCache[key] = result[key]; // Promote to memory
        return result[key].data;
      }
    } catch {}
  }
  return null;
}

async function cacheSet(key, data, ttl) {
  const entry = { data, exp: Date.now() + ttl };
  memCache[key] = entry;
  if (!(isExtension && chrome.storage?.local)) return;
  // Callback + lastError read: the callback-less MV3 set() returns a PROMISE, so the old
  // try/catch never caught a quota rejection — big orgs filled the 10 MB storage.local quota
  // and every cache write after that spammed "Uncaught (in promise) kQuotaBytes" in the
  // extension's error log forever (user report).
  const trySet = () => new Promise((res) => {
    try { chrome.storage.local.set({ [key]: entry }, () => res(!chrome.runtime.lastError)); }
    catch { res(false); }
  });
  if (await trySet()) return;
  // Quota full → EVICT and retry: the metadata cache is rebuildable by design. Other orgs'
  // entries go first (stale by definition when working here), then the current org's; if even
  // that fails, give up silently — memCache still serves this session.
  try {
    const all = await new Promise(r => chrome.storage.local.get(null, r));
    const mine = `d365_cache_${getOrgUrl() || "default"}_`;
    const others = Object.keys(all).filter(k => k.startsWith("d365_cache_") && !k.startsWith(mine));
    if (others.length) await new Promise(r => chrome.storage.local.remove(others, () => { void chrome.runtime.lastError; r(); }));
    if (await trySet()) return;
    const rest = Object.keys(all).filter(k => k.startsWith(mine) && k !== key);
    if (rest.length) await new Promise(r => chrome.storage.local.remove(rest, () => { void chrome.runtime.lastError; r(); }));
    await trySet();
  } catch { /* cache stays best-effort — never let a cache write break a feature */ }
}

async function cacheClear() {
  Object.keys(memCache).forEach(k => delete memCache[k]);
  if (isExtension && chrome.storage?.local) {
    try {
      const all = await new Promise(r => chrome.storage.local.get(null, r));
      // this environment's cache only (another panel may be open on another one) — plus entries
      // from before the cache was keyed by org
      const mine = `d365_cache_${getOrgUrl() || "default"}_`;
      const metaKeys = Object.keys(all).filter(k => k.startsWith(mine) || (k.startsWith("d365_cache_") && !k.includes("://") && !k.startsWith("d365_cache_default_")));
      if (metaKeys.length) chrome.storage.local.remove(metaKeys, () => { void chrome.runtime.lastError; });
    } catch {}
  }
}

function cacheKey(type, name) { return `d365_cache_${getOrgUrl()||"default"}_${type}_${name||"all"}`; }

// ── Session expired handling ─────────────────────────────────
let sessionExpired = false;
const sessionListeners = new Set();
export function onSessionExpired(cb) { sessionListeners.add(cb); return () => sessionListeners.delete(cb); }
export function clearSessionExpired() { sessionExpired = false; }

// ── Rate limiting ────────────────────────────────────────────
const callTimestamps = [];
// 30 calls/sec covers normal browsing AND parallel batch operations.
// Dataverse tolerates ~6000 requests / 5 min per user (~20 req/sec sustained),
// so 30/sec is OK for short bursts and Dataverse will 429-throttle if exceeded.
const RATE_LIMIT = 30; // max calls per second

// ── Communication with background script ─────────────────────
let reqId = 0;

async function callD365(action, params = {}) {
  // Rate limiting
  const now = Date.now();
  callTimestamps.push(now);
  while (callTimestamps.length && callTimestamps[0] < now - 1000) callTimestamps.shift();
  if (callTimestamps.length >= RATE_LIMIT) {
    await new Promise(r => setTimeout(r, 100 * (callTimestamps.length - RATE_LIMIT + 1)));
  }

  return new Promise((resolve, reject) => {
    if (!isExtension) { reject(new Error("Not in extension")); return; }

    const id = ++reqId;
    let settled = false;

    // Timeout: batch operations get 5 minutes, normal ops get 30s
    const isBatchOp = action === "batchCreate" || action === "batchUpsert" || action === "batchDeleteKeyed" || action === "batchAssociate";
    const isLongOp = isBatchOp || action === "restoreRecord" || action === "getAllUsers" || action === "getAllRoles" || action === "getRolePrivileges" || action === "getRolePrivilegeMatrix" || action === "getPrivilegeCatalog" || action === "getRolesWithPrivilege" || action === "getRoleGrants" || action === "getFieldSecurity" || action === "getFieldProfileMembers" || action === "getLastLoginsWindow" || action === "getDictionaryChunk" || action === "getAllOptionSets" || action === "getRoleUsers" || action === "getRoleMemberIds" || action === "getSearchConfig" || action === "getWorkflowXamlPage" || action === "getSolutionHistory" || action === "getImportJobLog" || action === "getRoleUserCount" || action === "getRoleTeams" || action === "getRoleTeamCount" || action === "assignRoleUsers" || action === "moveUsersToBu" || action === "getLoginStatsSlice" || action === "getUsersByBu" || action === "getUserCountsByBu" || action === "getPluginSteps" || action === "getProcesses" || action === "exportTranslations" || action === "importTranslations" || action === "publishAll" || action === "getSolutionComponents" || action === "getAppActions" || action === "getAppComponents" || action === "getAllForms" || action === "getAllViews" || action === "getFormViewDependencies" || action === "getComponentDependencies" || action === "resolveComponents" || action === "getAccessContext" || action === "getComponentLayers" || action === "getWebResources" || action === "getWebResourceContents" || action === "publishEntity" || action === "publishOptionSet" || action === "publishWebResources" || action === "createColumn" || action === "getAccessAuditFloor" || action === "getWhoRunsData" || action === "getIdentityUsers" || action === "getFlowDefinitionsPage" || action === "scriptRequest" || action === "customRequest" || params?.long === true; // customRequest: pacing may wait before the 60 s fetch. long: Explorer data runs / exports
    const timeoutMs = isLongOp ? 600000 : 30000;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        // A batch chunk that blows past the timeout is likely mid serial-PATCH fallback under heavy
        // throttling. Tell the content script to STOP (batchAborted) so it doesn't keep writing after
        // we've given up — closes the orphaned-write / double-create-on-retry window.
        if (isBatchOp && isExtension) { try { chrome.runtime.sendMessage({ __d365InspectorRequest: true, id: ++reqId, action: "abortBatch", params: { runId: params.runId }, d365TabId: getD365TabId(), orgUrl: getOrgUrl() }, () => { void chrome.runtime.lastError; }); } catch {} }
        reject(new Error(`Timeout after ${timeoutMs/1000}s — action: ${action}`));
      }
    }, timeoutMs);

    chrome.runtime.sendMessage(
      {
        __d365InspectorRequest: true,
        id,
        action,
        params,
        d365TabId: getD365TabId(),
        // The org this panel serves — background refuses to relay to a tab showing a DIFFERENT
        // environment (pinned tab navigated elsewhere, wrong-tab fallback), and can fall back to
        // any other live tab of the SAME org when the pinned one was slept/replaced/closed.
        orgUrl: getOrgUrl(),
      },
      (response) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (response?.error) {
          // Marker or explicit HTTP 401 only — a bare substring match flagged any error text
          // containing "401"/"403" (GUIDs, error codes) as session expiry (audit finding); 403 is
          // a PRIVILEGE error and no longer session-related at the source.
          if (response.error.includes("SESSION_EXPIRED") || /\bHTTP 401\b/.test(response.error)) {
            sessionExpired = true;
            sessionListeners.forEach(cb => cb());
          }
          reject(new Error(response.error));
        } else {
          // A bulk call whose session died after some rows had answered comes back aborted with
          // the session marker on the remaining rows (content sessionDied) — same banner as a 401.
          const r = response?.result;
          if (r?.aborted && Array.isArray(r.errors) && r.errors.some(e => /SESSION_EXPIRED/.test(e?.msg || ""))) {
            sessionExpired = true;
            sessionListeners.forEach(cb => cb());
          }
          resolve(r);
        }
      }
    );
  });
}

// flushNeverSent — when a batch run stops early, never-dispatched chunks must still land in the
// result as retryable per-row errors. Lives in loaderUtils (pure) so the 300k-scale regression
// test can lock its no-argument-spread contract.
import { flushNeverSent } from "./loaderUtils.js";
import { countAll, parseRecordCounts, buildFileSumFetch, parseAggRows, FILE_SOURCES } from "./storageUtils.js";
import { createDemoBin, demoBinMeta, DEMO_BIN_TABLES } from "./recycleBinDemo.js";
// One demo recycle bin per page load: a demo restore stays restored until the page reloads.
let demoBin = null;
const getDemoBin = () => demoBin || (demoBin = createDemoBin(Date.now()));
import { SETTINGS_TABLES, selectFor } from "./userSettingsCatalog.js";
import { createDemoUserSettings } from "./userSettingsDemo.js";
// One demo settings store per page load: a demo bulk write stays written until the page reloads.
let demoSettings = null;
const getDemoSettings = () => demoSettings || (demoSettings = createDemoUserSettings());

// Every page of a query: Dataverse serves 5000 rows a page plus an @odata.nextLink, which the
// generic query action accepts as-is (absolute URL, org-host-checked in content.js). `more` =
// the page cap was hit and the list is NOT complete.
async function queryAllPages(entitySet, options, maxPages = 50) {
  let r = await callD365("query", { entitySet, options });
  const rows = [...(r?.records || [])];
  for (let p = 1; r?.nextLink && p < maxPages; p++) {
    r = await callD365("query", { entitySet: r.nextLink, options: {} });
    rows.push(...(r?.records || []));
  }
  return { rows, more: !!r?.nextLink };
}

// ── Public API ───────────────────────────────────────────────
// One GUID shape check for the team methods below (review finding: was pasted twice).
const TEAM_GUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

// Demo last logins: stable per demo user (renders and re-opens agree); null = never signed in.
const DEMO_LAST_LOGIN_DAYS = { u1: 0, u2: 3, u3: 12, u4: 140, u5: null, u6: null, u7: 1, u8: 21 };
const demoLastLogin = (userId) => {
  const d = Object.prototype.hasOwnProperty.call(DEMO_LAST_LOGIN_DAYS, userId) ? DEMO_LAST_LOGIN_DAYS[userId] : 30;
  return d == null ? null : new Date(Date.now() - d * 86400000 - 3600000 * 2).toISOString();
};

// Demo "Has privilege" data: which demo role (r1 System Administrator · r2 Sales Manager ·
// r3 Basic User · r4 Custom CRM Admin · r5 Custom Sales Rep · r6 Marketing User) holds which
// privilege, at which depth (1 User · 2 BU · 4 Parent: Child BU · 8 Organization).
const DEMO_PRIV_GRANTS = {
  prvReadAccount:              { r1: 8, r2: 4, r3: 1, r4: 8, r5: 2, r6: 2 },
  prvWriteAccount:             { r1: 8, r2: 4, r3: 1, r4: 8, r5: 1 },
  prvCreateAccount:            { r1: 8, r2: 2, r3: 1, r4: 8, r5: 1 },
  prvDeleteAccount:            { r1: 8, r4: 8, r5: 1 },
  prvReadContact:              { r1: 8, r2: 4, r3: 1, r4: 8, r5: 2, r6: 8 },
  prvWriteContact:             { r1: 8, r2: 4, r3: 1, r4: 8, r5: 1, r6: 2 },
  prvDeleteContact:            { r1: 8, r4: 8 },
  prvReadOpportunity:          { r1: 8, r2: 4, r4: 8, r5: 1 },
  prvWriteOpportunity:         { r1: 8, r2: 4, r4: 8, r5: 1 },
  prvReadIncident:             { r1: 8, r3: 1, r4: 8 },
  prvExportToExcel:            { r1: 8, r2: 8, r3: 8, r4: 8, r5: 8, r6: 8 },
  prvBulkDelete:               { r1: 8, r4: 8 },
  prvWriteSystemUser:          { r1: 8, r4: 8 },
  prvAssignRole:               { r1: 8, r4: 2 },
  prvReadAudit:                { r1: 8, r4: 8, r2: 4 },
  prvDeleteAudit:              { r1: 8 },
  prvPublishAll:               { r1: 8, r4: 8 },
  prvImportCustomization:      { r1: 8, r4: 8 },
  prvActOnBehalfOfAnotherUser: { r1: 8 },
  prvUseInternetMarketing:     { r1: 8, r6: 8 },
};

export const bridge = {
  isExtension,

  getOrgUrl,

  async getContext() {
    if (isExtension) return callD365("getContext");
    return {
      clientUrl: "https://org-demo.crm4.dynamics.com",
      orgName: "org-demo",
      apiVersion: "v9.2",
      source: "standalone_mock",
      isProduction: false,
    };
  },

  async checkPermissions() {
    if (!isExtension) return { canReadAudit: true, canReadSolutions: true, canReadAllUsers: true, canBypassPlugins: true, canPublish: true };
    // false = genuinely DENIED (403). null = UNKNOWN (relay hiccup, throttle, timeout) — if every
    // probe is unknown the whole check REJECTS so app.jsx's fail-open branch runs; the old
    // catch→false delivered all-false as CONFIRMED and an admin lost 13 tabs for the session
    // on a startup hiccup (audit finding).
    const probe = async (url) => {
      try { await callD365("probe", { url }); return true; }
      catch (e) { return /HTTP 403/.test(e?.message || "") ? false : null; }
    };
    const checkAdmin = async () => {
      try { return !!(await callD365("isSystemAdmin")); } catch { return null; }
    };
    // NOTE: canPublish is intentionally NOT probed here — it chains 3 requests (WhoAmI →
    // privilege id → RetrieveUserPrivileges) and this function gates the first paint of the
    // tab bar. Call checkPublishPrivilege() separately (cached); default fail-open.
    const [canReadAudit, canReadSolutions, canReadAllUsers, canBypassPlugins] = await Promise.all([
      probe("audits?$top=1&$select=createdon"),
      probe("solutions?$top=1&$filter=isvisible eq true&$select=solutionid"),
      probe("systemusers?$top=1&$select=systemuserid"),
      checkAdmin(),
    ]);
    if ([canReadAudit, canReadSolutions, canReadAllUsers, canBypassPlugins].every(v => v === null)) {
      throw new Error("permission probes unreachable"); // caller fails OPEN — better tabs-with-server-enforced-403s than a wrongly locked-down session
    }
    return { canReadAudit: canReadAudit ?? false, canReadSolutions: canReadSolutions ?? false, canReadAllUsers: canReadAllUsers ?? false, canBypassPlugins: canBypassPlugins ?? false, canPublish: true };
  },

  // ── Business Process Flows (admin-only) ──────────────────────
  // All BPF instances running on one record. Writes (stage move, reopen/finish/abort) reuse update().
  async getProcessInstances(entity, id) {
    if (!isExtension) return [
      { id: "bpf1", bpfEntity: "phonetocaseprocess", bpfEntitySet: "phonetocaseprocesses", name: "Phone to Case Process", processId: "proc1", processName: "Phone to Case Process", activeStageId: "stg2", activeStageName: "Research", stateCode: 0, stateLabel: "Active", statusCode: 1, statusLabel: "Active", traversedPath: "stg1,stg2", createdOn: "2026-01-10T09:00:00Z", completedOn: null },
      { id: "bpf2", bpfEntity: "leadtoopportunitysalesprocess", bpfEntitySet: "leadtoopportunitysalesprocesses", name: "Lead to Opportunity", processId: "proc2", processName: "Lead to Opportunity Sales Process", activeStageId: "stgC", activeStageName: "Close", stateCode: 1, stateLabel: "Inactive", statusCode: 2, statusLabel: "Finished", traversedPath: "stgA,stgB,stgC", createdOn: "2026-01-05T08:00:00Z", completedOn: "2026-02-01T17:30:00Z" },
    ];
    return callD365("getProcessInstances", { entity, id });
  },
  async getProcessStages(processId) {
    if (!isExtension) {
      const demo = {
        proc1: [{ id: "stg1", name: "Identify", category: "Identify" }, { id: "stg2", name: "Research", category: "Research" }, { id: "stg3", name: "Resolve", category: "Resolve" }],
        proc2: [{ id: "stgA", name: "Qualify", category: "Qualify" }, { id: "stgB", name: "Develop", category: "Develop" }, { id: "stgC", name: "Close", category: "Close" }],
      };
      return demo[processId] || [];
    }
    return callD365("getProcessStages", { processId });
  },

  // ── Record audit history ─────────────────────────────────────
  async getRecordAuditTrail(id, top = 50) {
    if (!isExtension) return [];
    return callD365("recordAuditTrail", { id, top });
  },
  async getAuditDetails(auditId) {
    if (!isExtension) return null;
    return callD365("auditDetails", { auditId });
  },

  // ── Recycle bin (Dataverse "keep deleted records") ───────────
  async recycleBinStatus() {
    // Delegates to the cached org-features probe — one shared roundtrip per session.
    const f = await this.getOrgFeatures();
    return f?.recycleBin || { enabled: false, unknown: true };
  },
  async restoreRecord(entitySet, id) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 450)); return getDemoBin().restore(entitySet, id); }
    return callD365("restoreRecord", { entitySet, id });
  },
  // Logical names of tables enabled for restore (cached 10 min, org-scoped). null = couldn't
  // determine (no privilege / older org) → the UI should fall back to showing all tables.
  // Best-effort map { objectIdLower: {by, on} } of who/when deleted records of a table (audit log).
  // Returns {} or null when unavailable (audit off / no privilege) — caller treats as "unknown".
  async recordsDeletedBy(logicalName, top = 2000) {
    if (!isExtension) return getDemoBin().deletedBy(logicalName, top);
    try { return await callD365("deletesByEntity", { logicalName, top }); } catch { return null; }
  },
  async recycleBinTables() {
    if (!isExtension) return DEMO_BIN_TABLES;
    const k = cacheKey("rbtables", "all");
    const cached = await cacheGet(k);
    if (cached) return cached.list;
    try {
      const list = await callD365("recycleBinTables");
      if (Array.isArray(list)) { await cacheSet(k, { list }, 600000); return list; }
      return null;
    } catch { return null; }
  },

  // Access rights of the current user on one record ("ReadAccess,WriteAccess,..."), or null when
  // undetermined. Used to pre-check inline edit; callers should fail-open on null.
  async getRecordAccess(entitySet, id) {
    if (!isExtension) return "ReadAccess,WriteAccess";
    try { return await callD365("principalAccess", { entitySet, id }); } catch { return null; }
  },

  // Publish privilege, resolved OFF the startup path and cached 6h (org-scoped). Fail-open:
  // the server still enforces publish rights; this only refines the Translations UI.
  async checkPublishPrivilege() {
    if (!isExtension) return true;
    const k = cacheKey("priv", "publish");
    const cached = await cacheGet(k);
    if (cached !== null) return cached.value;
    let value = true;
    try {
      const r = await callD365("hasPrivilege", { privilegeName: "prvPublishCustomization" });
      value = r !== false;
      await cacheSet(k, { value }, 21600000); // 6h — cache only a REAL answer
    } catch {
      // Probe failed (relay/throttle): fail open for THIS call but do NOT cache — the old code
      // pinned the fail-open "true" for 6 h across reloads (audit finding).
    }
    return value;
  },

  // Org-level feature switches (audit, plugin traces, recycle bin) — ONE probe per session,
  // cached 10 min (org-scoped) so tab badges and module banners never re-query.
  async getOrgFeatures() {
    if (!isExtension) return { auditEnabled: true, pluginTraceSetting: 2, recycleBin: { enabled: true, retentionDays: 30 } };
    const k = cacheKey("orgfeat", "all");
    const cached = await cacheGet(k);
    if (cached) return cached;
    try {
      const data = await callD365("orgFeatures");
      // A failed recycle-bin probe ("unknown") is not a fact worth 10 minutes: Recycle Bin's ↻ retry
      // and the next caller must probe again, so only a result that answered is cached.
      if (data && !data.recycleBin?.unknown) await cacheSet(k, data, 600000);
      return data || { auditEnabled: null, pluginTraceSetting: null, recycleBin: { enabled: false, unknown: true } };
    } catch { return { auditEnabled: null, pluginTraceSetting: null, recycleBin: { enabled: false, unknown: true } }; }
  },

  async getEntities() {
    if (!isExtension) return null;
    const k = cacheKey("entities4"); // v4: primaryName (v3: intersect (N:N) tables included, flagged isIntersect; v2 added primaryId)
    const cached = await cacheGet(k);
    if (cached) return cached;
    const data = await callD365("getEntities");
    if (data) await cacheSet(k, data, CACHE_TTL.entities);
    return data;
  },

  async getEntityCount(entitySet) {
    if (isExtension) return callD365("getEntityCount", { entitySet });
    return Math.floor(Math.random() * 10000);
  },

  async getEntitySet(logicalName) {
    if (!isExtension) return logicalName + "s";
    const k = cacheKey("entitySet", logicalName);
    const cached = await cacheGet(k);
    if (cached) return cached;
    const data = await callD365("getEntitySet", { logicalName });
    if (data) await cacheSet(k, data, CACHE_TTL.entitySet);
    return data;
  },

  async getFields(logicalName) {
    if (!isExtension) return demoFields(logicalName);
    const k = cacheKey("fields5", logicalName); // v5: size / format facets (max length, min / max, precision, date behavior, file size). v4: multi-select / File / Image columns included (v3 added metadataId)
    const cached = await cacheGet(k);
    if (cached) return cached;
    const data = await callD365("getFields", { logicalName });
    if (data) await cacheSet(k, data, CACHE_TTL.fields);
    return data;
  },

  // { long: true }: the Explorer's data runs and exports (builder, OData, SQL, FetchXML). A
  // heavy query (many columns, link-entities, a big page) can take Dataverse well over 30 s;
  // those calls get the 10-minute budget instead of failing with "Timeout after 30s".
  async query(entitySet, options = {}, { long = false } = {}) {
    if (isExtension) return callD365("query", long ? { entitySet, options, long: true } : { entitySet, options });
    return null;
  },

  async queryRaw(path, { long = false } = {}) {
    if (isExtension) return callD365("queryRaw", long ? { path, long: true } : { path });
    return null;
  },

  // Ad-hoc request runner used by the API Tester module.
  // Returns { ok, status, statusText, headers, body, bodyParsed, elapsed, url, clientError? }
  // — does NOT throw on 4xx/5xx; caller renders the raw response so the user
  // can inspect Dataverse error messages directly.
  async customRequest({ method, path, headers, body }) {
    if (!isExtension) {
      const r = demoApiResponse({ method, path, headers, body }); // throws like the live guard does
      await new Promise(res => setTimeout(res, r.elapsed));
      return r;
    }
    return callD365("customRequest", { method, path, headers, body });
  },

  // Script Console: one raw Web API request (host-locked in content.js, 5-minute budget; the
  // response is returned, never thrown). Dry run, journal and 429 retries: scriptRuntime.js.
  async scriptRequest({ method, path, headers, body }) {
    if (!isExtension) return getScriptDemo().send({ method, path, headers, body });
    return callD365("scriptRequest", { method, path, headers, body });
  },

  async executeFetchXml(fetchXml, { long = false } = {}) {
    if (isExtension) return callD365("fetchXml", long ? { fetchXml, long: true } : { fetchXml });
    // Demo: only the Recycle Bin's datasource='bin' reads have data behind them.
    if (/datasource=['"]bin['"]/.test(fetchXml || "")) return getDemoBin().query(fetchXml);
    return { records: [], count: 0, moreRecords: false };
  },

  // withCanDelete: also fetch the CanBeDeleted managed property (best-effort; only the bulk-delete
  // pre-check needs it). Left off elsewhere so a non-selectable CanBeDeleted can't 400 the call.
  // A personal view (userquery) from an Explorer query.
  // Dataverse's own dependency check of one component (2 = column, 1 = table): mode "delete" =
  // what would block deleting it, "used" = everything that uses it. One read, then every
  // component named by grouped reads (resolveComponents) — never one request per component.
  async getComponentDependencies({ componentType, objectId, mode = "delete", logicalName }) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 350)); return demoComponentDependencies({ componentType, mode, logicalName }); }
    if (!objectId) throw new Error("This component's metadata id isn't known — reload the table list (↻) and try again.");
    const deps = normalizeDeps(await callD365("getComponentDependencies", { componentType, objectId, mode }));
    const items = itemsToResolve(deps, objectId);
    const names = items.length ? ((await callD365("resolveComponents", { items })) || {}) : {};
    return { deps, names, targetId: String(objectId).toLowerCase() };
  },

  // Metadata › 📑 Layers: the solution layers of a column ("Attribute") or a table ("Entity").
  async getComponentLayers({ componentName, componentId, logicalName }) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 300)); return demoComponentLayers({ componentName, logicalName }); }
    if (!componentId) throw new Error("This component's metadata id isn't known — reload the table list (↻) and try again.");
    return callD365("getComponentLayers", { componentName, componentId });
  },

  // Demo: checked against the demo metadata like the server checks it (explorerDemo.js), then a new id.
  async createUserQuery(view) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 300)); return getDemoViews().create(view); }
    return callD365("createUserQuery", view);
  },

  async getEntityMetadata(logicalName, withCanDelete = false) {
    if (!isExtension) return { canBeDeleted: true, displayName: ENTS.find(e => e.l === logicalName)?.d || logicalName, objectTypeCode: DEMO_OTC[logicalName] || 0, ...demoBinMeta(logicalName) };
    return callD365("getEntityMetadata", { logicalName, withCanDelete });
  },

  // CHUNK chunks the records panel-side; each chunk is one HTTP $batch roundtrip (content.js caps a
  // single $batch at 500 changesets), giving one progress update per roundtrip. Each chunk brings back errors from
  // its 100 records, so error counts surface in real-time during the run.
  // Chrome's 64 MB IPC limit: 100 records × ~50 KB ≈ 5 MB, well under the cap.
  // shouldAbort is checked between chunks; the in-flight HTTP batch completes
  // before the loop exits (no way to cancel content.js mid-roundtrip).
  // Worker-pool parallelism: CONCURRENCY chunks fly to Dataverse in parallel,
  // each chunk is a single multipart $batch request of 100 records.
  // Throughput improves ~CONCURRENCY× for typical Dataverse latencies (~200-400ms/roundtrip).
  // Dataverse Service Protection allows up to 52 concurrent calls per session,
  // so CONCURRENCY=5 is well within bounds and keeps headroom for other operations.
  async batchCreate(entitySet, records, onProgress, shouldAbort, opts = {}) {
    if (!isExtension) return { created: records.length, errors: [], log: [] };
    // Clear any stale abort flag in the content script, and prepare a once-only notifier so a
    // user cancel also stops retries/chunks already running inside the content script.
    // The run token: abort state is per run in the content script (several bulk runs can share a
    // tab), so every chunk and the abort carry it.
    let runId = null;
    try { runId = (await callD365("resetBatchAbort"))?.runId ?? null; } catch {}
    let abortNotified = false;
    const notifyAbort = () => { if (!abortNotified) { abortNotified = true; callD365("abortBatch", { runId }).catch(() => {}); } };
    const CHUNK = Math.max(1, Math.min(500, opts.chunk || 100));
    const CONCURRENCY = Math.max(1, Math.min(10, opts.concurrency || 5));
    // MSCRM bypass headers — forwarded per-chunk; content.js injects them on each
    // individual operation inside the multipart $batch body.
    const bypass = {
      bypassPlugins: !!opts.bypassPlugins,
      suppressDuplicates: !!opts.suppressDuplicates,
      bypassAsyncLogic: !!opts.bypassAsyncLogic,
    };
    const agg = { created: 0, errors: [], log: [], aborted: false };
    const chunks = [];
    for (let i = 0; i < records.length; i += CHUNK) chunks.push({ start: i, slice: records.slice(i, i + CHUNK) });

    let nextIdx = 0;
    let processedRecords = 0;
    let stopped = false; // a chunk timeout already fired abortBatch — later dispatches would bounce empty
    const worker = async () => {
      while (true) {
        if (shouldAbort?.()) { agg.aborted = true; notifyAbort(); return; }
        if (stopped) return;
        const idx = nextIdx++;
        if (idx >= chunks.length) return;
        const { start, slice } = chunks[idx];
        let chunkErrors, chunkLog;
        try {
          const r = await callD365("batchCreate", { entitySet, records: slice, runId, bulkLogical: opts.bulkLogical || undefined, ...bypass });
          if (r?.aborted) { stopped = true; agg.aborted = true; }
          agg.created += r?.created || 0;
          chunkErrors = (r?.errors || []).map(e => ({ ...e, row: (e.row || 0) + start }));
          chunkLog = (r?.log || []).map(e => ({ ...e, row: (e.row || 0) + start }));
        } catch (e) {
          // One chunk failing (a 600s timeout, network drop, content-script error) must NOT lose the
          // rest of the load — record its rows as per-row errors (logged + retryable). A TIMEOUT
          // already fired abortBatch, so stop dispatching; never-sent rows are accounted for below.
          const msg = e?.message || String(e);
          if (/timeout after \d+s/i.test(msg) || /SESSION_EXPIRED/.test(msg) || /message port closed|receiving end does not exist|lost contact with the d365 tab/i.test(msg)) { stopped = true; agg.aborted = true; notifyAbort(); } // a dead session / a relay that died mid-chunk (service worker killed) stops the whole pool — remaining chunks would all fail identically, and the content script must stop that run
          chunkErrors = slice.map((_, i) => ({ row: start + i + 1, msg, payload: "" }));
          chunkLog = slice.map((_, i) => ({ row: start + i + 1, status: "ERROR", msg }));
        }
        if (chunkErrors.length) agg.errors.push(...chunkErrors);
        if (chunkLog.length) agg.log.push(...chunkLog);
        processedRecords += slice.length;
        onProgress?.({ done: Math.min(processedRecords, records.length), total: records.length, errorCount: agg.errors.length, newErrors: chunkErrors, newLog: chunkLog });
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, () => worker()));
    flushNeverSent(agg, chunks, nextIdx, records.length, processedRecords, onProgress);
    return agg;
  },

  async batchUpsert(entitySet, keyField, items, isPrimaryKey = false, onProgress, shouldAbort, opts = {}) {
    if (!isExtension) return { updated: items.length, errors: [], log: [] };
    // The run token: abort state is per run in the content script (several bulk runs can share a
    // tab), so every chunk and the abort carry it.
    let runId = null;
    try { runId = (await callD365("resetBatchAbort"))?.runId ?? null; } catch {}
    let abortNotified = false;
    const notifyAbort = () => { if (!abortNotified) { abortNotified = true; callD365("abortBatch", { runId }).catch(() => {}); } };
    const CHUNK = Math.max(1, Math.min(500, opts.chunk || 100));
    const CONCURRENCY = Math.max(1, Math.min(10, opts.concurrency || 5));
    // MSCRM bypass headers + update-only flag (If-Match: * → 404 instead of create when missing).
    const bypass = {
      bypassPlugins: !!opts.bypassPlugins,
      suppressDuplicates: !!opts.suppressDuplicates,
      bypassAsyncLogic: !!opts.bypassAsyncLogic,
      updateOnly: !!opts.updateOnly,
    };
    const agg = { created: 0, updated: 0, errors: [], log: [], aborted: false };
    const chunks = [];
    for (let i = 0; i < items.length; i += CHUNK) chunks.push({ start: i, slice: items.slice(i, i + CHUNK) });

    let nextIdx = 0;
    let processedRecords = 0;
    // A chunk hitting the bridge's 600s timeout has ALREADY fired abortBatch in the content script
    // (so a hung chunk stops grinding server-side) — every later dispatch would bounce off the
    // abort flag and return instantly-empty, which used to make the progress bar sprint through
    // the rest of the file while its rows silently vanished. Stop dispatching instead, and account
    // for every never-sent row below.
    let stopped = false;
    const worker = async () => {
      while (true) {
        if (shouldAbort?.()) { agg.aborted = true; notifyAbort(); return; }
        if (stopped) return;
        const idx = nextIdx++;
        if (idx >= chunks.length) return;
        const { start, slice } = chunks[idx];
        let chunkErrors, chunkLog;
        try {
          const r = await callD365("batchUpsert", { entitySet, keyField, items: slice, isPrimaryKey, keyIsNumeric: opts.keyIsNumeric, runId, bulkLogical: opts.bulkLogical || undefined, ...bypass });
          if (r?.aborted) { stopped = true; agg.aborted = true; } // content-side abort flag is set — later chunks would bounce
          agg.created += r?.created || 0; // upsert-created (201) tracked separately from real updates (204)
          agg.updated += r?.updated || 0;
          chunkErrors = (r?.errors || []).map(e => ({ ...e, row: (e.row || 0) + start }));
          chunkLog = (r?.log || []).map(e => ({ ...e, row: (e.row || 0) + start }));
        } catch (e) {
          // One chunk failing (a 600s timeout, network drop, content-script error) must NOT lose the
          // rest of the load — record its rows as per-row errors (logged + retryable). A TIMEOUT is
          // special: callD365 already fired abortBatch, so stop dispatching (see above).
          const msg = e?.message || String(e);
          if (/timeout after \d+s/i.test(msg) || /SESSION_EXPIRED/.test(msg) || /message port closed|receiving end does not exist|lost contact with the d365 tab/i.test(msg)) { stopped = true; agg.aborted = true; notifyAbort(); } // a dead session / a relay that died mid-chunk (service worker killed) stops the whole pool — remaining chunks would all fail identically, and the content script must stop that run
          chunkErrors = slice.map((_, i) => ({ row: start + i + 1, msg, payload: "" }));
          chunkLog = slice.map((_, i) => ({ row: start + i + 1, status: "ERROR", msg }));
        }
        if (chunkErrors.length) agg.errors.push(...chunkErrors);
        if (chunkLog.length) agg.log.push(...chunkLog);
        processedRecords += slice.length;
        onProgress?.({ done: Math.min(processedRecords, items.length), total: items.length, errorCount: agg.errors.length, newErrors: chunkErrors, newLog: chunkLog });
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, () => worker()));
    flushNeverSent(agg, chunks, nextIdx, items.length, processedRecords, onProgress);
    return agg;
  },

  // Bulk DELETE by primary key or alternate key — same worker-pool + per-row log as batchUpsert.
  async batchDeleteKeyed(entitySet, keyField, items, isPrimaryKey = false, onProgress, shouldAbort, opts = {}) {
    if (!isExtension) return { deleted: items.length, errors: [], log: [] };
    // The run token: abort state is per run in the content script (several bulk runs can share a
    // tab), so every chunk and the abort carry it.
    let runId = null;
    try { runId = (await callD365("resetBatchAbort"))?.runId ?? null; } catch {}
    let abortNotified = false;
    const notifyAbort = () => { if (!abortNotified) { abortNotified = true; callD365("abortBatch", { runId }).catch(() => {}); } };
    const CHUNK = Math.max(1, Math.min(500, opts.chunk || 100));
    const CONCURRENCY = Math.max(1, Math.min(10, opts.concurrency || 5));
    const agg = { deleted: 0, errors: [], log: [], aborted: false };
    const chunks = [];
    for (let i = 0; i < items.length; i += CHUNK) chunks.push({ start: i, slice: items.slice(i, i + CHUNK) });
    let nextIdx = 0;
    let processedRecords = 0;
    let stopped = false; // a chunk timeout already fired abortBatch — later dispatches would bounce empty
    const worker = async () => {
      while (true) {
        if (shouldAbort?.()) { agg.aborted = true; notifyAbort(); return; }
        if (stopped) return;
        const idx = nextIdx++;
        if (idx >= chunks.length) return;
        const { start, slice } = chunks[idx];
        let chunkErrors, chunkLog;
        try {
          const r = await callD365("batchDeleteKeyed", { entitySet, keyField, items: slice, isPrimaryKey, keyIsNumeric: opts.keyIsNumeric, runId, bypassPlugins: opts.bypassPlugins, bypassAsyncLogic: opts.bypassAsyncLogic });
          if (r?.aborted) { stopped = true; agg.aborted = true; }
          agg.deleted += r?.deleted || 0;
          chunkErrors = (r?.errors || []).map(e => ({ ...e, row: (e.row || 0) + start }));
          chunkLog = (r?.log || []).map(e => ({ ...e, row: (e.row || 0) + start }));
        } catch (e) {
          // One chunk failing (timeout / network / content-script error) must NOT lose the rest of
          // the delete — log its rows as per-row errors. A TIMEOUT already fired abortBatch, so stop
          // dispatching; never-sent rows are accounted for below.
          const msg = e?.message || String(e);
          if (/timeout after \d+s/i.test(msg) || /SESSION_EXPIRED/.test(msg) || /message port closed|receiving end does not exist|lost contact with the d365 tab/i.test(msg)) { stopped = true; agg.aborted = true; notifyAbort(); } // a dead session / a relay that died mid-chunk (service worker killed) stops the whole pool — remaining chunks would all fail identically, and the content script must stop that run
          chunkErrors = slice.map((_, i) => ({ row: start + i + 1, msg, payload: "" }));
          chunkLog = slice.map((_, i) => ({ row: start + i + 1, status: "ERROR", msg }));
        }
        if (chunkErrors.length) agg.errors.push(...chunkErrors);
        if (chunkLog.length) agg.log.push(...chunkLog);
        processedRecords += slice.length;
        onProgress?.({ done: Math.min(processedRecords, items.length), total: items.length, errorCount: agg.errors.length, newErrors: chunkErrors, newLog: chunkLog });
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, () => worker()));
    flushNeverSent(agg, chunks, nextIdx, items.length, processedRecords, onProgress);
    return agg;
  },

  async getCurrentRecord() {
    if (isExtension) return callD365("getCurrentRecord");
    return null;
  },

  async getLookups(logicalName) {
    if (!isExtension) return [
      { lookupField: "parentcustomerid", navProperty: "parentcustomerid_account", targetEntity: "account", type: "single" },
      { lookupField: "ownerid", navProperty: "ownerid", targetEntity: "systemuser", type: "single" },
      { lookupField: "transactioncurrencyid", navProperty: "transactioncurrencyid", targetEntity: "transactioncurrency", type: "single" },
      { lookupField: "primarycontactid", navProperty: "primarycontactid", targetEntity: "contact", type: "single" },
      { lookupField: "preferredsystemuserid", navProperty: "preferredsystemuserid", targetEntity: "systemuser", type: "single" },
    ];
    const k = cacheKey("lookups", logicalName);
    const cached = await cacheGet(k);
    if (cached) return cached;
    const data = await callD365("getLookups", { logicalName });
    if (data) await cacheSet(k, data, CACHE_TTL.lookups);
    return data;
  },

  async getEntityKeys(logicalName) {
    if (!isExtension) return [{ logicalName: "key_accountnumber", keyAttributes: ["accountnumber"] }];
    const k = cacheKey("keys", logicalName);
    const cached = await cacheGet(k);
    if (cached) return cached;
    const data = await callD365("getEntityKeys", { logicalName });
    if (data) await cacheSet(k, data, CACHE_TTL.lookups);
    return data;
  },

  async getChildRelationships(logicalName) {
    if (!isExtension) return [
      { lookupField: "customerid", navProperty: "opportunity_customer_accounts", targetEntity: "opportunity", type: "collection" },
      { lookupField: "parentcustomerid", navProperty: "contact_customer_accounts", targetEntity: "contact", type: "collection" },
      { lookupField: "regardingobjectid", navProperty: "account_tasks", targetEntity: "task", type: "collection" },
      { lookupField: "regardingobjectid", navProperty: "account_emails", targetEntity: "email", type: "collection" },
      { lookupField: "customerid", navProperty: "order_customer_accounts", targetEntity: "salesorder", type: "collection" },
      { lookupField: "parentcustomerid", navProperty: "incident_customer_accounts", targetEntity: "incident", type: "collection" },
    ];
    const k = cacheKey("childrels", logicalName);
    const cached = await cacheGet(k);
    if (cached) return cached;
    const data = await callD365("getChildRelationships", { logicalName });
    if (data) await cacheSet(k, data, CACHE_TTL.lookups);
    return data;
  },

  // Every choice column of a table at once (four typed reads) → { column: options[] }.
  async getAllOptionSets(logicalName) {
    if (!isExtension) {
      const out = {};
      for (const f of FLDS) if (f.opts) out[f.l] = f.opts.map(o => ({ value: o.v, label: o.l, labels: [o.l], color: null, description: "", isDefault: false }));
      return out;
    }
    return optionSetsFrom(await callD365("getAllOptionSets", { logicalName }));
  },

  // The columns of a packet of tables (data dictionary).
  async getDictionaryChunk(logicalNames) {
    if (!isExtension) {
      const L = (s) => ({ UserLocalizedLabel: { Label: s } });
      await new Promise(r => setTimeout(r, 80));
      return logicalNames.map(n => ({ LogicalName: n, DisplayName: L(n), Attributes: (n === "account" ? FLDS : FLDS.slice(0, 4)).map(f => ({
        LogicalName: f.l, SchemaName: f.l, DisplayName: L(f.d), AttributeTypeName: { Value: `${f.t}Type` }, RequiredLevel: { Value: f.req ? "ApplicationRequired" : "None" },
        IsCustomAttribute: !!f.cust, IsPrimaryId: f.l === `${n}id`, IsPrimaryName: f.l === "name", IsValidForCreate: true, IsValidForUpdate: true,
      })) }));
    }
    return callD365("getDictionaryChunk", { logicalNames });
  },

  // 🔎 Search result columns: tables with their search switch, every Quick Find view, the index's
  // status — the panel parses and joins them (searchConfig.js).
  async getSearchConfig() {
    if (!isExtension) { await new Promise(r => setTimeout(r, 350)); return demoSearchConfig(); }
    return callD365("getSearchConfig", {});
  },

  async getOptionSet(entityName, fieldName, attrType) {
    if (!isExtension) {
      // the demo columns' own choices (FLDS) — every column used to answer "Active / Inactive"
      const f = FLDS.find(x => x.l === fieldName);
      if (f?.opts) return f.opts.map(o => ({ value: o.v, label: o.l, color: null }));
      if (fieldName === "statuscode") return [{ value: 1, label: "Active", color: null }, { value: 2, label: "Inactive", color: null }];
      return [];
    }
    const k = cacheKey("optset2", `${entityName}.${fieldName}`); // v2: entries now carry all-language labels
    const cached = await cacheGet(k);
    if (cached) return cached;
    const data = await callD365("getOptionSet", { entityName, fieldName, attrType });
    if (data) await cacheSet(k, data, CACHE_TTL.lookups);
    return data;
  },

  async update(entitySet, id, data) {
    if (isExtension) return callD365("update", { entitySet, id, data });
    return { ok: true };
  },

  async clearCache() {
    await cacheClear();
    return true;
  },

  // Show All Data › Record access: one user's access to one record — the context the pure
  // accessDiagnosis.js explains (roles, teams, grants, BU tree, owner, shares, Dataverse's answers).
  async getAccessContext({ entity, entitySet, recordId, userId, record }) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 350)); return demoAccessContext(userId, { id: recordId, entity, name: record?.name }); }
    return callD365("getAccessContext", { entity, entitySet, recordId, userId });
  },

  async searchUsers(search) {
    if (isExtension) return callD365("searchUsers", { search });
    return [
      { id: "aaa-bbb-ccc", fullname: "Zakaria Missoum", email: "zakaria@demo.com", disabled: false, title: "Admin" },
      { id: "ddd-eee-fff", fullname: "Alex Baker", email: "alex@demo.com", disabled: false, title: "Sales Rep" },
    ];
  },

  async getLoginHistory(userId, top = 100) {
    if (isExtension) return callD365("getLoginHistory", { userId, top });
    // Mock data: newest first like the real query; hours between consecutive access events
    const gaps = [0.6, 4.3, 5.2, 18.5, 4.4, 26, 4.8, 5.3, 20, 4.1, 30, 4.6, 22, 5.0, 4.2];
    let t = Date.now();
    return gaps.map((g, i) => {
      t -= g * 3600000;
      const api = i % 4 === 2;
      return { date: new Date(t).toISOString(), actionCode: api ? 65 : 64, accessType: api ? "User Access via Web Services" : "User Access via Web", userId, info: "" };
    });
  },

  // Login stats over a window, aggregated per user per UTC day — the scalable replacement for
  // getLoginEvents. Slices the window into days, asks content.js for a SERVER-SIDE aggregate of
  // each slice (per-user count + last login), and merges. Each daily aggregate scans well under
  // Dataverse's 50k AggregateQueryRecordLimit on orgs with heavy audit; a day that exceeds it
  // falls back to a paged scan of just that day (inside content.js). Only per-user/day totals
  // travel — never raw events — so a 10M-row audit table costs (days × active users) rows here.
  async getLoginStats(from, to, onProgress) {
    const DAY = 86400000;
    if (!isExtension) {
      // Demo: same synthetic pattern as getLoginEvents, pre-aggregated per user/day, window-clipped.
      const now = Date.now(), ids = ["u1", "u2", "u3", "u5", "u8"], names = ["Zakaria Missoum", "Marie Martin", "Alex Baker", "Lucas Moreau", "Pierre Bernard"];
      const fromT = from ? new Date(from).getTime() : now - 30 * DAY, toT = to ? new Date(to).getTime() : now;
      const users = new Map();
      for (let d = 0; d < 30; d++) for (let k = 0; k < ids.length; k++) {
        const per = [5, 3, 1, 2, 4][k];
        for (let j = 0; j < per; j++) {
          const ts = now - d * DAY - j * 3600000;
          if ((d + j + k) % 2 !== 0 || ts < fromT || ts > toT) continue;
          const iso = new Date(ts).toISOString(), day = iso.slice(0, 10);
          let u = users.get(ids[k]);
          if (!u) { u = { id: ids[k], name: names[k], total: 0, last: "", byDay: {} }; users.set(ids[k], u); }
          u.total++; u.byDay[day] = (u.byDay[day] || 0) + 1; if (iso > u.last) u.last = iso;
        }
      }
      return { users: [...users.values()], failedDays: [], sliceCount: 30 };
    }
    // UTC-midnight boundaries between from and to (end made exclusive by +1s — the custom picker
    // sends T23:59:59Z, so +1s lands exactly on the next midnight).
    const start = new Date(from).getTime(), endEx = new Date(to).getTime() + 1000;
    const slices = [];
    let cur = start;
    while (cur < endEx) {
      const nextMidnight = (Math.floor(cur / DAY) + 1) * DAY;
      const sliceEnd = Math.min(nextMidnight, endEx);
      slices.push({ from: new Date(cur).toISOString(), to: new Date(sliceEnd).toISOString(), day: new Date(cur).toISOString().slice(0, 10) });
      cur = sliceEnd;
    }
    const users = new Map();
    const failedDays = [];
    let done = 0, idx = 0;
    const worker = async () => {
      while (idx < slices.length) {
        const s = slices[idx++];
        try {
          const r = await callD365("getLoginStatsSlice", { from: s.from, to: s.to });
          for (const row of (r?.rows || [])) {
            if (!row.userId) continue;
            let u = users.get(row.userId);
            if (!u) { u = { id: row.userId, name: row.userName || "", total: 0, last: "", byDay: {} }; users.set(row.userId, u); }
            u.total += row.count || 0;
            u.byDay[s.day] = (u.byDay[s.day] || 0) + (row.count || 0);
            if (row.last && row.last > u.last) u.last = row.last;
            if (!u.name && row.userName) u.name = row.userName;
          }
        } catch (e) {
          // Surfaced in the UI WITH the reason — totals must not silently exclude a day, and
          // "failed" without a why is undiagnosable (retention? timeout? privilege?).
          failedDays.push({ day: s.day, error: (e?.message || String(e)).slice(0, 200) });
        }
        done++;
        onProgress?.({ done, total: slices.length });
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, slices.length) }, () => worker()));
    return { users: [...users.values()], failedDays, sliceCount: slices.length };
  },

  // ── App inventory (model-driven app components) ──
  async getAppModules() {
    if (!isExtension) return [
      { id: "app1", uid: "uidS", name: "Sales Hub", uniqueName: "msdynce_saleshub", description: "" },
      { id: "app2", uid: "uidV", name: "Customer Service Hub", uniqueName: "msdynce_servicehub", description: "" },
    ];
    return callD365("getAppModules");
  },
  async getAppComponents() {
    if (!isExtension) return [
      { objectId: "meta-account", componentType: 1, appUid: "uidS" },
      { objectId: "f-main", componentType: 60, appUid: "uidS" },
      { objectId: "meta-account", componentType: 1, appUid: "uidV" },
      { objectId: "v-active", componentType: 26, appUid: "uidV" },
    ];
    return callD365("getAppComponents");
  },
  async getAllForms() {
    if (!isExtension) return [
      { id: "f-main", name: "Account Main", entity: "account", type: 2, typeLabel: "Main" },
      { id: "f-qc", name: "Account Quick Create", entity: "account", type: 7, typeLabel: "Quick Create" },
    ];
    return callD365("getAllForms");
  },
  async getAllViews() {
    if (!isExtension) return DEMO_VIEWS.map(({ id, name, entity }) => ({ id, name, entity }));
    return callD365("getAllViews");
  },
  async getAppActions() {
    if (!isExtension) return [
      { id: "a-mail", name: "SendEmail", label: "Send Email", contextValue: "account", appId: "" },
      { id: "a-new", name: "New", label: "New", contextValue: "", appId: "" },
    ];
    return callD365("getAppActions");
  },
  async getFormViewDependencies() {
    if (!isExtension) return { edges: [], truncated: false };
    return callD365("getFormViewDependencies");
  },
  async getViewDetail(viewId) {
    if (!isExtension) {
      const v = DEMO_VIEWS.find(x => x.id === viewId);
      if (v && v.id !== "v-active") return { ...v };
    }
    if (!isExtension) return {
      id: viewId, name: "Active Accounts", entity: "account",
      fetchxml: `<fetch version="1.0" output-format="xml-platform" mapping="logical"><entity name="account"><attribute name="name" /><attribute name="primarycontactid" /><attribute name="telephone1" /><order attribute="name" descending="false" /><filter type="and"><condition attribute="statecode" operator="eq" value="0" /></filter></entity></fetch>`,
      layoutxml: `<grid name="resultset" object="1" jump="name" select="1"><row name="result" id="accountid"><cell name="name" width="300" /><cell name="primarycontactid" width="150" /><cell name="telephone1" width="120" /></row></grid>`,
    };
    return callD365("getViewDetail", { viewId });
  },
  async getFormXml(formId) {
    if (!isExtension) return {
      id: formId, name: "Account Main",
      formxml: `<form><tabs><tab><columns><column><sections><section><rows><row><cell id="{c1}"><labels><label description="Contacts" languagecode="1033" /></labels><control id="Contacts" classid="{E7A81278-8635-4d9e-8D4D-59480B391C5B}"><parameters><TargetEntityType>contact</TargetEntityType><ViewId>{v-contacts}</ViewId><EnableViewPicker>false</EnableViewPicker><RelationshipName>contact_customer_accounts</RelationshipName></parameters></control></cell></row></rows></section></sections></column></columns></tab></tabs></form>`,
    };
    return callD365("getFormXml", { formId });
  },

  // ── Environment variables (definition = default, value row = per-environment override) ──
  async getEnvVars() {
    if (!isExtension) return [
      { id: "ev1", schemaName: "new_ApiBaseUrl", displayName: "API Base URL", type: 100000000, typeLabel: "String", defaultValue: "https://dev.api.contoso.com", isManaged: true, description: "Base URL of the integration API", valueId: "evv1", value: "https://prod.api.contoso.com" },
      { id: "ev2", schemaName: "new_MaxRetries", displayName: "Max Retries", type: 100000001, typeLabel: "Number", defaultValue: "3", isManaged: true, description: "", valueId: null, value: null },
      { id: "ev3", schemaName: "new_FeatureFlagX", displayName: "Feature Flag X", type: 100000002, typeLabel: "Boolean", defaultValue: null, isManaged: false, description: "Enables the X flow", valueId: null, value: null },
      { id: "ev4", schemaName: "new_RoutingConfig", displayName: "Routing Config", type: 100000003, typeLabel: "JSON", defaultValue: '{"queue":"default"}', isManaged: true, description: "", valueId: "evv4", value: '{"queue":"priority","fallback":"default"}' },
      { id: "ev5", schemaName: "new_ApiKeyRef", displayName: "API Key (Key Vault)", type: 100000005, typeLabel: "Secret", defaultValue: null, isManaged: true, description: "Key Vault reference", valueId: "evv5", value: "/subscriptions/xxx/resourceGroups/rg/providers/Microsoft.KeyVault/vaults/kv/secrets/api-key" },
    ];
    return callD365("getEnvVars");
  },
  async setEnvVarValue(definitionId, valueId, value) {
    if (!isExtension) return { valueId: valueId || "evv-new" };
    return callD365("setEnvVarValue", { definitionId, valueId, value });
  },
  async deleteEnvVarValue(valueId) {
    if (!isExtension) return { ok: true };
    return callD365("deleteEnvVarValue", { valueId });
  },

  // ── Solution translations (official ExportTranslation / ImportTranslation actions) ──
  async exportTranslations(solutionName) {
    if (!isExtension) return { fileB64: "" }; // demo: nothing to export
    return callD365("exportTranslations", { solutionName });
  },
  async importTranslations(fileB64, importJobId) {
    if (!isExtension) return { ok: false };
    return callD365("importTranslations", { fileB64, importJobId });
  },
  async publishAll() {
    if (!isExtension) return { ok: true };
    return callD365("publishAll");
  },

  // ── Automation inventory (static registrations, not runtime jobs) ──
  async getPluginSteps() {
    if (isExtension) return callD365("getPluginSteps");
    return [
      { id: "s1", name: "Contoso.Plugins.AccountPreCreate: Create of account", stage: 20, mode: 0, rank: 1, state: 0, managed: false, filteringAttributes: "", message: "Create", entity: "account", pluginType: "Contoso.Plugins.AccountPreCreate", assembly: "Contoso.Plugins", modifiedon: new Date(Date.now() - 40 * 86400000).toISOString() },
      { id: "s2", name: "Contoso.Plugins.ContactPostUpdate: Update of contact", stage: 40, mode: 1, rank: 10, state: 0, managed: false, filteringAttributes: "emailaddress1,telephone1", message: "Update", entity: "contact", pluginType: "Contoso.Plugins.ContactPostUpdate", assembly: "Contoso.Plugins", modifiedon: new Date(Date.now() - 12 * 86400000).toISOString() },
      { id: "s4", name: "Contoso.Integration.SapSync: Update of account", stage: 40, mode: 1, rank: 1, state: 0, managed: false, filteringAttributes: "name,new_sapid", message: "Update", entity: "account", pluginType: "Contoso.Integration.SapSync", assembly: "Contoso.Integration", runAsId: DEMO_IDENT.sapApp, runAs: "SAP Connector (app)", modifiedon: new Date(Date.now() - 20 * 86400000).toISOString() },
      { id: "s3", name: "Microsoft.Dynamics.Sales.LeadQualify", stage: 40, mode: 0, rank: 1, state: 1, managed: true, filteringAttributes: "", message: "QualifyLead", entity: "lead", pluginType: "Microsoft.Dynamics.Sales.LeadQualify", assembly: "Microsoft.Dynamics.Sales", modifiedon: new Date(Date.now() - 200 * 86400000).toISOString() },
    ];
  },
  async getProcesses() {
    if (isExtension) return callD365("getProcesses");
    return [
      { id: "w1", name: "Notify owner on big opportunity", category: 0, state: 1, mode: 1, runAs: 0, entity: "opportunity", managed: false, triggerCreate: true, triggerDelete: false, triggerUpdate: "estimatedvalue", owner: "Zakaria Missoum", ownerId: DEMO_IDENT.zakaria, ownerType: "systemuser", modifiedon: new Date(Date.now() - 30 * 86400000).toISOString() },
      { id: "w2", name: "Validate account number", category: 2, state: 1, mode: 0, entity: "account", managed: false, triggerCreate: false, triggerDelete: false, triggerUpdate: "", owner: "Zakaria Missoum", ownerId: DEMO_IDENT.zakaria, ownerType: "systemuser", modifiedon: new Date(Date.now() - 90 * 86400000).toISOString() },
      { id: DEMO_RULE_SAP, name: "Lock SAP ID once synced", category: 2, state: 1, mode: 0, entity: "account", managed: false, triggerCreate: false, triggerDelete: false, triggerUpdate: "", owner: "Paul Durand", ownerId: DEMO_IDENT.paul, ownerType: "systemuser", modifiedon: new Date(Date.now() - 30 * 86400000).toISOString() },
      { id: "w7", name: "Industry required for customers", category: 2, state: 1, mode: 0, entity: "account", managed: false, triggerCreate: false, triggerDelete: false, triggerUpdate: "", owner: "Alex Baker", ownerId: DEMO_IDENT.alex, ownerType: "systemuser", modifiedon: new Date(Date.now() - 45 * 86400000).toISOString() },
      { id: "w8", name: "Revenue can't be negative", category: 2, state: 1, mode: 0, entity: "account", managed: false, triggerCreate: false, triggerDelete: false, triggerUpdate: "", owner: "Paul Durand", ownerId: DEMO_IDENT.paul, ownerType: "systemuser", modifiedon: new Date(Date.now() - 20 * 86400000).toISOString() },
      { id: "w9", name: "Copy main phone to other phone", category: 2, state: 0, mode: 0, entity: "account", managed: false, triggerCreate: false, triggerDelete: false, triggerUpdate: "", owner: "Alex Baker", ownerId: DEMO_IDENT.alex, ownerType: "systemuser", modifiedon: new Date(Date.now() - 3 * 86400000).toISOString() },
      { id: DEMO_IDENT.flowSap, name: "Push new accounts to SAP", category: 5, state: 1, mode: 0, entity: "account", managed: false, triggerCreate: true, triggerDelete: false, triggerUpdate: "", owner: "Paul Durand", ownerId: DEMO_IDENT.paul, ownerType: "systemuser", modifiedon: new Date(Date.now() - 60 * 86400000).toISOString() },
      { id: DEMO_IDENT.flowDigest, name: "Weekly account digest", category: 5, state: 1, mode: 0, entity: "", managed: false, triggerCreate: false, triggerDelete: false, triggerUpdate: "", owner: "Integration team", ownerId: DEMO_IDENT.team, ownerType: "team", modifiedon: new Date(Date.now() - 12 * 86400000).toISOString() },
      { id: DEMO_IDENT.flowNotify, name: "Case escalation flow", category: 5, state: 1, mode: 0, entity: "incident", managed: false, triggerCreate: true, triggerDelete: false, triggerUpdate: "", owner: "Alex Baker", ownerId: DEMO_IDENT.alex, ownerType: "systemuser", modifiedon: new Date(Date.now() - 5 * 86400000).toISOString() },
      { id: "w4", name: "Phone to Case Process", category: 4, state: 1, mode: 0, entity: "incident", managed: true, triggerCreate: false, triggerDelete: false, triggerUpdate: "", owner: "SYSTEM", ownerId: DEMO_IDENT.system, ownerType: "systemuser", modifiedon: new Date(Date.now() - 300 * 86400000).toISOString() },
      { id: "w5", name: "Welcome email to new contacts", category: 0, state: 1, mode: 0, runAs: 0, entity: "contact", managed: false, triggerCreate: true, triggerDelete: false, triggerUpdate: "", owner: "Alex Baker", ownerId: DEMO_IDENT.alex, ownerType: "systemuser", modifiedon: new Date(Date.now() - 40 * 86400000).toISOString() },
    ];
  },
  // ── Automation › Who runs it ──
  async getWhoRunsData() {
    if (!isExtension) { await new Promise(r => setTimeout(r, 200)); return { refs: DEMO_REFS, instances: DEMO_INSTANCES, instancesMissing: false }; }
    return callD365("getWhoRunsData");
  },
  async getIdentityUsers(ids, accounts) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 150)); return DEMO_USERS; }
    return callD365("getIdentityUsers", { ids, accounts });
  },
  async getFlowDefinitionsPage(next) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 150)); return { rows: DEMO_FLOW_DEFS, next: null }; }
    return callD365("getFlowDefinitionsPage", { next });
  },
  // Classic workflows, actions and dialogs: their XAML, 25 per page — what their Send Email
  // steps send as (Automation › Sends email as).
  async getWorkflowXamlPage(next) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 150)); return { rows: DEMO_XAML_DEFS, next: null }; }
    return callD365("getWorkflowXamlPage", { next });
  },
  // Business rules: their XAML and scope, 25 per page (Automation › Business rules), and the
  // names of the forms the one-form rules run on.
  async getBusinessRulesPage(next) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 150)); return { rows: demoBusinessRuleDefs(), next: null, scoped: true }; }
    return callD365("getBusinessRulesPage", { next });
  },
  async getFormNames(ids) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 80)); return demoFormNames(ids); }
    return callD365("getFormNames", { ids });
  },

  // ── Solutions ──
  async getSolutions() {
    if (!isExtension) return [
      { id: "aaa-111-bbb", uniqueName: "ColvioDemo", displayName: "Colvio Demo Solution", version: "1.0.0.0", isManaged: false, installedOn: "2025-01-15T10:00:00Z", description: "Custom entities and fields" },
      { id: "bbb-222-ccc", uniqueName: "SalesEnterprise", displayName: "Dynamics 365 Sales Enterprise", version: "9.2.24014.10032", isManaged: true, installedOn: "2024-06-01T08:00:00Z", description: "" },
      { id: "ccc-333-ddd", uniqueName: "msdynce_ServicePatch", displayName: "Service Patch", version: "9.2.24013.10010", isManaged: true, installedOn: "2024-06-01T08:00:00Z", description: "" },
      { id: "ddd-444-eee", uniqueName: "CustomerInsights", displayName: "Customer Insights", version: "1.0.0.8", isManaged: true, installedOn: "2025-02-10T14:30:00Z", description: "" },
    ];
    const k = cacheKey("solutions");
    const cached = await cacheGet(k);
    if (cached) return cached;
    const data = await callD365("getSolutions");
    if (data) await cacheSet(k, data, CACHE_TTL.entities);
    return data;
  },
  // 🚀 Deployments: the solution history (180 days) and the import jobs — the panel joins them
  // (solutionHistory.js). Not cached: it is read when the window opens.
  async getSolutionHistory() {
    if (!isExtension) { await new Promise(r => setTimeout(r, 350)); return demoSolutionHistory(); }
    return callD365("getSolutionHistory", {});
  },
  async getImportJobLog(id) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 250)); return demoImportJobLog(id); }
    return callD365("getImportJobLog", { id });
  },

  // The many-to-many relationship behind an intersect table (teammembership → systemuser ⟷ team),
  // or null when the table isn't one. One metadata read for the org, cached.
  async getIntersectRelationship(intersectLogicalName) {
    const want = String(intersectLogicalName || "").toLowerCase();
    if (!isExtension) return want === "teammembership" ? { schemaName: "teammembership_association", intersect: "teammembership", entity1: "systemuser", attr1: "systemuserid", nav1: "teammembership_association", entity2: "team", attr2: "teamid", nav2: "teammembership_association" } : null;
    const k = cacheKey("m2m1");
    let all = await cacheGet(k);
    if (!all) { all = await callD365("getIntersectRelationships"); if (all) await cacheSet(k, all, CACHE_TTL.entities); }
    return (all || []).find(r => r.intersect === want) || null;
  },

  // Associate (mode "add") or disassociate ("remove") pairs of records through a many-to-many
  // relationship: items = [{ id1, id2 }] (id1 on set1, reached through nav1; id2 on set2). Same
  // worker pool, per-row log and abort handling as the other bulk writes.
  async batchAssociate({ set1, nav1, set2 }, items, mode, onProgress, shouldAbort, opts = {}) {
    // Demo: the demo org's memberships (associationDemo.js) — a link already there is "already",
    // a GUID that isn't a demo record is an error, as the live path reports them.
    if (!isExtension) { await new Promise(r => setTimeout(r, 300)); const r = demoAssociation().associate({ set1, set2 }, items, mode); onProgress?.({ done: items.length, total: items.length, errorCount: r.errors.length, newErrors: r.errors, newLog: r.log }); return r; }
    let runId = null;
    try { runId = (await callD365("resetBatchAbort"))?.runId ?? null; } catch {}
    let abortNotified = false;
    const notifyAbort = () => { if (!abortNotified) { abortNotified = true; callD365("abortBatch", { runId }).catch(() => {}); } };
    const CHUNK = Math.max(1, Math.min(500, opts.chunk || 100));
    const CONCURRENCY = Math.max(1, Math.min(10, opts.concurrency || 5));
    const agg = { done: 0, already: 0, errors: [], log: [], aborted: false };
    const chunks = [];
    for (let i = 0; i < items.length; i += CHUNK) chunks.push({ start: i, slice: items.slice(i, i + CHUNK) });
    let nextIdx = 0, processedRecords = 0, stopped = false;
    const worker = async () => {
      while (true) {
        if (shouldAbort?.()) { agg.aborted = true; notifyAbort(); return; }
        if (stopped) return;
        const idx = nextIdx++;
        if (idx >= chunks.length) return;
        const { start, slice } = chunks[idx];
        let chunkErrors, chunkLog;
        try {
          const r = await callD365("batchAssociate", { set1, nav1, set2, items: slice, mode, runId });
          if (r?.aborted) { stopped = true; agg.aborted = true; }
          agg.done += r?.done || 0;
          agg.already += r?.already || 0;
          chunkErrors = (r?.errors || []).map(e => ({ ...e, row: (e.row || 0) + start }));
          chunkLog = (r?.log || []).map(e => ({ ...e, row: (e.row || 0) + start }));
        } catch (e) {
          const msg = e?.message || String(e);
          if (/timeout after \d+s/i.test(msg) || /SESSION_EXPIRED/.test(msg) || /message port closed|receiving end does not exist|lost contact with the d365 tab/i.test(msg)) { stopped = true; agg.aborted = true; notifyAbort(); }
          chunkErrors = slice.map((_, i) => ({ row: start + i + 1, msg, payload: "" }));
          chunkLog = slice.map((_, i) => ({ row: start + i + 1, status: "ERROR", msg }));
        }
        if (chunkErrors.length) agg.errors.push(...chunkErrors);
        if (chunkLog.length) agg.log.push(...chunkLog);
        processedRecords += slice.length;
        onProgress?.({ done: Math.min(processedRecords, items.length), total: items.length, errorCount: agg.errors.length, newErrors: chunkErrors, newLog: chunkLog });
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, () => worker()));
    flushNeverSent(agg, chunks, nextIdx, items.length, processedRecords, onProgress);
    return agg;
  },

  // One request per solution: the list's component badge ({ count, capped } — capped at 5,000).
  async getSolutionComponentCount(solutionId) {
    if (!isExtension) return { count: 18, capped: false };
    return callD365("getSolutionComponentCount", { solutionId });
  },

  async getSolutionComponents(solutionId) {
    if (!isExtension) return [
      { id: "c1", type: 1, objectId: "a1b2c3d4-0001", behavior: 0, name: "Account" },
      { id: "c2", type: 1, objectId: "a1b2c3d4-0002", behavior: 0, name: "Contact" },
      { id: "c3", type: 1, objectId: "a1b2c3d4-0003", behavior: 0, name: "Lead" },
      { id: "c4", type: 2, objectId: "b1b2c3d4-0001", behavior: 0, name: "name (Account)" },
      { id: "c5", type: 2, objectId: "b1b2c3d4-0002", behavior: 0, name: "emailaddress1 (Contact)" },
      { id: "c6", type: 2, objectId: "b1b2c3d4-0003", behavior: 0, name: "revenue (Account)" },
      { id: "c7", type: 2, objectId: "b1b2c3d4-0004", behavior: 0, name: "telephone1 (Account)" },
      { id: "c8", type: 9, objectId: "c1c2c3d4-0001", behavior: 0, name: "industrycode" },
      { id: "c9", type: 9, objectId: "c1c2c3d4-0002", behavior: 0, name: "customertypecode" },
      { id: "c10", type: 26, objectId: "d1d2d3d4-0001", behavior: 0, name: "Active Accounts" },
      { id: "c11", type: 26, objectId: "d1d2d3d4-0002", behavior: 0, name: "My Active Contacts" },
      { id: "c12", type: 26, objectId: "d1d2d3d4-0003", behavior: 0, name: "All Leads" },
      { id: "c13", type: 61, objectId: "e1e2e3e4-0001", behavior: 0, name: "new_custom_script.js" },
      { id: "c14", type: 61, objectId: "e1e2e3e4-0002", behavior: 0, name: "new_style.css" },
      { id: "c15", type: 10, objectId: "f1f2f3f4-0001", behavior: 0, name: "account_parent_account (1:N)" },
      { id: "c16", type: 10, objectId: "f1f2f3f4-0002", behavior: 0, name: "contact_customer_accounts (N:1)" },
      { id: "c17", type: 59, objectId: "g1g2g3g4-0001", behavior: 0, name: "Accounts by Industry" },
      { id: "c18", type: 91, objectId: "h1h2h3h4-0001", behavior: 0, name: "ColvioDemo.Plugins.AccountPlugin" },
    ];
    return callD365("getSolutionComponents", { solutionId });
  },

  // ── Translations ──
  async getOrgLanguages() {
    if (!isExtension) return [
      { code: 1033, name: "English" }, { code: 1036, name: "French" }, { code: 1031, name: "German" },
    ];
    const k = cacheKey("orglangs");
    const cached = await cacheGet(k);
    if (cached) return cached;
    const data = await callD365("getOrgLanguages");
    if (data) await cacheSet(k, data, CACHE_TTL.entities);
    return data;
  },

  async getAttributeLabels(logicalName) {
    if (!isExtension) return [
      { logical: "name", type: "String", labels: [{ label: "Account Name", languageCode: 1033 },{ label: "Nom du compte", languageCode: 1036 },{ label: "Firmenname", languageCode: 1031 }], descriptions: [] },
      { logical: "revenue", type: "Money", labels: [{ label: "Annual Revenue", languageCode: 1033 },{ label: "Chiffre d'affaires", languageCode: 1036 },{ label: "Jahresumsatz", languageCode: 1031 }], descriptions: [] },
      { logical: "telephone1", type: "String", labels: [{ label: "Main Phone", languageCode: 1033 },{ label: "Telephone principal", languageCode: 1036 },{ label: "Haupttelefon", languageCode: 1031 }], descriptions: [] },
      { logical: "emailaddress1", type: "String", labels: [{ label: "Email", languageCode: 1033 },{ label: "Courriel", languageCode: 1036 },{ label: "E-Mail", languageCode: 1031 }], descriptions: [] },
      { logical: "address1_city", type: "String", labels: [{ label: "City", languageCode: 1033 },{ label: "Ville", languageCode: 1036 },{ label: "Stadt", languageCode: 1031 }], descriptions: [] },
      { logical: "industrycode", type: "Picklist", labels: [{ label: "Industry", languageCode: 1033 },{ label: "Secteur", languageCode: 1036 },{ label: "Branche", languageCode: 1031 }], descriptions: [] },
      { logical: "statecode", type: "State", labels: [{ label: "Status", languageCode: 1033 },{ label: "Statut", languageCode: 1036 },{ label: "Status", languageCode: 1031 }], descriptions: [] },
      { logical: "numberofemployees", type: "Integer", labels: [{ label: "Employees", languageCode: 1033 },{ label: "Employes", languageCode: 1036 },{ label: "Mitarbeiter", languageCode: 1031 }], descriptions: [] },
      { logical: "websiteurl", type: "String", labels: [{ label: "Website", languageCode: 1033 },{ label: "Site web", languageCode: 1036 },{ label: "Webseite", languageCode: 1031 }], descriptions: [] },
      { logical: "accountnumber", type: "String", labels: [{ label: "Account Number", languageCode: 1033 },{ label: "Numero de compte", languageCode: 1036 },{ label: "Kontonummer", languageCode: 1031 }], descriptions: [] },
    ];
    return callD365("getAttributeLabels", { logicalName });
  },

  async updateAttributeLabel(entityName, attributeName, localizedLabels) {
    if (!isExtension) return { ok: true };
    return callD365("updateAttributeLabel", { entityName, attributeName, localizedLabels });
  },

  // ── Metadata › Columns from file ──
  async getPublishingTargets() {
    if (!isExtension) return { languageCode: 1033, solutions: [{ uniqueName: "Default", name: "Default Solution", prefix: "new", valuePrefix: 10000, publisher: "Default Publisher" }, { uniqueName: "ContosoSales", name: "Contoso Sales", prefix: "contoso", valuePrefix: 12345, publisher: "Contoso" }] };
    return callD365("getPublishingTargets");
  },
  async createColumn({ entity, kind, body, solution }) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 180)); if (/Fail/i.test(body?.SchemaName || body?.Lookup?.SchemaName || "")) throw new Error("Demo: this one fails on purpose."); return { ok: true }; }
    return callD365("createColumn", { entity, kind, body, solution });
  },

  // ── Web Resources module ──
  async getWebResources() {
    if (!isExtension) { await new Promise(r => setTimeout(r, 200)); return demoWebResources(); }
    return callD365("getWebResources");
  },
  async getWebResourceContents(ids) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 150)); return demoWebResourceContents(ids); }
    return callD365("getWebResourceContents", { ids });
  },
  async updateWebResource(id, content, etag = null) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 250)); return demoUpdateWebResource(id, content, etag); }
    return callD365("updateWebResource", { id, content, etag });
  },
  async publishWebResources(ids) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 300)); return { ok: true }; }
    return callD365("publishWebResources", { ids });
  },

  // Metadata › choice values editor (optionSetEdit.js builds the bodies).
  async getOptionSetInfo(entityName, fieldName) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 200)); return demoOptionSetInfo(entityName, fieldName); }
    return callD365("getOptionSetInfo", { entityName, fieldName });
  },
  async optionSetChange(op, body) {
    if (!isExtension) { await new Promise(r => setTimeout(r, 250)); return demoOptionSetChange(op, body); }
    return callD365("optionSetChange", { op, body });
  },
  async publishOptionSet(name) {
    if (!isExtension) return { ok: true };
    return callD365("publishOptionSet", { name });
  },

  async publishEntity(logicalName) {
    if (!isExtension) return { ok: true };
    return callD365("publishEntity", { logicalName });
  },

  // ── User & License Monitor ──
  async getAllUsers() {
    if (!isExtension) return [
      { id: "u1", fullname: "Zakaria Missoum", email: "zakaria@contoso.com", disabled: false, accessMode: 0, accessModeLabel: "Read-Write", calType: 7, calTypeLabel: "Enterprise", buName: "Contoso", buId: "bu1", title: "CRM Admin", createdOn: "2022-03-15T10:00:00Z" },
      { id: "u2", fullname: "Marie Martin", email: "marie@contoso.com", disabled: false, accessMode: 0, accessModeLabel: "Read-Write", calType: 9, calTypeLabel: "Sales", buName: "Contoso FR", buId: "bu2", title: "Sales Manager", createdOn: "2023-06-01T08:00:00Z" },
      { id: "u3", fullname: "Alex Baker", email: "alex@contoso.com", disabled: false, accessMode: 0, accessModeLabel: "Read-Write", calType: 2, calTypeLabel: "Basic", buName: "Contoso UK", buId: "bu3", title: "Sales Rep", createdOn: "2024-01-10T14:30:00Z" },
      { id: "u4", fullname: "Sophie Lefevre", email: "sophie@contoso.com", disabled: true, accessMode: 0, accessModeLabel: "Read-Write", calType: 7, calTypeLabel: "Enterprise", buName: "Contoso FR", buId: "bu2", title: "Consultant", createdOn: "2021-11-08T09:00:00Z" },
      { id: "u5", fullname: "Lucas Moreau", email: "lucas@contoso.com", disabled: false, accessMode: 2, accessModeLabel: "Read", calType: 2, calTypeLabel: "Basic", buName: "Contoso", buId: "bu1", title: "Analyst", createdOn: "2025-02-20T11:00:00Z" },
      { id: "u6", fullname: "Emma Petit", email: "emma@contoso.com", disabled: true, accessMode: 0, accessModeLabel: "Read-Write", calType: 9, calTypeLabel: "Sales", buName: "Contoso UK", buId: "bu3", title: "Account Exec", createdOn: "2023-09-15T16:00:00Z" },
      { id: "u7", fullname: "# D365 Integration", email: "integration@contoso.com", disabled: false, accessMode: 4, accessModeLabel: "Non-Interactive", calType: 0, calTypeLabel: "Full", buName: "Contoso", buId: "bu1", title: "Service Account", createdOn: "2020-01-01T00:00:00Z" },
      { id: "u8", fullname: "Pierre Bernard", email: "pierre@contoso.com", disabled: false, accessMode: 1, accessModeLabel: "Admin", calType: 0, calTypeLabel: "Full", buName: "Contoso", buId: "bu1", title: "System Admin", createdOn: "2020-06-01T08:00:00Z" },
    ];
    // No cache — monitoring tool should always fetch fresh data
    return callD365("getAllUsers");
  },

  async getUserCountsByBu() {
    if (!isExtension) return { b1: 2, b2: 1, b3: 1, b4: 0 };
    return callD365("getUserCountsByBu", {});
  },

  async getUsersByBu(buId) {
    if (!isExtension) {
      const demo = {
        b1: [
          { id: "u1", fullname: "Alice Martin", email: "alice@contoso.com", disabled: false, accessMode: 0, accessModeLabel: "Read-Write", calType: 0, calTypeLabel: "Full", buId: "b1", buName: "Contoso", title: "CFO" },
          { id: "u3", fullname: "Svc Integration", email: "", disabled: false, accessMode: 4, accessModeLabel: "Non-Interactive", calType: 5, calTypeLabel: "Essential", buId: "b1", buName: "Contoso", title: "" },
        ],
        b2: [{ id: "u2", fullname: "Bruno Lefebvre", email: "bruno@contoso.com", disabled: false, accessMode: 0, accessModeLabel: "Read-Write", calType: 0, calTypeLabel: "Full", buId: "b2", buName: "Sales EU", title: "Sales Manager" }],
        b3: [{ id: "u4", fullname: "Old Account", email: "old@contoso.com", disabled: true, accessMode: 0, accessModeLabel: "Read-Write", calType: 0, calTypeLabel: "Full", buId: "b3", buName: "Sales US", title: "" }],
      };
      return demo[buId] || [];
    }
    return callD365("getUsersByBu", { buId });
  },

  // ── Teams module ────────────────────────────────────────────
  // All reads ride the generic query/queryRaw actions — no new content.js surface. Formatted-value
  // annotations (BU / administrator / accessmode / caltype labels) come free on every read.
  // accessOnly=true lazily fetches ONLY access teams: they're created PER RECORD by access-team
  // templates and can number in the tens of thousands, so they load on demand, capped at 500.
  async getTeams(accessOnly = false) {
    if (!isExtension) {
      const FA = "@OData.Community.Display.V1.FormattedValue";
      const mk = (o) => ({ ["_businessunitid_value" + FA]: o.bu, ["_administratorid_value" + FA]: "Alice Martin", isdefault: false, azureactivedirectoryobjectid: null, ...o });
      if (accessOnly) return { more: false, rows: [mk({ teamid: "tm4", name: "Opportunity Fabrikam — access", teamtype: 1, description: "", bu: "Contoso", createdon: "2026-03-02T09:00:00Z" })] };
      return { more: false, rows: [
        mk({ teamid: "tm1", name: "Sales Managers", teamtype: 0, description: "Owns the sales pipeline records", bu: "Sales EU", createdon: "2026-01-15T10:00:00Z" }),
        mk({ teamid: "tm2", name: "SG-D365-PROD-Users", teamtype: 2, description: "Provisioning security group", bu: "Contoso", azureactivedirectoryobjectid: "f3a1c2d4-0000-4111-8222-333344445555", createdon: "2026-02-01T08:00:00Z" }),
        mk({ teamid: "tm3", name: "Contoso", teamtype: 0, isdefault: true, description: "", bu: "Contoso", createdon: "2025-11-20T12:00:00Z" }),
      ] };
    }
    const options = {
      select: "teamid,name,description,teamtype,isdefault,azureactivedirectoryobjectid,createdon,_businessunitid_value,_administratorid_value",
      orderby: "name asc",
      filter: accessOnly ? "teamtype eq 1" : "teamtype ne 1",
    };
    if (accessOnly) options.top = 500;
    const r = await callD365("query", { entitySet: "teams", options });
    // `more` = the server had another page (5000 default). Silently truncating the team list
    // would present the first page as the whole org (review finding) — the UI says so instead.
    return { rows: r?.records || [], more: !!r?.nextLink };
  },

  async getTeamMembers(teamId) {
    if (!isExtension) {
      const FA = "@OData.Community.Display.V1.FormattedValue";
      const u = (id, fullname, email, extra = {}) => ({ systemuserid: id, fullname, internalemailaddress: email, isdisabled: false, ["accessmode" + FA]: "Read-Write", ["caltype" + FA]: "Full", ...extra });
      const demo = {
        tm1: [u("u2", "Bruno Lefebvre", "bruno@contoso.com", { title: "Sales Manager" })],
        tm2: [u("u1", "Alice Martin", "alice@contoso.com", { title: "CFO" }), u("u2", "Bruno Lefebvre", "bruno@contoso.com")],
        tm3: [u("u1", "Alice Martin", "alice@contoso.com"), u("u3", "Svc Integration", "", { ["accessmode" + FA]: "Non-Interactive", ["caltype" + FA]: "Essential" })],
      };
      return { rows: demo[teamId] || [], more: false };
    }
    if (!TEAM_GUID_RE.test(teamId)) throw new Error("Invalid team id");
    // N:N navigation returns a collection, but the query actions wrap any parenthesized path as a
    // single record — the collection lives in records[0].value. First page only (5000): `more`
    // tells the UI to say so instead of presenting a truncated list as complete.
    const r = await callD365("queryRaw", { path: `teams(${teamId})/teammembership_association?$select=systemuserid,fullname,internalemailaddress,domainname,isdisabled,accessmode,caltype,title` });
    const d = r?.records?.[0];
    return { rows: Array.isArray(d?.value) ? d.value : [], more: !!(d && d["@odata.nextLink"]) };
  },

  // ── Storage module ──────────────────────────────────────────
  // Row counts come from RetrieveTotalRecordCount: Dataverse's OWN snapshot (<= 24 h old), so the
  // whole org is a handful of calls, not a scan. Rides queryRaw (zero new content.js surface).
  async getRecordCounts(names, onProgress) {
    if (!isExtension) {
      const demo = { account: 12450, contact: 34200, opportunity: 8730, lead: 15600, incident: 22100, task: 45800, phonecall: 12300, email: 89000, appointment: 7600, annotation: 67000, systemuser: 320, team: 45, businessunit: 8, asyncoperation: 412300, workflowlog: 96400, plugintracelog: 18200, audit: 2350000, activitymimeattachment: 54100, importlog: 3100, duplicaterecord: 900 };
      const counts = {}; const failed = [];
      for (const n of names || []) { if (n in demo) counts[n] = demo[n]; else counts[n] = 0; }
      onProgress?.(1);
      return { counts, failed, calls: 1 };
    }
    const run = async (chunk) => {
      const list = encodeURIComponent("[" + chunk.map(n => "'" + n + "'").join(",") + "]");
      const r = await callD365("queryRaw", { path: `RetrieveTotalRecordCount(EntityNames=@p1)?@p1=${list}` });
      return parseRecordCounts(r?.records?.[0]);
    };
    return countAll({ names, run, onProgress });
  },

  // One aggregate over a file-storage source (whole table when range is null, else createdon
  // range in epoch ms). Throws the server error verbatim — the caller distinguishes the 50k
  // aggregate limit (bisect) from everything else (show).
  async fileStorageAggregate(srcKey, range, grouped) {
    const src = FILE_SOURCES.find(x => x.key === srcKey);
    if (!src) throw new Error("Unknown file source");
    if (!isExtension) {
      const FA = "@OData.Community.Display.V1.FormattedValue";
      const MB = 1024 * 1024;
      const demo = {
        notes: [{ grp: "account", [`grp${FA}`]: "Account", bytes: 420 * MB, files: 1840 }, { grp: "incident", [`grp${FA}`]: "Case", bytes: 185 * MB, files: 2210 }, { grp: "contact", [`grp${FA}`]: "Contact", bytes: 64 * MB, files: 530 }],
        filecols: [{ grp: "account", [`grp${FA}`]: "Account", bytes: 31 * MB, files: 120 }],
        emailatt: [{ grp: "email", [`grp${FA}`]: "Email", bytes: 2150 * MB, files: 54100 }],
      };
      return parseAggRows(grouped ? demo[srcKey] : [{ bytes: demo[srcKey].reduce((a, r) => a + r.bytes, 0), files: demo[srcKey].reduce((a, r) => a + r.files, 0) }], grouped);
    }
    const data = await callD365("fetchXml", { fetchXml: buildFileSumFetch(src, range, grouped) });
    return parseAggRows(data?.records, grouped);
  },

  async getOldestCreatedOn(srcKey) {
    const src = FILE_SOURCES.find(x => x.key === srcKey);
    if (!src || !isExtension) return null;
    const options = { select: "createdon", orderby: "createdon asc", top: 1 };
    if (src.odataFilter) options.filter = src.odataFilter;
    const r = await callD365("query", { entitySet: src.entitySet, options });
    const t = Date.parse(r?.records?.[0]?.createdon);
    return Number.isFinite(t) ? t : null;
  },

  async getTeamRoles(teamId) {
    if (!isExtension) {
      const demo = { tm1: [{ roleid: "r2", name: "Sales Manager" }], tm2: [{ roleid: "r3", name: "Basic User" }, { roleid: "r2", name: "Sales Manager" }], tm3: [] };
      return demo[teamId] || [];
    }
    if (!TEAM_GUID_RE.test(teamId)) throw new Error("Invalid team id");
    const r = await callD365("queryRaw", { path: `teams(${teamId})/teamroles_association?$select=roleid,name` });
    const d = r?.records?.[0];
    return Array.isArray(d?.value) ? d.value : [];
  },

  async getUserRoles(userId) {
    if (!isExtension) return (DEMO_USER_ROLES[userId] || ["r3"]).map(id => ({ id, name: DEMO_ROLE_NAMES[id] }));
    return callD365("getUserRoles", { userId });
  },

  async getUserLastLogin(userId) {
    if (!isExtension) {
      const iso = demoLastLogin(userId);
      return iso ? { date: iso } : null;
    }
    return callD365("getUserLastLogin", { userId });
  },

  // Many users' last logins without a request per user: the oldest access-audit row (past it,
  // "never" is certain), then one aggregate per time window walked backwards (see lastLoginScan.js).
  async getAccessAuditFloor() {
    if (!isExtension) return { floor: new Date(Date.now() - 365 * 86400000).toISOString() };
    return callD365("getAccessAuditFloor");
  },
  async getLastLoginsWindow(from, to) {
    if (!isExtension) {
      const byUser = {};
      for (const id of Object.keys(DEMO_LAST_LOGIN_DAYS)) { const iso = demoLastLogin(id); if (iso && iso >= from && iso < to) byUser[id] = iso; }
      await new Promise(r => setTimeout(r, 120));
      return { byUser, requests: 1, scans: 0 };
    }
    return callD365("getLastLoginsWindow", { from, to });
  },

  // The API meter the content script keeps (requests in the last 5 minutes vs the quota).
  async getApiStats() {
    if (!isExtension) return null;
    return callD365("getApiStats");
  },

  // ── Bulk user settings (Users & Licenses › Bulk settings) ──
  // Reads ride the generic query action (all pages), writes ride the existing update action —
  // no new content.js surface.
  async getSettingsRows(table) {
    const t = SETTINGS_TABLES[table];
    if (!t) throw new Error("Unknown settings table");
    if (!isExtension) return { rows: getDemoSettings().rows(table), more: false };
    return queryAllPages(t.entitySet, { select: selectFor(table) });
  },

  async getTimeZones() {
    if (!isExtension) return getDemoSettings().timeZones();
    return (await queryAllPages("timezonedefinitions", { select: "timezonecode,userinterfacename,standardname,bias,retiredorder" })).rows;
  },

  async getCurrencies() {
    if (!isExtension) return getDemoSettings().currencies();
    return (await queryAllPages("transactioncurrencies", { select: "transactioncurrencyid,currencyname,isocurrencycode,currencysymbol,statecode", orderby: "currencyname asc" })).rows;
  },

  async updateSettingsRow(table, id, body) {
    const t = SETTINGS_TABLES[table];
    if (!t) throw new Error("Unknown settings table");
    if (!isExtension) { await new Promise(r => setTimeout(r, 450)); return getDemoSettings().update(table, id, body); }
    if (!TEAM_GUID_RE.test(id)) throw new Error("Invalid record id");
    return callD365("update", { entitySet: t.entitySet, id, data: body });
  },

  // Direct holders of a role across every business-unit copy (Security Audit's Users tab call),
  // as a Set of lower-case user ids. Roles inherited through a team are not included.
  async getRoleMemberIds(roleName) {
    if (!isExtension) return new Set(Object.keys(DEMO_USER_ROLES).filter(u => DEMO_USER_ROLES[u].some(r => DEMO_ROLE_NAMES[r] === roleName)));
    // every holder, paged to the end (no cap)
    const list = await callD365("getRoleMemberIds", { roleName });
    return new Set((list || []).map(id => String(id).toLowerCase()));
  },

  // ── Record activity ──
  // The writes background.js saw for this org during the browser session (chrome.storage.session).
  async getRecordSaves() {
    if (!isExtension) return [];
    const key = `saves|${getOrgUrl()}`;
    try { return (await chrome.storage.session.get(key))[key] || []; } catch { return []; }
  },
  onRecordSaves(cb) {
    if (!isExtension) return () => {};
    const key = `saves|${getOrgUrl()}`;
    const fn = (changes, area) => { if (area === "session" && changes[key]) cb(changes[key].newValue || []); };
    try { chrome.storage.onChanged.addListener(fn); } catch { return () => {}; }
    return () => { try { chrome.storage.onChanged.removeListener(fn); } catch { /* page closing */ } };
  },
  // A pending "back to the previous trace log setting" for this org: { orgId, prev, at, lastError? }.
  async getTraceRevert() {
    if (!isExtension) return null;
    const key = `traceRevert|${getOrgUrl()}`;
    try { return (await chrome.storage.local.get(key))[key] || null; } catch { return null; }
  },
  async scheduleTraceRevert(job) {
    if (!isExtension) return;
    const org = getOrgUrl();
    await chrome.storage.local.set({ [`traceRevert|${org}`]: job });
    chrome.alarms.create(`colvioTraceRevert|${org}`, { when: job.at });
  },
  async clearTraceRevert() {
    if (!isExtension) return;
    const org = getOrgUrl();
    try { await chrome.storage.local.remove(`traceRevert|${org}`); await chrome.alarms.clear(`colvioTraceRevert|${org}`); } catch { /* nothing scheduled */ }
  },

  // ── Security Audit ──
  async getAllRoles() {
    if (!isExtension) return [
      { id: "r1", rootId: "r1", name: "System Administrator", isManaged: true, isCustom: false, buName: "Contoso" },
      { id: "r2", rootId: "r2", name: "Sales Manager", isManaged: true, isCustom: false, buName: "Contoso" },
      { id: "r3", rootId: "r3", name: "Basic User", isManaged: true, isCustom: false, buName: "Contoso" },
      { id: "r4", rootId: "r4", name: "Custom CRM Admin", isManaged: false, isCustom: true, buName: "Contoso" },
      { id: "r5", rootId: "r5", name: "Custom Sales Rep", isManaged: false, isCustom: true, buName: "Contoso" },
      { id: "r6", rootId: "r6", name: "Marketing User", isManaged: true, isCustom: false, buName: "Contoso" },
    ];
    return callD365("getAllRoles");
  },

  async getRolePrivileges(roleId) {
    if (!isExtension) {
      const SENSITIVE = ["prvDeleteAccount","prvDeleteContact","prvWriteSystemUser","prvDeleteSystemUser","prvAssignRole","prvReadAudit","prvDeleteAudit","prvExportToExcel","prvBulkDelete","prvWriteRole","prvDeleteRole","prvPublishAll","prvImportCustomization"];
      return [
        ...SENSITIVE.map((name, i) => ({ id: `p${i}`, name, accessRight: 2, depth: 8, depthLabel: "Organization", isOrg: true })),
        { id: "p20", name: "prvReadAccount", accessRight: 1, depth: 8, depthLabel: "Organization", isOrg: true },
        { id: "p21", name: "prvWriteAccount", accessRight: 2, depth: 4, depthLabel: "Parent: Child BU", isOrg: false },
        { id: "p22", name: "prvCreateAccount", accessRight: 16, depth: 2, depthLabel: "Business Unit", isOrg: false },
        { id: "p23", name: "prvReadContact", accessRight: 1, depth: 1, depthLabel: "User", isOrg: false },
      ];
    }
    return callD365("getRolePrivileges", { roleId });
  },

  async getRolePrivilegeMatrix(roleId) {
    if (!isExtension) return {
      entities: [
        { entity: "Account", ops: { Create: 2, Read: 8, Write: 4, Delete: 0, Append: 2, AppendTo: 2, Assign: 1, Share: 0 } },
        { entity: "Contact", ops: { Create: 2, Read: 8, Write: 2, Delete: 0, Append: 2, AppendTo: 2, Assign: 0, Share: 0 } },
        { entity: "Opportunity", ops: { Create: 1, Read: 4, Write: 1, Delete: 0, Append: 1, AppendTo: 1, Assign: 0, Share: 0 } },
        { entity: "Incident", ops: { Create: 8, Read: 8, Write: 8, Delete: 8, Append: 8, AppendTo: 8, Assign: 8, Share: 8 } },
        { entity: "SystemUser", ops: { Create: 0, Read: 8, Write: 0, Delete: 0, Append: 0, AppendTo: 0, Assign: 0, Share: 0 } },
      ],
      misc: [
        { id: "m1", name: "prvBulkDelete", depth: 8 },
        { id: "m2", name: "prvExportToExcel", depth: 8 },
        { id: "m3", name: "prvActOnBehalfOfAnotherUser", depth: 0 },
        { id: "m4", name: "prvUseInternetMarketing", depth: 0 },
      ],
    };
    return callD365("getRolePrivilegeMatrix", { roleId });
  },

  // "Has privilege" filter: the org's privilege catalog, then the roles holding one privilege.
  async getPrivilegeCatalog() {
    if (!isExtension) return Object.keys(DEMO_PRIV_GRANTS).map((name, i) => ({ id: `dp${i + 1}`, name, accessRight: 0 }));
    return callD365("getPrivilegeCatalog");
  },

  // Every grant of many roles in one read (the org-wide view) — demo: the same table.
  async getRoleGrants(roleIds) {
    if (!isExtension) {
      const names = Object.keys(DEMO_PRIV_GRANTS);
      const rows = [];
      names.forEach((name, i) => { for (const [roleId, depth] of Object.entries(DEMO_PRIV_GRANTS[name])) rows.push({ roleId, privilegeId: `dp${i + 1}`, mask: depth }); });
      return rows.filter(r => !roleIds || roleIds.includes(r.roleId));
    }
    return callD365("getRoleGrants", { roleIds });
  },

  async getRolesWithPrivilege(privilegeId) {
    if (!isExtension) {
      const name = Object.keys(DEMO_PRIV_GRANTS)[Number(String(privilegeId).slice(2)) - 1];
      return Object.entries(DEMO_PRIV_GRANTS[name] || {}).map(([roleId, depth]) => ({ roleId, mask: depth }));
    }
    return callD365("getRolesWithPrivilege", { privilegeId });
  },

  async getRoleUserCount(roleName) {
    if (!isExtension) return { count: 4 }; // = the demo getRoleUsers list
    return callD365("getRoleUserCount", { roleName });
  },

  async getRoleUsers(roleName, cap) {
    if (!isExtension) return [
      { id: "u1", name: "Alice Martin", email: "alice.martin@contoso.com", domain: "contoso\\alice", disabled: false, accessMode: "Read-Write", accessModeCode: 0, bu: "Contoso" },
      { id: "u2", name: "Bruno Lefebvre", email: "bruno.lefebvre@contoso.com", domain: "contoso\\bruno", disabled: false, accessMode: "Read-Write", accessModeCode: 0, bu: "Sales EU" },
      { id: "u3", name: "Svc Integration", email: "", domain: "app\\svcint", disabled: false, accessMode: "Non-interactive", accessModeCode: 4, bu: "Contoso" },
      { id: "u4", name: "Old Account", email: "old@contoso.com", domain: "contoso\\old", disabled: true, accessMode: "Read-Write", accessModeCode: 0, bu: "Sales US" },
    ];
    return callD365("getRoleUsers", { roleName, cap });
  },

  async getRoleTeamCount(roleName) {
    if (!isExtension) return { count: 2 };
    return callD365("getRoleTeamCount", { roleName });
  },

  async moveUsersToBu(buId, userIds) {
    if (!isExtension) return (userIds || []).map(id => ({ id, ok: true }));
    return callD365("moveUsersToBu", { buId, userIds });
  },
  async assignRoleUsers(roleName, userIds, mode) {
    if (!isExtension) return (userIds || []).map(id => ({ id, ok: true }));
    return callD365("assignRoleUsers", { roleName, userIds, mode });
  },

  async getRoleTeams(roleName) {
    if (!isExtension) return [
      { id: "t1", name: "Sales EU Team", type: "Owner", typeCode: 0, bu: "Sales EU", admin: "Alice Martin", description: "Owner team for the EU sales BU", memberCount: 14 },
      { id: "t2", name: "Support AAD Group", type: "AAD Security Group", typeCode: 2, bu: "Contoso", admin: "Pierre Bernard", description: "", memberCount: 37 },
    ];
    return callD365("getRoleTeams", { roleName });
  },

  // Field security: every profile and field permission, a table's secured columns, a profile's holders.
  async getFieldSecurity() {
    if (!isExtension) return {
      profiles: [
        { id: "fp1", name: "Finance – salaries", description: "Payroll team" },
        { id: "fp2", name: "Sales managers", description: "" },
        { id: "fp3", name: "Support read-only", description: "" },
      ],
      perms: [
        { profileId: "fp1", entity: "contact", column: "new_salary", canread: 4, cancreate: 4, canupdate: 4, canreadunmasked: null },
        { profileId: "fp2", entity: "contact", column: "new_salary", canread: 4, cancreate: 0, canupdate: 0, canreadunmasked: null },
        { profileId: "fp2", entity: "account", column: "creditlimit", canread: 4, cancreate: 4, canupdate: 4, canreadunmasked: null },
        { profileId: "fp3", entity: "account", column: "creditlimit", canread: 4, cancreate: 0, canupdate: 0, canreadunmasked: null },
        { profileId: "fp3", entity: "contact", column: "governmentid", canread: 4, cancreate: 0, canupdate: 0, canreadunmasked: 1 },
      ],
    };
    return callD365("getFieldSecurity");
  },
  async getSecuredColumns(logicalName) {
    if (!isExtension) return ({
      contact: [{ logical: "governmentid", display: "Government ID", type: "String" }, { logical: "new_salary", display: "Salary", type: "Money" }, { logical: "new_medicalnotes", display: "Medical notes", type: "Memo" }],
      account: [{ logical: "creditlimit", display: "Credit Limit", type: "Money" }],
    })[logicalName] || [];
    return callD365("getSecuredColumns", { logicalName });
  },
  async getFieldProfileMembers(profileId) {
    if (!isExtension) return {
      users: [{ id: "u1", name: "Alice Martin", upn: "alice.martin@contoso.com", disabled: false }, { id: "u4", name: "Old Account", upn: "old@contoso.com", disabled: true }],
      teams: [{ id: "t1", name: "Sales EU Team", type: "Owner" }],
    };
    return callD365("getFieldProfileMembers", { profileId });
  },

  async getManyToManyRelationships(logicalName) {
    if (!isExtension) return [
      { schemaName: "accountleads_association", entity1: "account", entity2: "lead", intersectEntity: "accountleads" },
      { schemaName: "listcontact_association", entity1: "list", entity2: "contact", intersectEntity: "listcontact" },
    ];
    const k = cacheKey("m2m", logicalName);
    const cached = await cacheGet(k);
    if (cached) return cached;
    const data = await callD365("getManyToManyRelationships", { logicalName });
    if (data) await cacheSet(k, data, CACHE_TTL.lookups);
    return data;
  },
};
