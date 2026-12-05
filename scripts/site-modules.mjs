// The website's module pages: one per sidebar module of the panel, in its order.
// scenes = the deep-dive video scenes (tools/video/deep/<scene>.mjs) whose chapters make the page.
// System Ops has no scene (it needs a real org): its page uses the text below and a plain screenshot.
export const SITE_MODULES = [
  { id: "explorer", slug: "data-explorer", group: "data", name: { en: "Data Explorer", fr: "Data Explorer" }, scenes: ["explorer", "sqlpower"] },
  { id: "loader", slug: "data-loader", group: "data", name: { en: "Data Loader", fr: "Data Loader" }, scenes: ["loader", "association"] },
  { id: "recyclebin", slug: "recycle-bin", group: "data", name: { en: "Recycle Bin", fr: "Corbeille" }, scenes: ["recyclebin"] },
  { id: "show", slug: "show-all-data", group: "data", name: { en: "Show All Data", fr: "Show All Data" }, scenes: ["showalldata", "access"] },
  { id: "apitester", slug: "api-tester", group: "develop", name: { en: "API Tester", fr: "API Tester" }, scenes: ["apitester"] },
  { id: "script", slug: "script-console", group: "develop", name: { en: "Script Console", fr: "Script Console" }, scenes: ["script"] },
  { id: "metadata", slug: "metadata", group: "develop", name: { en: "Metadata", fr: "Métadonnées" }, scenes: ["metadata", "datamodel", "modelwrites"] },
  { id: "automation", slug: "automation", group: "develop", name: { en: "Automation", fr: "Automatisations" }, scenes: ["automation", "whoruns"] },
  { id: "apps", slug: "apps", group: "develop", name: { en: "Apps", fr: "Applications" }, scenes: ["apps"] },
  { id: "graph", slug: "relationships", group: "develop", name: { en: "Relationships", fr: "Relations" }, scenes: ["relationships"] },
  { id: "schema", slug: "schema", group: "develop", name: { en: "Schema", fr: "Schéma" }, scenes: ["schema"] },
  { id: "solutions", slug: "solutions", group: "develop", name: { en: "Solutions", fr: "Solutions" }, scenes: ["solutions", "deployments"] },
  { id: "envvars", slug: "environment-variables", group: "develop", name: { en: "Environment Variables", fr: "Variables d'environnement" }, scenes: ["envvars"] },
  { id: "webres", slug: "web-resources", group: "develop", name: { en: "Web Resources", fr: "Web Resources" }, scenes: ["webres"] },
  { id: "translations", slug: "translations", group: "develop", name: { en: "Translations", fr: "Traductions" }, scenes: ["translations"] },
  { id: "licenses", slug: "users-and-licenses", group: "admin", name: { en: "Users & Licenses", fr: "Utilisateurs & licences" }, scenes: ["licenses"] },
  { id: "bu", slug: "business-units", group: "admin", name: { en: "Business Units", fr: "Business units" }, scenes: ["bu"] },
  { id: "security", slug: "security-audit", group: "admin", name: { en: "Security Audit", fr: "Audit de sécurité" }, scenes: ["security"] },
  { id: "teams", slug: "teams", group: "admin", name: { en: "Teams", fr: "Teams" }, scenes: ["teams"] },
  { id: "adoption", slug: "adoption", group: "admin", name: { en: "Adoption", fr: "Adoption" }, scenes: ["adoption"] },
  { id: "logins", slug: "login-history", group: "admin", name: { en: "Login History", fr: "Historique de connexion" }, scenes: ["logins"] },
  { id: "storage", slug: "storage", group: "admin", name: { en: "Storage", fr: "Stockage" }, scenes: ["storage"] },
  { id: "health", slug: "health-check", group: "admin", name: { en: "Health check", fr: "Bilan de santé" }, scenes: ["health"] },
  { id: "ops", slug: "system-ops", group: "admin", name: { en: "System Ops", fr: "Opérations système" }, scenes: [],
    tagline: { en: "Stuck system jobs, plug-in traces and cloud flow runs — found and handled in bulk",
      fr: "Tâches système bloquées, traces de plug-ins et exécutions de flux cloud — trouvées et traitées en masse" },
    static: {
      en: [
        ["System jobs", "Find waiting, suspended and failed system jobs by type and date, then cancel, pause or resume them in bulk instead of one at a time in Advanced Settings."],
        ["Plug-in traces", "Read the plug-in trace log with its message, depth, duration and exception, filtered by plug-in, message or entity."],
        ["Cloud flow runs", "The run history of the org's cloud flows, with the failed runs first."],
      ],
      fr: [
        ["Tâches système", "Trouvez les tâches système en attente, suspendues ou en échec par type et par date, puis annulez-les, mettez-les en pause ou relancez-les en masse au lieu de le faire une par une dans les paramètres avancés."],
        ["Traces de plug-ins", "Lisez le journal de traces des plug-ins avec son message, sa profondeur, sa durée et son exception, filtré par plug-in, message ou entité."],
        ["Exécutions des flux cloud", "L'historique d'exécution des flux cloud de l'org, les exécutions en échec d'abord."],
      ],
    } },
];

export const GROUPS = {
  data: { en: "Data", fr: "Données" },
  develop: { en: "Develop", fr: "Développement" },
  admin: { en: "Administration", fr: "Administration" },
};
