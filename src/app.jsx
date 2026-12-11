import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { bridge, onSessionExpired, clearSessionExpired } from "./d365-bridge.js";
import { C, setThemeColors, I, DARK, LIGHT, useBP, useKeyboard, Spin, detectExtension, mono, ConfirmHost, confirmAsk } from "./shared.jsx";
import { t, setLocale, getLocale } from "./i18n.js";
import { detectEnv } from "./envDetect.js";
import { demoIsProduction } from "./demoProduction.js";

// ── Components ──
import ConnScreen from "./components/ConnScreen.jsx";
import ExplorerTabs from "./components/ExplorerTabs.jsx";
import Loader from "./components/Loader.jsx";
import CommandPalette from "./components/CommandPalette.jsx";
import WhatsNew from "./components/WhatsNew.jsx";
import { ErrorBoundary } from "./components/ErrorBoundary.jsx";
import ShortcutsPanel from "./components/ShortcutsPanel.jsx";
import OnboardingTour from "./components/OnboardingTour.jsx";
import ScriptConsole from "./components/ScriptConsole.jsx";

// ── Modules opened on demand ──
// Explorer, Loader and Script Console stay in the main bundle (they are mounted from the start and
// kept alive). Every other module is its own chunk: the panel parses less code at start-up, and the
// chunks are fetched in the background right after connection (preloadModules), so opening a module
// later shows it at once, exactly as before.
const MODULE_LOADERS = {
  ShowAllData: () => import("./components/ShowAllData.jsx"),
  MetadataBrowser: () => import("./components/MetadataBrowser.jsx"),
  ApiTesterTabs: () => import("./components/ApiTesterTabs.jsx"),
  LoginHistory: () => import("./components/LoginHistory.jsx"),
  Adoption: () => import("./components/Adoption.jsx"),
  AutomationInventory: () => import("./components/AutomationInventory.jsx"),
  AppInventory: () => import("./components/AppInventory.jsx"),
  EnvVariables: () => import("./components/EnvVariables.jsx"),
  RecycleBin: () => import("./components/RecycleBin.jsx"),
  SystemOps: () => import("./components/SystemOps.jsx"),
  RelationshipGraph: () => import("./components/RelationshipGraph.jsx"),
  SolutionExplorer: () => import("./components/SolutionExplorer.jsx"),
  TranslationManager: () => import("./components/TranslationManager.jsx"),
  HelpTab: () => import("./components/HelpTab.jsx"),
  UserLicenseMonitor: () => import("./components/UserLicenseMonitor.jsx"),
  BusinessUnits: () => import("./components/BusinessUnits.jsx"),
  SecurityAudit: () => import("./components/SecurityAudit.jsx"),
  Teams: () => import("./components/Teams.jsx"),
  Storage: () => import("./components/Storage.jsx"),
  HealthCheck: () => import("./components/HealthCheck.jsx"),
  WebResources: () => import("./components/WebResources.jsx"),
  SchemaViewer: () => import("./components/SchemaViewer.jsx"),
};
const ShowAllData = lazy(MODULE_LOADERS.ShowAllData);
const MetadataBrowser = lazy(MODULE_LOADERS.MetadataBrowser);
const ApiTesterTabs = lazy(MODULE_LOADERS.ApiTesterTabs);
const LoginHistory = lazy(MODULE_LOADERS.LoginHistory);
const Adoption = lazy(MODULE_LOADERS.Adoption);
const AutomationInventory = lazy(MODULE_LOADERS.AutomationInventory);
const AppInventory = lazy(MODULE_LOADERS.AppInventory);
const EnvVariables = lazy(MODULE_LOADERS.EnvVariables);
const RecycleBin = lazy(MODULE_LOADERS.RecycleBin);
const SystemOps = lazy(MODULE_LOADERS.SystemOps);
const RelationshipGraph = lazy(MODULE_LOADERS.RelationshipGraph);
const SolutionExplorer = lazy(MODULE_LOADERS.SolutionExplorer);
const TranslationManager = lazy(MODULE_LOADERS.TranslationManager);
const HelpTab = lazy(MODULE_LOADERS.HelpTab);
const UserLicenseMonitor = lazy(MODULE_LOADERS.UserLicenseMonitor);
const BusinessUnits = lazy(MODULE_LOADERS.BusinessUnits);
const SecurityAudit = lazy(MODULE_LOADERS.SecurityAudit);
const Teams = lazy(MODULE_LOADERS.Teams);
const Storage = lazy(MODULE_LOADERS.Storage);
const HealthCheck = lazy(MODULE_LOADERS.HealthCheck);
const WebResources = lazy(MODULE_LOADERS.WebResources);
const SchemaViewer = lazy(MODULE_LOADERS.SchemaViewer);
let modulesPreloaded = false;
function preloadModules(){
  if (modulesPreloaded) return;
  modulesPreloaded = true;
  const run = () => { for (const load of Object.values(MODULE_LOADERS)) load().catch(() => {}); };
  if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 2000 }); else setTimeout(run, 300);
}

// Environment-type detection lives in envDetect.js (pure, tested) — built on Microsoft's REAL
// OrganizationType enum: a customer PROD reports "Customer" or "Secondary" (the enum has no
// "Production" member), and unknown values fail CLOSED so prod confirmations can't be silenced.

export default function App(){
  const[tab,setTab]=useState("explorer");
  const[connected,setConnected]=useState(false);
  // Requests sent in the last 5 minutes vs Dataverse's per-user quota (the content script keeps the meter).
  const[apiStats,setApiStats]=useState(null);
  const[connecting,setConnecting]=useState(false);
  const[sideOpen,setSideOpen]=useState(false);
  const[theme,setTheme]=useState(()=>{
    let t="dark";
    try{const saved=localStorage.getItem("colvio_theme");if(saved)t=saved;}catch{}
    setThemeColors(t);
    // Set body styles immediately to prevent flash
    document.body.style.background=t==="dark"?DARK.bg:LIGHT.bg;
    document.body.style.color=t==="dark"?DARK.tx:LIGHT.tx;
    return t;
  });
  const toggleTheme=()=>{
    const t=theme==="dark"?"light":"dark";
    setThemeColors(t);
    document.body.style.background=C.bg;
    document.body.style.color=C.tx;
    setTheme(t);
    try{localStorage.setItem("colvio_theme",t);}catch{}
  };
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const handler = (e) => {
      // localStorage can throw in private/blocked contexts — fail open to following the OS theme.
      let saved=null; try{saved=localStorage.getItem("colvio_theme");}catch{}
      if (!saved) setTheme(e.matches ? "dark" : "light");
    };
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);
  const[queryHistory,setQueryHistory]=useState([]);
  const[orgInfo,setOrgInfo]=useState(null);
  const[permissions,setPermissions]=useState(null);
  // false while permissions are still provisional (we connected fail-open on a slow-probe timeout).
  // Restricted ("requires") tabs stay hidden until this flips true, so they never flash-then-vanish
  // for non-admins. The common path (probe wins the race) sets it true immediately = no delay.
  const[permsConfirmed,setPermsConfirmed]=useState(false);
  const[expired,setExpired]=useState(false);
  const[,setLocaleState]=useState(getLocale());// value unused, setter triggers re-render on locale change
  const[showShortcuts,setShowShortcuts]=useState(false);
  const[showPalette,setShowPalette]=useState(false);
  const[orgFeatures,setOrgFeatures]=useState(null); // org-level switches: audit, traces, recycle bin
  const[loaderBusy,setLoaderBusy]=useState(false);  // true while a Data Loader import is running
  const bp=useBP();
  useKeyboard("/",()=>setShowShortcuts(s=>!s),[]);
  useKeyboard("k",()=>setShowPalette(s=>!s),[]);

  useEffect(() => onSessionExpired(() => setExpired(true)), []);

  // Apps module "Open in Explorer": switch to the Explorer tab — the active query tab
  // (kept mounted) consumes window.__colvioPendingQuery and applies the view's FetchXML.
  useEffect(()=>{
    const h=()=>setTab("explorer");
    window.addEventListener("colvio:open-fetchxml",h);
    return()=>window.removeEventListener("colvio:open-fetchxml",h);
  },[]);

  // ── Auto-connect if running as Chrome extension ──
  useEffect(() => {
    const ext = detectExtension();
    if (ext.isExtension && ext.orgUrl) {
      const orgName = new URL(ext.orgUrl).hostname.split(".")[0];
      const region = new URL(ext.orgUrl).hostname.split(".")[1] || "crm";
      const env = detectEnv(ext.orgUrl, ext.organizationType);
      const info = {
        orgUrl: ext.orgUrl,
        orgName,
        region,
        isProduction: env.isProduction,
        envLabel: env.label,
        envSource: env.source,
        organizationType: ext.organizationType,
        environmentId: ext.environmentId,
        organizationFriendlyName: ext.organizationFriendlyName,
        organizationVersion: ext.organizationVersion,
        isExtension: true,
      };
      setOrgInfo(info);
      // Authoritative env badge: detectExtension only knows the URL, so organizationType was
      // ALWAYS undefined here and the badge ran on pure hostname heuristics — a prod org with
      // "test"/"demo" in its name skipped the production confirmations (audit finding). Fetch the
      // real OrganizationType (RetrieveCurrentOrganization, non-blocking) and upgrade the badge.
      bridge.getContext().then(ctx => {
        if (!ctx?.organizationType) return;
        const env2 = detectEnv(ext.orgUrl, ctx.organizationType);
        setOrgInfo(prev => prev ? {
          ...prev,
          isProduction: env2.isProduction, envLabel: env2.label, envSource: env2.source,
          organizationType: ctx.organizationType,
          environmentId: ctx.environmentId ?? prev.environmentId,
          organizationFriendlyName: ctx.organizationFriendlyName ?? prev.organizationFriendlyName,
          organizationVersion: ctx.organizationVersion ?? prev.organizationVersion,
        } : prev);
      }).catch(() => { /* heuristic badge stays — old orgs without the function */ });
      setConnecting(true); // show "Connecting to <org>…" (not the manual/Demo connect screen) while probing

      // First paint normally waits on checkPermissions() so restricted tabs never flash. But a
      // cold tab / slow org can make that probe take several seconds, leaving the user staring at
      // the connect screen. So we race it against a short timeout: if the probe wins we get exact
      // permissions (no flash); if the timeout wins we connect fail-open NOW and tighten the
      // permissions as soon as the probe lands. Admins (the common case) hold every probed
      // privilege, so fail-open === real perms and nothing flashes regardless.
      const FAIL_OPEN = { canReadAudit: true, canReadSolutions: true, canReadAllUsers: true, canPublish: true };
      let settled = false;
      const go = (perms, confirmed) => {
        if (settled) return;
        settled = true;
        setPermissions(perms);
        setPermsConfirmed(confirmed); // provisional fail-open (timeout) stays false → restricted tabs hidden until probe lands
        setConnecting(false);
        setConnected(true);
        // Deferred, cached, non-blocking: publish privilege (3 chained calls) and the
        // org-feature switches must never delay the first paint of the tab bar.
        bridge.checkPublishPrivilege().then(canPublish => setPermissions(p => ({ ...p, canPublish }))).catch(() => {});
        bridge.getOrgFeatures().then(setOrgFeatures).catch(() => {});
      };
      const timer = setTimeout(() => go(FAIL_OPEN, false), 2500);
      bridge.checkPermissions().then(perms => {
        clearTimeout(timer);
        if (settled) {
          // Probe landed after we already connected fail-open → tighten the read gates, but
          // preserve the deferred canPublish (checkPublishPrivilege may have refined it already).
          setPermissions(p => ({ ...p, canReadAudit: perms.canReadAudit, canReadSolutions: perms.canReadSolutions, canReadAllUsers: perms.canReadAllUsers, canBypassPlugins: perms.canBypassPlugins }));
          setPermsConfirmed(true); // exact perms known now → reveal the tabs the user is actually allowed
        } else go(perms, true);
      }).catch(() => {
        clearTimeout(timer);
        // Probes failed entirely → we genuinely can't tell, so fail open (D365 still enforces server-side).
        if (settled) setPermsConfirmed(true); else go(FAIL_OPEN, true);
      });
    }
  }, []);

  // Several Colvio panels can be open, one per environment: the tab title says which.
  useEffect(() => {
    if (!orgInfo?.orgName) return;
    document.title = `${orgInfo.isProduction ? "PROD · " : ""}${orgInfo.orgName} · Colvio`;
  }, [orgInfo?.orgName, orgInfo?.isProduction]);

  // This Colvio brought back from another tab of its environment (the icon's right-click menu): the
  // panel follows that tab — the record open there is what Show All Data picks up — and its URL
  // keeps it, so a reload stays on it. Messages for another environment's panel, or for another
  // Colvio tab of this environment, are ignored.
  const selfTabId = useRef(null);
  useEffect(() => {
    try { chrome.tabs?.getCurrent?.((tb) => { void chrome.runtime.lastError; selfTabId.current = tb?.id ?? null; }); } catch { /* not in a tab */ }
  }, []);
  useEffect(() => {
    if (!orgInfo?.isExtension || typeof chrome === "undefined" || !chrome.runtime?.onMessage) return undefined;
    const onRebind = (msg) => {
      if (!msg || !msg.__colvioRebind || msg.orgUrl !== orgInfo.orgUrl) return;
      if (msg.panelTabId != null && selfTabId.current != null && msg.panelTabId !== selfTabId.current) return;
      try {
        const u = new URL(window.location.href);
        u.searchParams.set("tabId", String(msg.tabId));
        window.history.replaceState(window.history.state, "", u);
      } catch { /* keep the previous tab: the relay still checks the org */ }
      window.dispatchEvent(new CustomEvent("colvio:rebound", { detail: { tabId: msg.tabId } }));
    };
    chrome.runtime.onMessage.addListener(onRebind);
    return () => chrome.runtime.onMessage.removeListener(onRebind);
  }, [orgInfo?.isExtension, orgInfo?.orgUrl]);

  const addHistory=(q,mode)=>setQueryHistory(h=>[{query:q,mode:mode||"builder",time:new Date().toLocaleTimeString(),id:Date.now()},...h.slice(0,19)]);

  const handleManualConnect = () => {
    setConnecting(true);
    setTimeout(() => {
      setConnecting(false);
      // a sandbox — unless the demo's opt-in production flag is set (demoProduction.js; never in the extension)
      let store = null;
      try { store = window.localStorage; } catch { /* storage blocked: a sandbox */ }
      setOrgInfo({ orgUrl: "https://demo.crm4.dynamics.com", orgName: "demo", region: "crm4", isProduction: demoIsProduction(bridge.isExtension, store), isExtension: false });
      setPermissions({ canReadAudit: true, canReadSolutions: true, canReadAllUsers: true, canBypassPlugins: true, canPublish: true });
      setPermsConfirmed(true); // demo permissions are final — without this, every "requires" tab stays hidden in demo mode
      setConnected(true);
    }, 1500);
  };

  // Tabs are grouped into three mental buckets — daily DATA work, DEVELOP & model, ADMIN &
  // governance — in decreasing frequency of use. The sidebar renders a small caption when the
  // section changes; a caption disappears with its tabs when permissions hide the whole group.
  const allTabs=[
    {id:"explorer",section:"data",label:t("nav.explorer"),desc:t("nav.explorer.desc"),icon:<I.Search/>},
    {id:"loader",section:"data",label:t("nav.loader"),desc:t("nav.loader.desc"),icon:<I.Upload/>},
    {id:"recyclebin",section:"data",label:t("nav.recyclebin"),desc:t("nav.recyclebin.desc"),icon:<I.Trash/>,featureOff:!!(orgFeatures&&orgFeatures.recycleBin&&!orgFeatures.recycleBin.enabled&&!orgFeatures.recycleBin.unknown)},
    {id:"show",section:"data",label:t("nav.show"),desc:t("nav.show.desc"),icon:<I.Eye/>},
    {id:"apitester",section:"develop",label:t("nav.apitester"),desc:t("nav.apitester.desc"),icon:<I.Zap/>},
    {id:"script",section:"develop",label:t("nav.script"),desc:t("nav.script.desc"),icon:<I.Play/>},
    {id:"metadata",section:"develop",label:t("nav.metadata"),desc:t("nav.metadata.desc"),icon:<I.Grid/>},
    {id:"automation",section:"develop",label:t("nav.automation"),desc:t("nav.automation.desc"),icon:<I.Zap/>,requires:"canReadSolutions"},
    {id:"apps",section:"develop",label:t("nav.apps"),desc:t("nav.apps.desc"),icon:<I.Grid/>},
    {id:"graph",section:"develop",label:t("nav.graph"),desc:t("nav.graph.desc"),icon:<I.Link/>},
    {id:"schema",section:"develop",label:t("nav.schema"),desc:t("nav.schema.desc"),icon:<I.Grid/>},
    {id:"solutions",section:"develop",label:t("nav.solutions"),desc:t("nav.solutions.desc"),icon:<I.Database/>,requires:"canReadSolutions"},
    {id:"envvars",section:"develop",label:t("nav.envvars"),desc:t("nav.envvars.desc"),icon:<I.Zap/>,requires:"canReadSolutions"},
    {id:"webres",section:"develop",label:t("nav.webres"),desc:t("nav.webres.desc"),icon:<I.Clipboard/>,requires:"canReadSolutions"},
    {id:"translations",section:"develop",label:t("nav.translations"),desc:t("nav.translations.desc"),icon:<I.Clipboard/>,requires:"canReadSolutions"},
    {id:"licenses",section:"admin",label:t("nav.licenses"),desc:t("nav.licenses.desc"),icon:<I.Users/>,requires:"canReadAllUsers"},
    {id:"bu",section:"admin",label:t("nav.bu"),desc:t("nav.bu.desc"),icon:<I.Link/>,requires:"canReadAllUsers"},
    {id:"security",section:"admin",label:t("nav.security"),desc:t("nav.security.desc"),icon:<I.Shield/>,requires:"canReadAllUsers"},
    {id:"teams",section:"admin",label:t("nav.teams"),desc:t("nav.teams.desc"),icon:<I.Users/>,requires:"canReadAllUsers"},
    {id:"adoption",section:"admin",label:t("nav.adoption"),desc:t("nav.adoption.desc"),icon:<I.Users/>,requires:"canReadAudit",featureOff:orgFeatures?orgFeatures.auditEnabled===false:false},
    {id:"logins",section:"admin",label:t("nav.logins"),desc:t("nav.logins.desc"),icon:<I.Clock/>,requires:"canReadAudit",featureOff:orgFeatures?orgFeatures.auditEnabled===false:false},
    {id:"storage",section:"admin",label:t("nav.storage"),desc:t("nav.storage.desc"),icon:<I.Database/>,requires:"canReadAllUsers"},
    {id:"health",section:"admin",label:t("nav.health"),desc:t("nav.health.desc"),icon:<I.Shield/>,requires:"canReadAllUsers"},
    {id:"ops",section:"admin",label:t("nav.ops"),desc:t("nav.ops.desc"),icon:<I.Zap/>,requires:"canReadAllUsers"},
    {id:"help",label:t("nav.help"),desc:t("nav.help.desc"),icon:<I.Help/>},
  ];
  // Restricted tabs appear only once permissions are CONFIRMED — during the provisional fail-open
  // window (slow-probe timeout) they stay hidden, so a non-admin never sees them flash then vanish
  // (and so can never click into a tab that's about to 403).
  const tabs=allTabs.filter(t=>!t.requires||(permsConfirmed&&permissions?.[t.requires]));
  // If the active tab is no longer permitted (e.g. permissions tightened after a provisional connect),
  // bounce to the first allowed tab instead of leaving its content mounted to throw a raw 403.
  useEffect(()=>{
    if(connected&&tab&&!tabs.some(tb=>tb.id===tab)) setTab(tabs[0]?.id||"explorer");
    // deps intentionally partial (load-once semantics)
  },[connected,permsConfirmed,permissions,orgFeatures,tab]);
  useEffect(()=>{
    if(!connected||!orgInfo?.isExtension) return undefined;
    let alive=true;
    const tick=()=>bridge.getApiStats().then(s=>{if(alive&&s)setApiStats(s);}).catch(()=>{});
    tick();
    const id=setInterval(tick,5000);
    return ()=>{alive=false;clearInterval(id);};
  },[connected,orgInfo?.isExtension]);
  const paletteActions=[
    {label:t("palette.a_theme"),hint:"dark / light",icon:"🌓",run:toggleTheme},
    {label:t("palette.a_lang"),hint:"EN ⇄ FR",icon:"🌐",run:()=>{const next=getLocale()==="en"?"fr":"en";setLocale(next);setLocaleState(next);}},
    {label:t("palette.a_shortcuts"),hint:"Ctrl+/",icon:"⌨",run:()=>setShowShortcuts(true)},
  ];

  // Once connected, fetch the on-demand modules in the background (see preloadModules).
  useEffect(()=>{if(connected)preloadModules();},[connected]);
  if(!connected) return (<ConnScreen onConnect={handleManualConnect} connecting={connecting} bp={bp} orgName={orgInfo?.orgName}/>);

  return(
    <div style={{display:"flex",height:"100vh",background:C.bg,color:C.tx,fontFamily:"'DM Sans','Segoe UI',system-ui,sans-serif",fontSize:15}}>
      <CommandPalette open={showPalette} onClose={()=>setShowPalette(false)} tabs={tabs} onNavigate={setTab} actions={paletteActions}/>
      <WhatsNew/>
      <ConfirmHost/>
      {expired && (
        <div style={{position:"fixed",top:0,left:0,right:0,zIndex:200,background:C.rd,color:"white",padding:"10px 20px",display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:14}}>
          <span>{t("session.expired")}</span>
          <button onClick={()=>{window.open(orgInfo?.orgUrl||"https://dynamics.com","_blank");clearSessionExpired();setExpired(false);}} style={{background:C.sf,color:C.rd,border:"none",borderRadius:4,padding:"4px 12px",cursor:"pointer",fontWeight:600}}>{t("session.reconnect")}</button>
        </div>
      )}
      {bp.mobile&&sideOpen&&<div onClick={()=>setSideOpen(false)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,.5)",zIndex:99}}/>}
      {/* Sidebar */}
      <div style={{width:bp.mobile?"85vw":200,background:C.sf,borderRight:`1px solid ${C.bd}`,display:"flex",flexDirection:"column",flexShrink:0,...(bp.mobile?{position:"fixed",top:0,left:0,bottom:0,zIndex:100,transform:sideOpen?"translateX(0)":"translateX(-100%)",transition:"transform .25s ease",maxWidth:280}:{})}}>
        <div style={{padding:"14px 12px",borderBottom:`1px solid ${C.bd}`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <img src="icons/icon128.png" alt="Colvio" style={{width:26,height:26,borderRadius:7}}/>
            <div><div style={{fontWeight:700,fontSize:15}}>Colvio</div><div style={{fontSize:11,color:C.txd}}>for Dataverse</div></div>
          </div>
          {bp.mobile&&<button onClick={()=>setSideOpen(false)} style={{background:"none",border:"none",color:C.txm,cursor:"pointer"}}><I.X/></button>}
        </div>
        <div style={{padding:"8px 6px",flex:1,overflow:"auto"}}>
          {(()=>{
            // Section captions appear when the (visible) section changes — permission filtering
            // already happened in `tabs`, so a fully hidden group takes its caption with it.
            const out=[];let last=null;
            for(const tb of tabs){
              if(tb.section&&tb.section!==last) out.push(
                <div key={"sec-"+tb.section} style={{padding:out.length?"12px 9px 3px":"2px 9px 3px",fontSize:10,fontWeight:700,letterSpacing:"1.2px",color:C.txd,textTransform:"uppercase"}}>{t("nav.section."+tb.section)}</div>
              );
              if(tb.section) last=tb.section;
              out.push(
                <button key={tb.id} onClick={()=>{setTab(tb.id);setSideOpen(false);}} title={tb.featureOff?t("featuregate.tab_tooltip"):undefined} style={{width:"100%",display:"flex",alignItems:"center",gap:7,padding:"8px 9px",border:"none",borderRadius:6,cursor:"pointer",marginBottom:2,transition:"all .12s",background:tab===tb.id?C.sfa:"transparent",color:tab===tb.id?C.tx:C.txm,opacity:tb.featureOff?0.55:1}}>
                  <span style={{color:tab===tb.id?C.cy:C.txd,flexShrink:0}}>{tb.icon}</span>
                  <div style={{textAlign:"left",minWidth:0}}><div style={{fontSize:14,fontWeight:tab===tb.id?600:400}}>{tb.label}{tb.featureOff&&<span style={{marginLeft:6,fontSize:9,verticalAlign:"middle",color:C.yw}}>●</span>}</div><div style={{fontSize:11,color:C.txd,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{tb.featureOff?t("featuregate.tab_desc"):tb.desc}</div></div>
                </button>
              );
            }
            return out;
          })()}
          {/* Query history */}
          {queryHistory.length>0&&<div style={{marginTop:12,borderTop:`1px solid ${C.bd}`,paddingTop:8}}>
            <div style={{display:"flex",alignItems:"center",gap:4,padding:"0 8px",marginBottom:4}}><I.Clock/><span style={{fontSize:12,color:C.txd,fontWeight:600}}>{t("sidebar.history")}</span></div>
            {queryHistory.slice(0,5).map(h=>(
              <button key={h.id} onClick={()=>{setTab("explorer");}} style={{width:"100%",textAlign:"left",padding:"4px 8px",border:"none",borderRadius:4,cursor:"pointer",background:"transparent",color:C.txd,fontSize:12,...mono,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",marginBottom:1}} title={h.query}>{h.time} — {h.query.substring(0,30)}...</button>
            ))}
          </div>}
        </div>
        {/* Environment + API status */}
        <div style={{padding:"8px 12px",borderTop:`1px solid ${C.bd}`,fontSize:12}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:4}}>
            <div style={{display:"flex",alignItems:"center",gap:4}}><div style={{width:6,height:6,borderRadius:"50%",background:C.gn}}/>
              <span style={{color:C.txm}}>{orgInfo?.isExtension ? t("sidebar.extension") : t("sidebar.standalone")}</span>
            </div>
            {orgInfo?.isProduction
              ? <span title={`Detected via ${orgInfo?.envSource==="api"?"Microsoft API (OrganizationType="+orgInfo?.organizationType+")":"URL pattern matching"}`} style={{padding:"3px 10px",borderRadius:4,fontSize:13,fontWeight:700,background:C.rd+"22",color:C.rd,border:`1px solid ${C.rd}55`,letterSpacing:1,cursor:"help"}}>⚠ {orgInfo?.envLabel||"PROD"}</span>
              : <span title={`Detected via ${orgInfo?.envSource==="api"?"Microsoft API (OrganizationType="+orgInfo?.organizationType+")":"URL pattern matching"}`} style={{padding:"3px 10px",borderRadius:4,fontSize:13,fontWeight:700,background:C.gn+"22",color:C.gn,border:`1px solid ${C.gn}55`,letterSpacing:1,cursor:"help"}}>{orgInfo?.envLabel||"SANDBOX"}</span>
            }
          </div>
          <div style={{color:C.txd,marginBottom:3,...mono,fontSize:11}}>{orgInfo?.orgName || "demo"}.{orgInfo?.region || "crm4"}.dynamics.com</div>
          <div style={{display:"flex",justifyContent:"space-between",color:C.txd}}>
            <span title="Requests Colvio sent to this environment in the last 5 minutes, against Dataverse's service protection quota (per user). Above 90 % Colvio waits for the window to slide instead of being refused." style={{cursor:"help"}}>{t("footer.api_calls")} (5 min)</span>
            <span style={{color:apiStats?(apiStats.last5min>=apiStats.paceAt?C.rd:apiStats.last5min>=apiStats.limit*0.6?C.yw:C.gn):C.txd,...mono}} title={apiStats?.pacedMs?`Paced for ${Math.round(apiStats.pacedMs/1000)} s this session to stay under the quota`:undefined}>{apiStats?`${apiStats.last5min.toLocaleString()} / ${apiStats.limit.toLocaleString()}`:"— / 6,000"}</span>
          </div>
          <button onClick={async()=>{await bridge.clearCache();window.location.reload();}} style={{marginTop:6,width:"100%",padding:"3px 0",background:"transparent",border:`1px dashed ${C.bd}`,borderRadius:3,color:C.txd,cursor:"pointer",fontSize:10}}>🔄 {t("footer.clear_cache")}</button>
        </div>
      </div>
      {/* Main */}
      <div style={{flex:1,display:"flex",flexDirection:"column",overflow:"hidden",minWidth:0}}>
        <div style={{height:42,borderBottom:`1px solid ${C.bd}`,display:"flex",alignItems:"center",padding:"0 12px",gap:8,flexShrink:0}}>
          {bp.mobile&&<button onClick={()=>setSideOpen(true)} style={{background:"none",border:"none",color:C.txm,cursor:"pointer",padding:4}}><I.Menu/></button>}
          {/* Global search */}
          <div style={{flex:1,maxWidth:400,position:"relative"}}>
            <input readOnly placeholder={t("sidebar.search_placeholder")} onFocus={()=>setShowPalette(true)} onClick={()=>setShowPalette(true)} title="Open the command palette (Ctrl+K)" style={{width:"100%",padding:"5px 10px 5px 30px",background:C.sfh,border:"none",borderRadius:6,color:C.tx,fontSize:13,outline:"none",boxSizing:"border-box",cursor:"pointer"}}/>
            <span style={{position:"absolute",left:9,top:"50%",transform:"translateY(-50%)",color:C.txd}}><I.Search s={13}/></span>
          </div>
          <div style={{flex:1}}/>
          <span style={{fontSize:12,color:C.txd,...mono}}>{t("explorer.execute_hint")}</span>
        </div>
        <div style={{flex:1,overflow:"auto",paddingBottom:48}}>{/* room for the fixed ? / FR / theme buttons */}
          {/* Explorer stays mounted (never unmounts) so queries persist across tab switches.
              ExplorerTabs adds browser-style query tabs — several queries open at once, run one at a time to compare. */}
          <div style={{display:tab==="explorer"?"block":"none",height:"100%"}}><ErrorBoundary><ExplorerTabs bp={bp} addHistory={addHistory} orgInfo={orgInfo} theme={theme}/></ErrorBoundary></div>
          <div style={{position:"fixed",bottom:12,right:12,zIndex:50,display:"flex",gap:6}}>
            <button onClick={()=>setShowShortcuts(true)} style={{padding:"6px 10px",background:C.sf,border:`1px solid ${C.bd}`,borderRadius:8,color:C.txd,cursor:"pointer",fontSize:12,boxShadow:"0 2px 8px rgba(0,0,0,.3)",fontWeight:700}} title="Ctrl+/">?</button>
            <button onClick={()=>{const next=getLocale()==="en"?"fr":"en";setLocale(next);setLocaleState(next);}} style={{padding:"6px 12px",background:C.sf,border:`1px solid ${C.bd}`,borderRadius:8,color:C.txm,cursor:"pointer",fontSize:12,boxShadow:"0 2px 8px rgba(0,0,0,.3)",fontWeight:600}}>{getLocale()==="en"?"FR":"EN"}</button>
            <button onClick={toggleTheme} style={{padding:"6px 12px",background:C.sf,border:`1px solid ${C.bd}`,borderRadius:8,color:C.txm,cursor:"pointer",fontSize:12,boxShadow:"0 2px 8px rgba(0,0,0,.3)",display:"flex",alignItems:"center",gap:4}} title="Toggle theme">{theme==="dark"?"\u2600\uFE0F "+t("theme.light"):"\uD83C\uDF19 "+t("theme.dark")}</button>
          </div>
          {showShortcuts&&<ShortcutsPanel onClose={()=>setShowShortcuts(false)}/>}
          <OnboardingTour/>
          {tab==="apitester"&&<ErrorBoundary><Suspense fallback={null}><ApiTesterTabs bp={bp} orgInfo={orgInfo} theme={theme}/></Suspense></ErrorBoundary>}
          {tab==="show"&&<ErrorBoundary><Suspense fallback={null}><ShowAllData bp={bp} orgInfo={orgInfo} theme={theme} orgFeatures={orgFeatures} permissions={permissions}/></Suspense></ErrorBoundary>}
          {tab==="metadata"&&<ErrorBoundary><Suspense fallback={null}><MetadataBrowser bp={bp} orgInfo={orgInfo} theme={theme}/></Suspense></ErrorBoundary>}
          {tab==="automation"&&<ErrorBoundary><Suspense fallback={null}><AutomationInventory bp={bp} orgInfo={orgInfo}/></Suspense></ErrorBoundary>}
          {tab==="apps"&&<ErrorBoundary><Suspense fallback={null}><AppInventory bp={bp} orgInfo={orgInfo}/></Suspense></ErrorBoundary>}
          {tab==="envvars"&&<ErrorBoundary><Suspense fallback={null}><EnvVariables bp={bp} orgInfo={orgInfo}/></Suspense></ErrorBoundary>}
          {tab==="logins"&&<ErrorBoundary><Suspense fallback={null}><LoginHistory bp={bp} orgInfo={orgInfo} theme={theme} orgFeatures={orgFeatures}/></Suspense></ErrorBoundary>}
          {tab==="adoption"&&<ErrorBoundary><Suspense fallback={null}><Adoption bp={bp} orgInfo={orgInfo} theme={theme} orgFeatures={orgFeatures}/></Suspense></ErrorBoundary>}
          {/* Loader stays MOUNTED (display toggle, like Explorer) so switching nav tabs during an
              import never unmounts it — the run keeps its progress, log and result, and you can
              come back to Cancel or Rollback. Conditional rendering would lose all of that. */}
          <div style={{display:tab==="loader"?"block":"none",height:"100%"}}><ErrorBoundary><Loader bp={bp} orgInfo={orgInfo} theme={theme} permissions={permissions} onBusyChange={setLoaderBusy}/></ErrorBoundary></div>
          {tab==="recyclebin"&&<ErrorBoundary><Suspense fallback={null}><RecycleBin bp={bp} orgInfo={orgInfo} theme={theme}/></Suspense></ErrorBoundary>}
          {tab==="ops"&&<ErrorBoundary><Suspense fallback={null}><SystemOps bp={bp} orgInfo={orgInfo} theme={theme} permissions={permissions} orgFeatures={orgFeatures}/></Suspense></ErrorBoundary>}
          {tab==="graph"&&<ErrorBoundary><Suspense fallback={null}><RelationshipGraph bp={bp} orgInfo={orgInfo} theme={theme}/></Suspense></ErrorBoundary>}
          {tab==="schema"&&<ErrorBoundary><Suspense fallback={null}><SchemaViewer bp={bp} orgInfo={orgInfo} theme={theme}/></Suspense></ErrorBoundary>}
          {tab==="solutions"&&<ErrorBoundary><Suspense fallback={null}><SolutionExplorer bp={bp} orgInfo={orgInfo} theme={theme}/></Suspense></ErrorBoundary>}
          {tab==="translations"&&<ErrorBoundary><Suspense fallback={null}><TranslationManager bp={bp} orgInfo={orgInfo} theme={theme} canPublish={permissions?.canPublish!==false}/></Suspense></ErrorBoundary>}
          {tab==="licenses"&&<ErrorBoundary><Suspense fallback={null}><UserLicenseMonitor bp={bp} orgInfo={orgInfo} theme={theme}/></Suspense></ErrorBoundary>}
          {tab==="bu"&&<ErrorBoundary><Suspense fallback={null}><BusinessUnits bp={bp} orgInfo={orgInfo} theme={theme} permissions={permissions} orgFeatures={orgFeatures}/></Suspense></ErrorBoundary>}
          {tab==="security"&&<ErrorBoundary><Suspense fallback={null}><SecurityAudit bp={bp} orgInfo={orgInfo} theme={theme}/></Suspense></ErrorBoundary>}
          {tab==="teams"&&<ErrorBoundary><Suspense fallback={null}><Teams bp={bp} orgInfo={orgInfo} theme={theme}/></Suspense></ErrorBoundary>}
          {tab==="storage"&&<ErrorBoundary><Suspense fallback={null}><Storage bp={bp} orgInfo={orgInfo} theme={theme}/></Suspense></ErrorBoundary>}
          {tab==="health"&&<ErrorBoundary><Suspense fallback={null}><HealthCheck bp={bp} orgInfo={orgInfo}/></Suspense></ErrorBoundary>}
          {tab==="webres"&&<ErrorBoundary><Suspense fallback={null}><WebResources bp={bp} orgInfo={orgInfo}/></Suspense></ErrorBoundary>}
          {/* Script Console stays MOUNTED (like Loader): leaving the tab mid-run must not kill the
              script's sandbox, its streamed output or the journal it is building. */}
          <div style={{display:tab==="script"?"block":"none",height:"100%"}}><ErrorBoundary><ScriptConsole bp={bp} orgInfo={orgInfo}/></ErrorBoundary></div>
          {tab==="help"&&<Suspense fallback={null}><HelpTab bp={bp} theme={theme} onShowShortcuts={()=>setShowShortcuts(true)} onRestartTour={async()=>{if(loaderBusy&&!(await confirmAsk("A Data Loader import is still running. Restarting the tour reloads Colvio and abandons the import (no result, no rollback). Continue?",{title:"Restart the tour?",ok:"Restart",danger:true})))return;try{localStorage.removeItem("colvio_tour_done");}catch{}window.location.reload();}}/></Suspense>}
        </div>
      </div>
      <style>{`
        @keyframes spin{to{transform:rotate(360deg)}}
        ::placeholder{color:${C.txd}}
        input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid ${C.vi};outline-offset:-1px}
        *{scrollbar-width:auto;scrollbar-color:${C.txm}55 ${C.bg}}
        ::-webkit-scrollbar{width:10px;height:10px}
        ::-webkit-scrollbar-track{background:${C.bg}}
        ::-webkit-scrollbar-thumb{background:${C.txm}44;border-radius:5px;border:2px solid ${C.bg}}
        ::-webkit-scrollbar-thumb:hover{background:${C.txm}88}
        ::-webkit-scrollbar-corner{background:${C.bg}}
      `}</style>
    </div>
  );
}
