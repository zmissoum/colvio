# Changelog

## [1.11.230] - 2026-12-28
### Fixed - Recycle Bin: a blocked restore names the record that blocks it
- **The blocking record is shown.** When Dataverse refuses a restore because a linked record no longer exists, Colvio now gives that record's table, id and linking column, looks it up in the bin for its name, and gives the order to follow. If it isn't listed in the bin, the message says what that can mean. It used to say only "Restore the parent/original record first", without naming it, and the blocker isn't always a parent: it can be a child record deleted separately.
- Dataverse's own message is shown underneath. Pure `restoreError.js` + tests.

## [1.11.229] - 2026-12-11
### Changed - several Colvio tabs on the same environment, like Salesforce Inspector
- **Each click on the icon opens a new Colvio tab.** It opens next to the Dynamics 365 tab clicked, bound to that tab's environment (its org URL) and talking through that tab. Two Colvio on the same org side by side now work, as do DEV and PROD side by side. The Colvio tabs already open are left as they are: never reloaded, never switched to another environment. Since 1.11.203 a click brought back the environment's Colvio already open, so a second one on the same org was only possible by duplicating the tab.
- **Back to this environment's Colvio**: the icon's right-click menu keeps the previous behaviour. It brings the Colvio already open on that environment next to the tab, as it was left, and makes it follow that tab (Show All Data, Explorer). No Colvio open there yet: a new one. New `contextMenus` permission (no install warning).
- Each Colvio tab talks first through the D365 tab it was opened from (then the environment's last tab, then any tab of that org, each still checked to show the panel's org). A rebind from the right-click menu only moves the Colvio tab brought back, not every Colvio of the org.
- **Script Console, two tabs on one environment**: a live run or a rollback takes a lock shared by every Colvio tab (Web Locks), since they write that environment's one rollback journal. A second one waits with a message instead of overwriting the journal. The journal is re-read from storage before a live run or a rollback, and reloads in the other tabs when one of them changes it. A rollback started on a journal another tab has replaced or partly rolled back stops and shows the current one. Pure `panelLock.js` + tests.

## [1.11.228] - 2026-12-04
### Changed - Data Explorer: a slow query no longer fails after 30 seconds
- **Runs and exports get 10 minutes per call, not 30 s.** Every request the Data Explorer sends for a run or an export (builder, OData, SQL, FetchXML, and each following page) now has the same 10-minute budget as the other long operations. A heavy query (many columns, link-entities, 5,000-row pages) used to fail with "Timeout after 30s — action: fetchXml / query" while Dataverse was still answering. The other modules' reads keep their 30 s budget, so a dead call there still errors quickly. Version 1.11.227 (reverted) is skipped.

## [1.11.226] - 2026-11-30
### Fixed - Data Loader: retry and log file after a retry, nothing changes on screen
- **Rows refused before sending can be retried.** A row stopped during preparation (lookup not found, no existing record in UPDATE-only, a value that isn't a number, a run cancelled before it was prepared…) counted as an error but was never part of "Retry all": only rows that had been sent were. They now are, and their preparation runs again, so a lookup or record created org-side in the meantime resolves. Those that read transient ("aborted before prepare", owner type unresolved while the org throttled) are in "Retry transient" too, since nothing was sent.
- **Download Log lists every row.** Rows refused or skipped before sending only lived in the on-screen log: the file left them out and counted them as "UNACCOUNTED (run died early?)". They are now in the file (no request columns: nothing was sent), and the rows are in CSV-row order, so a retried row sits at its place instead of at the end. After a retry the file keeps the first run's results, as before; its summary now gives the first run's start time and the number of passes.
- **A create that may already have been written is never retried blindly.** A CreateMultiple that never answered flags its rows "may already exist", but "Failed to fetch" still read as transient, so "Retry transient" and the automatic resume could send them again and duplicate them. Such rows are now only in "Retry all", after a check.
- A delete retry dropped the rows refused before sending (a non-numeric key) from the error list; they stay.

## [1.11.225] - 2026-11-30
### Changed - Data Loader: big imports no longer slow themselves down, nothing changes on screen
- **A `$batch` counts as one request for the API meter.** Colvio counted every row of a `$batch` against the 6,000-requests-per-5-minutes quota and paused at 5,400, so any load past ~5,000 rows crawled at about 18 rows a second (50,000 rows: ~45 minutes, while the screen promised thousands per second). Microsoft counts a `$batch` as one request for this limit (its operations weigh on the execution-time limit, which Dataverse enforces with 429 + Retry-After, already honored). Same for a raw `$batch` sent from the API Tester or the Script Console.
- **A failed `$batch` is split in halves, not sent row by row.** A `$batch` answered as a whole with an error (5xx, network, a 429 still there after the retries) used to send its 200 to 500 rows one by one; it is now sent again in two halves, recursively, and only a group of 10 rows or fewer goes row by row. Create, upsert, delete and associate.
- **CreateMultiple for creates, UpdateMultiple for updates by primary key.** A chunk of new rows goes as ONE CreateMultiple call (Microsoft's bulk message, much less server work per row than a `$batch`), with the created ids kept for the Rollback. An UPDATE-only run keyed on the primary key uses UpdateMultiple (not with a key repeated in the chunk, which UpdateMultiple would silently drop). On a standard table a bulk call is all-or-nothing and does not say which row failed, so a chunk whose bulk call fails goes through the `$batch` path, which logs each row; a table whose rows then all pass doesn't take the message and stops using it (as does one after 3 failed bulk calls). A bulk create that never answered is not re-sent (it may have been written): its rows are flagged "may already exist". Upserts stay on `$batch`: over the Web API, UpsertMultiple doesn't say which rows it created, which the Created / Updated split and the Rollback need.
- **Owner type (user or team) read 80 ids at a time.** A file mapping owners by GUID read 1 to 2 requests per distinct owner before the first write; it now reads one OR-filter on users then one on teams per 80 ids, with the per-id probe kept as the fallback of a failed read.

### Fixed
- A session expiring mid-chunk on create or upsert fell back to sending each row on a dead session; it now stops the run with the Reconnect banner, and the rows already written in that chunk stay counted (a re-sent create would duplicate them).

## [1.11.224] - 2026-11-30
### Changed - Faster panel start, nothing changes on screen
- **Modules load on demand.** The panel's main file goes from ~1,716 KB to ~990 KB: Data Explorer, Data Loader and Script Console stay in it (they are mounted from the start and kept alive), and the 21 other modules and the Help tab each become their own chunk. Right after connection the chunks are fetched in the background, so opening a module shows it at once, as before.

### Quality
- **Smoke test of every screen**: `npm run smoke` serves the built `dist/`, opens the panel in demo mode and opens each of the 25 sidebar modules, failing on an error boundary or a console error. A module added to the sidebar but not to the run fails it.
- **GitHub Actions**: every push and pull request runs lint, the unit tests, the build and the smoke run, and attaches the store zip to the run.
- README stats brought up to date.

## [1.11.223] - 2026-11-26
### Added - Security › Field security, access per column
- **Who can read, create or update each secured column of a table.** A new **🔐 Field security — access per column** button in Security Audit: pick a table (the ones with field permissions first) and see each secured column (IsSecured) × the field security profiles that grant **R**ead / **C**reate / **U**pdate on it, with 👁 when a profile reads the unmasked value. Security roles grant rights on whole tables; a column's own access exists only once it is secured, and comes from these profiles, given to users and teams — the view says so.
- **Flags**: a secured column no profile can read (only System Administrators see its values), and a permission still listed on a column that is no longer secured (Dataverse ignores it).
- **Who holds each profile**: its users (disabled ones struck through) and teams, read on demand. **🌐 Table rights by role** opens the org-wide view grouped by entity on that table, for the table-level rights. CSV / Excel export, one row per column × profile.
- Read-only. Pure `fieldSecurity.js` + tests; new content actions `getFieldSecurity` (every profile and field permission, paged; falls back without `canreadunmasked` on older schemas), `getSecuredColumns` (`IsSecured eq true`, client-side filter fallback) and `getFieldProfileMembers`. 944 tests.

### Demo mode
- Three field security profiles on contact and account: a salary column with full and read-only profiles, a masked government ID read unmasked on one record, and a medical-notes column no profile can read.

## [1.11.222] - 2026-11-26
### Added - Metadata › Size / format of each column
- **A "Size / format" column in the column list**: the max length of a text or multiline column ("max 100 · Email"), the decimals of a decimal, float or currency column (or "currency precision" / "org pricing precision" when the currency decides), the min – max range of a number when it is narrower than Dataverse's default, a date's format and behavior ("date · date only", "date and time · time-zone independent"), the max size of a file or image column. The tooltip lists every value, defaults included.
- **Export All Fields** (CSV / Excel) gains Max length, Precision, Min, Max and Format.
- `getFields` reads one typed metadata cast per type (String, Memo, Integer, BigInt, Decimal, Double, Money, DateTime, File, Image) in parallel with the columns; a cast an org refuses only leaves that type's cell empty. Pure `fieldFacets.js` + 7 tests. The columns cache key moves to v5 so the new values show at once.

### Fixed
- **Metadata**: the Required column showed "—" for every column of a live org (the panel compared the required flag to a level name); required columns get their ● again.

### Demo mode
- The demo account's columns show stock Dataverse sizes (name 160, email 100 · Email, website 200 · Url, revenue in currency precision, created on date and time · user local).

## [1.11.221] - 2026-11-17
### Added - Automation › Business rules, read
- **What each business rule does, without opening the designer.** The Business rules tab reads every rule's definition (the XAML of its workflow row, 25 a page, Stop) and shows its **scope** — Entity (every form, and the server on each save: imports, API writes and flows included), All forms, or the one form it runs on, by name — the **columns it reads** (its conditions, the values it copies) and the **columns it acts on**. A click opens its logic as IF / ELSE IF / ELSE with the actions in plain words: show / hide, lock / unlock, business required or not, an error message (every language kept), set or default a value (a fixed value, another column, a formula) or clear it — with the table's display names and choice labels (one read of its columns and one of its choices, per table, on the first open). The filter matches the columns too ("which rule hides telephone1?"), plus a scope filter; CSV / Excel with the logic as text.
- **The scope gotcha, flagged**: a rule that shows errors or sets values but runs on forms only (All forms / one form) gets ⚠ — imports, API writes and flows save without it; an Entity rule's show / hide, lock and required actions are noted as form-only (the server ignores them).
- Honest about what it can't read: a step it doesn't describe is shown by its own name, a definition not read (stopped / failed) says so, an org refusing the scope columns is read for the logic alone with "scope unknown", and a form whose name couldn't be read stays "One form".
- Pure `businessRules.js`, checked against business rules exported in public solutions (And conditions, the designer's ELSE, else-if chains, several values on one condition, visibility / lock / required / message / default / set / clear) + 14 tests; new content actions `getBusinessRulesPage` (`processtriggerscope` 1 Form / 2 Entity, `processtriggerformid`; a 400 on them → the XAML alone) and `getFormNames` (15 ids a read).

### Fixed
- **Fires on**: its note called business rules client-side form logic — an Entity-scope rule also runs on the server at every save; the note now says so and points at the Business rules tab.

### Demo mode
- Five business rules on account, one per scope: an Entity-scope format check (Account Number must start with ACC-), "Lock SAP ID once synced" on the Account form, an All-forms rule making Industry required for customers and partners, a form-only negative-revenue error (flagged ⚠), and a draft that copies the main phone into the other phone.

## [1.11.220] - 2026-11-16
### Changed - Confirmations in Colvio's own dialog
- **Every confirmation is now Colvio's own dialog, never the browser's native one** — 46 questions in 21 places: the production gate before any write on a production org, and the questions of Script Console (run, rollback, discard, delete, journal), Web Resources (save / publish, discard), Automation (enable / disable steps, filtering attributes), Metadata (choice values, columns from file), the Data Loader's association rollback, Record activity's trace-log switch, the tour restart during an import. The native dialog froze the whole panel, read "<extension> says" and never showed in a screen capture. The new one keeps each message word for word under a short title, names its button after the action ("Disable", "Publish", "Remove"), focuses OK — or Cancel when the action is destructive, so Enter backs out — closes on Escape or a click outside without touching the window underneath, and queues a second question behind the first. Pure `confirmService.js` (+ 4 tests) and `ConfirmHost`; a source scan forbids `window.confirm`, `window.prompt` and any confirmation left un-awaited (a Promise is truthy: an un-awaited question would proceed without asking). Web Resources: Ctrl+S is ignored while a question is open (it used to queue a second save on the old version), and opening another resource only abandons the current one after you confirmed the discard.

### Fixed
- **Metadata**: the table's header bar wraps onto a second line instead of running off the panel at 1280 px ("📑 Layers", "Export All OptionSets" and "➕ Columns from file" were cut); "Export All OptionSets" also shows for a table whose only choice column is multi-select.
- **Script Console**: picking a template right after opening the console no longer asks "Discard the unsaved changes?" — an untouched template counted as unsaved (the "Save •" marker is unchanged).
- **Web Resources**: a save refused because someone else saved the resource meanwhile now names who saved it; after a reload the header no longer shows the previous author next to the new time.
- **Explorer › Save as view** with related-table filters or expanded lookups: the confirmation lists what the view brings in from each related table ("3 columns from contact (primarycontactid) · only rows with at least one contact") and shows the view's FetchXML on demand.

### Demo mode and product videos
- **Demo mode covers five things it couldn't show**: SQL in the Explorer answers with the columns the query names, in its order, under their aliases (WHERE, ORDER BY, TOP, DISTINCT, GROUP BY and aggregates on the demo accounts; an unknown column refused in the engine's own words — `explorerDemo.js`); Save as view with related tables and expanded lookups, checked the way the server would (`schemaDemo.js` relationships); a web resource someone else saves while you edit it, so the version conflict and its Reload / Overwrite show (`webResourcesDemo.js`); N:N association resolved by email and team name, with links already there reported "already linked" and a rollback that really removes what the run added (`associationDemo.js`); an opt-in production demo org for the Health check video (`demoProduction.js` — a localStorage flag read only when the Demo Mode button builds the demo org, ignored inside the extension). 28 tests (925).
- **Videos**: the tour covers 23 modules (Script Console, Web Resources and Health check added; System Ops needs a real org); the deep dives answer Colvio's own confirmation dialog instead of a drawn replica; new chapters — Explorer SQL column order and views with related tables, the Web Resources conflict, association by email / name, Health check on production; the browser locale is pinned to en-US so numbers read the same on any machine.

## [1.11.219] - 2026-11-04
### Fixed - Metadata › Values for multi-select choices
- **A multi-select choice column (MultiSelectPicklist) now has a Values button like any choice**, its values listed, exported and counted in "Export All OptionSets" — they were missing because the read went through the single-select cast (`PicklistAttributeMetadata`), which Dataverse refuses for a multi-select; each choice type now uses its own cast (`MultiSelectPicklistAttributeMetadata`, State, Status), in the global-option-set fallback too. The type reads "OptionSet (multi-select)"; the values panel says a row can hold several of them and that editing them isn't offered here (the editor stays for single-select choices). Demo: the account table gains a "Preferred Channels" multi-select column. 2 content-script tests (891).

## [1.11.218] - 2026-11-04
### Added - Automation › 🎯 Fires on
- **Which columns fire what.** Pick a table, then a column: every plug-in step, classic workflow and cloud flow that runs when that column changes, read from what each registration stores — a step's filtering attributes (`sdkmessageprocessingstep`), a workflow's "Record fields change" list (`triggeronupdateattributelist`; status change = `statecode`, assignment = `ownerid`), a cloud flow's Dataverse trigger (`subscriptionRequest/*` in its definition: change type 1-7, table, Select columns, scope, row filter). An Update trigger with no column list runs on **every** column — flagged and counted, the fact an audit is usually after. Sync steps and real-time workflows come first with their stage (they run inside the save and can block it); async steps, background workflows and cloud flows after. Without a column: everything registered on the table, create and delete included; with one, the table's create / delete triggers are counted, not listed. The column picker offers the table's columns (one cached read) with how many registrations list each; disabled steps and draft processes can be hidden; CSV / Excel. Honest about what isn't read: flow definitions still being read, stopped or failed are listed as "definition not read yet"; business rules (form logic), actions and BPFs (called, not triggered), flows started by a schedule, a button or another connector, calculated and rollup columns are named as out of scope. Pure `triggerIndex.js` + 9 tests (889); no new read — the steps, processes and flow definitions are the inventory's own, the definitions shared with Runs as / Sends email as and Who runs it.
- **Cloud flows › Trigger column** — what starts each flow: "Create or Update of account · name, new_sapid · Organization · rows: statecode eq 0", "Recurrence", "Manual (button)", or the connector and operation; exported too. `flowIdentity.describeTrigger` now returns the Dataverse trigger's change type, table, Select columns, row filter and scope.

## [1.11.217] - 2026-11-03
### Fixed - review wave: every module read for the Loader's class of defect
After the Loader's auto-mapping fix (1.11.216), the 23 modules were read for the same families of defect: a value computed once against a table or filter the user changes afterwards, a name matched in one form only, a feature that depends on the order of clicks, an async read landing after the user moved on, an action that does nothing without saying why, and a screen asserting a fact a failed read never returned. 47 findings, all fixed; 67 new tests (880).
- **Crashes and wrong writes.** Explorer: the Builder, OData and aggregation paging loops ignored a table switch mid-paging — the stale page painted under the new table and could throw the whole Explorer into the error screen (the FetchXML and native-SQL loops already guarded this); the previous table's ORDER BY was sent to the new one (400) and written into "Save as view"; a failed page poisoned the later runs' partial flag. Adoption: switching the role filter kept the previous role's members on screen and in every export until the new ones arrived — the scope is emptied first, the KPIs say "reading the members", the exports wait. Bulk settings: an active Signed-in filter hid the users whose last login wasn't read yet after a BU switch, with Apply and Select all enabled on the partial list — both wait for the scan and say so. Loader: migration mode could not map the audit columns it exists for (`createdon`, `modifiedon`, `createdby`, `modifiedby` were skipped as system columns, with no input) — pure `migrationMaps`; a failed read of the new table's columns kept the previous table's fields, key and fit line on screen — reset, said, retryable; Templates and the mode radios wait for the columns; a template's lookups survive the re-match (merged, not replaced); a key picked by hand is kept when the alternate keys arrive; the UPSERT key column is paired from the mapping too (display-name and export files). Translations: "publish all after import" is read when the job ends, not captured when it started. Show All Data: two concurrent loads (Enter twice) could show one record with another's lookup relationships — generation-guarded. Metadata: an "Export All OptionSets" landing after a table switch put table A's option values on table B. Login History: a slow previous user's timeout and spinner no longer land on the next user.
- **Honesty.** Adoption counted app sign-ins (audit action 64) only while the Users list and Bulk settings counted web-service access (65) too — service accounts showed "0 events" in red under a sentence saying API access was audited, and API-only users were exported as inactive; both actions are read now and the scope is stated under the title; a failed user list no longer shows "Everyone in scope signed in 🎉" and a green 0. Six modules (Explorer, Metadata, Schema, Relationships, Translations, Recycle Bin) started from the demo table list and swallowed a failed table read — a refused or timed-out read showed the demo tables, with their demo counts, as the org's; they start empty, say "Couldn't load the tables" and offer ↻. Health check said "Auditing is on" when the organization row couldn't be read. Who runs it showed every identity "Enabled / Person" when the users read failed — "not read" now, the error above the table. Users & Licenses listed direct roles only — "Security roles — direct (N) · via teams (M)" now, one extra read (`getUserRoles` returns both; a failed team read is said). Explorer: "5,000 records" was Dataverse's capped `/$count` — "5,000+" and never the denominator of the $expand warning; after ■ Stop or a failed page the footer says "stopped by you, incomplete" / "incomplete (page X failed)" and the export toasts repeat it; a transpiled `TOP` above 5000 says it was cut to 5000; a native SQL column with no value in the first rows no longer vanishes from the grid and the exports (headers seeded from the SELECT list, every row scanned). Schema: a card whose reads failed is no longer added empty — the failure is said with ↻. Business Units: no fabricated 0 badges after a move when the counts weren't readable. Security Audit: "X of Y roles hold it" counts the holders, the filtered number apart; the export says it follows the filters. Record activity: an unreadable trace-log setting is said instead of "No plug-in exception for this save". Schema diff: the raw key `schemadiff.fetch_failed` is a sentence. Metadata: a fill-rate result no longer survives a column reload; ➕ Columns from file no longer ticks ✓ against columns it hasn't read (Create waits, or says the columns couldn't be read). Bulk settings' last-login note names both audit actions.
- **Names and the order of clicks.** User search (Login History, Record access) also matches the UPN (`domainname`) and shows it. Show All Data understands a Web API URL (`…/api/data/v9.2/accounts(guid)`), the entity-set form, `name(guid)` and braced GUIDs — pure `recordInput.js`, the entity set resolved to its table through the org's list ("table 'x' not found on this org" instead of a raw metadata error) — and re-reads the record the D365 tab shows before Inspect (the banner follows navigation). API Tester no longer doubles the `/api/data/v9.2/` prefix of a pasted relative path (pure `apiRelativePath`), and its History follows the other tabs. Explorer: the query history follows the other tabs; a template whose table isn't on the org is disabled and says so; saved-query or template columns the table lost are flagged red and noted ("left out of the query"); SQL UPDATE accepts SchemaName casing (resolved to the logical name). Translations import detects the delimiter (comma, semicolon, tab) and says what it rejected (no `logical_name` column, no rows, unknown columns). Recycle Bin works when its status probe fails (the bin query itself answers; the failed probe is no longer cached for 10 minutes; ↻ on the card), and a typed-but-unapplied search term no longer leaks into Next / Prev / Refresh. Apps ↻ clears the dependency analysis and subgrid lists; Web Resources ↻ invalidates the contents cache used by "Search in contents" (keyed by modified date). Loader: a file that parses to nothing is said on the Source step ("A file needs a header line and at least one data line"); the first non-empty value decides, not the first row (key shape, lookup GUID sniff, the association step's samples); a failed read of a related table's columns is said with ↻ in the Lookups and Association steps instead of "loading fields..." forever; the PK-shape pre-flight covers the match key. BPF Manager shows its success messages (they were cleared by the reload in the same tick).

## [1.11.216] - 2026-11-03
### Fixed - Data Loader › the mapping follows the table
- **The columns are matched again when you pick the table.** The table is chosen after the file, so the mapping was computed against whichever table was selected when the file was read — the default, or the previous import's — and never recomputed: a contact file read while "account" was selected mapped next to nothing, and switching to contact only dropped the mappings that didn't exist there. Now each time a table's metadata arrives — a switch, or the first read finishing after the file — every column is matched again; the choices made by hand are kept when their field exists on the new table, the lookups are rebuilt for it. **↻ Auto-map** (Mapping header) redoes the match from the names alone.
- **A Dynamics export's headers are understood.** Columns are matched by logical name, by OData name (`_primarycontactid_value` — Colvio's own exports) and now by **display name** ("Account Name", "Main Phone", "Address 1: City" — Export to Excel, Advanced Find, a view's columns), whatever the case and spacing; a display name two fields share is left for you to pick, and said. Excel's hidden export columns are told apart: "(Do Not Modify) <Table>" is the record id (the primary key, ready for UPSERT), "(Do Not Modify) Row Checksum" and the modified-on column are skipped — only the parenthesised prefix is assumed, the table's own display name does the rest, so localized exports work; another table's id column is skipped, never taken for this table's key. A lookup column holding the related record's **name** (what an export writes) becomes a resolve lookup on that table's primary name field (the Lookups step says so); choice columns holding labels get the picklist transform, numeric ones int. A lookup column whose first cell was blank is detected (the first non-empty values decide), and a GUID-shaped text column is a text column, not a lookup.
- **Under the table picker: how the file fits.** "11 of 14 columns match this table (2 lookups, the record id) — not matched: …", and when the headers name another table (its "(Do Not Modify) Contact" or "contactid" column of GUIDs) a one-click switch to it. The field picker shows each field's display name next to its logical name. Pure `loaderMapping.js` + 19 tests (813); `getEntities` returns each table's primary name field.

## [1.11.215] - 2026-11-03
### Fixed - review of 1.11.214
- **Automation › ↻ while the definitions were being read**: the previous read kept running next to the new one — every page fetched twice, the two accumulators overwriting each other's columns. Each start now bumps a generation; a superseded loop stops at its next page.
- **Cloud flows when the connection reads fail** (a 403 on the connection references, say): the columns said "account not stored in Dataverse" for every connection — a claim about the org, when the truth was a failed read. They say "connections not readable", and the Cloud flows toolbar shows the error (it was only shown on Who runs it).
- **Classic workflow XAML — more of the designer's shapes read**: a fixed user or queue written as an EvaluateExpression (`WorkflowPropertyType.EntityReference, "systemuser", id, name`), a party list built as a `New Object() { … }` list, a type literal nested in an argument, an activity nested in another activity's argument (its result is the argument's value), and the older element-with-attributes shape (`<mxswa:GetEntityProperty Attribute="ownerid" … />`). The arguments block is read balanced — an argument holding another activity no longer dropped the whole step's arguments. Still to be confirmed against real orgs; what can't be followed is still said so.
- **Deployments › By solution**: the ladders were built from the filtered timeline — a "Failed" or "7 days" filter emptied every current version, or claimed an uninstalled solution still installed. They describe each solution's whole recorded history; only the solution filter applies, said on screen. The Result chip of a ladder entry showed "Running" for any unknown result; it reads the row's status.
- **Deployments › solution history read**: the read without `$orderby` was retried on ANY failure (403, 404, 429, timeout) — two failing round-trips for one error. Retried only on a 400, the query itself being refused.
- **Import log read** gets the long timeout (the log can be MBs) — it had the 30 s one.
- **Cloud flows columns** computed once per definition — a page of 25 flows added 25 computations, not one per flow already read.
- Reuse: one `pageAll` pager in `core.js` (there were three copies), one connection reference → instance resolution in `identities.js` shared by Who runs it and the Runs as column; dead code gone from the Deployments window. 794 tests.

## [1.11.214] - 2026-11-02
### Added - Automation › Runs as / Sends email as
- **A cloud flow does not run as its owner — the Cloud flows tab now says who it runs as and who sends its emails.** "Runs as": one line per identity its actions run with — the account of each connection (from the flow's definition and the connection instances Dataverse stores), "whoever runs it" for a connection provided by the person who runs the flow, "no connection bound" for a reference without one, and the Dataverse trigger's "Run as" setting when it is set (its value shown as is: Microsoft documents the option, not its numbers). "Sends email as": every email-sending action followed to its sender — Outlook's "From (Send as)" when set (or "set at run time" when it is an expression), a shared mailbox (send, reply, forward), SMTP's / SendGrid's From, the Mail connector's microsoft@powerapps.com, a Dataverse email activity (its own From, sent by server-side sync), an approval's Microsoft notification, else the account of the action's connection — nested actions (scope, condition, loops, switch) and legacy ApiConnection actions included.
- **Classic workflows, actions and dialogs: "Sends email as" too**, read from their XAML — the From of each Send Email step, a fixed user or queue (a fixed user is flagged ℹ: it needs the "Send Email as Another User" privilege and that user's permission) or a value of the row (its owner, creator…), followed through the party list the designer builds. Business rules and BPFs send nothing: not read.
- **One read, shared**: the connection references + instances and the flow definitions are read once (paged, Stop) for the Cloud flows tab and Who runs it alike — Who runs it no longer reads them itself; the XAML is read when a Workflows / Actions / Dialogs tab opens (25 per page, Stop). Partial reads are said as such; both columns are exported. Pure `flowIdentity.js` (definition walk, sender rules per connector operation, XAML party resolution) + 9 tests; content action `getWorkflowXamlPage` (105) + its test; demo flows and workflows with every case.

### Added - Solutions › 🚀 Deployments
- **Every solution import, export and uninstall the environment recorded — when, which version, how long, the result and its error, who started it.** Two sources joined: Dataverse's own solution history (`msdyn_solutionhistory`, a virtual table: operation, sub-operation — new / upgrade / update / delete —, start, end, duration, managed / patch / overwrite customizations, result, error code and message, activity id; purged by Dataverse after 180 days, and it never says who) and the import jobs (`importjob`: the user who started each import, its progress; kept longer). Each import is matched to the job started closest to it (same solution, within 15 minutes, each job once); the jobs with no history row (older than 180 days, or unrecorded) are shown as import-job rows. Exports, uninstalls and publishes have no job, hence no "who" — said on screen.
- **Timeline** (newest first; filter by text, solution, operation — imports / exports / uninstalls by default, publishes on request —, result, period; click a row for the details: status, package, error, activity id, the import job and, on demand, its **import log** parsed — the components that failed — and downloadable as XML) and **By solution** (each solution's version ladder with its current version, imports, failures, uninstalled). Flags: failed (with the error), overwrote unmanaged customizations, started and never completed, long runs. CSV / Excel. Opened from the Solutions sidebar (🚀 Deployments) or from a solution (🚀 Deployment history, pre-filtered).
- Set-based: one paged read of the history (`$orderby` retried without it when the virtual table refuses it), one of the jobs (never their log — read per job on demand), each failing on its own with the other still shown. Content actions `getSolutionHistory` and `getImportJobLog` (107) + tests; pure `solutionHistory.js` (labels for every choice value, the match, flags, summary, ladder, filters, export, the import-log parser) + 7 tests (792); a demo org with a failed upgrade retried, an overwrite, a patch, an uninstall and imports older than the history.

## [1.11.213] - 2026-10-28
### Added - Metadata › 🔎 Search result columns
- **What the global search shows and searches, for every table.** Dataverse search is configured by each table's Quick Find view: its View columns are the columns shown in that table's results (and offered as filters), its Find columns the ones the typed text is matched in; plus the table's own search switch. The new window lists every table (enabled first): the columns shown, the columns searched, the Quick Find view's name, and — when the environment exposes the search service's status — the index's side: rows indexed, last sync, state. Click a table for the columns' display names and types (one cached metadata read).
- **Honest about the gaps**: a table enabled for search without a Quick Find view (nothing is searched or shown), one with no Find column (no text can match it), one whose Find columns the index doesn't report as searchable yet (a sync pending), tables that can't be enabled; the org's Find-column total against Dataverse's limit of 1,000; the index status unreadable → said so, the views shown alone. Filter, "enabled tables only", CSV / Excel.
- Set-based reads: the tables' search flags in one metadata read, every Quick Find view in one paged read (`querytype eq 4`), the status in one call (`/api/search/v2.0/status`, the older `searchstatus` function as fallback) — never one request per table. Content action `getSearchConfig` (104); pure `searchConfig.js` (XML parsing, status parsing in its three shapes, the per-table join, summary, export) + demo org + 7 tests (773).

## [1.11.212] - 2026-10-27
### Changed - the content script is modules now
- **`content.js` (one 3,500-line IIFE holding a 103-case switch) is split into `src/content/`**: `core.js` (validation, the D365 context, the bulk-run abort state, the API meter and pacing, the request layer, counting, `$batch` retries, the privilege catalog), `actions/metadata.js`, `actions/data.js`, `actions/apps.js`, `actions/automation.js`, `actions/security.js` (one async function per action) and `index.js` (the once-per-page guard, the listener, the dispatch table — own properties only, so a message naming `__proto__` can't reach `Object.prototype`). The three actions that assign core state (`getContext`, `resetBatchAbort`, `abortBatch`) live in `core.js`.
- **Built back into ONE classic script**, `dist/content.js`, by `vite.content.config.js` (Rollup only, no esbuild pass: not minified, every comment kept — the reviewer reads the repository's code). `npm run build` runs it after the panel build; `post-build` no longer copies a root `content.js`. The manifest and background.js are unchanged.
- **Mechanical, verified**: the split was done by an AST transform (each `case` body kept byte for byte, switch-level `break`s became `return result`), then the old script and the new bundle were run side by side under the same fake page, chrome and fetch for all 103 actions plus an unknown one: 104 / 104 identical request sequences and answers.
- **Testable at last**: `contentScript.test.js` drives the real dispatcher with a scripted fetch — the host lock and the Script Console's Web API-only check, `getRoleMemberIds` paging, `updateWebResource`'s `If-Match` and 412, `batchAssociate`'s missing-record error, the per-run abort tokens (6 tests, 766).

## [1.11.211] - 2026-10-27
### Fixed - three findings of the review of 1.11.204-209
- **Adoption's role filter has no cap any more.** The holders of a role were read up to 50,000, with a warning past that — against the rule that a list is complete or it isn't applied. They are now paged to the end (ids only, 5,000 a page, new `getRoleMemberIds`); if the read fails, the filter is dropped and says so instead of showing every user under the role's name.
- **A dissociation on a GUID that doesn't exist is an error, not "was not associated".** Dataverse answers 404 "<table> With Id = … Does Not Exist" for a missing record and the Loader's association mode counted it as already done: a wrong GUID in the file went unreported. The record-missing message is told apart from a missing association, in both directions (pure `classifyAssociationOutcome` + test, mirrored in content.js).
- **Web Resources: the save is conditional on the ETag, atomically.** The conflict check read `modifiedon` and then wrote — a window in which a colleague's save could still be overwritten. The PATCH now carries `If-Match: <the ETag of the version opened>`: Dataverse itself refuses it (412) when the resource changed since, and the editor explains who changed it, offers Reload or Overwrite (an unconditional save). The server's new ETag comes back with the save (`return=representation`) for the next one. Demo org: ETags as version counters, stale saves refused the same way.

## [1.11.210] - 2026-10-27
### Docs - everything brought up to 1.11.209
- **What's New popup** (still 10 items per language): the Explorer item gets SQL completion and the many-to-many tables; "Change things" gets the Loader's N:N association; "Built for big orgs" names the second review pass (migration dates kept, numeric keys never rewritten, no duplicates after a timeout).
- **Store descriptions** (EN / FR): a What's new line for SQL completion and N:N tables; Data Explorer, Data Loader and Web Resources lines updated; the US Government (GCC) and China clouds named. `STORE_LISTING.md` refreshed (versions covered, text sizes).
- **In-app Help**: the SQL card explains completion; the Loader modes card explains N:N association (EN / FR).
- **README**: N:N tables and the query's column order in the Data Explorer; stats (102 API actions, 52 components, 758 tests).
- **XRMTOOLBOX.md**: one Colvio tab per environment; SQL completion; a row for the N:N association tools.
- **EDGE_LISTING.md**: the permission table had only 4 of the 7 permissions (webRequest, alarms, unlimitedStorage added, the three host patterns named) and a pre-1.11.150 feature list; both current now.
- LinkedIn Post 47: SQL completion, 758 tests (still under LinkedIn's 3,000 characters).

## [1.11.209] - 2026-10-27
### Added - Loader › N:N tables, loaded by association
- **teammembership, systemuserroles and every many-to-many table can be loaded.** Their rows are not created — Dataverse refuses a POST on an intersect table — so the Loader gets an **association mode**: when the target is an N:N table (badge N:N in the picker), the mapping step becomes "one file column per end": a GUID, or a value Colvio resolves against a text column of that end's table (an email for `systemuser`, a name for `team`), through the relationship's own endpoints (`POST …/teams(id)/teammembership_association/$ref`, `DELETE …/$ref` to remove). ASSOCIATE or DISASSOCIATE, dry run, per-row log where blank, unresolved, ambiguous (a value matching two records is never picked at random) and duplicate pairs are reported (a pair twice in the file is sent once), production confirmation, retry of the errors, rollback of what the run added (not of what already existed). An association already there counts as "already", never as an error; removing one that isn't there likewise. `$batch` of changesets with the same per-run abort, 429 back-off and serial fallback as the other bulk writes (`batchAssociate` in content.js, `getIntersectRelationship` cached in the bridge). Pure `associationUtils.js` + 4 tests (758); the whole flow was driven in the demo panel with a browser (dry run → associate → rollback offered).

## [1.11.208] - 2026-10-27
### Fixed - Explorer: columns in the QUERY's order, in the grid and in every export
- The Builder and FetchXML already followed the query. **SQL (native) and OData took the payload's order** — the Web API lays a row's properties out in the table's order, so `SELECT revenue, name, accountid` came back as accountid, name, revenue in the grid, in CSV / Excel / JSON and in "To file". The SELECT list (aliases, `a.col` qualifiers, aggregates with an alias) and the `$select` now decide the order; columns the query doesn't name (`SELECT *`, `$expand`, unaliased expressions) follow as the rows show them. Pure `sqlSelectColumns` / `odataSelectColumns` / `orderColumns` in fetchPaging.js + 4 tests (754).

## [1.11.207] - 2026-10-27
### Added - Explorer › SQL completion, intersect (N:N) tables
- **SQL mode completes what you type**, the way Salesforce Inspector does for SOQL: right after `FROM` / `JOIN` (and `UPDATE`, `DELETE FROM`), the environment's tables whose logical or display name matches; in the `SELECT` list, `WHERE`, `ON`, `GROUP BY`, `HAVING`, `ORDER BY` and `SET`, the columns of the table named after `FROM` — with their display name and type, `alias.` narrowing to one table of a join, alias-prefixed when several tables are in scope. Nothing is offered while there is no table after `FROM`, when that table doesn't exist on the org, inside a string literal or after `TOP`. Tab / Enter inserts, ↑↓ moves, Esc closes; Ctrl+Enter still runs. The columns' metadata is fetched once per table (cached). Pure `sqlComplete.js` + 9 tests (750).
- **Intersect tables are listed.** The many-to-many tables — `teammembership`, `systemuserroles`, custom N:N — were filtered out of every table list (`IsIntersect eq false`), so the Builder couldn't query them. They show with an N:N badge and query like any table; the Loader leaves them out, since their rows are not created by a POST but by associating the two records (`$ref`).
### Changed
- `isTrulyCustom` takes the logical name only: the managed flag was accepted and ignored, which read as a bug. The name alone decides (a customer's managed table is still custom).

## [1.11.206] - 2026-10-27
### Fixed - the global code review: 60-odd corrections across every module
Six parallel reviews of the whole code base (extension plumbing, Explorer, Loader, Script Console, administration, metadata), each finding traced to a concrete path, then fixed. Nothing changed in the security boundary, which held: sender checks, host-locked fetch, validated names, sandboxed Script Console.

**Loader (data safety)**
- **Migration mode works again**: the content script stripped `overriddencreatedon` and `modifiedon` from every record, so migrated rows silently took today's date while the log said CREATED. Both reach Dataverse now.
- **A numeric key that isn't a number is refused, never rewritten**: "SAP-00123" on an integer alternate key used to be "cleaned" into key -123 and THAT record was updated / deleted. One shared `buildKeyPath` for upsert, delete and the serial fallbacks: a value the key can't address is a per-row error (same check in the panel, so the dry run and the live run agree); string alternate keys are percent-encoded in the `$batch` request line (a space, `%`, `?` or `#` broke the part); numeric alternate keys on lookups go unquoted in `$filter` and `@odata.bind`.
- **No duplicates after a chunk timeout**: a key-less CREATE chunk that hit the bridge timeout was re-POSTed by the auto-resume (the server may have created it). Those rows are kept out of the transient retry set and flagged "the server may have created this row anyway: check before retrying"; keyed writes (idempotent) keep retrying. The content script also aborts the run's in-flight `$batch` fetch on abort.
- **Dates**: a 2-digit year ("1/15/24", Excel's short date) fell through to the engine's month-first parse and a local-midnight → UTC shift (15 Jan stored as 14 Jan); now parsed by the day/month setting, with Excel's pivot (00–29 → 20xx), `.` separators and `yyyy/mm/dd`; Excel date cells are handed over as ISO calendar dates; a value without a time of day never becomes the previous day in UTC.
- `float` transform: "1,234,567" → 1234567 (was 1.234), "12abc" → refused (was 12) — same discipline as `int`.
- Excel: zero-padded integers ("01234") keep their padding; duplicate CSV headers are renamed "Name (2)" instead of collapsing; the log and the error export show the record's number in the file (blank records dropped at ingest no longer shift it); Cancel during preparation logs the unvisited rows as retryable.
- Abort state is per bulk run (run tokens): a cancel in the Explorer's bulk delete used to abort a Loader import sharing the tab, and a newer run's reset made an older run's chunk stop with its rows neither sent nor logged. "Message port closed" (the service worker died mid-relay) now stops the pool like a timeout.

**Explorer**
- Switching table mid-query left Execute / To file stuck on "Querying…" until a reload; two paging loops could race and paint query A's rows under query B's header (export included). A run-level generation guard, `loading` reset on table switch, Execute disabled while pages load or a file streams (Ctrl+Enter opened a second sink on the same file).
- A stopped SQL UPDATE / DELETE preview was presented as the full WHERE and offered for Apply; now "Preview stopped — nothing can be applied".
- History privacy: `uiname="Jane Doe"` in a view's FetchXML survived the redaction — blanked, old entries scrubbed on upgrade.
- SQL transpiler: HAVING, LIMIT, OFFSET and any unparsed tail were dropped silently (HAVING is now parsed and applied by Colvio after the query; LIMIT/OFFSET say "use TOP"); an aliased GROUP BY column emitted a duplicate `alias` attribute (invalid XML); RIGHT/FULL/CROSS JOIN and column-to-column comparisons are refused instead of returning wrong rows.
- FetchXML mode derived its columns from the first row only (a column empty on row 1 vanished from the grid and exports); columns now come from the FetchXML plus every page. The false "$expand limits results" warning on filtered / limited queries is gone. Saved queries: cap raised to 100, shown as n/100, a save or import past it is refused instead of silently deleting the oldest. Pasted multi-line OData keeps the spaces around line breaks. `SET col = 'null'` writes the text (SQL NULL clears). Legacy update coercion no longer turns "0612345678" into a number.
- One `ConditionRow` component for the WHERE, EXPAND and REL editors (they had drifted three ways).

**Platform (content script / service worker)**
- **GCC and China clouds** (`*.microsoftdynamics.us`, `*.dynamics.cn`, both in the manifest) were dead: the context detection accepted `.dynamics.com` only.
- The table row counter was always 0 (`/$count` answers text, which was parsed as an object). OData string literals are percent-encoded everywhere (`+` read as a space made `john+doe@x.com` unfindable, `&` cut the query, `%` 400'd): user search, role filters, the Loader's lookup resolution, pasted emails in Security Audit / Business Units.
- Long synchronous server jobs get the long budget: PublishAll, translation export / import, a heavy owner's business-unit move (which is reconciled after a timeout) — the 25 s cut reported "publish failed" / "move failed" while the server finished. 429 retries carry their own timeout (a retried request could hang forever).
- Metadata: multi-select choice, File and Image columns were dropped as "Virtual" — visible again in Metadata, Schema and Show All Data. `getUsersByBu` paged with `$top`, which suppresses the next link: a business unit with more than 5,000 members was cut. Inventory of apps: only public active views and active, app-selectable forms count as "include all". Attribute labels go through the paced request layer.
- The icon-activation rules are re-installed at browser start and once per version at worker start: one failed worker start at update time left the icon disabled on every tab (left click opened the context menu) until a reinstall. A closed panel releases its org tab to the memory saver; a panel closed between the click and the focus opens a fresh one.

**Administration**
- Role member counts were capped at 5,000 by `$count` and shown as exact ("Showing the first 10,000 of 5,000 members"); exact now, past the cap the ids are paged. Team member counts: one aggregate per 50 teams instead of one request per team.
- Removing a role detached an inferred copy (the one in the user's BU) and reported a 404 as "was not assigned" — now every copy the user actually holds is detached.
- Pasted emails matching several users (a disabled stale user + the re-provisioned one) picked an arbitrary record: an enabled non-application user wins, otherwise the token is reported ambiguous and skipped (shared `userResolve.js`).
- Adoption's role filter was cut at 10,000 holders alphabetically (every indicator and the PPTX were wrong): 50,000 now, with a visible warning at the cap and a "direct assignments" label. "Last login" counts Web Services access (Excel / Outlook add-ins, Power BI) — such users showed "Never" and were offered for license cleanup. Record access: access levels are cumulative (an owned record is reached at BU depth). Business-unit subtree export runs 3 reads at a time instead of one per sub-BU at once. System Ops date filters use local days; flow runs guard stale responses; a failed access-team load no longer poisons every Teams filter; Health check aggregates page.

**Metadata modules**
- Web Resources: a save checked nothing and overwrote a colleague's newer version; it now re-reads `modifiedon` and refuses with "changed on the server since you opened it (by X at HH:MM)", Reload or Overwrite. Solution Explorer fetched and named every component of 20 solutions on mount just for a badge (thousands of requests on managed solutions): one count request each, names on selection, components cached; attribute names resolved 4 at a time. Failed component / column loads show the error and a Retry instead of "0". Schema viewer "+" added the same table several times. Translation import / export distinguish a panel-side timeout (the server may still be working) from a real error. One `componentTypes.js` for the three component-type tables that had drifted.

**Script Console**
- The journal is saved when the Colvio tab is closed mid-run (the save sat in an unmount effect that never ran). A write whose before-image can't be read is NOT sent (it became irreversible silently) unless `{ journal: "best-effort" }`; the result says how many writes went without a before-image. Importing a journal asks before replacing a live one and persists it; Export during a run exports what the Writes tab shows. `undefined` options no longer crash (`null` after the sandbox round-trip); `{ $guid } / { $raw } / { $date }` accepted in alternate-key values; a built-in function that writes (`CalculateRollupField`) is not called in a dry run; a keyed read of a custom table with unreadable metadata is refused instead of answered empty; a clear of an already-empty value counts as "nothing to undo". `decodeBytes` is runtime-independent (Windows-1252 C1 range).

43 tests added (741).

## [1.11.205] - 2026-10-27
### Fixed - Explorer › history keeps REL and EXPAND
- **A Builder query reopened from the history (⏱) gets its REL and EXPAND clauses back.** The history recorded the WHERE's structure but only a flag for the related-table clauses ("not kept in history"). It now snapshots them the way it does the WHERE: relation, columns, condition fields + operators, logic and mode are kept; the conditions' VALUES are blanked and counted with the others (privacy, unchanged); the target tables' metadata is refetched on restore, never stored. Entries recorded before this say so on restore. Saved queries and the history share one restore path. 1 test (701).

## [1.11.204] - 2026-10-27
### Fixed - Explorer › Save as view carries REL and EXPAND
- **A Builder query with related tables can now be saved as a view.** It used to be refused ("a view saved from the Builder can't carry them yet — build it in FetchXML mode"). The conversion now writes the related parts as `link-entity`: an EXPAND is an outer join carrying its columns under the navigation property as alias (a collection expand's own conditions go in the join, so a row without a matching child still shows), a parent (N:1) REL filter an inner join on its conditions, a child (1:N) REL filter the Advanced-Find `link-type="any"` / `"not any"` ("has at least one" / "has none" matching child) with the child's conditions. Keys come from the table metadata (`<table>id` when unknown); the view's columns follow as `alias.column`. Same guards as the OData Builder: a condition whose field left the schema is dropped, a child filter whose conditions all dropped is skipped rather than turned into "has any child". 4 tests (700).

## [1.11.203] - 2026-10-23
### Added - one Colvio per environment
- **Several environments in one browser, one Colvio each.** Clicking the icon used to reuse THE Colvio tab, whatever its environment: opening Colvio on PROD reloaded the DEV one onto PROD, so only one could stay open. Now each environment has its own Colvio tab, bound to its org URL. The icon on a DEV tab brings back the DEV Colvio **as it is** (no reload: queries, results, scripts kept), placed next to the tab; the other environments' tabs are left alone; an environment without a Colvio yet gets a new one. Pure `panelRouting.js` (`pickPanel`: the clicked window's panel first, then the one used last) + 4 tests.
- **The panel follows the tab it was last opened from.** Clicking the icon on another tab of the same environment rebinds that environment's Colvio to it (the record open there is what Show All Data picks up, and the panel's URL keeps it across a reload). The service worker remembers, per environment, the tab Colvio was last opened from (also in session storage, so a worker restart keeps it) and relays through it first; every relay still checks the tab shows the panel's org, and falls back to the panel's own tab, then to any tab of that org.
- Colvio tabs are kept from being discarded by the browser's memory saver, like the org tabs they talk through; each tab's title names its environment ("contoso-dev · Colvio", "PROD · contoso · Colvio").
- Several panels open at once, so the shared lists are written multi-panel-safe: importing saved queries, and the one-time privacy scrub of the query and API Tester histories, now read-modify-write against storage (another panel's entries are kept); saved queries refresh live in every panel. Clear metadata cache clears this environment's cache only.

## [1.11.202] - 2026-10-22
### Added — ⌨ Script Console (new module, Develop)
- **JavaScript on the Dataverse Web API, with your session** — for what no screen does: fill a lookup from another table, fix data by rules, chain reads and writes, call actions. The script gets `dv`, a complete Web API client: `get`, `getAll` (follows `@odata.nextLink`), `fetchXml` (paging cookie; aggregate / top in one call), `retrieve`, `create` (returns the id, or the row), `update` (`If-Match: *` — never creates), `upsert`, `delete`, `associate` / `disassociate` (collection and single-valued), `callAction` / `callFunction` (bound or unbound, parameter aliases), `batch` (up to 1,000 requests, writes in one atomic changeset or continue-on-error, mapped back per request), `entity` / `entitySet`, `whoAmI`, and `request(method, path, { body, headers })` for anything else. GUID or alternate keys (`{ accountnumber: "A-1" }`). `dv.withHeaders()` adds headers to every request (impersonation, `MSCRM.Bypass*`, duplicate detection). Also in scope: `input` (rows of a CSV / Excel file), `log` / `console`, `table` (CSV / Excel export), `progress`, `sleep`, `dv.dryRun`.
- **Dry run** — reads run for real, every write is recorded in the Plan and NOT sent, whatever path it takes (helpers, `dv.request`, writes inside a `$batch`, actions); creates return placeholder GUIDs so the script's logic runs through. **Run for real** is confirmed with the last dry run's plan (or warns the version wasn't dry-run), a second time on production.
- **Rollback journal** (on by default) — each row is read just before it is written and the inverse operation kept: updated columns restored (a lookup set through `@odata.bind` goes back to its old target through the relationship's navigation property, or is cleared through its `$ref`), created and upsert-created rows deleted, deleted rows recreated with their id from every create-valid column then set back to their state (cascade children, N:N links, notes and files are not — flagged "partly", the Recycle Bin covers those), property `PUT` / `DELETE`, N:N `$ref` and single-valued `$ref` restored; actions flagged not reversible. Rollback runs the inverses last write first, with per-entry results. The journal survives a reload and exports / imports as JSON.
- **Isolation** — the code runs in a Web Worker inside a new manifest **sandbox page** (`sandbox.html`; MV3 forbids eval in extension pages): opaque origin, CSP `default-src 'none'` — no network, no cookies, no storage, no extension API, no access to the panel. Every `dv` call is relayed to the panel and executed by the content script's host-locked raw request. A fresh sandbox per run: Stop ends even `while (true) {}` without freezing the panel.
- 429 retried after `Retry-After` (capped 60 s, 6 attempts); errors carry Dataverse's message, `.status` and `.code`, and point at the script line ("Go to line"); output streamed (console, tables, plan / writes, progress) while the run goes on; leaving the tab doesn't stop a run.
- Saved scripts (kept in the browser, shared by every org — test on DEV, run on PROD), `.js` open / download, 6 templates: fill a lookup from a pivot table (entity sets and navigation property read from the metadata, ambiguous matches skipped and reported, writes in `$batch`), update rows from a file, delete what a FetchXML returns, bulk `$batch` with bypass headers, N:N links, read-only exploration.
- Content script: `scriptRequest` (the API Tester's raw request — now a shared `rawRequest` — with a 5-minute budget; a `$batch` counts each operation in the API meter, the API Tester included). Pure `scriptRuntime.js` (paths, keys, classification of every write, `$batch` wire format both ways, journal, rollback) + `scriptDemo.js` (a stateful demo org: rows, metadata, lookups, `$ref`, upsert, changesets all-or-nothing) + `scriptTemplates.js`; 29 tests (669), every template dry-run against the demo org.
- Hardened after an independent review, before release: a run ends only when every `dv` call has settled (writes not awaited — `forEach(async …)` — are carried through, journaled, and flagged); each run owns its buffers (a late answer never lands in the next run); the journal is saved every 2 s while a live run writes and when Colvio closes mid-run (`unlimitedStorage`, so the 10 MB quota never cuts it; a failed save is shown); a write left without response (timeout) is journaled as "may or may not have run" with its inverse; rollback resumes where it stopped instead of replaying what was undone; a journal is bound to its environment (refused on another org, import included — GUIDs are shared with copies of production); a deleted inactive row is recreated without its status reason, then set back; polymorphic lookups restored through their old target's navigation property; root-relative `@odata.id` undone correctly; Custom API functions (prefix_) are not called in a dry run; only `/api/data/` paths; alternate-key values URL-encoded, dates ISO, `{ $guid }` / `{ $raw }` function parameters; `$batch` Content-IDs follow op positions and `$n` references pass through; deep inserts marked partly reversible; no in-page fallback for the runner (the panel also checks the frame's opaque origin).
- API Tester: a `$batch` is paced by its operation count (header match case-insensitive), and the bridge waits up to 10 minutes so pacing can't read as a timeout.

### Fixed — second review of the Script Console (15 findings), before release
- **Web API only, for real**: a path such as `/api/data/v9.2/../../XRMServices/…` (or `%2e%2e`, a backslash, a tab) read as a Web API path but fetch() would have sent it to another endpoint, un-journaled. Dot segments, backslashes and control characters are now refused in every path, `$batch` operations and journal inverses included, and the content script checks the **resolved** path of every Script Console request (`/api/data/vX.Y/` or refused).
- **Stop stops at once**: Stop no longer waits for requests already on the wire (up to 5 minutes). The run ends immediately; those requests finish in the background, their writes land in the journal, and Run for real / Rollback stay locked until the last one is back ("Waiting for N request(s) sent before Stop…").
- **Plan and Writes have their own tabs**: a dry run after a live run hid that run's journal, and its Rollback, until a reload.
- **Before-images read as sets**: a live `dv.batch` read one full row per write, one after the other, before sending (a 500-op chunk = 500 sequential GETs of every column). Now rows of a table are read in filtered queries (`pk eq … or …`, ~100 ids per query, only the columns the updates change), and properties / references / alternate keys in ONE `$batch` of GETs. A single update also reads back only the columns it changes.
- **A failed metadata read isn't kept for the run**: one transient error on EntityDefinitions downgraded every later classification and made every later delete irreversible; the next need now reads again.
- **The journal is saved in chunks**: during a run only the chunks that changed are written (500 entries each) instead of the whole journal every 2 s — a 100k-write run no longer re-serializes ~30 MB per save. Older whole journals still load.
- **Saved scripts no longer erase each other** across Colvio panels (read-modify-write against storage, list refreshed when another panel saves).
- **The dry run vouches for the input's content**: re-loading a file with the same name and row count but other values asks for a new dry run.
- **Imported journals are validated**: a hand-edited file without its rollback lists crashed the module; every inverse must be a write on a Web API path.
- `dv.create(…, { returnRecord: true })` returns a row in a dry run too (placeholder id, columns sent, lookups bound), not a bare id string.
- Input files decode UTF-16 (Excel "Unicode Text") and Windows-1252 (Excel "CSV (semicolon)"), not only UTF-8 — shared `textDecode.js`, also used by the **Data Loader**, **Columns from file** and **Translations** CSV imports, which had the same UTF-8-only read.
- `STORE_LISTING.md`: the `unlimitedStorage` justification for the Privacy tab. Runtime tests now run on the Script Console's demo Dataverse (one mock instead of two; it learnt `or` filters and polymorphic lookup annotations); journal-entry stub shared. 13 new tests (692).

## [1.11.201] - 2026-10-22
### Added
- Automation › Plug-in steps: a **Runs as** column - the user set on the step (Run in User's Context), or "Calling user" (the rights of whoever triggered it); also in the CSV / Excel export. Its tooltip says what no registration shows: the plug-in's code can still switch to the SYSTEM user (`CreateOrganizationService(null)`).

## [1.11.200] - 2026-10-22
### Fixed - who a classic workflow really runs as
- Who runs it credited "runs as owner" only to real-time workflows set to Execute as: owner. Microsoft's rule is wider: a **background workflow started by an event runs in its owner's context** too, while one started **on demand** (Run Workflow) runs with the rights of the user who starts it, and a real-time one set to the calling user runs as whoever made the change. Background event-started workflows now count under their owner ("runs as · Background workflow").
- Automation › Workflows has a **Runs as** column with that rule per workflow: Owner (Execute as) / User who made the change / Owner (started by an event) / Owner when automatic, the user who starts it on demand / User who starts it (on demand) / As started by its parent process / Never starts. The Owner column of Cloud flows says in its tooltip that a flow's owner is not who its actions run as - each action uses the account of its connection.
- `getProcesses` now reads `ondemand` and `subprocess`. Pure `workflowRunAs` + 2 tests (650).

## [1.11.199] - 2026-10-22
### Added - Automation: who runs what
- **👤 Who runs it** (new tab in Automation): every identity that makes something run in the org, classified from its user record - **App registration** (application user, Entra app id with an Entra link), **Microsoft app** (platform application users, "# …"), **Built-in** (SYSTEM / INTEGRATION), **Service account** (non-interactive access mode), **Service account?** (a guess from the name or address: svc, integration, noreply, bot…, labelled as a guess), **Person**, **Microsoft support** / **Delegated admin** access modes, **Team** (owner teams), and **Not a Dataverse user** for a connection's account that matches nobody in the environment.
- For each identity, what it runs: the cloud flows and processes it **owns**, the real-time classic workflows that **run as** their owner, the plug-in steps that **run as** it (the step's impersonating user), the connection references it owns, and the connections whose **account** it is. Flags first: disabled identities behind active automation, people (rather than service accounts) behind active automation - it stops when they leave - and integration identities (app registrations, non-interactive users) that run nothing visible here, i.e. are used by an integration calling the Web API from outside. Filter chips per kind, search, CSV / Excel export.
- **Connections** view: every connection reference with its connector, **the account it is signed in with** - read from Dataverse's connection instances (`connectioninstance.accountname`) when the environment stores them, "not stored in Dataverse" otherwise, "no connection" when the reference is empty - its owner, and the flows that use it, read from every cloud flow's definition (25 per request, progress, Stop). Flows that use the run-only user's own connection are listed apart.
- Reads are set-based: connection references and instances paged, the users behind owners / run-as / accounts by id and by account name 40 per filtered read plus every application and non-interactive user, flow definitions paged. `getProcesses` now carries owner id / type, created-by and `runas`; `getPluginSteps` the run-as user. Content actions `getWhoRunsData`, `getIdentityUsers`, `getFlowDefinitionsPage`. Pure `identities.js` + demo org + 8 tests (648).

## [1.11.198] - 2026-10-20
### Changed
- What's New card rewritten for the arc since the store's 1.11.181: Record access, Health check, Web Resources, the writes (plug-in steps, choice values, columns from file), the data-model tools, SQL UPDATE / DELETE, the Explorer's To file / Save as view / OData paste, big-org reads and the review pass - 8 items EN / FR. Record activity and the privacy line (already in 1.11.181) are out.

## [1.11.197] — 2026-10-20
### Review pass over 1.11.177 → 1.11.196 (five parallel reviews, every finding checked in the code)
#### Fixed — reads and writes
- **API pacing no longer reads as a timeout**: the request timer was armed before the pacing wait, so under exactly the load the meter exists for, a paced request aborted with "D365 did not respond". The wait now comes first (`dvRequest` and the API Tester).
- **Publish and metadata creates get the long budget**: `PublishXml`, column and relationship creates (Columns from file, choice edits, web resources, Translation Manager) were cut at 25 s by the content script and 30 s by the panel — on a big org the server finished, Colvio reported a failure. They now have the same 9.5-minute budget as Restore; `getAccessAuditFloor` joined the long-operation list.
- **A failure can't shrink into a smaller answer any more**: Export All OptionSets rethrows anything but a missing type (a throttled read used to export half the columns silently, the panel now shows the error); the data dictionary's per-table fallback rethrows real failures instead of dropping the table; the last-login scan bisects only on the genuine 50,000-row aggregate error; the web resources list falls back to the reduced read only on the property error, from page 1, without keeping the rows already read.
- **SQL UPDATE / DELETE preview cut short by a page error** no longer gets an Apply button — "Preview incomplete, run it again" instead of applying to the rows read so far.
- **Save as view** is confirmed on production like every other write.
- **Choice editor**: a publish failure after a successful change now says "done but NOT published" and reloads the list (it used to read as the change failing, inviting a duplicate); InsertOptionValue's new value is read from the response's real property (`NewOption`).
- **Web Resources**: text typed while a save was running was marked saved (the editor is now disabled during the write and "saved" is what was written); an unreadable resource no longer opens as an empty editable file; UTF-16 resources are shown read-only instead of being re-encoded as UTF-8; the content search names the resources it couldn't read.
- **Health check** stops its reads when you leave the module; **Columns from file** reports a stopped run as "Stopped — N created, M not sent" (not "skipped"), can't be closed while publishing, and its sheet reader now takes "Name" as the schema name when a "Display name" column is also there, "Choices" as multi-select, "4,000" as four thousand, explicit yes/no values ("1:Yes;0:No") in any order, a float precision up to 5 (Dataverse's bound), rich text through `FormatName`.
- **Record access**: a record owned by an owner team the user belongs to counts as theirs at the User depth (the advice used to ask for Organization depth); RetrieveAccessOrigin's error is shown when the sentence is missing.
- **Fill rate**: rows dated before the oldest-row probe or after today (overridden created-on, clock skew) are counted by two open-ended slices — they were silently left out of "exact" totals on big tables.
- **Record activity**: a system job created after the save's own window (someone else's save of the same record) no longer seeds the chain as "exact"; flow runs carry the "matched by flow and time" note and a flag when more runs started than were read; the flow-run read has no blind unfiltered fallback; every flow is named (not the first 40).
- **Service worker**: pending trace-log reverts are re-armed on every start (alarms don't survive a browser restart or an extension update — the org could stay on "All"); a save keeps at most 50 ops (the count stays) and the session store halves its list on a quota error instead of dropping every later save.
- Parsing: SQL `DELETE … JOIN` refused with the reason (the join word was read as an alias); `--` comments stripped outside string literals only; single-quoted FetchXML `page` / `count` attributes handled; a wrapped OData query loses its indentation with its line breaks; the view's key is found past nested link-entities and alias-first attributes.
- Exports: a typed negative number is no longer prefixed with an apostrophe in CSV; XLSX writes a choice's or yes/no's label instead of the raw number / boolean (a number keeps its type when the label is that number formatted).
- Metadata: Export All OptionSets failures shown; Escape closes the data dictionary window; the batch checkboxes of Automation are disabled during a write.
#### Docs and store text
- Store descriptions (EN / FR) rewritten for the current arc: 23 modules, Web Resources and Health check listed, WHAT'S NEW = this arc; STORE_LISTING, README (permissions incl. `webRequest` / `alarms`, build size, no more "200k-edge cap", 15–60 min trace switch), PRIVACY (three host wildcards), XRMTOOLBOX.md, in-app Help (Metadata, Explorer, SQL, Show All Data › Record access, Apps) brought in line with the code.
- 13 new test cases (640).

## [1.11.196] — 2026-10-20
### Added — Metadata: create columns in bulk from a file
- **➕ Columns from file** on the selected table: a CSV / Excel sheet describes the columns — Display name, Type (text, multiline, whole number, big integer, decimal, float, currency, yes/no, date, date and time, choice, multi-select, lookup — many spellings accepted), Required (optional / recommended / required), Max length, Precision, Min, Max, Options (“Low;Medium;High” or “1:A;2:B” — values otherwise follow the publisher's option value prefix), Target (lookup table), Format (email, url, phone, text area, rich text…), Description; the Schema name is optional and derived from the display name with the solution's prefix (“Annual revenue (EUR)” → `new_AnnualRevenueEUR`). A **template CSV** is one click away.
- **Checked before anything is sent**, row by row: unknown type or required level, a schema name that doesn't carry the prefix or isn't valid, a column that already exists on the table, the same name twice in the file, a choice without options or with duplicate options, a lookup without a target or to a table the org doesn't have, text lengths, precisions and ranges out of Dataverse's bounds. Rows with errors are shown with the reason and skipped.
- **Created one by one** with Dataverse's own metadata bodies (a lookup is a one-to-many relationship carrying the column, referential delete), in the **unmanaged solution you pick** (its publisher gives the prefix), with progress and Stop; then the table is **published once** and its columns reloaded. Per-row result (created / failed with the server's reason / skipped), results export. Confirmed with the list, a second time on production.
- Content script: `getPublishingTargets` (unmanaged solutions with their publisher prefixes, the org's language) and `createColumn` (only Dataverse's own column types pass, schema names checked, `MSCRM.SolutionUniqueName` header). Pure `columnSpec.js` + 8 tests (627).

## [1.11.195] — 2026-10-20
### Added — 📜 Web Resources (new module, Develop)
- **The list**: every web resource of the org (scripts, styles, HTML, XML, SVG, images, RESX…), paged, with kind, managed flag, last modification; Microsoft's and hidden ones behind a toggle; filter by name and kind.
- **Editor** for text kinds (a plain code area, monospace, no wrapping): **Save**, **Save & publish** (Ctrl+S), **Revert**; each write confirmed with the new size and what it means (published = every form and page that loads it gets this version at once, for every user; saved only = users keep the published version), a second time on production; a resource from a managed solution warns that its next import may overwrite the change. The UTF-8 BOM is kept as it was. Images show a preview; any kind downloads as its file; **Open ↗** shows the published version in Dynamics 365. Update-only PATCH of the content, publish through `PublishXml` of that resource alone.
- **🔎 Search in contents**: reads the text resources (as filtered) 25 per request with progress and Stop, keeps them in memory for the session, and lists every line holding what you type — a column's logical name before you delete or rename it, a URL, a function — case and whole-word options; a hit opens the editor on its line. This is what Metadata › Dependencies can't see: Dataverse never tracks a name typed inside a script.
- Content script: `getWebResources`, `getWebResourceContents` (packets by id), `updateWebResource`, `publishWebResources`. Pure `webResources.js` (types, base64 ⇄ UTF-8 with BOM, search, line offsets) + demo org + 8 tests (619). Help entry EN / FR; the tour now says 23 modules.

### Fixed
- Metadata › Values: a React key warning in demo mode (option rows keyed on a missing value).

## [1.11.194] — 2026-10-20
### Added — Metadata: edit the values of a choice column
- **✏️ Edit values** in a choice column's Values window: **add** an option (label, value optional — Dataverse then picks one with your publisher's prefix), **rename** one (labels in other languages kept), **reorder** them (↑ ↓, then Save order) and **delete** one — through Dataverse's own actions (`InsertOptionValue`, `UpdateOptionValue`, `OrderOption`, `DeleteOptionValue`), then published at once (the table, or the global choice). The list re-reads after each change.
- Says what it touches: a **global choice** changes for every column that uses it; a choice from a managed solution may be overwritten by its next import (or is refused when not customizable). Before a **delete**, one aggregate counts the rows of the column that hold the value ("past 50,000" when the server can't count) — they keep the number but lose the label, which the confirmation spells out. Duplicate labels and values, empty labels and out-of-range values are refused before anything is sent. Every write confirmed, a second time on production.
- Content script: `getOptionSetInfo`, `optionSetChange` (only the known parameters pass), `publishOptionSet`. Pure `optionSetEdit.js` + demo store + 6 tests (611).

### Changed
- What's New rewritten to 9 tighter items for the whole arc since the store's 1.11.176.

## [1.11.193] — 2026-10-20
### Added — Automation: plug-in step writes
- **Enable / disable** a plug-in step from its row, or a whole **selection** (tick rows, or "select every step shown" — e.g. filter on an assembly and switch all its steps off before a data migration). One step is one update; a selection goes in $batch chunks of 50 (update-only, two at a time) with progress and Stop. The confirmation lists the steps and says what it means (they stop at once, for every user, with whatever they enforce), how many come from managed solutions (their next import may set the state back) and which are already in that state (left as is). A second confirmation on production. The rows take the written state; a failed row keeps its own and the first server reason is shown.
- **Filtering attributes** of an Update step: a new Filtering column shows how many columns a step filters on, or "⚠ all" when it has none (it runs on every update of any column). Click to tick columns from the table's own metadata (updatable columns, plus any it filters on today that the metadata no longer lists); the footer counts what's added / removed; Save confirms with the diff, a second time on production. Clearing them all says the step will then run on every update.
- Pure `stepAdmin.js` (state patches, plans, confirmation texts, local truth after a partial batch — batch errors number their rows from 1) + 5 tests (605). Demo smoke: filtering edited, a selection of 3 with one already disabled.

## [1.11.192] — 2026-10-20
### Added — 🩺 Health check (new module, Admin)
- **One report on what silently hurts the environment**, 12 checks run one after the other: the plug-in trace log setting ("All" flagged in production), auditing and its retention, **system jobs failed in the last 7 days** grouped by job name, **suspended system jobs**, **active cloud flows owned by disabled users**, **synchronous Update plug-in steps without filtering attributes** (custom steps), real-time classic workflows, **connection references without a connection**, **environment variables with neither a value nor a default**, enabled interactive users without a security role of their own, **unmanaged solutions in production**, and the size of the log tables (system jobs, workflow logs, plug-in traces — Dataverse's own row-count snapshot).
- Each check is a few reads: FetchXML aggregates (past the 50,000-row aggregate limit the report says so instead of guessing), or full lists read page by page with the paging cookie — never capped, never one request per item. A check that can't run says why (e.g. a missing privilege) and the others still answer. Worst first; each finding says what to do, its items open in place.
- **📋 Copy report** — a plain-text summary to paste in a ticket or a chat; CSV / Excel with one row per item. Stop keeps the checks done so far. Read-only. Request count shown.
- Pure `healthCheck.js` (checks, paging, tally, exports) + demo org + 5 tests (600). Help entry EN / FR.

## [1.11.191] — 2026-10-20
### Added — Metadata: solution layers
- **📑 Layers** of the selected table (header) or of a column (📑 on its row): Dataverse's component layers (`msdyn_componentlayers` — what the maker portal shows under "See solution layers"), top layer first: order, solution, publisher, managed / unmanaged ("Active") / system, overwrite time, and the properties each layer changes — a value that a higher layer sets again is struck through (it doesn't win). One read; each layer's full component JSON isn't downloaded.
- The verdict on top: **an unmanaged "Active" layer on a managed solution** is flagged with the properties it overrides — what the next import of that solution changes there stays hidden until the Active layer is removed (the classic "my deployed change doesn't show"). Unmanaged-on-system (a component made in this environment), several managed solutions (the top one wins), managed only, system only are told apart.
- Read-only: removing an unmanaged layer stays a maker-portal action ("Remove active customizations" can't be undone, and its API isn't documented). CSV / Excel export (one row per layer and property). Pure `solutionLayers.js` + demo + 3 tests (595).

## [1.11.190] — 2026-10-20
### Added — Show All Data: why can (can't) a user see or edit this record?
- **🔐 Record access** panel: search a user by name or email (or click **Me**), and get, for each right on the record — Read, Write, Append, Append to, Delete, Assign, Share — **Dataverse's own yes / no** (`RetrievePrincipalAccess`) and **why**: the role or the team role that grants it and at which depth (User, Business Unit, Parent: Child BU, Organization) measured against the record's owner and business unit, or a share to the user or to one of their teams. Dataverse's own sentence (`RetrieveAccessOrigin`) when the org has it.
- For every **no**: their widest depth for that right versus the depth this record needs (from where it sits: owned by them, in their BU, below it, outside their branch), "or share it with them — they have the privilege, a share would work", or "a share alone won't do: no privilege to back it" (Dataverse ignores a share without at least User-level privilege), or assign the record to them / a team they belong to.
- Also shown: where the record sits ("owned by …, in France — outside the user's business unit branch (Spain)"), the user's roles (and the ones assigned in another business unit), their teams by kind (owner, access, Entra group — with the note that Entra group membership appears only after a first sign-in), who the record is shared with (the user's own shares highlighted), disabled users, restricted access modes (read-only, administrative), organization-owned tables (a role gives all rows; nothing to assign or share). Every path per right on click; CSV / Excel export.
- When the explanation and Dataverse disagree it says so — Dataverse's answer wins (hierarchy security, access inherited from a related record, and column-level security aren't modeled).
- **A fixed number of reads per check**, none per role, team or privilege: the user with their roles, their teams with the teams' roles, the table's privileges, the record's owner, the grants of all those roles on those privileges (one filtered read per 40 roles), the business-unit tree, then the three Dataverse functions. Pure `accessDiagnosis.js` + demo org + 11 tests (592).

## [1.11.189] — 2026-10-20
### Added — Metadata: what breaks if I delete this?
- **🧨 Dependencies** of a column (🧨 on its row) or of the selected table (header button), two questions: **What blocks deleting it** — Dataverse's own `RetrieveDependenciesForDelete`, the components that must stop using it before the delete is allowed — and **Everything that uses it** (`RetrieveDependentComponents`, the useful one for a standard column, which can't be deleted at all). Custom columns and tables open on the first, standard ones on the second.
- Every component is **named and grouped**: forms (main, quick create, quick view, card…), views, charts, processes told apart (business rule, cloud flow, classic workflow, custom action, business process flow), plug-in steps and step images, column and relationship mappings, alternate keys, duplicate detection rules, field security permissions, web resources, controls, apps, site maps, SLAs, canvas apps… with its table, its state (draft / disabled), *through* which part when a table's dependency goes through one of its columns, an "unpublished" flag, and **how to remove that dependency**. In "everything that uses it", the table's own forms, views and columns (deleted with it) are set apart. CSV / Excel export.
- Read-only. One read for the dependencies, then one read per component type to name them (25 ids per read, columns and keys through their tables 10 at a time, four reads at a time) — never one request per component; a type that can't be read stays listed by kind and id. The footer says what Dataverse doesn't track: a name typed inside JavaScript, plug-in code, flow expressions or report queries.
- Pure `deleteImpact.js` (kinds, hints, merging, own parts) + demo answers + 7 tests (581).

### Fixed — no silent caps
- **Solutions › components**: a solution was read with `$top=5000`, so a bigger one lost components silently; every component is now read, page by page.
- **Apps › dependency analysis**: the form / view dependency graph stopped at 200,000 edges ("counts are a floor"). It now asks the server only for the edges it uses (attributes, choices and relationships required by forms and views) and reads all of them — no cap, no truncation warning.

## [1.11.188] — 2026-10-20
### Fixed
- **Explorer › Save as view** (1.11.186): the view-creation action in the content script had no `break`, so after creating the view it also ran the next action — a full read of every user of the org. The view was created, but the answer was the user list, the extra paging cost API requests on big orgs, and past 30 seconds the save reported a timeout although the view existed (a retry would create it twice). The action now stops after the create.
- Lint: `no-fallthrough` is now an error, so an action without `break` can't ship again (the sweep found no other one).

## [1.11.187] — 2026-10-20
### Added — Metadata: fill rate and data dictionary
- **📊 Fill rate** of the selected table: for every column, how many rows hold a value — exact, from FetchXML aggregates (row count + `countcolumn`, 40 columns per query). A table past Dataverse's 50,000-row aggregate limit is first cut into created-on date slices (bisection; rows without a date get their own slice), then every chunk of columns is counted on every slice and summed — a few dozen requests on a table of millions of rows, never one per row or per column. A column the server refuses to aggregate is isolated (the chunk is split down to it) and marked, the others still counted; images, files, virtual and multi-select columns are listed as not countable. The fields table gains a Filled column (bar + %), the header sums up columns never filled and under 5 %, the fields export gains Filled rows / Filled %. Stop shows nothing (a partial count would mislead). Pure `fillRate.js` + 8 tests.
- **📚 Data dictionary**: every column of the custom tables, the tables shown in the list, or all tables — type, required level, custom, primary key / name, valid for create / update, column and table descriptions — one row per column (helper columns like a lookup's name left out). Tables are read 20 per metadata query (an org that refuses the "or" filter is read table by table for that packet) and the rows are streamed to the CSV or Excel file; Stop or an error leaves no file. Pure `dataDictionary.js` + 4 tests.

### Changed
- **Export All OptionSets** reads every choice column of the table in four requests (one per choice type: choice, multi-select, state, status — local or global options) instead of one request per column.

## [1.11.186] — 2026-10-20
### Added — Explorer: save a query as a personal view
- **👁 Save as view** next to ⭐: the query becomes a personal view (`userquery`) of its table — its columns, filters and sort — in the app's view selector under My views; only its owner sees it and Dynamics 365 can share it. From FetchXML mode as written; from SQL through the transpiler; from the **Builder** through a new Builder → FetchXML conversion (groups and their and/or, text operators as like / not-like, null checks, comparisons, booleans as 1/0, sort).
- The view's FetchXML is cleaned of what a view can't hold (page, count, top, paging cookie, total count) and always carries the table's key; its layout lists the query's columns (link-entity ones as alias.attribute) with the table's ObjectTypeCode and name column (`getEntityMetadata` now returns ObjectTypeCode).
- Refused with the reason, before anything is created: OData queries, UPDATE / DELETE, aggregates, `<all-attributes/>`, Builder queries with expanded lookups or relational filters (build those in FetchXML mode), conditions a view can't express.
- Pure `viewSave.js` + 7 tests (562). Demo smoke: Builder and SQL views created, OData refused.

## [1.11.185] — 2026-10-19
### Added — Explorer SQL: UPDATE and DELETE, always previewed (the SQL 4 CDS gesture)
- `UPDATE <table> SET col = value[, …] WHERE …` and `DELETE FROM <table> WHERE …` in SQL mode. **Execute becomes "Preview UPDATE / DELETE"**: the values are typed first (same shared code as inline edit and bulk update — an option set needs its number, a lookup a GUID bound through its navigation property, a wrong value is refused with the reason before anything runs), then the WHERE runs as a SELECT (key, name, and the current value of every column being set) through the same engine as any query — native `?sql=` or transpiled — and the grid shows EVERY row it touches.
- **Apply** writes exactly the preview's rows: update-only PATCH (`If-Match: *` — a vanished row fails instead of being re-created) in $batch chunks of 100 × 4, or the batched DELETE; confirmation with the statement, a second one on production, progress, Cancel (rows not yet sent stay untouched, said so), the server's reason for failures. CanBeDeleted is checked before a DELETE preview.
- Refused with the reason: no WHERE (touch every row on purpose with `WHERE <primary key> IS NOT NULL`), UPDATE … FROM / JOIN, expressions or other columns as values, a column set twice, columns that aren't on the table. "To file" doesn't stream a write statement.
- Pure `sqlWrite.js` (parser with quote-aware scanning, preview SELECT, value typing bridge, shared `updateMetaFor` — the Explorer's own update metadata now uses it too) + 9 tests (555). Demo smoke: preview, apply, delete, refusal, back to SELECT.

### Changed
- System Ops › System jobs opens on the last 7 days (like flow runs): the system job table is often an org's largest, and an unbounded first read could time out. Clearing the date reads everything, page by page.

## [1.11.184] — 2026-10-19
### Added — Explorer: every row, whatever the size ("all or nothing")
- **⬇ To file** next to Execute: runs the query and streams every row to the CSV or Excel file you pick — page after page, written and forgotten, nothing held in the browser. CSV has no limit; Excel gets a new sheet every 1,048,576 rows (its own limit) and cells over its 32,767 characters are cut and counted. Works in every mode (Builder, OData, FetchXML, SQL native or transpiled), with progress, rate and Stop. Stop or an error leaves NO file — a partial file would look complete. The header is exactly the query's columns when it names them ($select, <attribute>, Builder columns); otherwise the first page tells, and a column that only appears later stops the stream with the reason instead of writing an incomplete file.
- The XLSX is written by hand as a streamed ZIP (one deflate stream per part, sizes in data descriptors) — no in-memory workbook. Pure `streamExport.js` (CSV/XLSX sinks, CRC-32, cell typing) read back by SheetJS in tests.
- **A result too big for memory is never shown partially**: when the browser's heap passes 70 % while pages arrive, the grid stops, shows nothing, and offers the stream ("N rows read when memory ran short").
- The Results CSV / Excel buttons stream to a file too above 100,000 rows (a save dialog; smaller lists keep the one-click download).

### Changed — big results load faster
- Pages are appended in place: every page used to copy the whole accumulated set (quadratic — hundreds of millions of copies on a 2M-row result). The grid repaints on a version counter.
- **FetchXML pages with the server's paging cookie** (every page as cheap as the first); a query the cookie doesn't fit falls back to page numbers by itself. The table's entity set is read once per table — it was read again for every page.

### Fixed
- A FetchXML with a client-side HAVING sent the HAVING block to the server from page 2 on (page 1 removed it): grouped results spanning several pages failed at page 2.
- 11 tests (546).

## [1.11.183] — 2026-10-18
### Changed — big orgs: sets instead of loops, a real API meter, smaller pages
- **Last logins (Bulk settings)** are no longer one request per user. The user-access audit is read in time windows walked backwards from now, one aggregate per window (the latest login per user, server-side); a window the server truncates (audit = elastic table, 500 groups, 50k scanned rows) is split in two down to one hour, and a busy hour is read raw. Windows grow while the org is quiet and shrink when they had to be split. The walk stops once every listed user is found or at the audit's first row — only then is "Never" certain. Stop keeps what was found; the rest shows "none since <date>" and matches neither filter; "Scan further" resumes. Pure `lastLoginScan.js` + 5 tests. A 5,000-user org went from ~5,000 requests to a few dozen.
- **Security › Org-wide view** reads the grants of every role in ONE paged query on the role ↔ privilege table (50 roles per URL) and computes the matrices in the panel (pure `privilegeMatrix.js` + 3 tests) — it used to open every role (one request each). A failed read is said as such, with Retry.
- **API meter**: the sidebar shows the requests sent in the last 5 minutes against Dataverse's per-user quota (6,000) — the old counter showed nothing. Every operation inside a $batch counts. Above 90 % Colvio **waits for the window to slide** before sending, instead of hitting 429s and their back-off; the time spent waiting is in the tooltip.
- **Smaller pages**: reads ask for the annotations the UI uses (formatted values, lookup table names, FetchXML paging) instead of every annotation — the navigation-property one, read nowhere, was one more string per lookup per row. Id-only reads (counts, grants, audit scans, privilege catalog) ask for none. The API Tester still shows everything.
- Recycle Bin's "who deleted" audit read is bounded to the last 90 days (it had no time bound on a table that can hold hundreds of millions of rows).

## [1.11.182] — 2026-10-16
### Added — Explorer: update a saved query in one click, paste any OData query (a user's request)
- **Saved queries**: the one you loaded shows next to ⭐ (📂 name) with **💾 Update**, which overwrites it with the current query in one click ("✓ Saved"). ⭐ still saves as a new name — prefilled with the loaded one — and the dialog now says when a name already exists ("saving replaces it", button **Overwrite**) instead of replacing it silently. The saved list marks the loaded query and shows each one's mode (OData / FetchXML / SQL / columns) and date. Switching table detaches it; deleting it too.
- **Paste an OData query**: the OData box takes a full Web API URL (copied from the browser, Postman, XrmToolBox; %-encoded or not), "/api/data/v9.x/…", or a bare "accounts?$select=…". Pasting one opens ITS table (switching if needed) with the query cleaned up; a URL from another environment runs on this one and says so. Before any table is picked, the Explorer offers a paste box that does the same. Full URLs used to fail with "Invalid path". Pure `odataPaste.js` + 8 tests.

### Fixed — saved queries and templates did nothing in demo mode
- Their restore waited for a "fields loaded" callback that only the live path fires. One helper (`afterFields`) now runs it right away in demo, for saved queries, templates and the Apps "Open in Explorer" handoff alike.

## [1.11.181] — 2026-10-14
### Changed — the "What's new" card is rewritten for the users coming from the store's 1.11.176
- The Chrome Web Store now serves 1.11.176, so its users already saw Teams, Storage, native SQL, Bulk settings and the rest. The card now lists only what this update brings them: Record activity (what a save triggered — plug-ins, system jobs, flows), the failure details (full error, the step, its recent runs, what a 401 means, flow runs in Power Automate), the self-reverting "Log every plug-in" switch, the Security privilege filter, and a plain statement of what the new read-only observation of the tab's requests keeps (record + column names, never values, memory only). EN + FR.

## [1.11.180] — 2026-10-14
### Fixed — a system job's detail stayed on "Loading the job, its step and its history…" (seen live)
- The step's history searched the system job table on the step lookup alone, with no time bound — on a real org that table holds millions of rows. It now searches by job name + step over the last 30 days, and the detail shows in two parts: the job and its step at once (two reads by id), the runs when they arrive, with their own spinner and, if the search fails, the reason.
- A step that deletes its successful jobs (asyncautodelete) only leaves failures behind: its history now says so ("N failures in the last 30 days — successful runs are deleted automatically") instead of claiming it fails every time.
- 3 tests (518).

## [1.11.179] — 2026-10-14
### Added — Record activity: the details that tell you what to do next
- **System jobs open on click**: the full message (the stack, not just the one-liner), start / end, retries, on whose behalf; **the step behind the job** (`owningextensionid`): name, stage, mode, order, trigger columns, the user it runs as, and WHETHER it has a secure / unsecure configuration — never their content (they can hold secrets); **its last 20 runs**: "failing every time since …, last success …" vs "this failure is new" vs "3 of the last 20 failed"; an **Open in D365** link and Copy (message, step, history and trace in one paste).
- **What a failure usually means**: 401 / 403 / invalid credentials → the external service refused the key, secret or token, and where a step usually gets them; timeouts; unreachable services. And the reminder that a failed job doesn't run again on its own — save the record again after the fix.
- **Plug-in step facts** in every trace's detail (synchronous ones too).
- **Cloud flows**: each flow shows its trigger in words (when a row is … · columns · filter · scope); the run's error code with its message; **Open run ↗ / Open failed run ↗** and a link to the flow in Power Automate (commercial, US Government and China clouds; the link uses the Dataverse flow id — to confirm on a live org). Dataverse keeps no "failing action" column on flow runs: the error message is what it records.

### Fixed — asynchronous plug-ins' traces weren't found (seen live: "No plug-in ran for this save" next to two async jobs)
- An asynchronous plug-in's trace doesn't always share its save's correlation id. Traces are now matched to each system job by its request id or id, by correlation + plug-in class, and else by the same plug-in class running inside the job's start → end window (said on screen). The empty message no longer says "no plug-in ran" when asynchronous ones did — it points to their jobs; a job with no trace says the plug-in may write none.
- 9 tests (jobs ↔ traces, history streaks, trigger text, Power Automate links, OData string escaping); the demo gains a survey-sync plug-in failing with 401 for six runs in a row, whose trace carries another correlation id.

## [1.11.178] — 2026-10-14
### Added — Show All Data › Record activity: what each save of the record triggered
- Save a record in its Dynamics 365 tab and Show All Data lists that save — time, kind (saved / created / deleted / bound action), outcome (HTTP status and duration, or the failure), the columns sent (by their labels) — with what it set off:
  - **Plug-ins**, as execution chains in order: stage (pre-validation / pre-operation / post-operation / asynchronous, from each trace's step), class, duration, cascades on other tables indented under their depth, the exception message in red; click a row for the full trace text and exception, with Copy.
  - **System jobs** of the record (asynchronous plug-ins, classic workflows): state and duration, the failure message when one fails.
  - **Cloud flows** whose Dataverse trigger watches the table (`callbackregistration`): *Triggered* / *May trigger* (row filter, owner scope) with their run (flowrun: status, duration, error), and *Won't trigger* with the reason — none of its trigger columns were sent (a plug-in could still change them), triggers on add only, flow turned off, or the save failed (nothing committed).
- How a save is found: the background service worker OBSERVES the D365 tab's Web API writes (new `webRequest` permission — read-only: nothing is blocked, changed or sent) and keeps, per org and in session memory only, the record, the column NAMES (never the values), the status, the response's request ids and the server clock. Traces are matched exactly when the response's request id is on a trace or through the record's own system jobs, otherwise by server time on the table (said on screen). A record's jobs and flow runs are only credited to a save until the record's next save.
- Refreshes on its own only while a job or a run is still going (2 → 5 → 10 → 30 s, 10 minutes at most, paused while the panel tab is hidden); otherwise ↻ Refresh.
- **Trace log switch**: the org's plug-in trace log setting is shown (Off / Exceptions only / All); "Log every plug-in for 15 / 30 / 60 min" sets it to All after a confirmation (and the production one) and sets it back by itself (new `alarms` permission — the revert goes through a tab of that org and retries every 5 minutes if none is open), with Revert now.
- Demo mode: three saves of the demo account run through the real matching code against a fake org (an asynchronous plug-in and a flow finish a few seconds later). Pure `saveCapture.js`, `recordActivity.js`, `recordActivityLoader.js` (query injected) and `recordActivityDemo.js` — 33 tests; the built service worker was run under a mocked Chrome API.

## [1.11.177] — 2026-10-13
### Added — Security Audit: list the roles that hold a privilege
- A "Has privilege…" picker above the role list: type a few words ("export excel", "read account", "bulk") and pick any privilege of the org — table rights and the miscellaneous ones (Export to Excel, Bulk Delete, Publish, Act on behalf of another user…) that the Org-wide view, built on table operations, never covered. The list keeps only the roles that hold it, widest depth first, each with its depth pie; a minimum depth narrows it (Business Unit and wider … Organization only), the Custom / Managed chips and the search still apply, and what's listed exports to CSV / Excel.
- One query per pick on the role ↔ privilege table (`roleprivilegescollection`, filtered on the privilege) instead of opening every role; the picker's catalog loads on first focus. Errors are shown with Retry, never as "no role holds it".
- Pure `rolePrivilegeFilter.js` (readable names, search ranking, depth masks, role matching, export rows) + 12 tests; demo mode has a plausible grant table.

### Fixed — privilege names could stay as bare GUIDs until D365 was reloaded
- The privilege catalog behind the role privileges list and the Matrix was cached BEFORE it finished loading: one failed page left a partial catalog that every later call trusted. One loader now publishes it only once complete (the two inline copies are gone).

## [1.11.176] — 2026-10-07
### Added — Bulk settings: Last login column and a signed-in filter
- Each listed user's last login (the last time they opened a model-driven app — user-access audit, action 64, the same source as the Users list), read in the background a few requests at a time and kept for the session; shown as date + days ago, or "Never".
- Filter chips Any login / Signed in / Never signed in, to change a setting only for the people who actually use the app. They unlock once every listed user's date is known — filtering on half-read dates could leave people out of a write — and a user whose date couldn't be read matches neither (never assumed), with a Retry. The CSV / Excel export gains a Last login column. 6 tests.
- Demo: last logins follow a fixed, plausible table (recent logins, an analyst who never signed in, old dates on disabled accounts) — the previous hash put every demo user at "Never".

## [1.11.175] — 2026-10-07
### Added — Users & Licenses › Bulk settings: users' personal settings and mailboxes, in bulk
- A second view in Users & Licenses (Users | Bulk settings) for the settings a project start changes for everyone. **Personal settings** (`usersettings`, one row per user): email tracking (`incomingemailfilteringmethod`, 0–4), time zone (the org's own `timezonedefinitions`), UI and help language (provisioned languages only), regional format (`localeid`), currency (`transactioncurrencyid@odata.bind`), records per page, send-as, script error reporting, default search. **Mailboxes** (`mailbox`, user mailboxes only — queue mailboxes skipped): incoming / outgoing / appointments-contacts-tasks delivery methods and email approval, with the approval rights stated on screen (privilege + System Administrator + Global / Exchange admin or Delegated Mailbox Approver with Exchange Online; a user may approve their own mailbox). Test & Enable is an admin action, not a column — the help says to run it after changing delivery methods.
- Filter users by search, business unit, security role (direct holders), status and people vs service & app accounts (excluded by default). Each row shows the current value readably and what would change; users already at the value are skipped and counted. Production confirmation, 4 writes in parallel with progress and Cancel (already-written ones stay — the UI says so), per-user result with the server's message, "select only the failures to retry", values reloaded from the server, CSV/Excel export of the current values.
- Reads ride the generic query action with full paging (nextLink, org-host-checked); writes ride the existing update action — no new content.js surface. Pure `userSettingsCatalog.js` (catalog, formatting, PATCH bodies, change plan, filters, concurrency-limited writer) + deterministic demo `userSettingsDemo.js` — 34 tests.

### Fixed — Data Explorer identified records by guessing, and an update could create a record
- The Explorer found a row's record id with a `<table>id` rule, then the first GUID column ending in "id". On tables whose key isn't `<table>id` — `usersettings` (`systemuserid`), activities — another GUID column could be picked. The table list now carries each table's `PrimaryIdAttribute`; edits, bulk update, bulk delete and post-delete row removal use it, and a row without its key column can't be edited (the Explorer says to add it) instead of falling back to a guess. Entity cache key versioned so the key loads right after the update. 3 tests.
- Every single-record update (Explorer inline edit and bulk update, Show All Data, BPF manager, System Ops) now sends `If-Match: *`: a bare PATCH is an upsert, so a wrong id would have CREATED a record instead of failing.

## [1.11.174] — 2026-10-06
### Fixed — Data Loader: existing records reported "not found" when the match column has duplicates
- Existence checks (UPDATE-only / DELETE / delta / dry run) and batched lookup resolution query OR-chunks of N values with `$top = N`. On a match field that is NOT unique in the org, duplicates filled the page and pushed other existing values out: they read as "not found" — an UPSERT then created yet another duplicate, a DELETE dry run said "nothing to delete". A page that comes back full is now treated as possibly truncated and its unseen values are re-checked one by one (pure `valuesToVerifyOneByOne` + 3 tests). Unique keys cost nothing extra.
- Import Log header counts every status present (unchanged, would create / update, deleted…) instead of four fixed ones that showed "0 skipped" next to a delta "Skipped 1". Pre-flight texts: "1 option-set field has", and the numeric hint points to the transforms that exist ("float", "int"). The alternate-key hint follows the mode (delete / update / upsert).

### Fixed — found while filming the last four modules
- **Layout**: the floating ? / FR / theme buttons covered the last row of every module — and the Loader wizard's Preview / Dry run / Load buttons at the end of the page. The content area keeps room for them.
- **Schema (ERD)**: hovering an N:N line now shows its relationship name (as the help text said; the line ignored the mouse). A lookup to the card's own table, or between cards stacked in the same column, loops outside the cards instead of cutting through them. Fit uses the current card heights (expanded / tables-only); the toolbar zoom keeps the view's centre. Pure `erdGeometry.js` + 7 tests.
- **API Tester**: an absolute URL (nextLink…) is previewed and copied as cURL as typed, not prefixed with the org's API path; Ctrl+Enter no longer sends a body the JSON check rejects; JSON errors give the line once; the RetrieveCurrentOrganization template carries its own name; the DELETE confirmation no longer says Dataverse has no recycle bin.
- **Recycle Bin**: starting a new restore clears the previous result card.

### Changed — demo mode, now filmable
- **Data Loader**: a demo run goes through the real import engine (transforms, option sets, existence checks, delta, dry run, live per-row log, result, rollback) against an in-memory copy of the demo accounts — it used to show a fixed "N-1 created, 1 updated" after 2 s. Account gets the demo org's own columns and its alternate key. `loaderDemo.js` + 14 tests.
- **Recycle Bin**: a plausible bin (accounts and contacts deleted by named users, a 153-row mass delete paged 100 at a time, server-side name search, restore that leaves the list, one deterministic key-conflict failure). `recycleBinDemo.js` + 15 tests.
- **API Tester**: realistic Dataverse responses instead of `"mock": true` — WhoAmI, $select / $filter / $orderby / $top on the demo accounts, writes with OData-EntityId, Dataverse-shaped 404 / 400 errors. `apiDemo.js` + 24 tests.
- **Schema**: demo tables have real columns, lookups and N:N, so the diagram draws its curves. `schemaDemo.js` + 8 tests.

## [1.11.173] — 2026-10-06
### Fixed — Relationships map wider than its pane
- Each band (parents, N:N, children) was ONE row: at 1280 px, 6 children made a 1044 px map in a ~780 px pane — the last boxes sat behind a sideways scroll that reset on every table switch. Rows now wrap to the pane's width (measured live, follows resizes), each row centred; nothing is off-screen any more. Pure `nodesPerRow` / `wrapRow` + 3 tests. Table names fit up to 20 characters, and every box carries its full name and relationship as a tooltip.

### Fixed — demo-mode inconsistencies
- **Option sets**: every column answered "Active / Inactive" — demo option sets now return each column's own choices (Industry, Relationship Type, Status…).
- **Security roles per user**: every demo user held the same three roles, System Administrator included for the read-only analyst. Roles now follow each user's title and access mode.
- **Form subgrid**: the Account form's Contacts subgrid rendered an ACCOUNT view. It renders "Active Contacts" (a contact view with its own filters, columns and sort) — the view inspector shows it.

## [1.11.172] — 2026-10-05
### Fixed — Login History invented logouts and session durations
- Audit action **65 is "User Access via Web Services"** (API / any client other than a model-driven app), not a logout — and Dataverse has NO sign-out event (it logs at most one access per user per interval, 4 h by default). Colvio labelled every 65 a red "Logout" and computed "⏱ session" durations between two unrelated access events. Events are now **access events by channel** — App (web, 64) vs Web services (API, 65) — with per-channel counts, active days, last access and the platform truth stated on screen; session durations are gone. Pure `loginHistoryUtils.js` + 6 tests. Help texts, README and generated docs reworded.
- The "Last N" selector now reloads the history right away (it only stored the value; Refresh was needed).

### Fixed — found while filming the per-module deep-dive videos
- **Apps**: with the tables / forms / views filter active, the inclusion badges counted only the FILTERED items ("0 VIEW PICKED" on an app that picked one). The badges state what the app picked, filter or not.
- **Custom detection**: publisher prefixes with digits (`cr4d2_`, the Power Apps default publisher style) were classed Standard — Show All Data "Custom only", Metadata categories and Schema diff's custom scope missed them. `address1_…` columns stay Standard. 3 tests.
- **Adoption**: stickiness on windows longer than 30 days divided the whole-window DAU average by the last-30-day MAU (two periods mixed, understated). It now uses the same 30 days for both; a 30-day window is unchanged. Test added. Also "1 users" → "1 user".
- **Relationships**: a business lookup to systemuser / team / currency (e.g. preferredsystemuserid) was swallowed by the createdby/ownerid group targeting the same table and hidden behind "Show N system". Parents are now grouped per target AND kind (pure `groupParents` + test). The "(d2)" and "(×n)" markers are appended after truncation — they were always cut off.
- **Environment Variables**: setting a value on a variable that had none turned its card border white (a conditional `borderColor` key wiped the `border` colour when removed).
- **Translations**: "Imported N changes from CSV" counted columns while Save counts label changes — it counts label changes now, with the right plural.
- **Business Units**: the move result modal said "Move 0 user…" after a successful move (the title read the selection, which keeps only the failures).
- **Show All Data**: lookup values fall back to the value when no formatted display exists. Schema diff: "(1 tables)" → "(1 table)".
- **Demo data**: Login History events newest-first and deterministic (both channels), stable last-login per user, role member count matching the member list, web resources typed Web Resource (61) in the solution components.

## [1.11.171] — 2026-10-02
### Added — Storage module (21st): where the Dataverse capacity goes, per table
- **Rows per table for the whole org** from `RetrieveTotalRecordCount` — Dataverse's OWN snapshot (≤ 24 h old), so the module READS a precomputed result instead of counting: a handful of chunked calls (URL-length-safe lots, 4 in parallel), not a scan — seconds even on a 1,000-table org, unlike Adoption which has to aggregate the audit table day by day. A chunk the function refuses is split in half until the offending table is isolated, so one bad table can't blank its neighbours; tables that still can't be counted are listed, never silently dropped.
- Every table is tagged with its **storage class per Microsoft's documented split**: notes, attachments, file/image columns, web resources → File; audit, plug-in traces and **elastic tables** → Log; everything else → Database. Virtual tables are excluded (their data lives outside Dataverse). Ranked biggest first with share bars, chips (Custom / Standard / System growth / File / Log), search, 500-row render cap, CSV/Excel export.
- **Tables that grow silently** — system jobs, workflow logs, plug-in traces, audit, emails, notes/attachments, import leftovers, duplicate-detection results — surfaced as cards with their count and the cleanup action that applies.
- **File storage by table in real bytes**: sums over notes, file & image columns and email attachments, grouped by the table each file belongs to. It runs in the BACKGROUND after the table list is on screen (progress per source, Stop, Re-run). Past 50,000 files per source the platform refuses a single aggregate, so Colvio bisects by createdon period automatically (dense migration days get finer, quiet years stay one query); a period still too dense, or a stop, flags the result partial. If the server refuses per-table grouping, the total still shows, marked as such.
- **Honest about the limit, in the UI**: the GB Microsoft bills on (Database / File / Log capacity) come from the Power Platform API, which needs an Entra app registration for another audience — out of reach of a session-based extension. The module links to the admin center (Licensing → Dataverse → Environments) and positions itself as the "which tables fill it" view. Audit retention (already read by Colvio) is shown next to the audit row count.
- Session cache keyed by org: coming back to the tab is instant; ↻ reloads everything. Zero new content.js actions (rides queryRaw / fetchXml / query). Pure `storageUtils.js` with the orchestration's I/O injected — chunk planning, response parsing, bisection isolation, adaptive period scan, grouped→total fallback — **22 tests → 336**.
- Also fixed: the French onboarding tour still said **19 modules** — the v1.11.164 update to 20 had silently missed its unicode-escaped anchor. Now 21 in both languages. Docs caught up (README, store & Edge listings, What's New, generated spec/training/walkthrough, module-map diagram rebuilt as a 3×7 grid).

## [1.11.170] — 2026-10-02
### Changed — What's New popup rewritten for the current store arc
- The post-update popup still described the v1.11.119→157 arc; existing users updating from the store would have read about features they'd had for months. The six highlights (EN/FR) now cover what the NEXT store upload actually brings them since .157: the Teams module, the native Dataverse SQL engine, the corrected production detection (OrganizationType — prod reports "Secondary") with armed PROD confirmations, the product-audit wave (render caps, Escape everywhere, exports, history privacy incl. upgrade scrub), the provisioning helpers (BU move-into by pasted list, Show All Data lookup editing, storage-quota self-healing), and the data-model fixes (Relationships business-first + N:N in the ERD + Virtual/Elastic chips).

## [1.11.169] — 2026-10-02
### Added — Metadata: Virtual / Elastic table-type filter chips
- The table list now carries a chip per non-Standard table TYPE present in the org (Virtual, Elastic) — cyan, next to the Custom/Standard category chips, with counts (user request, straight out of the SAP virtual-tables workflow: finding every virtual table at a glance). Orthogonal to the category filter (a virtual table is usually also Custom); the search keeps working while a type chip is active. Tooltips state what each type means.
- Demo mode gains one virtual table ("SAP Credit (demo)") so the chip and the VIRTUAL badge are visible without a live org.

## [1.11.168] — 2026-09-30
### Fixed — "relations that don't show up": four verified causes across Relationships and Schema (ERD)
- **Relationships — system plumbing buried the business relations**: metadata order puts createdby/modifiedby/owner/BU/currency/process parents (and async-job/sync-error children) FIRST, and the graph renders 12 nodes per row — the user's own relations landed past the cap and looked missing. Business relationships now come first (alphabetized, pure `relGraphUtils.js` + 4 tests) and the system plumbing starts hidden behind an honest "Show N system" toggle (same precedent as Automation's stage-30 steps).
- **Relationships — 1h metadata cache with no refresh**: a relationship created minutes ago didn't appear until the cache expired. The module now has ↻ (clears the metadata cache, reloads the selected table) with the cache truth in its tooltip.
- **Schema (ERD) — N:N relationships were NEVER drawn**: the canvas only fetched N:1 lookups, so two selected tables linked many-to-many showed no edge at all. N:N now loads with each card and draws as a dashed line between headers, labeled N:N (hover = relationship schema name), drawn once per pair.
- **Schema (ERD) — silently dropped edges**: a lookup whose field wasn't among the card's visible rows (>15 fields, not expanded) dropped the edge entirely instead of anchoring to the header. It anchors to the header now.
- Help texts updated in both languages (Schema presented as what it is — the data-model builder: pick tables, PNG/SVG/Mermaid export). 314 tests.

## [1.11.167] — 2026-09-29
### Pre-publication code review (store-readiness pass over v1.11.158→166) — 8 findings, all verified in code, 7 fixed
**Privacy (the two that would have shipped a partial promise)**
- **FetchXML-mode history entries still persisted WHERE literals verbatim** — the $filter redaction never touched raw XML and the SQL fix (v166) didn't cover this third mode. `redactFetchXml` now blanks `value="…"` attributes and `<value>…</value>` children while keeping the structure; wired into `buildHistoryEntry`, and API Tester paths also redact `fetchXml=` parameters.
- **Entries saved by pre-redaction versions sat in chrome.storage forever** — the fixes only protected NEW writes. Both histories now run an idempotent **upgrade scrub on load** (Explorer query history and API Tester entries are re-redacted once and written back; `changed` gates the write so mounts don't churn storage).
**Honesty / correctness**
- Teams: a failed role load rendered as the authoritative "No security roles assigned" — the exact false negative a privilege audit must never produce. Errors now show as errors (roles and the lazy access-teams load both).
- Teams: an org with >5,000 non-access teams was silently truncated at the server page — `getTeams` now reports `more` and the list says so (same honesty rule as the member panel).
- Explorer native SQL: the entity-set fallback `base+"s"` broke irregular plurals (opportunity → "opportunitys" → 404) when the table wasn't in the loaded list; the metadata (`getEntitySet`, cached) is asked before guessing.
- Results: a success toast's 2s timer could clear a subsequent error message early — the previous timer is now cancelled.
- `$filter` redaction no longer eats the closing paren of an `$expand(...)` group — restored history entries keep valid structure.
**Cleanup**: the team-method GUID regex is one shared constant. (8th finding — cross-file GUID unification with content.js/updateUtils — deliberately left: each copy lives in a different execution context.)
- +5 tests pinning the new redactions, the paren preservation and the scrub idempotence → **310 tests**. Manifest diff vs the store version: version number only (no permission changes).

## [1.11.166] — 2026-09-29
### Added — Explorer SQL mode: NATIVE Dataverse engine (the Web API `?sql=` query option)
- Dataverse now executes SQL SELECTs server-side (GA, documented): Colvio's SQL mode gains an **engine toggle** — **⚡ Native** sends your SELECT straight to the Web API (`/<entityset>?sql=…`, base table extracted from FROM), **⇄ Transpiled** keeps the client-side SQL→FetchXML converter. Native is the default.
- What native unlocks over the transpiler: **multi-table INNER/LEFT JOINs with table AND column aliases, self-joins, DISTINCT, server-side GROUP BY + COUNT/SUM/AVG/MIN/MAX, DATEADD/GETUTCDATE relative dates** — parsed by Dataverse itself, so no transpiler edge cases. Known server limits (stated in the toggle tooltip and Help): no SELECT *, subqueries, HAVING, TOP, UNION, RIGHT/FULL JOIN; column-vs-constant WHERE only; aggregates capped at 50k. The transpiled engine still covers HAVING and TOP — neither engine is a strict superset, hence the toggle.
- Results ride the normal OData pipeline: auto-pagination follows `@odata.nextLink` with live count and ✕ Cancel; **column discovery UNIONs keys across rows** (with a LEFT JOIN, row 1 can lack the joined columns entirely — first-record-only headers would drop them).
- **Environments without the option are handled honestly**: the one server error that means "this org doesn't have `?sql=`" (recognized narrowly — a genuine SQL error must never be swallowed) flips the session to the transpiler, and the ⚡ Native button shows "(n/a)" with the reason on hover. Everything else surfaces the server's own message verbatim — it's the diagnosis.
- **Privacy fix riding along (audit class)**: SQL history entries stored WHERE literals VERBATIM since SQL runs entered history (v1.11.156) — the `$filter` redaction never touched SQL text. `redactSql` now blanks string literals and standalone numbers (identifiers like `telephone1`/`address1_city` untouched) before persisting, and the API Tester path redaction also strips `?sql=` values. Pure `sqlNative.js` (base-table extraction, redaction, fallback gate) + 10 new tests → **305 tests**.

## [1.11.165] — 2026-09-28
### Added — Teams: ↗ open the team in D365
- The team detail header now carries the same ↗ deep link as Explorer results (`main.aspx?etn=team&id=…&pagetype=entityrecord`): one click opens the team's record in Dynamics — the place to actually manage owner-team members and roles, since Colvio's module is deliberately read-only.

## [1.11.164] — 2026-09-28
### Added — Teams module (20th module): members, security roles and the Entra truths
- **New admin module: Teams** (user request, natural sequel to the leading-business/BU discussion). Teams are the SECOND channel of privilege in Dataverse — a security role carried by a team is inherited by every member and **never appears in the user's own role list**; until now Colvio could say "this role is held by a team" (Security Audit) but had no screen to look at the team itself.
- The list classifies teams by what `teamtype` actually implies: **Owner** (owns records, carries roles), **Entra security/office group** (mirrors an Entra ID group — the provisioning-by-security-group mechanism), and **Access** (auto-created per record for sharing; they can number in the thousands, so they load on demand behind their own chip, capped at 500). Each BU's auto-created default team is badged and sorted last. Search covers name, description, BU and administrator.
- Selecting a team shows its identity card (BU, administrator, created — and for Entra teams the **group Object ID with one-click copy**, ready to paste in the Entra admin center), its **security roles** as chips with the inheritance rule spelled out, and its **members** (name/title, email, access mode / CAL, enabled/disabled) with filter, 500-row render cap and CSV/Excel export; a >5,000-member team is flagged as first-page-only instead of silently truncated.
- **The two Entra truths are stated in the UI** (support-ticket bait otherwise): group membership **materializes lazily** — a user added to the group appears in the team only after their next access to the environment — and members are **managed in Entra ID**, so the module offers no misleading edit buttons on those teams. Read-only v1; owner-team membership editing is a candidate later slice.
- Plumbing: pure `teamUtils.js` (type map, normalizers, chip/search filtering, default-team sort — 10 tests) per the new-logic-is-a-tested-module rule; bridge methods ride the existing generic query/queryRaw actions (zero new content.js surface, GUID-validated ids); slow member/role responses for a previously selected team are generation-guarded. Demo mode fully mocked; help texts EN/FR; tour and docs updated to 20 modules.

## [1.11.163] — 2026-09-09
### Fixed — environment badge said "SECONDARY" in green on a PRODUCTION org, silencing every production confirmation
- User report: a real PROD environment showed **Extension · SECONDARY** in green. Root cause: the env-type map was keyed on enum names that **don't exist** in Microsoft's OrganizationType enum ("Production", "Sandbox"…). Per the official Web API reference, a customer production org reports `Customer` ("Primary organization") or `Secondary` ("Production instances") — both unknown to the map, so the badge fell back to the raw name with `isProduction: false`. Consequence: on such orgs **all production confirmations were silently OFF** (Loader runs, Explorer bulk update/delete and inline edits, BU moves, env-var clears).
- The map is rebuilt on the real, documented 17-member enum in a new pure module `envDetect.js`: `Customer`/`Secondary` → **PROD** (red ⚠, confirmations armed), `CustomerTest`/`CustomerFreeTest` → SANDBOX (was mislabeled "UAT"), `TestDrive`/`EmailTrial`/`Trial` → TRIAL, `Developer` → DEV, `Support`/`MsftInvestigation` → SUPPORT, `Default` → DEFAULT **treated as production** (the tenant's shared default env holds real data), `Teams` → TEAMS (production — Dataverse for Teams runs live apps), internal types stay closed.
- **Unknown enum values now fail CLOSED**: a future/unrecognized type shows its raw name but is presumed production — an unknown value must cost an extra confirmation click, never silence one (the old fallback compared against the non-existent "Production" name, i.e. always false).
- 12 unit tests pin the user-hit case (`Secondary` ⇒ PROD/armed), the whole documented mapping, the fail-closed rule, and the URL-heuristic fallback (word-boundary matching included).

## [1.11.162] — 2026-09-02
### Product audit wave — 8 parallel review lenses (UX, i18n, functional, performance, security, accessibility, help freshness, API architecture), every fix verified in code
**Security / privacy**
- **Loader runs now confirm on PRODUCTION** — the single biggest destructive surface (CREATE/UPDATE/UPSERT/DELETE on whole files) had no production awareness while clearing one env variable prompted. The confirm states mode, row count and target table; dry runs, retries and auto-resume don't re-prompt. Explorer inline edits and bulk update/delete confirm modals carry the same ⚠ PRODUCTION line.
- **Wrong-environment relay is now fail-closed**: a panel envelope without its org URL is refused with a reopen hint instead of being sent to "any candidate tab" — the exact multi-org-in-one-browser risk.
- **API Tester history now redacts like Explorer history**: `$filter` values in the path and body VALUES (JSON keys survive, strings/numbers blanked) never reach local storage; the history header says so, and loading an entry restores the request skeleton to refill. Pure `redactApiRequest` + 4 tests.
- **CSV formula-injection guard everywhere**: Translation Manager exports (with the guard stripped back on import so round-trips don't drift), Loader error exports, Schema Diff (now via the shared exportTable).
**Performance (large orgs)**
- Render caps (500 rows + honest "showing first 500 of N" footer) on Security Audit role members (10k loaded froze the tab per keystroke), Users & Licenses sidebar, Adoption all-in-scope table, Business Units member list. Selection/filter/export still cover the full loaded lists.
- Explorer bulk update applied its local-truth per record — O(rows × updates) re-mapping of the whole result (minutes of jank at scale). Updates now accumulate and apply in ONE state pass at the end.
- Results virtual table scroll is rAF-throttled (one state update per frame instead of ~28k cells re-rendered per scroll tick with many columns) and clamps the scroll position when a filter shrinks the list.
**Accessibility**
- Escape now closes every modal it didn't already close: view inspector (Apps), What's New, Env Variables editor, Schema Viewer and Translation Manager confirms, Business Units move modal + full-screen org chart (busy states respected).
- Keyboard-visible focus outline on all inputs/selects/textareas; keyboard shortcuts panel now lists Ctrl+K (command palette) and ↑/↓ result-row navigation.
- Light/dark palette contrast fixes (dim text, cyan/amber/orange on light backgrounds).
**Functional catch-up**
- New exports: System Jobs (loaded page, raw codes + labels), record Audit History trail, Recycle Bin current page (evidence list before restoring), Apps reverse-search matches (flat component→app pairs). Excel added alongside CSV for Schema Diff, Adoption by-BU, duplicate groups.
- ↻ Refresh on the inventories that had none: Automation, Apps, Solutions, Metadata (cache actually cleared first, so a just-imported solution or just-created table really appears).
- Plugin-trace detail gets a one-click "⧉ Copy detail" (type, message, correlation, exception, trace) for tickets.
- Empty states for Metadata and Solutions lists; Explorer's bad saved-queries import file shows an inline dismissible error instead of an alert().
- Error feedback in Results is now styled as an error (red, ⚠, 8s) instead of green like successes; "XLSX" buttons say "Excel".
**Help & tour freshness**
- Help texts catch up with shipped features (both languages): Explorer typed edits + duplicate finder + builder-history restore, BU paste-a-list both directions, Show All Data lookup editing; tour mentions SQL mode and the real sidebar sections; dated "NEW:" markers removed.
**Fixed during the wave's own smoke test**
- System Jobs crashed on first render (`rows.length` on null before the first load) — caught in the demo-mode smoke pass, guarded, and the same-class sweep confirmed every other addition is null-safe.

## [1.11.161] — 2026-08-29
### Fixed — "kQuotaBytes quota exceeded" errors: the metadata cache now evicts itself
- User report: the extension's error log filled with `Uncaught (in promise) Error: Resource::kQuotaBytes quota exceeded`. Root cause: on large orgs (or several orgs visited), the org-scoped metadata cache eventually fills `chrome.storage.local`'s 10 MB quota — and the cache write used a callback-less `set()` whose **promise rejection escaped the try/catch**, so every subsequent write logged an uncaught error forever, and nothing was ever evicted.
- The cache is rebuildable by design, so it now heals itself: on a quota failure it evicts **other orgs' cache entries first**, retries, then the current org's, retries again — and if storage still refuses, it silently falls back to the in-memory cache for the session. A cache write can never throw at the app again.
- Same hardening on every remaining `chrome.storage` write/remove without a callback (saved-queries import, history clear, API Tester history, persistList): callbacks added with `runtime.lastError` read, so neither unhandled rejections nor "Unchecked runtime.lastError" entries can accumulate.

## [1.11.160] — 2026-08-29
### Added — Business Units: "Move users INTO this BU" by pasted list (org-wide)
- The natural direction the checkbox flow couldn't do (user request): go to the **target** BU, paste a list of emails/UPNs, click. A **📥 Move users INTO this BU** button now sits in the BU header (works even when the target BU is empty — the typical fresh-BU case). Colvio searches the **whole org** (chunked server-side queries on email OR UPN, the Security-Audit bulk-assign pattern) and shows the full preview before anything moves: **who was found and from which BU they'll move** (disabled users flagged), who is **already** in this BU (skipped), who was **not found anywhere** (typo / not synced yet — listed verbatim), and tokens that **couldn't be checked** because a query failed (never silently dropped).
- The move itself reuses the v1.11.144 machinery: roles-truth stated before confirming (kept/removed/unknown per the org setting), production confirmation, per-user results with **failures kept in the list for a retry**, source-BU member lists and count badges updated, the target BU's list refreshed so the newcomers appear.
- The v1.11.147 paste-to-select flow (select in the SOURCE BU, then pick a target) remains for the other direction.

## [1.11.159] — 2026-08-29
### Added — Show All Data: lookups are now editable (link two records from the record card)
- The ✎ pencil now appears on **Lookup, Customer and Owner** fields — including ones that already hold a value ("relink"). Paste the **GUID of the target record**, save: Colvio builds the proper `nav@odata.bind` toward the target's entity set (same typed machinery as the Explorer's v1.11.153 edits — GUID validated before sending, readable refusals, empty value **clears** the lookup via the documented null-nav disassociate).
- **Polymorphic lookups** (Customer → account/contact, Owner → user/team) get a target-table picker, preselected to the current value's table when known.
- Relationship metadata (nav property + targets) loads with the record; when it can't be read, the lookup simply stays read-only. Only the primary key remains non-editable. Production confirmation applies, server-side privileges enforced as always.

## [1.11.158] — 2026-08-29
### Changed — cleanup pass T1: dead code removed, shared helpers unified (zero behavior change)
- Cross-referenced every bridge method against its panel callers and every content-script action against its bridge callers. Removed 6 unreachable content actions (the pre-v145 sequential `batchDelete`, single-record `create`/`upsert` primitives, `getApiLimits`, `getLoginEvents` superseded by the server-side aggregation, the orphaned `recycleBinStatus`) and their 4 dead bridge methods — 73 actions remain, all reachable.
- The multi-tab-safe storage write (`persistList`) now lives once in `shared.jsx`, used by Explorer (saved queries, history, bookmarks) and API Tester (request history).
- −130 lines net (19,536 total). Each slice shipped behind the full gate (build + 269 tests + lint) as its own commit. The `usePagedList` unification of the three System Ops panels is deliberately deferred: their load paths differ subtly and a behavior-preserving merge needs component tests first.

## [1.11.157] — 2026-08-28
### Fixed — Recycle Bin: restores no longer time out at ~30 seconds
- User report: restoring certain records failed with a timeout after ~30 s. Two stacked timeouts were capping the Restore call: the content script aborts writes at 25 s and the bridge at 30 s — but a restore legitimately takes minutes when Dataverse re-creates cascade-deleted child records synchronously. The Restore action now gets **9.5 minutes** at the request level and **10 minutes** at the bridge level, like the other long operations.
- If a restore still exceeds that, the error now tells the truth: Dataverse may **still complete it in the background** — refresh the bin first (if the record left it, it was restored) and only retry if it's still there.

## [1.11.156] — 2026-08-26
### Fixed — full-product audit: 9 parallel deep reviews over all 19 modules, 45+ verified findings fixed
Prompted by the user's challenge ("did you really pass over EVERY tab?"). Nine independent audit agents each read a module group end-to-end against the classes of bugs this project has actually hit; every finding was then verified in code before fixing. Highlights by severity:

**Wrong writes / data corruption prevented**
- Show All Data: switching records with an edit open would have SAVED record A's stale text into record B; option-set values cached across entities offered the WRONG entity's options. Both fixed (edit state reset + cache cleared on load).
- Loader: an orphaned serial-fallback loop from a timed-out run could RESUME posting rows concurrently with the user's retry → duplicate records. A run token now kills any orphan the moment a new run starts.
- Loader DELETE dry-run: a failed existence check reported "NOT FOUND — nothing to delete" while the real run would delete — now classified UNVERIFIED with an explicit warning. Activity tables' phantom "<table>id" key replaced by the real metadata PK everywhere (picker default, isPK detection).
- Translation Manager: the CSV import's cell regex shifted every column one index right — imports queued the WRONG column as label values. Replaced with a real CSV walk; failed label saves now KEEP the edits and show the real error (it was overwritten by a green "N updated"); publish failures are no longer swallowed.
- sqlToFetchXml: `NOT (a OR b)` silently DROPPED the NOT (opposite rows); an OR spanning main+JOIN tables silently became AND (rows matching both instead of either) — now De Morgan'd / refused readably; same-table OR keeps its structure; `COUNT(col)` now emits countcolumn (was counting NULL rows). 8 regression tests.

**Sessions, permissions, environment**
- 403 is no longer reported as "session expired" — it now says PRIVILEGE error with the server's message (the reconnect loop masked the real cause); the reconnect banner no longer false-fires on error text merely containing "401"/"403" (GUIDs, error codes).
- A session dying mid-bulk-run now STOPS the whole worker pool and shows Reconnect (it used to grind every remaining row through doomed serial requests with no banner).
- Startup permission probes distinguish DENIED from UNREACHABLE: a relay hiccup no longer silently locks an admin out of 13 tabs for the session; the publish-privilege fail-open is no longer cached for 6h.
- The environment badge now actually reads Microsoft's OrganizationType (the authoritative branch was dead code — a prod org with "test" in its hostname skipped every production confirmation).
- Service-worker restarts no longer lose the org tab: the relay falls back to querying for any same-org tab.

**Stale data / second-action bugs** (the "looks frozen" class)
- Explorer: switching entity mid-run painted the OLD entity's rows under the new header (all four query paths now generation-guarded); relation pickers and expand/REL adds landing after an entity switch are dropped; saved queries now restore their EXPANDS (saved but never restored — queries silently ran without joins); FetchXML/SQL runs now appear in history; a records-less response no longer leaves Execute stuck on "Querying…" forever.
- Multi-tab clobber: saved queries, query history, bookmarks and API Tester history are now read-merge-written — saving in one tab used to permanently erase entries saved in another.
- Results: bulk delete no longer prunes cancelled/failed rows from the table as if deleted; bulk update now updates the displayed rows (exports/duplicate analysis used stale values), reports WHAT failed and keeps failures selected; numeric/date columns sort numerically (formatted "1,980" sorted lexicographically); XLSX exports numeric cells as numbers again (SUM()=0 fixed); deep-scroll + filter no longer blanks the table.
- Audit timeline is remounted per record (record B showed record A's history); RecycleBin partial-restore reports are no longer wiped by the refresh (failures showed nothing); System Ops cancel/resume reports the same; System Jobs/Traces/Flow Runs "Load more" can no longer append a stale filter's page.
- Login History: slow user A's history can no longer paint under user B; changing "Last N" refetches; search results are generation-guarded.
- App Inventory: analyze/inspector results landing after switching app/view are dropped; a closed inspector can't reopen by itself; failed subgrid fetches are retryable (were cached forever).

**Honest empty/error states** (fetch failure ≠ "no data")
- User & License detail failures no longer render as "No security roles / Never logged in"; Adoption's failed user fetch no longer celebrates "everyone signed in 🎉"; the PPTX methodology note now matches the service-account toggle; Relationship Graph failures no longer show entity B surrounded by entity A's nodes; Schema diff no longer reports a fetch-failed entity as a wall of missing fields; BU count-query failure shows "–" badges + a warning instead of fake zeros; subtree exports say INCOMPLETE when a sub-BU failed (and no longer poison the cache); Metadata option-set failures get a Retry instead of an infinite spinner; role member lists hitting the 10k cap warn even when the count query failed.
- Loader: batch error rows are remapped to real CSV line numbers (clicking an error expanded the WRONG row's payload — prep and batch phases used different conventions, now unified); a transform that can't parse a non-empty cell now FAILS the row readably (the value silently vanished — 10k rows "CREATED" with the date column missing); retry passes keep their own prep outcomes (totals sum to file size again); numeric alternate keys are sent unquoted (every row 400'd); cancelled DELETE runs count deleted rows in the header; corrupt/password-protected Excel files show an error instead of silently doing nothing.
- History redaction hardened: EVERY `$filter` in the stored query is now redacted (the `$expand` inner filter came first and the real WHERE values persisted) — privacy invariant now pinned by a test.

269 tests (+9). Every fix carries an "(audit finding)" comment at the site.

## [1.11.155] — 2026-08-26
### Changed — full documentation catch-up (technical + functional)
- **README**: typed edits & lookup editing, duplicate finder, $batch bulk delete + Cancel, sticky scrollbar, Builder history restore, BU paste-a-list + refresh, memory-saver-proof transport; stats refreshed (19 modules, ~19.3k LOC, 79 API actions, 38 components, 260 tests, real bundle sizes).
- **Store & Edge listings**: Data Explorer paragraph covers typed edits and the duplicate finder; Business Units no longer says "Read-only" (org chart, bulk move, paste-a-list); System Ops mentions Cloud Flow Runs; System Ops added to the admin-gated list.
- **Technical spec (.docx, FR+EN) regenerated** — was stamped v1.11.7: 19 modules, current architecture (resilient relay with origin guard, pure tested modules for writes/filters/history), 79 actions, module table covering Automation/Apps/Env Variables/BU/Adoption, release flow as it actually is. **Training guide and walkthrough deck regenerated** with current counts. The June 2026 security-audit report is left untouched — it is a dated historical document.
- **PRIVACY.md / EDGE_LISTING.md**: removed the stale `activeTab` permission claim (dropped from the manifest in v1.11.97) — a privacy policy must not over-declare permissions.
- **What's new popup** rewritten for the full store arc (.119 → now): typed edits, duplicate finder, BU tooling, reliability fixes, Adoption/Env Variables/Solutions compare.

## [1.11.154] — 2026-08-26
### Changed — write-path audit: the risky logic is now pure and tested (+27 tests, 260 total)
- Prompted by a fair user question — "why weren't these bugs caught?" Root cause: the recent bugs all lived in logic **trapped inside components**, out of the test suite's reach, and fixes were applied at the point of pain instead of to the whole class. This release does the sweep:
- **Every user-typed write now goes through one tested module** (`updateUtils`): Explorer bulk update, Explorer inline edit, and Show-All-Data field editing share the same typed coercion, GUID/date validation and lookup `@odata.bind` construction — 16 tests pin the refusals (text-in-lookup, comma decimals, option labels) and the bodies (bind paths, clear-on-empty, polymorphic targets).
- **Audit finding fixed**: Show-All-Data's own coercion silently turned a MISTYPED number into `null` — one typo in an Integer field would have **cleared the field** instead of refusing. It now refuses with the reason, before anything is sent.
- **The OData filter builder is extracted and tested** (`filterUtils`, 8 tests): type-driven quoting is the injection defense ("1 or 1 eq 1" in a numeric condition stays inert text), GUID-on-lookup unquoting, negated string functions, null operators.
- **History entry construction is extracted and tested** (`historyUtils`, 5 tests): the privacy invariant (filter values never persisted — string redaction AND builder-snapshot blanking) is now enforced by tests, not by hope.
- Swept the remaining write callers (BpfManager: internally-built bodies; SystemOps: fixed values) and the "results hidden by a stale selection" render-gate class (Login History was the only instance). No other latent case found.

## [1.11.153] — 2026-08-26
### Fixed — Explorer edits are now typed by the field's metadata
- User report: updating a value from the Explorer failed with "the value is a string but an id is expected" — the bulk-update popover and inline edit sent the typed text **as-is**, leaving the server to reject type mismatches with cryptic 400s (the same class the Loader fixed in v1.11.138). Both edit paths now **convert by the field's real type**: numbers become JSON numbers (dot-decimal validated, "12,5"-style refused with the reason), booleans true/false, option sets require the numeric value, dates are validated, GUID fields check the 36-character shape — every refusal happens **before anything is sent**, with a readable message in the popover.
- **Lookups finally work from the Explorer**: a lookup column can't be written through its `_value` column at all — Colvio now builds the proper `nav@odata.bind` toward the target table from relationship metadata. Paste the target record's **GUID** (an empty value clears the lookup); polymorphic lookups (Customer/Owner) get a **target-table picker** in the popover. Text in a lookup is refused with the pointer to the right tool: name/business-code matching is the Data Loader's job (resolve mode / alternate keys).
- The value box shows a **type hint** for the selected column (GUID, number, true/false, numeric option value, ISO date). Raw-OData results on a different table than the selected one keep the old behavior (no metadata to type against).

## [1.11.152] — 2026-08-25
### Fixed — Login History: a second search never showed its results
- User report: after searching and selecting a user, typing a **second search** looked broken — the spinner ran but the results list never appeared, and the module seemed stuck on the first user. The dropdown was gated on "no user selected", so any search made **while** a user was displayed fetched results and silently discarded them; the only way out was the unobvious "Change" button. The results list now shows whenever there are matches — picking one simply replaces the current selection and loads that user's history.

## [1.11.151] — 2026-08-24
### Fixed — results: the horizontal scrollbar is now always visible
- User report: with many columns, the bar to scroll left-right only existed at the very bottom of the results table — below the fold on tall pages, so you had to scroll the whole page down before you could pan sideways. The table now has a **sticky horizontal scrollbar** that stays pinned to the bottom of the window whenever the table is on screen and wider than the view — scroll-synced both ways with the table (dragging the bar pans the columns; trackpad/shift-wheel panning moves the bar). It only appears when there is actual horizontal overflow, and the table's own bottom bar is hidden so there's exactly one.
- Measurement is done directly in the render effect rather than on animation frames, so it stays correct even while the panel tab is in the background.

## [1.11.150] — 2026-08-20
### Fixed — history: a Builder query now restores INTO the Builder
- User report: clicking a builder-made query in the history reopened it as raw OData with `$filter=...` — read as "incomplete and broken". History entries for builder runs now also record the query's **structure** — columns, condition fields + operators, sort, limit — and a history click **reopens the Builder** with all of it in place. Condition **values stay blanked** (the privacy rule is untouched: filter values are never persisted), and the restore says exactly what to do: "refill the N condition values". REL/EXPAND clauses aren't kept in history (flagged in the message when the query had them) — Saved Queries (💾) remain the way to keep a query complete, values included.
- Raw OData/FetchXML/SQL entries and pre-update history entries keep the previous behavior (restore as recorded text, redaction placeholder explained).
- Demo-mode fidelity: executing in the demo now records history too (it silently skipped it), so the whole history flow is try-able without an org.

## [1.11.149] — 2026-08-20
### Fixed — "The D365 tab was closed" during long runs while the tab was still open
- User report: mid-run, some deletes were cancelled with "tab was closed" — the tab was right there. Root cause: **the browser's memory saver (Chrome) / sleeping tabs (Edge) puts the inactive D365 tab to sleep during a long run** — it stays visible in the tab strip, but its process (and Colvio's content script with it) is killed, sometimes with a brand-new internal tab id. The relay then couldn't find the pinned tab and reported it "closed".
- Four-layer fix in the background relay: **(1) the working D365 tab is now pinned awake** (`autoDiscardable: false`) as soon as it registers — the browser may no longer sleep it mid-run; **(2)** replaced tab ids are tracked (`tabs.onReplaced`) and translated; **(3) self-healing**: a sleeping tab is woken (reload + wait) and a missing content script is re-injected (idempotent) with one retry before giving up; **(4)** if the pinned tab is truly gone, the relay falls back to another live tab **of the same environment**.
- Safety hardening that came with it: the panel now states its org origin on every request and the relay **refuses to talk to a tab showing a different environment** — a pinned tab that navigated to another org no longer receives calls meant for the panel's org. Error messages now name the real cause (sleep/reload) and the recovery gesture. Not smoke-testable in the dev demo (chrome.tabs is extension-only) — verify on the real extension after reload.

## [1.11.148] — 2026-08-20
### Added — Explorer: duplicate finder on query results
- **⧉ Duplicates** button on the results toolbar (user's migration-QA need: "same date + same card + same amount = duplicate"). Pick the columns that define a duplicate — rows sharing the same values on ALL of them form a group. Analysis is client-side over **every loaded row** (a warning shows if more rows exist on the server), on **raw values**: lookups compare by GUID (two records sharing a display name never merge), money by number, text case-insensitively; a **"Compare dates by day"** toggle (on by default) makes 09:12 and 15:40 on the same date count as equal — the usual business rule. Rows whose every key column is empty are skipped instead of forming a bogus mega-group.
- Groups are listed biggest-first with per-row **KEEP/DELETE** verdicts (first of each group is kept). **"Select N duplicates"** feeds the excess rows into the normal selection — review checkboxes, then the existing bulk Update/Delete (with its $batch pipeline, ✕ Cancel and PROD confirm) does the rest. **"Export groups (CSV)"** produces the review/undo file: every duplicated row with its group number, verdict, and all columns.
- Honesty built in: the panel states the loaded-rows scope, reminds that rows sharing the key can still be legitimate twins (add a source-reference column when in doubt), and re-analysis is forced after a delete. Pure, unit-tested logic (`dupUtils.js`, 8 tests — incl. separator-collision and all-empty-key guards).

## [1.11.147] — 2026-08-07
### Added — Business Units: paste-a-list selection + member refresh
- **📋 Paste emails** (System Administrators) — paste a list of email addresses or UPNs (one per line, commas/semicolons/spaces, Outlook's `Name <email>` format all work) and every matching member of the displayed BU is **selected automatically**, ready for ➡ Move to BU. Born from a real provisioning run: moving a batch defined by an email list shouldn't mean clicking 200 checkboxes or hoping for a common filter pattern. The recap is honest by construction: "✅ 187 matched & selected · ⚠ 13 not found" **with the unmatched addresses listed** — those are your typos, not-yet-synced users, or members of another BU (fresh provisions land in the root BU). Matching is case-insensitive on **both email and UPN** (the member query now fetches `domainname` too); duplicates and email/UPN aliases of one user count once, never as "missing". Pure, unit-tested logic (`extractEmails` / `matchUsersByEmails`).
- **↻ Refresh** on the member panel (and on the empty state) — the member list is cached after first open, so users provisioned **after** the module was opened stayed invisible even when searched (the filter box is client-side; user hit exactly this mid-provisioning). The button drops the displayed BU's cache, refetches, and refreshes the count badges — no need to leave the module anymore.

## [1.11.146] — 2026-07-24
### Added — Explorer: one Cancel button for bulk update AND bulk delete
- While a bulk operation runs, a red **✕ Cancel** appears next to the action buttons (user request — one button serving both). Deletes stop **between chunks** (the in-flight chunk completes — there's no way to recall an HTTP $batch mid-flight); updates stop **before the next record**. Everything already written stays written, and the feedback says so honestly: "Cancelled — 1,240 deleted, 5,532 untouched".
- Bulk update also gained a **live counter** ("Updating 320/6,772…") — it had a mute spinner while the delete side already showed progress.

## [1.11.145] — 2026-07-24
### Fixed — Explorer bulk delete was sequential (tens of minutes on a few thousand rows)
- User report: deleting ~6,700 selected records from the results view crawled. The Explorer's bulk delete issued **one DELETE at a time, awaited each** — at typical Dataverse latency that's 20-45 minutes for that volume, while the Loader's DELETE mode had the fast machinery all along. The Explorer now **reuses the Loader's `$batch` pipeline**: chunks of 100 records × 4 parallel workers, one changeset per record (a failing row never rolls back its chunk), automatic 429 retry — typically **10-30× faster**. The Delete button shows live progress ("Deleting 1,200/6,772…").
- What still costs time is server-side and applies to any client: cascade deletes to child records, synchronous plug-ins/workflows firing per delete, audit writes. For very large purges with those, the Loader's DELETE mode adds the admin speed boosters (bypass custom logic) on top.

## [1.11.144] — 2026-07-24
### Added — Business Units: bulk move users to another BU (System Administrators)
- **Checkbox selection on the member list + "➡ Move to BU"** — re-parent many users in one pass (`PATCH systemuser.businessunitid`, low concurrency, per-user results; failures stay selected for a retry). The exact need: assigning a batch of users to the same BU without clicking through the admin UI one by one.
- **The roles truth is stated BEFORE confirming** — the classic Dataverse trap: on legacy behavior, changing a user's BU **removes every security role** (they lose access until re-assigned); modern orgs can retain roles via an org setting. Colvio reads `donotremoverolesonchangebusinessunit` and shows which applies (✅ kept / ⚠ removed with a pointer to Security Audit's bulk role assign / ℹ unknown on older schemas — verify on one user first). Owned-records note included: their owning BU is recalculated server-side, heavy owners take longer.
- Production confirmation; counts and member lists update locally after the move (target BU's cache invalidated). Server enforces write privileges on systemuser — Colvio grants nothing.

## [1.11.143] — 2026-07-24
### Changed — the panel opens right next to your D365 tab
- Clicking the Colvio icon used to append the panel at the far end of the tab strip (user request). It now opens **immediately to the right of the Dynamics tab** you clicked from — and if a panel tab already exists, it's **moved** next to the current D365 tab before being reused. `openerTabId` is set too: closing the panel returns focus to the D365 tab, and the panel joins the org tab's tab group when there is one.

## [1.11.142] — 2026-07-24
### Added — mapping step: the primary key is now visibly marked
- Epilogue of the Edm.Guid saga: the user had simply picked the wrong field — the PK's name was one character away from the business field they meant. Two selection-time guards so that near-miss can't happen silently again: the field picker **badges the primary key** ("🔑 PRIMARY KEY — Dataverse generates it") in the suggestion list, and choosing it shows an **inline warning under the input** — business numbers belong in a text/number field or the alternate-key match; watch for a similarly-named field. The PK is resolved from `IsPrimaryId` metadata (correct on activities too), and the v1.11.141 pre-flight remains the safety net before the run.

## [1.11.141] — 2026-07-24
### Added — Loader pre-flight: business values mapped onto a GUID field (incl. the primary key)
- Follow-up on the Edm.Guid report — the user's payload showed the REAL culprit wasn't a lookup: their business incident number was **mapped onto the table's primary-key column** (`fou_paymentincidentid`), a GUID Dataverse generates itself. The pre-flight now samples every mapped column that targets a `Uniqueidentifier` field and warns before the run — with a special, explicit message when the target **is the PK**: map the business number to a text/number field (or use it as the alternate-key match key) and unmap the primary key.
- Together with v1.11.140 (direct-bind lookups) both roads to "Cannot convert to Edm.Guid" are now caught before anything is sent.

## [1.11.140] — 2026-07-24
### Added — Loader pre-flight: non-GUID values in a direct-bind lookup
- User hit `Cannot convert the literal '3276711868' to the expected type 'Edm.Guid'` — a lookup in **direct (GUID) mode** fed with a business code. Direct mode ships the cell verbatim into `/entityset(<value>)`, so anything that isn't GUID-shaped fails every row with that unreadable message. The pre-flight now samples each direct-bind lookup column and warns **before the run** with an example value and the fix named: switch to "resolve" mode (or alt-key binding) matching on the business field. Complements the existing Salesforce-ID detection, which stays first when both would fire.

## [1.11.139] — 2026-07-24
### Fixed — Excel import could silently TRUNCATE decimals (display format ≠ cell value)
- User report right after v1.11.138: "same file, my decimals got stripped." Root cause was in the **Excel reader all along**: cells were read as their **formatted display text** (chosen to preserve leading zeros and displayed dates) — but an Excel display format like `0` or `# ##0` HIDES decimals, so a cell holding `123.45` displayed as `123` was parsed as `"123"`. Before v138 those rows died on the IEEE754 400, which masked the truncation; v138 made them pass — with the display value.
- **Hybrid cell reading now**: numeric cells take their **raw full-precision value**; text cells (where leading zeros live) and date cells (detected via `cellDates`) keep the display text — dates and account numbers behave exactly as before. A hidden-format cell (`;;;`) now honestly contributes its real value too.
- ⚠ If a run already wrote truncated numbers: reload the extension, reload the file and **re-run in delta mode** — the correct decimals now parse, delta updates exactly the fields that differ.

## [1.11.138] — 2026-07-24
### Fixed — Loader: the cryptic "IEEE754Compatible" 400 on numeric fields
- User report: `Cannot convert a value to target type 'Edm.Decimal' because of conflict between input format string/number and parameter 'IEEE754Compatible'`. Root cause: **without a transform, the raw CSV value — a string — was sent as-is**, and Dataverse requires Decimal/Money/Integer/Double as JSON **numbers** (and Boolean as JSON booleans). Even a clean-looking `"123.45"` in quotes is rejected.
- **Type-aware coercion at build time** (metadata-driven, pure `coerceForFieldType`, 4 tests — 217 total): clean values are converted to real numbers/booleans automatically in the run, the preview and the request log; **ambiguous ones fail the ROW with a readable reason** instead of the server's cryptic 400 — `"1,5"` could be 1.5 or 1500, that's exactly what the "Number (locale)" transform is for, and the error says so. Integers reject decimals by name; Booleans accept true/false, 1/0, yes/no.
- **New pre-flight check**: mapped columns targeting numeric/Boolean fields are scanned before the run (transforms mirrored) — "field X is Decimal but 214 values in column Y won't parse (e.g. \"1,5\")" with the fix named, before anything is sent.

## [1.11.137] — 2026-07-24
### Fixed — history restore looked "truncated" and 400'd (Explorer)
- User report: restoring a Builder query from the history opened the OData editor with `$filter=...` and executing gave Dataverse's cryptic *"Expression expected at position 0 in '…'"*. The `...` is **not truncation** — it's the privacy redaction (filter VALUES are never persisted in history, as advertised in the store listing) — but nothing said so. Now: **restoring a redacted entry explains it immediately** (placeholder, not truncation; replace or delete the clause; use Saved Queries for complete filters), and **Execute intercepts the placeholder client-side** with the same message instead of letting the 400 do the talking.
- Second real bug found on the way: history entries were capped at **200 characters at save time**, which could chop a long `$select` mid-token — a restored entry was then broken for a second, sneakier reason. Cap raised to 1000 (the dropdown display still shows 80).

## [1.11.136] — 2026-07-24
### Fixed — two more latent crashes of the "deltaSelect" class, found by sweeping the whole codebase
- After the v1.11.135 scope bug, the honest question was "are there others?" — answered with a tool, not a guess: **ESLint is now part of the project** (`npm run lint`), configured for real-bug rules only (`no-undef`, `no-dupe-keys`, `no-redeclare`, `no-unreachable`…, zero style noise). First full sweep found exactly two more:
  - **Automation**: the empty-state message referenced `managedFilter`, renamed to `sourceFilter` in the v1.11.106 three-way-source refactor — **the tab crashed whenever a filter emptied a category** (the one path that renders that message).
  - **System Jobs**: bulk Cancel/Resume called `confirmProd(orgInfo…)` but the sub-component never received `orgInfo` — **the buttons crashed on click** (and the production confirmation they were supposed to show never could). Prop now passed through.
- Everything else came back clean (the sweep also cleared stale/unused lint directives). The lint runs standalone via `npm run lint` — the "variable used outside its scope" class is now catchable before shipping instead of in your hands.

## [1.11.135] — 2026-07-24
### Fixed — Loader delta runs crashed with "deltaSelect is not defined"
- Scope bug (user-reported): `deltaSelect` was a `const` inside the existence-check `if` block, but the **null-clear no-op check** in the build loop (added in v1.11.114) reads it from OUTSIDE that block — a `const` is block-scoped, so the moment a **delta run** hit a `NULL` clear (or empty-as-null) on a mapped non-lookup column, the run died with a ReferenceError. Declaration hoisted next to `existCheck`; behavior unchanged otherwise. Affected only delta mode + null clears; plain delta runs and non-delta modes never touched that line.

## [1.11.134] — 2026-07-24
### Fixed — sidebar showed the raw "nav.apps" key instead of the Apps label
- The v1.11.127 locale edit inserted the Environment Variables keys using `"nav.apps"` as its anchor and silently **deleted that key from both locales** — the sidebar tab then displayed the literal key (user report/screenshot). Re-added `nav.apps` ("Apps" / "Applications").
### Added — i18n coverage test (so this whole bug class dies)
- New test file scans the source for every key referenced as a string literal (`t("…")`, HelpTab's `titleKey`/`bodyKey`) and asserts each exists in **both** locales, plus a key-for-key **symmetry check** between en and fr — **3 new tests (213 total)**. It fails the build the next time an anchored edit eats a key.

## [1.11.133] — 2026-07-24
### Fixed — Business Units: user counts no longer show 0 on large orgs
- The per-BU count badge came from ONE grouped-aggregate query that silently hits Dataverse's ~50k-scanned-rows aggregate limit on large orgs — every BU then showed **0 users until you clicked it** (user report). The action now **falls back to a paged scan of just the BU column** when the aggregate fails: exact counts at load, whatever the user volume (a 5,000-user page costs one request).
### Added — Business Units: on/off filter
- **All / Active / Off chips** above the BU tree (with counts): filter the list to enabled or disabled business units. Like search, an active filter switches to a flat list — a matching child's parent may be filtered out, so indentation would lie. The header shows "X of N BUs".

## [1.11.132] — 2026-07-24
### Changed — BU org chart: folds by default (user report: 1,177 BUs = an endless scrollbar)
- **The chart now opens folded to two levels** (roots + their direct children) — a 1,000+-BU org laid flat is hundreds of thousands of pixels wide, which made the scrollbar useless. Every BU with children carries a **±N chip**: "+12" tells how many child BUs are hidden, one click unfolds that branch, "−" folds it back. Only unfolded branches are laid out.
- Toolbar additions: **Fit** (zoom so the whole current chart fits the window width), **Expand all** (with a "can get VERY wide" warning in the tooltip) / **Collapse all**, and **hide disabled** (removes disabled BUs and everything beneath them — the "Dump"/archive branches stop eating space). The header counts "showing X of N BUs", and the PNG export captures what's currently unfolded.
- `visibleBuList()` added to the pure layout utils — **3 new tests (210 total)**: one-level-at-a-time reveal, child counts computed on the full hierarchy so collapsed chips badge what they hide, expanding a hidden node is inert until its ancestors are expanded.

## [1.11.131] — 2026-07-24
### Added — Business Units: full-screen org chart
- **🌳 Org chart** button in the Business Units module: the hierarchy as an actual **organigram** — boxes and elbow connectors, tidy top-down layout (each parent centered over its subtree), user count per BU, disabled BUs dashed, the currently selected BU highlighted. Zoom −/+, **click a box to open that BU** (drops you on its member list), and **PNG export** (2× resolution) for documentation and slide decks.
- Layout is pure and unit-tested (`src/buTreeUtils.js`, **4 new tests — 207 total**): parents centered over children, no sibling overlap, orphaned BUs (invisible parent) laid as roots, and **cyclic hierarchies survive as fallback roots** instead of disappearing or hanging — same defensive stance as the Adoption subtree filter.

## [1.11.130] — 2026-07-24
### Changed — Adoption: failed days now say WHY, and retention is explained up front
- **Failed-day banner carries the reasons** (user report: a since-January window showed "96 days failed to load" with no way to know why — the per-day error was swallowed). The scan now records each failed day's error message and the banner shows the distinct reasons — retention, timeout, privilege, throttling… each points to a different fix, so hiding them made the banner undiagnosable.
- **Proactive retention banner**: Colvio now reads the org's audit retention (`auditretentionperiodv2`, with a fallback for older schemas) and, when the window starts before `now − retention`, says it plainly — days before that date have **no data by design** (purged, shown as zero, NOT failures), users active only before it will appear as "never signed in", and covering the window would need retention ≥ N days. A wider window cannot conjure purged audit rows back.

## [1.11.129] — 2026-07-24
### Added — Adoption: BU filter can include the whole subtree
- **"+ child BUs" checkbox** next to the business-unit filter: widens the scope from the selected BU alone to **the BU plus every descendant** (BFS over the org hierarchy, cycle-safe), with the resulting BU count shown. Pick a region-level parent and see all its teams at once.
- **Parent BUs are now selectable even with no direct users** — the BU dropdown is built from the real `businessunit` hierarchy (one cheap query, loaded once) instead of only the BUs that happen to appear on user records; without this, filtering on "Europe" whose users all sit in sub-BUs was impossible.
- The subtree scope flows through everything: KPIs, engagement metrics, charts, never-signed-in, service accounts, previous-period compare and the PPTX report (scope label says "+ child BUs"). **2 new tests (203 total)** including the cyclic-hierarchy guard.

## [1.11.128] — 2026-07-24
### Added — Adoption: one-click PowerPoint report
- **📊 Report (.pptx)** — a 5-slide management deck built from the data on screen, honoring the active window and role/BU filters: (1) title with org, window and scope; (2) KPI grid (access events, distinct users, DAU/WAU/MAU, stickiness, never-signed-in) **with the honesty note on the slide** — the ≤1-event-per-interval proxy caveat travels with the numbers into the meeting; (3) activity trend; (4) weekday profile + per-BU adoption rates (top 15, remainder noted); (5) findings — never-signed-in **split by license type**, inactivity ≥30/60/90 (only thresholds the window can assert), and silent service accounts.
- **Charts are NATIVE PowerPoint charts, not images** — the recipient can restyle, retitle and edit the data (pptxgenjs, MIT). The ~370 KB library is **dynamic-imported on click**, same pattern as the lazy xlsx chunk — zero cost until used. Excel-with-charts was evaluated and honestly declined: SheetJS Community can't create charts (Pro feature) and hand-writing OOXML chart parts isn't worth the fragility.
- Pure `buildReportModel()` separated from the renderer — **4 new tests (201 total)**: honesty hint present, license split sorted, inactivity thresholds gated by window length, BU top-15 cap counted.

## [1.11.127] — 2026-07-24
### Added — NEW module: Environment Variables (19th)
- **Definition default + per-environment override, side by side** for every environment variable, with type badges (String, Number, Boolean, JSON, Data source, Secret) and managed/unmanaged. The headline is the **⚠ NO VALUE filter and banner**: a variable with neither override nor default reads as an empty string in flows and plug-ins — they fail three screens later and nobody thinks to check here. The classic post-deployment trap, now impossible to miss.
- **Typed editing of the override** (`environmentvariablevalue` PATCH, or POST bound to the definition when none exists): Booleans get a yes/no picker (the documented string convention), JSON and Data-source values are parsed before save, numbers checked; empty input is rejected with a pointer to **Clear override** (DELETE → falls back to the default). Production asks for confirmation; the server still enforces customizer rights.
- **Honesty notes in the editor**: overriding a MANAGED definition is the normal per-environment pattern (your override lives in the unmanaged layer, the modal says so); **Secret** variables hold a Key Vault *reference* path, never the secret itself — Colvio shows and edits the reference only.
- Search, filters (All / No value / Overridden / Secrets), copy current value, CSV/Excel export with each variable's effective source (override / default / none). Pure logic in `src/envVarUtils.js` — **5 new tests (197 total)**. Gated like Solutions (customizer read).

## [1.11.126] — 2026-07-24
### Added — Adoption: dedicated Service & application accounts section
- **Their own card, always visible** whatever the human-metrics toggle: every enabled Non-Interactive / Support / Delegated Admin / **Application (S2S)** account with its **access-event count, active days and last access** over the window, plus CSV/Excel export. How they're told apart: `accessmode` 3/4/5 on systemuser, and `applicationid` set = S2S application user (the label "Application (S2S)" wins over its accessmode).
- API access IS audited under the same ≤1-event-per-interval rule, so the counts are comparable — and a service account at **zero events is highlighted**: an integration that silently stopped calling is as much a finding as one that hammers the API.

## [1.11.125] — 2026-07-22
### Changed — Adoption: honest numbers (accuracy pack)
- **"Total logins" → "Access events"**, because that's what it is: Dataverse logs a user's access AT MOST once per `UserAccessAuditingInterval` (**default 4 h** — doc-verified; the KPI hint shows the org's actual value, now read from `organizations`). A stable activity proxy, not literal logins or clicks. Trends and comparisons stay valid; the wording stops overselling.
- **Service accounts excluded from every number by default** — Non-Interactive (accessmode 4), Support (3), Delegated Admin (5) and S2S application users (`applicationid` set, now returned by getAllUsers): they never sign in interactively BY DESIGN, so they were false positives in the never-signed-in list and noise in the denominators. A checkbox on the never-signed-in card re-includes them; the card now stays visible at zero (the toggle must remain reachable) and the scope KPI counts ENABLED users only.
### Added — Adoption: engagement metrics, per-BU rates, inactivity, previous-period compare
- **DAU (avg, quiet days count as zero) / WAU / MAU / stickiness (DAU÷MAU)** — WAU/MAU hidden on windows shorter than 7/30 days rather than shown misleadingly.
- **Access events by weekday** (Monday-first profile) and **adoption rate per business unit** (active ÷ enabled, role filter applied, BU filter deliberately ignored — it IS the BU dimension; CSV export).
- **"⇄ vs previous period"** — lazily loads the preceding window of the same length (on demand: it doubles the scan cost) and shows ▲▼ deltas on access events and distinct users, with a retention-truncation caveat; invalidated by any window/filter change.
- **Per-user table gets an "All in scope" mode** — license type + inactivity column: days since last access, honest `>N d` when there was no access in the loaded window, and an inactive ≥30/60/90 filter that only enables when the window covers the threshold. The filtered view exports on purpose ("everyone inactive ≥60 days" IS the deliverable: user, email, BU, license, events, days, last access, inactive days).
- Pure metrics logic in `src/adoptionUtils.js` — **7 new tests (191 total)**. Help EN/FR rewritten around what the numbers actually mean.

## [1.11.124] — 2026-07-22
### Added — Adoption: export the never-signed-in list
- **CSV/Excel buttons on the "Never signed in" card** — the full list (not just the 300 chips shown), with `user, email, businessUnit, licenseType, userId`. The license type is included on purpose: paid seats that never log in ARE the finding, whether for license cleanup or onboarding follow-up. Fixes the misleading "+N more (export for all)" hint, which pointed at the main export — that one only ever contained users WITH logins.

## [1.11.123] — 2026-07-22
### Added — Solution Explorer: CROSS-ORG compare (DEV vs PROD drift)
- **"Compare file"** downloads the selected solution's component list as a versioned .json (`colvio-solution-components@1`: org, date, solution descriptor, components). On the **other org**, select the counterpart solution and **"Load file"** — the same three-bucket diff (Only here / In both / Only there), with the source org and export date shown, and a **version-drift note** when it's the same solution on both sides.
- **Two-pass matching, explained on screen**: GUIDs first — solution-transported components (forms, views, workflows, web resources…) keep their id across orgs; then **type + resolved name** for metadata components whose `MetadataId` is org-local — matched ONLY when unambiguous on both sides (two forms named "Information" on different tables must not cross-match; if they were the same form, the GUID pass would have caught them). The banner reports how many matched by which pass, warns that different base languages can create false name differences, and counts unnamed components that couldn't be matched at all.
- Malformed or foreign .json files are rejected with a readable error; the export mirrors the intra-org diff format. Pure logic extended in `solutionCompareUtils.js` — **6 new tests (184 total)**: GUID-match despite renamed labels, name-match across differing MetadataIds, ambiguity refusal, unnamed flagging, file round-trip, bad-file rejection.

## [1.11.122] — 2026-07-22
### Added — Solution Explorer: compare two solutions (same org)
- **"⇄ Compare with…"** next to a selected solution's export buttons: pick any other solution of the org and get the component diff — **Only in A / In both / Only in B** — with count tiles, per-type grouping (resolved labels, not GUIDs), and a full **CSV/Excel export** (`presence, componentType, name, objectId`).
- **The overlap is the point**: when BOTH solutions are unmanaged and share components, a warning names the classic layering conflict — whoever publishes last wins, and "my change vanished" starts there.
- Honest scope stated in Help: **same-org comparison of component MEMBERSHIP** — it says nothing about content differences between two versions of the same form (that's solution-zip parsing, a different beast). Matching is (type, objectId) with case-insensitive GUIDs, duplicates collapsed, and the name taken from whichever side resolved one. Display capped at 200 rows per group (the export has everything); switching side A clears side B (stale-compare guard); pure logic in `src/solutionCompareUtils.js` — **6 new tests (178 total)**.

## [1.11.121] — 2026-07-22
### Added — System Ops: Cloud Flow Runs tab
- **The Power Automate run history, inside Colvio** — a third System Ops panel reading the `flowrun` table Dataverse keeps org-side for SOLUTION cloud flows (~28-day retention, backed by the flow service): flow name, status badge (Succeeded / **Failed** / Cancelled / Running), start/end, duration, trigger type and the error message on failures. Status filter (the "exceptions view" for flows), date range (default: last 7 days), name search, Load more pagination, CSV/Excel export.
- **Honest limits, stated in the UI**: flows outside a solution ("My flows") never write to Dataverse — their history only exists in make.powerautomate.com; orgs without the table get a clear message instead of a raw 404; and if the provider-backed table rejects server-side filters, Colvio falls back to a bare fetch and says the filters now apply client-side to the loaded rows only.
### Changed — Plugin Traces: quick time windows instead of a date range
- The platform purges plug-in traces after ~24 h, so a calendar date-range picker was pointless (any past date returned nothing — user-reported). Replaced with **quick windows**: everything retained (~24 h) / last 15 min / last hour / last 6 h — still filtered server-side. System Jobs keeps its real date range (jobs live longer).

## [1.11.120] — 2026-07-21
### Added — API Tester: download the response
- **⬇ Download button next to Copy** in the response panel: saves the body as a file — pretty-printed **.json** when the response parsed as JSON, raw **.txt** otherwise. Filename is derived from the request path's last segment (entity set or function name) + date&time, e.g. `api_accounts_20260721_143012.json`, so a metadata dump like `StatusAttributeMetadata?$expand=OptionSet` lands as a sensibly named file instead of a 20 KB clipboard paste.

## [1.11.119] — 2026-07-21
### Added — Apps: view inspector + form subgrids ("why doesn't my record show in that list?")
- **View inspector**: every view in the Apps module is now clickable → its FetchXML **filters decoded to plain language** (field display name + logical name, operator label, value, nested AND/OR groups, conditions targeting linked tables) and its **columns** from layoutxml (display names, hover for logical + width), plus sort order and the raw FetchXML. Linked tables show their join and a warning when it's an **inner join — rows without a match are hidden**, one of the sneaky reasons a record vanishes from a list. A filterless view says so explicitly.
- **Form subgrids**: a ⊞ button on every form lazily parses its `formxml` and lists each child grid — caption, target table, **the view it renders** (resolved by ViewId), the relationship linking child rows to the open record, and a VIEW PICKER badge when users can switch views (so what they see may not be the default). Subgrids pointing at a **personal view** (`userquery`) or a deleted view can't be inspected — the inspector says so honestly instead of erroring cryptically.
- **Open in Explorer**: one click loads the view's FetchXML into the Explorer's FetchXML mode (new lightweight handoff: one-shot slot + window event; app.jsx switches the tab, the active query tab consumes — Explorer stays mounted so there is no race). Add a filter on your parent record and see exactly why a row matches or not.
- Under the hood: new pure `src/viewInspectorUtils.js` (minimal dependency-free XML parser — DOMParser doesn't exist in the node test env — + FetchXML filter-tree/layout/subgrid extractors, ~40 operator labels incl. the `last-x-days` family; unknown operators pass through raw rather than being hidden). 2 new read-only content.js actions: `getViewDetail` (savedquery fetchxml+layoutxml), `getFormXml`. **10 new tests (172 total)**, including the parser regression where a spaced self-closing tag (`<x a="1" />`) used to flatten the whole filter tree.

## [1.11.118] — 2026-07-21
### Added — NEW module: Apps (model-driven app inventory)
- **What each model-driven app actually exposes**, read straight from the runtime tables (`appmodule`, `appmodulecomponent`, `systemform`, `savedquery`, `appaction`): its tables, and per table its forms and views, each badged **EXPLICIT** (hand-picked in the app designer) or **IMPLICIT** (surfaced automatically).
- **The invisible include-all flag, made visible.** When a maker leaves "All forms" / "All views" checked, Dataverse creates NO component rows and stores NO flag saying so — Colvio infers it from the absence of explicit form (or view) components for a registered table, **independently for forms and views**, and badges the table ALL FORMS / ALL VIEWS. That badge means every form/view of the table — current **and future** — surfaces in the app, a fact you cannot see anywhere in the maker portal. The tooltip explains the inference honestly.
- **Modern command-bar buttons** (appaction) classified by their three scopes: app-specific (EXPLICIT, one app), entity-global (IMPLICIT in every app exposing that table), table-generic templates (IMPLICIT everywhere). Classic RibbonDiffXml customizations are out of scope and the UI says so. Orgs without the appaction table simply show no commands section.
- **Reverse search** — type a form/view/button name and see which apps expose it, with the explicit/implicit reason: the impact map to check before editing a shared component.
- **On-demand dependency analysis** per app: walks the `dependencies` entity to list the attributes and option sets the app's in-scope forms/views actually drag in (attribute names resolved via metadata `MetadataId`; capped at 200k edges with an honest truncation banner on very large orgs).
- CSV/Excel export of the flat inventory (selected app or all apps). Apps with blank display names (internal placeholders) are hidden. Read-only module, visible to all users — it reads the same runtime tables every app user already reads. Logic is pure and unit-tested (8 new tests, 162 total); `getFields` now returns each attribute's `MetadataId` (fields cache key bumped).

## [1.11.117] — 2026-07-21
### Added — Translation Manager: solution-wide translations (forms, views, sitemap…)
- **Export / import a solution's full translation file via Microsoft's official mechanism** (`ExportTranslation` / `ImportTranslation` Web API actions, signatures verified against the docs). One zip covers everything Dataverse deems localizable: **form tabs, sections and label overrides, views, charts, dashboards, sitemap, option sets, custom ribbon LocLabels** — the elements the per-field editor can't reach. Flow: pick a solution → download `CrmTranslations_<name>.zip` → edit in Excel → import it back.
- **Colvio never parses the XML** — it transports the file and Dataverse does the work, so nothing can be corrupted in transit. Import runs as a tracked job (progress shown live, also visible in System Ops), with an optional publish-all on completion (default on), production confirmation, and hidden entirely for users without publish rights.

## [1.11.116] — 2026-07-20
### Added — Loader: option-set labels match in EVERY provisioned language
- **The picklist/statecode transform now resolves labels in all the org's languages**, not just the connected user's. A French org loading an English export (or vice versa) no longer reports "Inactive customer" as an unmatched label when the user's UI language is French — every `LocalizedLabel` of every option is matched (zero extra queries: the labels were already in the metadata response). On the rare cross-language collision (the same text meaning different values), the user's language wins. Option-set cache key bumped so fresh metadata loads immediately.

## [1.11.115] — 2026-07-20
### Changed
- **Empty-cell contract confirmed after researching the ecosystem** (Salesforce Inspector's source clears on empty via `fieldsToNull`; Salesforce Data Loader and the Import Wizard ignore empties by default): Colvio keeps the protective default — empty leaves the field untouched, the per-run checkbox inverts it. The checkbox tooltip now names both worlds ("same default as Salesforce Data Loader" / "matches Salesforce Inspector's import behavior") so migrating users find their habits immediately.

## [1.11.114] — 2026-07-19
### Added — Loader: opt-in "Empty cells CLEAR fields"
- **A per-run checkbox inverts the empty-cell contract**: with it ON, every empty cell in a mapped column — lookups included — sends an explicit `null` and CLEARS the field on the matched record (lookups via the bare nav property, the documented disassociate). The default stays OFF: empty leaves the field untouched, only the literal `NULL` clears — a partial file must never wipe data by accident.
- **Guardrails**: a red warning card while the option is on, plus a pre-flight check that counts exactly how many cells will clear ("Empty-as-NULL is ON: 12,431 empty cells will CLEAR the corresponding field…"). The option takes precedence over a lookup's "empty → error" fallback. Never persisted — off again on every new import.
- **Delta-aware**: a null clear on a mapped column whose org value is already empty is recognized as a no-op and dropped (Dataverse omits null columns from responses — absence from the delta fetch means already-null), so repeat runs converge to full skips. Lookup clears are always sent (their current value isn't fetched). Preview and per-row request log mirror the run exactly.

## [1.11.113] — 2026-07-19
### Fixed
- **Auto-resume no longer looks like a restart-from-scratch.** On a chained pass the progress bar resets to 0/REMAINDER (it counts only the rows being re-sent), which read as "my well-advanced load started over" (user-reported). A persistent banner now sits above the bar during every auto-resume pass: "🔁 Auto-resume pass 2/3 — re-sending ONLY the unsent / transient rows · N records already succeeded and are kept. The bar below counts this pass only; final totals are cumulative."

## [1.11.112] — 2026-07-19
### Added — Loader: auto-resume after a chunk timeout
- **A chunk-timeout stop no longer parks 200k rows behind a Retry click.** When a chunk hits the 600s timeout (org too slow for the batch size), the run now automatically chains the same retry pass the Retry button would run — unsent + transient rows only, at reduced settings (half the threads, chunks ≤50) — up to **3 chained passes**, with cumulative totals and the live progress announcing "Chunk timeout — auto-resuming pass 2/3…". The mechanics are the field-tested manual retry (96% of a 243k run recovered).
- Guardrails: clicking **Cancel always stops for real** (a user cancel never auto-resumes); after 3 passes the run stops with the usual honest accounting and Retry card; a manual Retry click restarts the budget. Opt-out checkbox in the Performance card (default on). Works in CREATE/UPSERT/UPDATE and DELETE modes.

## [1.11.111] — 2026-07-19
### Changed
- **The run-stopped log marker now says WHY.** "Import cancelled — N records not sent" was written for both a user cancel and an automatic chunk-timeout stop — misleading when nobody cancelled anything. The row-0 marker now reads "Cancelled by user — …" or "Stopped early — a chunk hit the timeout (org too slow for this batch size) — …", and both note that every unsent record was recorded as retryable.

## [1.11.110] — 2026-07-18
### Changed — scale-safety hardening after the 308k post-mortem
- **`flushNeverSent` moved to loaderUtils and locked by a 300k-row regression test** (survives without throwing, ≤5,000-row UI slices that re-assemble the exact remainder, rows classified retryable, a throwing UI callback can't kill the accounting). 154 tests.
- **Two sibling argument-spread bombs defused in the SQL mode's client-side aggregation**: `Math.min(...vals)` / `Math.max(...vals)` on per-group values → `reduce` (a GROUP BY with a >100k-value group would have thrown the same RangeError).

## [1.11.109] — 2026-07-18
### Changed
- **Download Log: the Summary block is now recomputed from the per-row log it sits under**, instead of copying the result screen's counters — a summary must describe the lines above it, and the log is the source of truth (the 1.11.108 crash had exported "Updated: 0 / Errors: 1" on top of 20,800 real rows). It now reports rows logged, Created / Updated-Upserted / Errors counted from the log, Skipped (prep), and — when file rows never reached the log at all — an explicit "UNACCOUNTED" line with the count.

## [1.11.108] — 2026-07-18
### Fixed — Loader: the honest-accounting flush could crash on very large aborted runs
- **A 308k-row UPDATE that hit a chunk timeout at ~20k rows produced an incoherent result screen** (tiles said 0 updated / 1 error while the log held 2,558 successes and 2,790 failures, and 288k rows went unaccounted). Root cause: when a timeout stops the run, the v1.11.85 safety net records every never-sent row as a retryable error — but it did so with `push(...arr)`, and JavaScript's argument limit (~100k) makes that throw `RangeError` when the remainder is large. The exception killed the whole batch promise AFTER the workers finished, so the totals never got assembled.
- Fixed with loop-pushes and slice-by-5,000 delivery to the UI (plus a fence so a UI callback failure can never kill the accounting again). A timed-out big run now ends with true totals — sent, failed, and "aborted before send" rows that the Retry button can resume.

## [1.11.107] — 2026-07-17
### Changed
- **Explorer: the default SELECT now starts with the entity's primary key** (accountid, fou_vesselid…) instead of including statecode. The id column is found via the metadata's `IsPrimaryId` marker — the reliable way: the `<entity>id` naming heuristic breaks on activity tables, whose PK is `activityid` (heuristic kept as fallback while a pre-update field cache expires). getFields now exposes `isPrimaryId`; field cache key bumped so fresh metadata loads immediately.

## [1.11.106] — 2026-07-16
### Fixed — Automation: honest source classification (user-reported: "Custom only" showed msdyn_ steps)
- **"Custom only" was equating unmanaged with yours — wrong on both counts.** Dataverse doesn't stamp authorship, and the platform registers thousands of ITS OWN steps unmanaged (the `Microsoft.Crm.ObjectModel.*` flood). The filter is now a three-way SOURCE call: **Microsoft** (publisher-prefix heuristic — `Microsoft.*` assemblies, msdyn-family names — applied BEFORE the managed flag), **Managed** (installed from a managed solution: an ISV's or your own), **Custom** (unmanaged). The Source badge explains the heuristic on hover; exports carry both `source` and the raw `managedFlag`.
- **Internal steps hidden by default.** Stage 30 (MainOperation) and other non-10/20/40 stages are the platform's own execution machinery (workflow runners, Custom API handlers) — the Plugin Registration Tool hides them too. A toggle shows them ("internal steps (+94,551)"); the tab count now counts real registrations, not the machinery.

## [1.11.105] — 2026-07-16
### Added
- **Solution Explorer: export a solution's components to CSV/Excel.** One row per component with its resolved type label (Entity, Web Resource, Security Role…), name and objectId — the "what exactly ships in this solution" deliverable for deployment reviews. Buttons appear next to the solution header once components are loaded; filename carries the solution's unique name.

## [1.11.104] — 2026-07-16
### Added — New module: Automation (plug-ins & processes inventory)
- **The static inventory of everything registered to run in the org** — the design-time counterpart to System Ops' runtime jobs. Two sources, eight category tabs with counts: **Plug-in steps** (which class runs on which message/entity, Pre-validation/Pre-operation/Post-operation stage, Sync/Async, Enabled/Disabled, rank, filtering attributes on hover, assembly) and every process definition from the workflow table — **Workflows** (Background/Real-time mode + Create/Update/Delete triggers), **Cloud flows** (Power Automate), **Business rules**, **Actions**, **BPFs**, **Dialogs**, **Desktop flows**.
- Filter by state (enabled/activated vs disabled/draft), custom vs managed, and free text (name, entity, message, assembly, owner); CSV/Excel export of any view. Empty categories stay visible with (0) — "we have zero desktop flows" is also an answer.
- Sits in the DEVELOP section, gated like Solutions (`canReadSolutions`). Help card EN/FR.
### Added
- **Solution Explorer: All / Unmanaged / Managed filter chips with counts** + a total line following the filter and search — same treatment as the Metadata Browser got in 1.11.103.

## [1.11.103] — 2026-07-16
### Added
- **Metadata Browser: entity counts.** The All / Standard / Custom filter buttons now show how many tables each holds, and a total line under them follows the active filter and search ("214 entities (Custom)", "3 entities matching").

## [1.11.102] — 2026-07-16
### Added — Virtual / Elastic table badges
- **Virtual and Elastic tables are now labeled** in the Data Explorer entity list, the Loader's target-entity picker and the Metadata Browser (`TableType` from the entity metadata — zero extra queries; graceful fallback on orgs whose schema doesn't expose it). Hover the badge for the limitations: Virtual = external data behind a data provider (writes and filter operators depend on the provider, no audit history, no recycle bin); Elastic = Cosmos-backed (500-row max pages, limited joins/aggregates — the audit-table gotcha).
- **Loader warns when the target is a Virtual table** — most are read-only, so an import would fail row by row with the provider's error; the banner says so before you build the mapping.

## [1.11.101] — 2026-07-16
### Fixed
- **Loader: DELETE mode now offers the retry card too.** The "Retry N transient errors / Retry all failed" buttons (v1.11.52) only existed for CREATE/UPSERT/UPDATE — a delete run ending with 136 timeout errors offered nothing but "New import". Deletes now get the same treatment: retry only the failed rows (transient by default), at gentler concurrency (half the threads, chunks ≤50 — a cascade-heavy or throttled org is exactly why the first pass timed out), with cumulative totals ("Retry: X of Y succeeded"), preserved log, and honest error re-derivation.

## [1.11.100] — 2026-07-16
### Fixed
- **Explorer: clicking a "Recent queries" entry now actually restores it.** Builder-mode entries did nothing at all (history stores the emitted query string, not the Builder's visual state, and the handler only switched the mode tab); SQL entries did nothing; OData entries pasted the text without selecting the table. A click now selects the entry's table, then reopens the recorded query in the right editor — Builder entries open in the raw-OData editor where the query is visible, editable and runnable. Note shown by design: `$filter` VALUES are redacted at save time (privacy), so the `$filter=...` placeholder stays for you to complete. If the entry's table no longer exists on the org, an explicit message says so.

## [1.11.99] — 2026-07-15
### Docs
- **README fully refreshed** (was stale since 1.11.41): Adoption module, Builder relational filters, inline field edit + BPF manager under Show All Data, Security Audit matrix/org-wide/Teams/bulk-assign, Loader NULL token / strip HTML / date toggle / migration mode / pre-flight checks / honest accounting, corrected bypass-header names (the old text still listed the non-existent `BypassSynchronousLogic`), sidebar sections, updated stats (16 modules, ~15.3k LOC, 62 actions, 35 components, 151 tests) and the slimmed MV3 permissions.
- **Store listing**: added relational filters to the Data Explorer section and exact server-side aggregation to the Adoption section.
- **What's New popup** rewritten for the 1.11.67 → 1.11.99 arc (8 highlights EN/FR: Adoption, relational filters, org-wide privileges, BPF, inline edit, Loader NULL/strip-HTML/migration, loader honesty + real bypass headers, sidebar sections).

## [1.11.98] — 2026-07-15
### Changed — sidebar reorganized into three sections
- **Tabs are now grouped by role, with small section captions.** DATA (Data Explorer, Data Loader, Recycle Bin, Show All Data — query → load → restore → inspect, side by side at last), DEVELOP (API Tester, Metadata, Relationships, Schema, Solutions, Translations), ADMIN (Users & Licenses, Business Units, Security Audit, Adoption, Login History, System Ops). Help stays at the bottom.
- Captions follow permissions: a group whose tabs are all hidden for the current user disappears entirely — non-admins simply don't see an ADMIN section. Nothing else changes (palette, permissions, redirects, per-tab state).

## [1.11.97] — 2026-07-10
### Fixed — pre-upload review pass (3 agents: Dataverse docs, Builder OData, Chrome MV3)
- **Adoption: weekly chart no longer drops the final days of the window.** Over 92 days the chart buckets weekly, but the timeline was stepped 7 days from the window start — when the window didn't start on a Monday, the last week's label was never generated and up to 6 trailing days silently vanished from the chart (KPIs were right, chart wasn't). Labels now step Monday-to-Monday through the last week.
- **Adoption: the aggregate truncation guard could never fire on its row-count check.** Elastic tables clamp page size to a 500 MAXIMUM, so the `count="5000"` request comes back with at most 500 groups and the `>= 5000` check was dead code; threshold corrected to 500. Busy days (500+ distinct users) now reliably take the exact scan path.
- **Explorer: saved-query/template restore can no longer leak onto the wrong entity.** Two staleness holes: the restore callback survived an entity switch (load query A, click entity B before A's fields resolve → A's whole config applied to B), and the relational-filters re-fetch had no generation guard (same race → stale filters → guaranteed 400). `selEnt` now clears any pending callback; the rel-filters restore checks the selection generation.
- **Explorer: schema-drift guard on relational filters.** A saved condition whose field no longer exists on the target entity used to lose its navigation prefix and silently filter the ROOT entity's same-named column (`statecode`, `name`…). Dropped instead — and if ALL of a child-filter's conditions drop, the whole filter is skipped rather than degrading to a meaning-changing bare `any()`.
- **Explorer: double-click on a relation can't add duplicate cards anymore** (REL and EXPAND both).
- **Chrome: the icon now grays out on non-D365 tabs.** `chrome.action.disable()` was never called, so the declarativeContent rules were a no-op and the permission had no observable use (a classic store-review flag). Manifest slimmed: `activeTab` removed (unused — injection targets are covered by host permissions), the 21 redundant `*.crmN.dynamics.com` entries collapsed into `https://*.dynamics.com/*` (3 host permissions total), `minimum_chrome_version` raised to 110 (aligns with the service-worker lifetime our 600s long-ops rely on).
- **Hardening: `validateEntitySet` rejects control characters** — the entity-set name is interpolated into raw `$batch` request lines; key values were already CR/LF-stripped, the set name no longer is the one gap.

## [1.11.96] — 2026-07-10
### Fixed — Adoption: distinct users no longer flat-line at 500 (elastic-table paging)
- **The per-day aggregate was silently truncated at 500 users.** The audit table is an ELASTIC table, and elastic tables page results at 500 rows by default (standard tables: 5,000) — busy days showed exactly 500 distinct users and undercounted totals. The aggregate now requests a 5,000-row page (`count="5000"`), adds the `<order>` element the aggregate spec expects, and — belt and braces — treats ANY continuation signal (paging cookie, nextLink, morerecords, or a full page) as truncation and switches that day to the exact paged raw scan instead of trusting a partial aggregate.
- Fallback logic inverted for safety: only auth/session errors surface as a failed day; any other aggregate hiccup (50k limit, elastic quirks) silently takes the exact scan path.

## [1.11.95] — 2026-07-10
### Changed — Adoption: exact totals on any audit volume (no more 100k cap)
- **The login scan is now aggregated SERVER-SIDE, per day.** Instead of downloading every login event (capped at 100k — orgs with heavy traffic hit it in days), Colvio asks Dataverse for a per-user aggregate (count + last login) of each UTC day via FetchXML `aggregate` — the audit table supports it, and slicing by day keeps every query under Dataverse's 50,000-row aggregate limit (Microsoft's documented workaround: filter by date range, run multiple queries, combine). 30 days = 30 fast queries returning ~active-users rows each, whatever the volume.
- **Fallback for extreme days:** a single day exceeding 50k logins falls back to a paged raw scan of just that day, aggregated inside the content script — raw events never cross the extension bridge in either path.
- **Result: KPIs, chart and per-user table are exact** — the "Result capped" warning is gone. A day whose query fails is reported in a red banner ("N days failed — totals EXCLUDE them") with a Retry button, never silently missing. Scan progress shows as "day 12/30".
- Demo mode mirrors the new shape; Help EN/FR updated.

## [1.11.94] — 2026-07-09
### Added — Builder: relational filters (Advanced-Find style)
- **New REL row in the Builder: filter the ROOT rows by their related records** — the thing D365 views/Advanced Find do that the Builder couldn't. Two flavors:
  - **Condition on a parent (N:1)** — "accounts whose primary contact's email contains @gmail": generates a single-valued navigation-property path filter (`primarycontactid/emailaddress1 …`).
  - **Has / has no children (1:N)** — "accounts with NO open opportunity": generates an `any()` lambda (`opportunity_customer_accounts/any(o: o/statecode eq 0)`, negated with `not` for "has none"); with no condition it's a pure existence test (`any()`).
- Same type-aware operator UI as everywhere else (contains/starts with on text, </> on numbers and dates, GUID handling on lookups), AND/OR between conditions on the same relation, several relation filters combine with the WHERE via AND (with correct OR-precedence parenthesization). The generated OData shows in the query preview.
- Persisted in saved queries (target-entity metadata is re-fetched on restore); reset on entity switch; independent from EXPAND — REL changes which rows return, EXPAND changes what's displayed.
- Help EN/FR updated, including the honest limit: parent paths go one level deep (Dataverse limitation) — deeper chains still need FetchXML link-entities.

## [1.11.93] — 2026-07-09
### Fixed — code-review pass over 1.11.83 → 1.11.92 (3 agents + manual review; 9 findings, all fixed)
- **Loader: speed boosters now really apply to DELETE mode.** The boosters card was shown and toggleable in delete mode, but the bypass headers were never sent with deletes — a silent no-op. Bulk deletes now carry the same doc-verified bypass headers ($batch sub-requests AND the serial fallback), and the "boosters on" warning shows in delete mode too.
- **Loader: a file that parses to nothing is now said out loud.** A CSV whose header line contains an unclosed quote collapses to <2 rows and used to be silently ignored — the Mapping step kept showing the PREVIOUS file's data under the new file's name. A red banner now names the file, explains the likely stray quote, and warns that the table below still shows the previous file.
- **Loader: the pre-flight "D365 record example" now mirrors the run exactly.** Three drifts fixed: an empty cell previewed as sent/cleared (the run omits it — only the NULL token clears); Migration-mode fields previewed under their raw names (the run remaps createdon → overriddencreatedon etc.); an empty lookup cell previewed as a fabricated `@odata.bind` (the run skips the binding).
- **Security Audit org-wide view: leaving the tab now stops the scan.** Switching modules mid-scan used to leave orphaned workers hammering the API to completion, and coming back started a second full scan alongside them (doubling the intended concurrency).
- **Security Audit org-wide view: failed roles are no longer silently missing.** A role whose privilege fetch fails is now reported in a red banner ("N roles failed to load — results below are INCOMPLETE") with a Retry button, instead of quietly disappearing from a view an auditor might read as a verified negative. The "No role grants X" empty-state no longer shows when data is missing.
- **Security Audit org-wide view: no partial exports.** CSV/Excel are disabled during the scan (a mid-scan export produced a partial file indistinguishable from a complete one); the progress counter now counts completed fetches, not claimed ones.
- **Adoption: role-filter race fixed.** Picking a role then switching back to "All" (or to another role) before its member list arrived could silently leave the OLD role's filter applied to the KPIs and table. In-flight results for a role you've navigated away from are now discarded.
- **Adoption: "results capped" no longer cries wolf.** The warning fired when the window's login count landed exactly on the fetch cap even though everything was retrieved; it now fires only when rows were actually left on the server.
- **Adoption (demo mode): synthetic logins now respect the selected window** — the 7-day preset used to chart 7 days while the KPIs counted 30.

## [1.11.92] — 2026-07-09
### Performance
- **Adoption filters are now snappy on big orgs.** Switching the security-role or business-unit filter used to re-scan every login event (up to 300k) to recompute the KPIs, chart and table — a visible lag. The aggregation is split in two: a heavy pass that buckets + rolls events up per user runs **once per window**, and the filter change now only reduces over users (a few thousand at most), re-summing pre-computed per-bucket counts. Same numbers, near-instant. (The security-role filter still does one cached Dataverse lookup the first time a given role is picked — that round-trip is network-bound.)

## [1.11.91] — 2026-07-09
### Fixed
- **Adoption custom range: no more bad-date crashes.** A native date field emits transient values (e.g. year `0020`) while you edit the year, which Dataverse rejected with *"DateTime is less than minimum value supported by CrmDateTime"* (HTTP 400). The custom window is now validated (well-formed, 2000–today, from ≤ to) before any query — an incomplete or out-of-bounds entry keeps the last good window instead of firing an illegal request, and shows an inline hint. The inputs are bounded with `min`/`max` and outlined red while invalid.
- **Adoption custom range: click anywhere to open the calendar.** Clicking (or focusing) either date field now opens the native picker via `showPicker()`, instead of only the tiny calendar icon reacting.

## [1.11.90] — 2026-07-03
### Changed
- **Adoption chart: pick the series.** A Both / Logins / Distinct users toggle above the trend chart. "Both" keeps login bars + the distinct-user line; picking a single series shows it as bars scaled to its own maximum so it fills the height.

## [1.11.89] — 2026-07-03
### Added — New module: Adoption (usage & login analytics)
- **A new "Adoption" tab turns the user-access audit into usage analytics.** For a window you pick (7 / 30 / 90 days or a custom range): total logins, distinct active users, average logins per active user, and how many enabled users **never signed in**. A per-day (per-week over 92 days) chart shows the login trend with a distinct-active-users line.
- **Filter the whole view by security role or business unit** — applied client-side, so switching filters is instant (the window drives the one audit query; role/BU never re-query). Per-user table (logins, active days, last login) with search + sort, plus the never-signed-in list. **CSV / Excel export.**
- Gated to users with audit-read rights (like Login History) and dimmed when auditing is off. Only reflects login rows still inside the org's audit retention window — stated in the UI. New content-script action `getLoginEvents` (paged `audits` scan of `action eq 64`). Help (EN + FR) added.

## [1.11.88] — 2026-07-03
### Fixed — Data Loader speed boosters now use the correct, documented bypass headers
- **The "Bypass synchronous workflows" booster was a silent no-op.** It sent `MSCRM.BypassSynchronousLogic: true` — a header that **does not exist** in Dataverse, so the platform silently ignored it and nothing was bypassed. Verified against Microsoft's [Bypass custom Dataverse logic](https://learn.microsoft.com/power-apps/developer/data-platform/bypass-custom-business-logic) docs.
- **Reworked to Microsoft's real headers:**
  - **Bypass custom synchronous logic** → `MSCRM.BypassCustomPluginExecution: true` — skips sync plug-ins **and real-time workflows** (needs `prvBypassCustomPlugins`).
  - **Bypass custom asynchronous logic** (renamed checkbox) → `MSCRM.BypassBusinessLogicExecution: CustomAsync` — skips async plug-ins + background workflows so a bulk load doesn't flood the system-job queue (needs `prvBypassCustomBusinessLogic`; Power Automate flows are a separate mechanism and are NOT bypassed).
  - Both boxes together send `MSCRM.BypassBusinessLogicExecution: CustomSync,CustomAsync` in a single header (Microsoft's current combined parameter).
  - Duplicate-detection suppression unchanged.
- **The boosters now also apply on the serial-PATCH/POST fallback path**, not only the `$batch` path — so a row that falls back still bypasses what you asked. Tooltips and Help (EN + FR) updated with exactly what each header does and the privilege it needs.

## [1.11.87] — 2026-07-03
### Added — Security Audit: Org-wide privilege view ("who can do what")
- **One view across EVERY security role.** New "🌐 Org-wide view" button in Security Audit: pick an **operation** (Delete by default — the classic audit ask) and a **minimum depth** (Organization by default), and see each role with the entities it can touch, as depth-pie chips. Scans every role's privilege matrix (progressively, with a progress bar; results are cached so changing filters afterwards is instant). Root roles only — business-unit copies inherit the same privileges.
- **Group by role or by entity** — the entity grouping answers "which roles can delete Account?" in one glance; clicking a role opens its full detail. Filter by role or entity name. **CSV / Excel export** of the whole view (role, entity, operation, depth), flat and pivot-ready.
### Fixed
- **Test suite scoping.** Vitest also picked up stale copies of the test files inside `.claude/worktrees/*` (session worktrees pinned to old branches), inflating counts with duplicate old tests. The suite now runs only this checkout's tests (151).

## [1.11.86] — 2026-07-03
### Changed
- **"What's new" popup updated with the reliability wave.** The highlights (EN + FR) now also cover the Loader trust fixes: no silent row loss on timeouts (honest totals + retry of exactly the unsent rows), the pre-flight example applying transforms, and the file-lines vs parsed-records transparency. Store users updating across the whole 1.11.67→86 arc get an accurate recap on first launch.

## [1.11.85] — 2026-07-03
### Fixed — a chunk timeout no longer silently discards the rest of the load
- **Root cause of "it sped through the rest without updating anything".** When one chunk exceeded the 600s timeout, the timeout handler fired the batch-abort flag (meant to stop the hung chunk's server-side work) — but every later chunk then bounced off that flag and returned instantly EMPTY: the progress bar sprinted to the end while those rows were never sent, never logged, and missing from the final counts (a 243k-row update could end at "14,600 processed" with 228k rows unaccounted).
- Now: after a chunk timeout, the run **stops dispatching** and every never-sent row is recorded as an explicit, **retryable** per-row error ("Aborted before send… retry to send this row"). The result screen shows honest totals and the "Retry transient errors" card offers exactly the unsent rows — at gentler concurrency, which is usually what a timing-out org needs.
- Defense in depth in the content script: any batch call interrupted by the abort flag (timeout **or** user cancel) now pads every unprocessed row with the same retryable error instead of dropping it — rows can no longer vanish from the accounting, in any mode (CREATE / UPSERT / UPDATE / DELETE).

## [1.11.84] — 2026-07-03
### Fixed
- **The "D365 record example" now applies the column transforms.** It used to show the raw CSV value — so a "No" mapped with the boolean (Yes/No→true/false) transform previewed as the string `"No"`, making a correct mapping look wrong (and hiding a genuinely missing transform). The example now mirrors what the run will send: transforms applied (`"No"` → `false`, dates → ISO, strip-HTML → cleaned text…), NULL tokens as `null`, and option-set labels annotated with "resolved at run time" (their numeric values are only loaded when the run starts).

## [1.11.83] — 2026-07-03
### Added — Data Loader: parse transparency (lines vs records)
- **"My 200k-line file only imported 14,800 rows" is now answered on screen.** When a CSV has far more file *lines* than parsed *records*, the Mapping step says so explicitly:
  - ℹ Informational when cells contain quoted line breaks (multiline / HTML content) — each record legitimately spans several file lines; the parsed count is the true record count.
  - ⚠ **Unclosed-quote detection**: if a single field holds hundreds of line breaks, a stray `"` swallowed the rest of the file into one cell — the banner flags the record where it happens so you can fix the source and reload, instead of silently importing a truncated file.

## [1.11.82] — 2026-07-03
### Fixed (code-review pass over 1.11.74→81)
- **Bulk role assign/remove: switching role mid-operation could paint the wrong members.** If you launched an assign/remove and clicked another role while it ran, the completion handler reloaded the *previous* role's member list into the newly selected role's Users tab (and the result report bled across). Both operations now capture the selection generation at start and leave the view alone if the role changed mid-flight (the writes themselves were always correct).
- **Role removal now warns about selection hidden by the filter** — "⚠ N selected hidden by filter" next to the Remove button, matching the Explorer's behaviour, so a filtered view can't silently remove the role from members you no longer see.

## [1.11.81] — 2026-07-03
### Changed
- **"What's new" popup refreshed.** It was still announcing the v1.11.0-6 arc (dry run, Recycle Bin…). It now highlights the current arc (EN + FR): BPF manager, inline editing of form-locked fields, the privilege matrix, the role Teams tab + bulk assign/remove, the Loader NULL token, the strip-HTML transform, and the EU/US date toggle + pre-flight checks.

## [1.11.80] — 2026-07-03
### Added — Security Audit: bulk assign / remove a role for users
- **Assign a role to many users at once.** On a role's Users tab (also offered when the role has no direct member), click "➕ Assign users" and paste a list of emails (or domain logins) — one per line, commas/semicolons accepted. Colvio resolves each user, then associates the role copy from **that user's own business unit** — the platform requires the BU-local copy, which is exactly where naive bulk scripts fail. Per-user ✓/✗ report (unmatched emails, per-user Dataverse errors), and idempotent semantics: "already assigned" counts as OK.
- **Remove a role from selected members.** Tick users in the list (header checkbox selects the filtered view) → "Remove role (N)". Direct assignments only — team-inherited roles are managed on the team, as the footnote now states.
- Guardrails: production-environment confirmation on both actions, the member list and count refresh after a run, and the server still enforces the assign-role privilege (Colvio grants nothing the caller doesn't have). Help updated (EN + FR).

## [1.11.79] — 2026-07-03
### Added — Data Loader: "strip HTML → plain text" transform
- **New column transform that removes HTML markup and keeps the visible text** — for importing rich-text (HTML) sources, e.g. Salesforce rich text areas, into a **plain-text** column without changing the column's format. `<br>`/`</p>`/closing blocks become line breaks, `<li>` becomes a "- " bullet, `<script>`/`<style>` are dropped with their content, and common + numeric HTML entities are decoded (`&amp;` last, so already-escaped text can't double-decode).
- **The max-length pre-flight measures the stripped text**, not the raw HTML — so it warns on what will actually be sent. Help updated (EN + FR). (+5 tests → 251.)

## [1.11.78] — 2026-07-02
### Fixed
- **Loader lookups on CUSTOM fields: "Invalid property 'xxx' was found in entity" (HTTP 400).** OData navigation-property names are case-sensitive, and for a custom lookup the navigation property is the attribute **SchemaName** (e.g. `fou_BlockedReasonId`) — not the lowercase logical name. Out-of-box lookups happen to match their logical name, which is why `ownerid`/`primarycontactid` worked while clearing (or binding) a custom lookup like `fou_blockedreasonid` could 400. The Loader now canonicalizes every lookup's navigation property against the relationship metadata at request-build time — for NULL-token clears AND all @odata.bind writes (direct, alt-key, resolve). The pre-flight request example reflects the corrected name too.

## [1.11.77] — 2026-07-02
### Added — Data Loader: NULL token to clear a field (lookups included)
- **Put the literal word `NULL` (any case) in a cell to CLEAR that field on the target record.** Until now there was no way to empty a field from a file: an empty cell means "leave the field untouched" (by design — a partial file must never wipe data), so lookups in particular could not be cleared. `NULL` is the explicit opt-in:
  - **Lookups:** the request sends the bare single-valued navigation property set to `null` — the documented Web API disassociate. Works in direct, alt-key and resolve modes (no resolution is attempted on a NULL token).
  - **Regular fields:** the attribute is sent as `null` (text, numbers, dates, option sets…).
  - **Delta mode:** an explicit clear is always sent (never dropped by the unchanged-field comparison); the pre-flight "D365 record example" and the request log show the `null` exactly as sent. Meaningless on migration-override audit fields, so it's ignored there.
- Empty cells behave exactly as before. Help updated (EN + FR) with the empty-vs-NULL rule. (+2 tests → 246.)

## [1.11.76] — 2026-07-02
### Fixed
- **Filtering on a value containing `#` failed with "unterminated string literal".** A raw `#` in a URL starts the *fragment* — the browser strips everything after it before the request is even sent, so a Builder filter like `fullname not contains '#'` reached Dataverse truncated mid-string (`contains(fullname,'`) and 400'd. The content script now percent-encodes `#` (`%23`) in every request path — a literal `#` is never meaningful in an API URL, so this fixes the Builder, raw OData mode, and any other caller in one place.

## [1.11.75] — 2026-07-02
### Added — Security Audit: Teams sub-tab (who holds the role via teams)
- **New "Teams" tab next to Users on a security role.** A role can be held by teams only — users then inherit it through team membership, so the Users tab legitimately shows 0 while the role is very much in use (e.g. "…BASIC TEAM" roles). The Teams tab lists every team holding the role across all business-unit copies (deduplicated): team name + description, type (Owner / Access / AAD group), business unit, administrator, and member count (counted for the first 50 teams).
- The tab badge shows the team count as soon as a role is selected (fetched in parallel with the user count), so a "Users (0) / Teams (3)" role reads correctly at a glance. **CSV / Excel export** of the team list. Help updated (EN + FR).

## [1.11.74] — 2026-07-02
### Changed — Help updated with the latest features (EN + FR)
- **New "Business Process Flows (admin)" card** in the Admin category: what the section does (list every BPF on a record, reopen a finished flow, move to any stage, finish/abort), the sysadmin gate, the PROD confirmation, the bypass warning, and the SetProcess limitation.
- **Show All Data card** now documents inline field editing — the ✎ pencil, supported types, the fact it works on form-locked fields, and that server-side security still applies.
- **Security Audit card** now documents the Matrix (by table) view — the make.powerapps-style grid with depth pies, not-granted cells, and the full CSV/Excel export.

## [1.11.73] — 2026-07-02
### Fixed (code-review pass over the 1.11.67→72 features)
- **Demo mode showed only half the app.** Since the 1.11.66 anti-flash fix, permission-gated tabs are hidden until permissions are *confirmed* — but the demo (manual) connect never confirmed them, so Login History, Solutions, Translations, System Ops, Users & Licenses, Business Units and Security Audit were all missing in demo mode. Demo now confirms its permissions (and includes the admin flag, so admin-gated features are visible in demo too).
- **BPF "Move to stage" backwards left a stale traversed path.** Moving a flow to an *earlier* stage kept the later stages in `traversedpath`, which can render an inconsistent progress bar on the form. The path is now truncated to end at the target stage (forward moves still append).
- **`getUsersByBu` now validates the business-unit id** before building the OData filter — consistency with every other content-script action (never interpolate an unvalidated id into a URL).

## [1.11.72] — 2026-06-29
### Added — Security Audit: CRUD privilege matrix (make.powerapps-style)
- **New "Matrix (by table)" view on a security role.** Alongside the flat privilege list, you can now see the full grid like the make.powerapps role editor: one row per table × the 8 access rights (Create / Read / Write / Delete / Append / Append To / Assign / Share), each cell a depth "pie" — empty = None, then ¼/½/¾/full for User / Business Unit / Parent-Child / Organization, coloured green→red by breadth. **Crucially, it shows the NOT-granted cells too** (None), which the list view couldn't — so you can confirm what a role *can't* do, not just what it can.
  - Built from the org's full privilege catalog crossed with the role's granted depths — no extra queries (the catalog is already cached). Filter tables by name, and a "Show tables with no access" toggle to include every securable table.
  - Task-based (miscellaneous) privileges that aren't tied to a table are listed separately with their granted depth.
- **Export the whole grid** to CSV / Excel — every table × the 8 rights as depth labels, plus the granted miscellaneous privileges — the complete role definition you'd otherwise have to read cell-by-cell in the maker portal.

## [1.11.71] — 2026-06-29
### Added — inline field editing in Show All Data
- **Edit a field straight from Show All Data, even one the form marks read-only.** Each writable column (per its `IsValidForUpdate` metadata) now has a ✎ pencil: edit the value inline and save it via a direct Web API `PATCH`. Supports text, memo, whole/decimal numbers, money, yes/no, date-time (ISO), and option-sets (State/Status/Picklist) with a value dropdown. Lookups and the primary key are left read-only for now.
- **Guardrails:** the server still enforces field-level security and the write privilege; every save runs through the production-environment confirmation and the tooltip flags it as a direct API write that bypasses the form. The record reloads after a save so the new formatted value (and any rollup/calculated knock-on) shows immediately.

## [1.11.70] — 2026-06-29
### Fixed
- **BPF manager: writes now target the concrete BPF entity resolved from the process `uniquename`.** The previous attempts (`@odata.type`, then `@odata.id`) both reported the abstract base `businessprocessflowinstance`, so Reopen/Move/Finish/Abort 400'd. Per the Microsoft docs, the writable entity is the **`uniquename` of the instance's process (workflow)** — Colvio now looks up `workflows(<processid>)?$select=uniquename`, resolves its `EntitySetName` from metadata, and PATCHes that concrete entity (the instance id is shared with the base, so it addresses the same row). Confirmed the legacy `stageid`/`processid`/`traversedpath` columns on the primary record are deprecated/unsupported, so the instance PATCH is the only supported route.

## [1.11.69] — 2026-06-29
### Fixed
- **BPF manager: "HTTP 400: The 'RetrieveMultiple' method does not support entities of type 'businessprocessflowinstance'" on Reopen/Finish/Abort/Move.** `RetrieveProcessInstances` returns each instance typed as the abstract base `businessprocessflowinstance`, which can't be updated directly — the write must target the **concrete** BPF entity set (e.g. `phonetocaseprocesses`). The call now requests **full OData metadata** and derives the concrete entity set + id from each instance's `@odata.id`, so the PATCH addresses the right entity. (The failure message also now shows which entity set was targeted, for support.)

## [1.11.68] — 2026-06-29
### Fixed
- **BPF manager: "HTTP 404: Resource not found for the segment 'RetrieveProcessInstances()'".** `RetrieveProcessInstances` is an **unbound** Web API function taking `EntityId` + `EntityLogicalName` — it was being called as a *bound* function on the record (`entityset(id)/Microsoft.Dynamics.CRM.RetrieveProcessInstances()`), which 404s. Now called correctly as `RetrieveProcessInstances(EntityId=<guid>,EntityLogicalName='<entity>')`, so the Business Process Flows section actually loads.

## [1.11.67] — 2026-06-29
### Added — Business Process Flow manager (System Administrator only)
- **New "Business Process Flows" section in Show All Data.** When a System Administrator inspects a record, Colvio now lists every BPF instance running on it and lets you do what the form UI blocks once a flow is finished/locked:
  - **Move to any stage** — pick a stage and apply (`activestageid` + `traversedpath` updated together, per the platform contract).
  - **Reopen** a finished/aborted flow (`statecode=0 / statuscode=1`), **Finish** (`1 / 2`), or **Abort** (`1 / 3`).
  - The section auto-appears only when the record actually has a BPF instance; it reads them via the bound `RetrieveProcessInstances` function and resolves each instance's own entity for the PATCH.
- **Guardrails:** the whole section is gated to System Administrators (reuses the existing role check), shows a clear "direct API edit — bypasses stage rules" warning, and routes every change through the production-environment confirmation. Errors are surfaced per action.
- **Note:** switching a record to a *different* process is intentionally not offered — Microsoft removed `SetProcess` from the Web API.
- **Fix (prerequisite):** the System-Administrator detection now matches the role **template id** (`627090ff-…`) instead of the English role name, so it works on non-English orgs (a French org's role is "Administrateur système"). This also tightens the existing admin-gated features (System Ops job cancel/resume).

## [1.11.66] — 2026-06-24
### Added/Fixed (scenario-audit hardening — migration integrity, big-volume perf, permissions UX, finishing touches)
**Group 1 — migration data integrity**
- **Date locale toggle (silent data corruption fix).** A US/Salesforce export of `03/04/2024` (meaning March 4) was read day-first as April 3, with no error. The Loader now shows a **Day-first d/m (EU)** ⇄ **Month-first m/d (US / Salesforce)** toggle whenever a column uses the `date_iso` transform; ISO dates and unambiguous values (day part > 12) are still auto-detected and ignore the setting. (`applyTransform` gained a `dateMD` flag, threaded through both run paths; +4 tests.)
- **Dot-headers no longer hijacked as lookup notation.** A plain data column whose header contains a dot (e.g. `Q1.Revenue`) was forced into a bogus lookup against a non-existent entity and excluded from the normal mapping. When target metadata is loaded, a dotted header is treated as a lookup **only** if its prefix matches a real lookup field/nav; otherwise it's a normal, mappable column.
- **Salesforce-ID pre-flight warning.** Mapping 15/18-char Salesforce IDs to a direct-bind lookup or to a migration owner/created-by/modified-by field now raises a pre-flight warning — those need a Dataverse GUID (or resolve mode against an external-id field), not a raw SF id.

**Group 2 — big-volume performance**
- **Security Audit → role members cap.** A baseline role held by tens of thousands of users no longer pages the entire list (slow / timeout-prone). The first 10,000 are loaded and the view shows "first N of M members (capped for performance)"; the count badge still reflects the true total.
- **Business Units lazy-loads members.** The module no longer fetches **every** org user on mount. It loads the BU hierarchy + per-BU counts (one cheap aggregate query) immediately, then fetches a BU's members only when it's opened (cached thereafter). Subtree export pulls any not-yet-loaded sub-BUs on demand.

**Group 3 — permissions & connection UX**
- **No more permission flash for non-admins.** During the provisional fail-open window (slow-permission-probe timeout), restricted tabs now stay hidden until permissions are confirmed — so they never appear then vanish, and a non-admin can't click into a tab that's about to 403. (Admins, the common case where the probe wins the race, see no change.)
- **Orphaned-tab guard.** If the active tab becomes disallowed after permissions tighten, the app bounces to the first allowed tab instead of leaving its content mounted to throw a raw 403.
- **Unified session-expired message** across every Explorer mode (Builder/OData/FetchXML/SQL) — one detector + one message, so it can't drift.
- **Production confirmation** before mutating actions: Recycle Bin restore, System Ops cancel/resume, and Translation save+publish now prompt on a PROD environment (silent on sandbox/UAT/dev).

**Group 4 — finishing touches**
- **Explorer rows with no unique id are read-only.** When a result has no resolvable primary key, the row's select checkbox and inline edit are disabled with a hint (add the table's primary-key column), instead of silently no-op'ing or deleting the wrong record.
- **Post-delete row removal unified.** The grid and the Explorer's after-delete refresh now share one canonical `recordId` resolver, so deleted rows always disappear (the old after-delete filter matched the first GUID in the row — sometimes a lookup — and could leave deleted rows on screen).
- **Stale-selection guards** added to Metadata Browser, Solution Explorer and Translation Manager — a slow load from a previously-selected entity/solution can no longer overwrite the current selection's view.

## [1.11.65] — 2026-06-19
### Added/Fixed (scenario audit — batch B: Loader key-health + cancel)
- **Pre-flight key-health warnings:** the Data Loader now warns before you run when the key column has **empty cells** (in UPSERT those rows are silently CREATED as new records, not matched — a common surprise) or **duplicate key values** across rows (multiple rows hit the same record, last one wins).
- **Cancel now interrupts the "Preparing N records" phase**, not just the sending phase — a huge file no longer ignores Cancel until prep finishes.

## [1.11.64] — 2026-06-19
### Fixed (scenario audit — batch A: wrong exports, stale state, dead-ends)
- **Exports now honour the on-screen filter** in Security Audit (role privileges) and Users & Licenses — they used to export the full set even when a filter showed only a few rows.
- **Recycle Bin no longer claims "disabled" when the status is merely unknown** (probe failed or insufficient privilege) — it now says it couldn't be determined instead of asserting it's off.
- **Explorer: switching the target entity clears the raw OData/FetchXML/SQL query text** — you can no longer accidentally run the previous entity's query against the newly-selected table.
- **Explorer: closing a query tab mid-fetch now stops its paging loop** (was leaking an orphaned fetch + setState on an unmounted tab).
- **Explorer: saved queries now persist and restore the OData and SQL query text** (previously an OData/SQL saved query came back blank); restoring a query whose table no longer exists now shows a clear message.
- **Data Loader: lookups are reset when the target entity changes** — a lookup configured for the old entity can no longer bind wrongly on the new one.

## [1.11.63] — 2026-06-19
### Fixed (second-pass audit — data integrity, correctness, robustness)
- **Wrong-record edit/delete when the primary key isn't selected:** the results grid derived a row's id by scanning for the first GUID, which could pick a lookup value (`_ownerid_value`, `_parentcustomerid_value`). Inline-edit / bulk-update / DELETE could then target the wrong record. Now lookup `_*_value` columns and annotations are excluded; a non-PK GUID is only a last resort.
- **Double-create on a batch timeout:** when a batch chunk exceeded the 600 s timeout, the panel gave up but the content script kept writing (serial-PATCH fallback) → rows reported as errors may actually have been created → duplicates on retry. The timeout now sends `abortBatch` so the content script stops.
- **$batch response parsing is now keyed by Content-ID** (echoed per operation) instead of by ordinal position — robust to an error message/value containing the multipart marker or any response reordering; missing responses are padded by the specific missing row, not the tail.
- **HAVING (aggregate FetchXML) is applied to every page**, not just the first — a grouped query that paginates no longer leaks unfiltered rows.
- **Select-all is additive over the filtered view** — selecting rows then filtering no longer silently drops the hidden selection; the header checkbox reflects "all visible selected".
- Keyboard focus row is clamped when the filtered set shrinks; the DELETE live-log "processed" count now includes deleted rows.

## [1.11.62] — 2026-06-19
### Fixed (Data Loader — the Lookups step was unreachable when nothing auto-detected)
- Lookups are auto-detected only on columns holding a Dataverse GUID. When a CSV's lookup columns hold non-GUID IDs (e.g. Salesforce IDs like `005To000002TH5xIAG` in a SF→D365 migration), 0 lookups were detected and the Lookups step was both skipped and greyed-out — so you couldn't configure them at all. The Lookups step is now always reachable: the stepper item stays clickable, the Mapping step shows a "🔍 Lookups (add) →" button, and the empty Lookups screen explains that a raw Salesforce ID can't bind a Dataverse lookup directly — you add the lookup and resolve it by matching that ID against a field on the target record (alternate key or a migrated "original ID" field).

## [1.11.61] — 2026-06-19
### Fixed (Explorer — export filename used the wrong entity in OData/FetchXML/SQL)
- Running a raw OData, FetchXML or SQL query that targets a different table than the one selected in the Builder named the export after the stale Builder selection (e.g. a `contacts?...` OData query exported as `fou_salesareateam.xlsx`). The result entity is now resolved from the query itself — the entity-set segment for OData, the `<entity name="…">` for FetchXML/SQL (incl. the >50k client-side-aggregation path) — so CSV/XLSX/JSON exports are named after the table you actually queried.

## [1.11.60] — 2026-06-19
### Fixed (code-audit hardening — logic, perf, web/D365 best practices)
- **Loader result counts (UPSERT):** Created vs Updated are now counted separately end-to-end (content.js → bridge → result card), so a mixed upsert no longer reports "Updated: 1000" while the rollback offers to delete the 300 it actually created. The card now matches the log and the rollback set.
- **`int` transform data corruption:** `"1,000"` was silently parsed to `1` (the comma stopped `parseInt`); now thousands separators are stripped (`"1,000"`/`"1 000"` → 1000), a trailing fraction is truncated, and non-numeric input is rejected to null instead of a silent partial parse. +5 regression tests.
- **Results grid identity:** VirtualTable rows are keyed by record id instead of position, so inline-edit and selection no longer visually jump to the wrong record after sort+filter.
- **Batch cancel:** the per-row serial-PATCH fallback now checks the abort flag mid-chunk, so Cancel stops it (and reduces orphaned writes when a chunk falls back under throttling).
- **Lookup resolution N+1:** resolve-mode lookups now batch via OR-filter chunks of 80 with concurrency 6 (like the existence check) instead of one query per unique value — a high-cardinality migration no longer fires tens of thousands of sequential requests before the first write.
- **Explorer large exports:** paginated fetches throttle the results re-render (paint every 5 pages, force on column changes) so the filter/sort memos don't recompute over the whole growing set on every page.
- **Resilience & hygiene:** ErrorBoundary now logs the caught error + component stack; inline-edit write-access probe fails open on a probe error; Results' confirm/bulk modals close on Escape; a "N selected are hidden by the filter" warning before bulk actions; control chars stripped from role-name OData filters; `lookupFieldSet`/`entityTemplates` memoized; the global search box now opens the Ctrl+K palette (was inert).
- **Edge / packaging:** `minimum_chrome_version: 102` added; panel CSP `connect-src` widened to the US-Gov and China Dataverse hosts. (No code changes were required for Edge — the same package is Edge-Add-ons-ready; this is forward-proofing.)

## [1.11.59] — 2026-06-19
### Fixed (Data Loader — chunk isolation now covers all modes incl. DELETE)
- UPDATE was already covered by the v1.11.58 fix — it runs through the same `batchUpsert` path (only difference is the `If-Match: *` header), so the 600 s timeout and per-chunk isolation already applied. This release extends the same per-chunk try/catch to the bulk-DELETE worker (`batchDeleteKeyed`), which still had the unprotected per-chunk call: a single timed-out delete chunk no longer aborts the whole delete; its rows are logged as per-row errors and the rest continues. All three batch workers (create / upsert+update / delete) are now consistent.

## [1.11.58] — 2026-06-19
### Fixed (Data Loader — one timed-out chunk aborted the whole load)
- A single chunk timing out (`Batch UPSERT failed: Timeout after 300s`) used to reject the entire batch operation, throwing away every remaining chunk and reporting one opaque row-0 error. Now each chunk is isolated: if its request fails (timeout, network drop, content-script error) its rows are logged as **per-row errors with the exact message** and the load **carries on with the next chunks**. Because a timeout classifies as transient, those exact rows are offered on the retry card. Also raised the per-chunk batch timeout from 300s to 600s to give heavily-throttled orgs / the serial-PATCH fallback more headroom before a chunk is marked failed.

## [1.11.57] — 2026-06-19
### Fixed (Data Loader — retry card was self-contradictory when no failure is transient)
- When every failed row is deterministic (e.g. 130 "no matching record" 404s), the retry card no longer asks "retry the ones that might be transient?" while offering only "Retry all 130 failed". It now adapts: the heading reads "130 rows failed — these look like data/permission errors, not transient ones", the accent turns amber, the action becomes "Retry all 130 anyway", and the help text explains a retry only helps if you fixed something org-side, otherwise to check the log (usually a wrong/format-mismatched key) and re-import. The transient-retry flow is unchanged when transient failures exist.

## [1.11.56] — 2026-06-19
### Added (Data Loader — show the exact error on a crash)
- If a run dies with an uncaught error outside the per-batch try/catch (prep loop, existence pre-pass, metadata fetch, etc.) it no longer stops silently with a spinner stuck. Every run (dry / real / retry) now goes through a wrapper that catches the failure and shows the **exact error message** (plus an expandable stack trace) on the run screen, with "← Back to mapping" and "Save error" actions. The busy/before-unload guard is released on crash so the tab isn't stuck. Per-batch failures are still handled as logged row errors as before.

## [1.11.55] — 2026-06-19
### Fixed (Data Loader — progress denominator counted input rows, not sent rows)
- An UPDATE of, say, 91,000 rows that only matches ~5,400 existing records looked like it "stopped at 5,400 / 91,000". Rows the prep step filters out (no matching record in UPDATE-only, empty key, or unchanged in delta mode) never reach a batch, but the progress bar's denominator was the full input count while `done` only counts sent rows. The bar now tracks the rows actually being sent, the send message shows "Sending N of M … — K not eligible", and the completion reads "Done — N sent, K not eligible (no matching record / empty key / unchanged — see the log)". No behavioural change to what's sent; the result screen's Updated/Errors/Skipped breakdown was always correct.

## [1.11.54] — 2026-06-19
### Added (Explorer results — client-side filter + filtered export)
- The query-results toolbar now has a **Filter results** search box that filters the already-loaded rows live (no re-query) across every selected column, matching the displayed value (label for lookups/option-sets). The header count shows "X of Y records" while filtered, with a no-match state and a clear-filter shortcut. Typing stays smooth on large result sets (useDeferredValue).
- **Every export and copy now honours the active filter + sort** — CSV/XLSX/JSON download and Excel/CSV/JSON copy emit exactly the rows currently shown, and Select-all selects the filtered rows. So you can narrow thousands of rows to the ones you want and export just those.

## [1.11.53] — 2026-06-19
### Fixed (Data Loader — switching target entity left stale key/mode/mappings)
- Changing the target entity now resets the **match key** and **load mode**. Previously the key persisted across entities, so an alternate key chosen for one entity (e.g. `fou_sapcustomernumber`) carried over to the next and drove every row to "No existing record … UPDATE only → 404". On a real entity switch Colvio now clears `uKey`, UPDATE/UPSERT/DELETE mode, delta, verify-existence and the delete confirmation, and once the new entity's metadata loads it drops any field mapping whose target doesn't exist on the new entity (valid mappings like name→name and statecode/statuscode transforms are kept).

## [1.11.52] — 2026-06-19
### Added (Data Loader — retry failed rows)
- After a load with errors, the result screen now offers **🔁 Retry transient errors (N)** — re-runs only the rows whose failure is likely transient (timeouts, aborts, throttling/429, 5xx, SQL deadlocks, network blips) classified by a new pure `isTransientError()` helper. A secondary **Retry all failed** covers the rest (use after fixing something org-side). The retry re-runs at gentler concurrency/chunk so it doesn't re-trip the same limit, keeps the original log + created-IDs so **rollback still covers everything**, merges the counts (successes add up, errors shrink), and shows a "44 of 47 succeeded · 3 still failing" banner. Deterministic 400/403/404 (bad data, no privilege, not found) are intentionally NOT offered for transient retry — a blind retry would fail the same way. +6 tests (235 total).

## [1.11.51] — 2026-06-17
### Fixed (Explorer Builder — filtering on Owner / primary-key fields)
- Filtering or selecting an **Owner** field (e.g. `ownerid`) in the Builder no longer throws `HTTP 400: A binary operator with incompatible types was detected … 'Microsoft.Dynamics.CRM.principal' and 'Edm.String'`. Owner is a polymorphic lookup: it must be queried as `_ownerid_value` with an **unquoted GUID**, but it wasn't recognised as a lookup. `getFields` now maps Owner (like Lookup/Customer) to `_<name>_value`, and the filter builder emits the unquoted GUID for Owner **and** Uniqueidentifier (primary-key) fields instead of `ownerid eq 'guid'`.

## [1.11.50] — 2026-06-17
### Added (Data Loader — pre-flight length check)
- The Data Loader now warns **before** you run when a mapped column's values exceed the target field's MaxLength — the usual failure when migrating HTML into a rich-text field (verbose markup blows past the limit → a 400 per row). The pre-flight panel shows, per field: the max length, how many rows exceed it, and the longest value found. `getFields` now returns `maxLength`/`format` for String + Memo attributes (fetched via typed metadata casts, best-effort, cached 1 h). The whole-file scan is memoized so it only re-runs when the data/mapping/metadata change.

## [1.11.49] — 2026-06-17
### Added (Data Loader — Migration mode)
- New opt-in **Migration mode** on the Data Loader lets a migration preserve original audit values when creating records. When enabled (and only in pure CREATE — no upsert/update key, not delete), you can map `createdon` (→ `overriddencreatedon`), `modifiedon`, `createdby` and `modifiedby`. createdby/modifiedby take a systemuser GUID and are bound automatically via `@odata.bind`; createdon is translated to `overriddencreatedon` (the only writable created-date attribute). Requires the **prvOverrideCreatedOnCreatedBy** privilege at runtime.
- Default behaviour is unchanged: outside Migration mode, all system/audit fields (createdon, createdby, modifiedon, modifiedby, owning*, versionnumber, …) are stripped on every load mode exactly as before. The toggle shows a clear warning + privilege note, and reverts to stripping the moment an upsert/update key is set. Pure mapping logic extracted to `migrationOverridePair()` with 6 regression tests (229 total).

## [1.11.48] — 2026-06-16
### Fixed (faster, clearer connect)
- The panel no longer lingers on the static "Open any Dynamics 365 page… Demo Mode" screen while it connects. During auto-connect it now shows a proper **"Connecting to <org>…"** spinner.
- First paint is no longer blocked behind the permission probes. `checkPermissions()` (4 network round-trips: audit / solutions / users / admin) is now raced against a 2.5 s timeout: if the probes win you get exact permissions with no flash; if a cold tab/slow org makes them lag, Colvio connects immediately (fail-open) and tightens the read-gated tabs the moment the probe lands. This removes the occasional ~10 s blank-looking wait on open.

## [1.11.47] — 2026-06-16
### Added (more user fields from Dataverse)
- User views now surface **Manager**, **Business phone** and **Mobile** (in addition to **Job title**) — pulled from the Dataverse `systemuser` record (`parentsystemuserid`, `address1_telephone1`, `mobilephone`, `title`). Shown in the Users & Licenses detail card; job title also appears as a sub-line under each name in Business Units and Security-Audit role-member tables (phone/mobile on hover). All four columns are included in every CSV/Excel export of those lists.
- Note: these come from Dataverse, not directly from Entra ID. Pure-Entra attributes such as **department** are not mirrored onto `systemuser` by default and live in Microsoft Graph, which Colvio (a zero-setup, Dataverse-session tool) does not call. If your org syncs a custom department field onto `systemuser`, it can be surfaced too.

## [1.11.46] — 2026-06-14
### Added (Excel export next to every CSV button)
- Every CSV export now has a native **Excel (.xlsx)** button beside it — better for business users (real typed cells, column widths, no separator/encoding/formula-injection issues). Added across Business Units (this-BU and sub-tree), Security Audit (privileges + role members), Users & Licenses, Login History, System Ops (plug-in traces) and Metadata Browser (fields data-dictionary + OptionSets). Both formats share one `exportTable` helper; xlsx stays lazy-loaded (only fetched when you click an Excel button).

## [1.11.45] — 2026-06-14
### Fixed (Security Audit: "roleId is not defined" when opening a role's Users)
- 1.11.44 switched the bridge's getRoleUsers signature to take a role name but left its body still passing the old `{ roleId, rootId }` — a ReferenceError ("roleId is not defined") that broke the Users sub-tab while the count badge (correctly updated) still worked. It now passes `{ roleName }`.

## [1.11.44] — 2026-06-14
### Changed (Security Audit: role members in ONE query — no more per-BU fan-out)
- Reworked how a role's members are fetched: instead of one query per business-unit copy of the role (which timed out on big multi-BU roles), Colvio now starts from `systemusers` and filters by the role with a single `any()` lambda — `systemusers?$filter=systemuserroles_association/any(o:o/name eq '<role>')` — returning every member with their business unit in **one paged query**, regardless of how many BUs the role spans. The count badge uses the same filter with `$count`. (Caveat: it matches by role name; if two genuinely-different roles share a name this slightly over-matches — role names are effectively unique in practice.)

## [1.11.43] — 2026-06-14
### Fixed (Security Audit: role members timed out on roles spanning many BUs)
- Loading a role's members could fail with "Timeout after 30s — action: getRoleUsers" on big roles that exist in many business units, and the UI then misleadingly showed "No users are assigned to this role." Three fixes: (1) getRoleUsers/getRoleUserCount now get the 5-minute timeout (they fan out one query per business-unit copy of the role, not a single call); (2) those per-copy queries run with **bounded concurrency (pool of 6)** instead of firing all at once, which used to 429-storm orgs with many BUs; (3) a load failure now shows a clear **error with a Retry button** (and only shows "No users assigned" when the role genuinely has none).

## [1.11.42] — 2026-06-14
### Added (Security Audit & Business Units: Enabled/Disabled user filter)
- Both the **Security Audit** Users sub-tab (role members) and the **Business Units** members list now have an **All / Enabled / Disabled** filter (defaults to All — same as before). The CSV export respects the active filter, so you can export, say, only the enabled members of a role or a business unit.

## [1.11.41] — 2026-06-14
### Added (Business Units: scoped CSV export + docs)
- The Business Units module's user export now offers a **scope choice**: export just the **direct members** of the selected BU, or **this BU plus every sub-BU beneath it** (the sub-tree export keeps a Business Unit column per user, deduplicated). The header shows both the direct count and the "incl. sub-BUs" count, and the sub-tree export works even when the selected BU has no direct members.
- Documented the new module everywhere — in-app Help (EN + FR), README, and the Chrome Web Store listing.

## [1.11.40] — 2026-06-14
### Added (new module: Business Units)
- New **Business Units** tab: the org's BU **hierarchy** (indented tree, with a search) and the **users per BU**. Pick a BU to list its direct members (name, email, access mode / CAL type, enabled/disabled) with a filter and CSV export; each BU shows its user count in the tree. Reads `businessunits` + the existing all-users fetch, grouped by `_businessunitid_value`. Admin-gated (needs read on all users), read-only. Complements Security Audit (who holds a role) and Users & Licenses.

## [1.11.39] — 2026-06-14
### Added (Data Explorer Builder: ORDER BY)
- The visual query **Builder now has an ORDER BY** control — pick a field and ASC/DESC. It adds a server-side `$orderby`, so the **whole result/export is sorted** (not just the loaded page like header-click sorting). It's saved with the query, and shows in the copied OData URL.

## [1.11.38] — 2026-06-14
### Changed (Loader: visible "Preparing…" phase before sending)
- On big imports the run used to sit at a frozen "0 / N records" for several seconds before anything moved — the per-row build loop is synchronous and the existing "Preparing records…" message never got a chance to paint. It now yields to the browser so the message shows, displays the **record count**, and refreshes a **"Preparing X / N records…"** counter every 25k rows. The progress bar stays at 0 during this phase on purpose — nothing is written until preparation finishes (no global existence check runs in plain UPDATE/UPSERT unless you opt in, dry-run, or use delta mode).

## [1.11.37] — 2026-06-14
### Changed (Loader: searchable Target-entity in Parent Lookups)
- The "Target entity" field in each Parent Lookup is now a **searchable autocomplete** (like the main entity picker) instead of a free-text box: type a few letters and it suggests matching tables by display name or logical name; pick one and its lookup fields/alt-keys load automatically. You can still type a logical name directly.

## [1.11.36] — 2026-06-14
### Fixed (Help: "Restart onboarding tour" no longer abandons a running import)
- "Restart onboarding tour" reloads the Colvio panel — which would silently kill a Data Loader import in progress. The Loader now reports its busy state to the app, and the restart-tour action asks for confirmation when an import is running ("…reloads Colvio and abandons the import — continue?") instead of reloading blindly. (Switching tabs is already safe since 1.11.35; this closes the one in-app action that still forced a reload.)

## [1.11.35] — 2026-06-14
### Fixed (Loader: switching tabs / reloading no longer loses a running import)
- The Data Loader is now **kept mounted** (like the Explorer) while you use the app, so switching to another Colvio tab during an import no longer unmounts it — the run keeps its **progress, live log, result and Rollback button**, and you can switch back to watch it, Cancel, or roll back. Before, navigating away unmounted the component: the write loop kept running in the background but you lost all visibility (and could accidentally start a second import on the fresh mount).
- Added a **"Leave site?" guard** (beforeunload) that fires only while an import is in flight, so accidentally closing or reloading the Colvio panel mid-run prompts a confirmation instead of silently abandoning the run (which would leave it without a result or rollback).

## [1.11.34] — 2026-06-14
### Internal (Loader: regression-test the match-key default)
- Extracted the UPSERT/UPDATE/DELETE default-key logic into a pure, unit-tested helper (`loaderUtils.defaultMatchKey`) and added 5 tests — including the regression that bit 1.11.33: when no CSV header matches the key name, the column must be left empty (never silently fall back to the first column). 223 tests total.

## [1.11.33] — 2026-06-14
### Fixed (Loader: match key no longer silently grabs the wrong CSV column)
- When you switch to UPSERT/UPDATE/DELETE, the Loader auto-fills the match key with the table's first alternate key (a convenience). It used to also auto-pick the **first CSV column** for that key's value when no column name matched — which silently matched on the wrong column (e.g. a product code landing in a "SAP customer number" key → every row 404s). Now the CSV column is only auto-filled when one actually matches the key name; otherwise it's left empty so the existing "key has no CSV column" warning prompts you to pick the right one. The match key itself is still shown in the Preview banner ("matched on …") — change it there if it isn't the one you want.

## [1.11.32] — 2026-06-14
### Changed (Help: organized into category tabs)
- The Help tab now groups its cards into **category tabs** — All · Query & Export · Data Loader · Admin & Governance · Solutions & Schema · Tips & Troubleshooting — each showing a count, so you jump straight to the area you need instead of scrolling one long list. Search still spans every category (the tabs hide while a search is active). EN + FR.

## [1.11.31] — 2026-06-14
### Changed (Help: compact masonry layout)
- The Help cards now use a **tight masonry layout** (CSS columns): cards pack together with no vertical gaps and fill the full width, auto-fitting as many ~340px columns as the screen allows (1 on mobile, 3-5 on a wide monitor). Fixes the uneven "wall of gaps" the row-major grid produced with very different card lengths.

## [1.11.30] — 2026-06-14
### Changed (Help: full-width row-major grid)
- The Help cards now use a full-width responsive **grid that fills row by row** (auto-fitting as many ~340px columns as the screen allows — 2 on a narrow panel, 4-5 on a wide monitor), replacing the centered two-column masonry that left wide empty margins and flowed column-by-column.

## [1.11.29] — 2026-06-14
### Changed (Help: two-column card layout)
- The Help tab now lays its feature cards out in a **responsive two-column masonry** (one column on mobile) and uses the full width, instead of a single tall stack — far less scrolling to find a module. The search box and header stay at a comfortable width.

## [1.11.28] — 2026-06-14
### Docs
- **In-app Help refreshed (EN + FR)** to cover everything shipped in 1.11.16→27: query tabs + "All" default in the Data Explorer, the Show All Data multi-column grid, Recycle Bin ownership columns + pagination, System Ops pagination + server-side filters, Security Audit "who holds this role" (across all business units), the corrected/expanded solution component types, full language-name coverage in Translations, and SQL TOP behavior.
- README and the Chrome Web Store listing updated to match.

## [1.11.27] — 2026-06-14
### Changed (Query / Request tabs: inline rename)
- Renaming a query tab (Data Explorer) or request tab (API Tester) is now **inline** — double-click the tab title and it turns into an editable field (Enter to save, Esc to cancel, click away to commit), instead of the old browser prompt dialog. Discoverable and clean.

## [1.11.26] — 2026-06-14
### Added (Data Explorer: query tabs)
- **The Data Explorer now has browser-style query tabs.** Open several queries at once (+ New), switch between them, double-click to rename, ✕ to close. Each tab keeps its own full state — entity, mode (Builder/OData/FetchXML/SQL), fields, filters, and **its results** — so you run them one at a time and flip between tabs to compare. Same proven pattern as the API Tester's request tabs: each tab is an independent Explorer instance kept mounted, and only the visible tab reacts to the Ctrl+Enter run shortcut. (Note: each open tab holds its result set in memory, so with the new "All" default, very large result sets across many tabs use more memory.)

## [1.11.25] — 2026-06-14
### Changed (Data Explorer: builder defaults to All, not 50)
- The visual query **builder now defaults its LIMIT to "All"** instead of 50 — an export tool should return everything by default (auto-paginated), and you can still drop the limit for a quick preview. Also fixed a restore bug where a saved query whose limit was "All" (0) snapped back to 50 on reload (`?? 0` instead of `|| 50`). Other result views were already cap-free: Recycle Bin and System Ops paginate ("Load more"), Users & Licenses and Metadata load everything; Login History keeps its "Last N" timeline depths (50–500) since it's a per-user audit timeline, not a bulk export.

## [1.11.24] — 2026-06-13
### Fixed (Security Audit: role members missing across business units)
- **Roles that clearly had users showed none (and the user count was wrong).** A security role exists as one copy per business unit, and a user is assigned the copy in *their* BU — but Colvio was only reading the root-BU copy, so every member sitting in a child business unit was invisible. The user count and the Users list now gather **every copy of the role** (matched via `parentrootroleid`) and union the members, deduplicated by user. The Business Unit column shows where each member sits. Degrades to the previous single-copy behaviour if the copies can't be enumerated.

## [1.11.23] — 2026-06-13
### Added (Security Audit: list users assigned to a role)
- A role's detail panel now has two sub-tabs — **Privileges** and **Users** — so you can see *who* actually has the role, not just the count. The Users list shows name, email, business unit, access mode (a badge flags app / non-interactive accounts), and enabled/disabled status, with a filter box and its own CSV export. It's loaded lazily (only when the Users tab is opened) so clicking through roles stays instant. A note clarifies the list is for this role instance / business unit — the same-named role in another BU can have different members.

## [1.11.22] — 2026-06-13
### Added (System Ops: date & search filters — server-side)
- **Plugin Traces**: date range (From/To), a duration filter (min ms), and the text search (plug-in / message / entity) now all run **server-side** — they query the whole table, not just the loaded pages. The trace table is auto-purged after ~24h so `contains()` stays cheap.
- **System Jobs**: a **name search** (using `startswith` — index-friendly, deliberately not `contains()` which would force a full `LIKE '%…%'` scan on a potentially huge asyncoperation table) plus a date range. Status chips still load instantly.
- **No perf/UX cost**: text inputs are **debounced (350 ms)** so typing never fires a request per keystroke; date ranges only narrow the result set; status chips stay immediate; a ✕ resets all filters. Native date pickers follow the light/dark theme.

## [1.11.21] — 2026-06-13
### Changed (System Ops: pagination — no more hard cap)
- **Plugin Traces and System Jobs now paginate** instead of being capped (Traces maxed at Top 200, Jobs were hard-wired to 100). Both use Dataverse server-driven paging (`Prefer: odata.maxpagesize` + `@odata.nextLink`): pick a page size (100/250/500/1000) and a **"Load more"** button appends the next page until the list is exhausted. A footer shows how many are loaded and whether more remain. Everything stays loaded so the search box spans all fetched rows, and CSV export covers them all.
### Internal
- `dvRequest` now appends `odata.include-annotations` to a caller-supplied `Prefer` instead of overwriting it (so maxpagesize and formatted values travel together); the `query` bridge call accepts a `maxpagesize` option.

## [1.11.20] — 2026-06-13
### Fixed (Translations: language names · Solutions: component types & names)
- **Translation Manager — language columns showed raw codes** ("LCID 2070", "LCID 3082") for any language outside a short hard-coded list. The map now covers the full set of Dataverse-provisionable languages, so 2070 → Portuguese (Portugal), 3082 → Spanish, plus ~40 others (with the easy-to-confuse pairs labelled: Portuguese Brazil 1046 vs Portugal 2070, Spanish 3082 vs legacy 1034, Chinese Simplified 2052 vs Traditional 1028). Unknown codes still fall back to "LCID n".
- **Solution Explorer — component type labels were wrong, and names showed as GUIDs.** The internal `componenttype` codes were shifted by a few against Microsoft's enumeration, so groups were mislabelled (type 60 "Web Resource" was actually System Form; real Web Resources 61 were labelled "Sitemap"; 63 "Security Role" was actually Connection Role; etc.) and the name-resolvers queried the wrong tables — which is why Web Resources, Roles, Apps and others fell back to raw GUIDs. All codes are corrected to the official list, the type map is expanded (Security Role 20, Email Template 36, Field Security Profile 70, Model-driven App 80, Routing Rule 150, Convert Rule 154, Environment Variable 380, SLA 152…), and name resolution now hits the correct table per type (best-effort; still shows the GUID if a record can't be read).

## [1.11.19] — 2026-06-13
### Changed (Responsive layout — use the full screen, less scrolling)
- **Show All Data** now renders fields in a **responsive grid** instead of one long single-column list: 1 column on narrow panels, 2 on a normal window, 3+ on wide screens (each column ≥440 px). A 400-field record that used to be a tall scroll now fits in roughly a third of the height. The view also uses the full width (cap raised 900 → 1600 px).
- **Wider content on every data-heavy tab** so big screens aren't half-empty and tables/lists scroll less: width caps raised — Metadata Browser & Login History 900–1000 → 1500, System Jobs/Traces 1100 → 1500, API Tester 1200 → 1500, Loader 1100 → 1400 (Recycle Bin was already 1500 in 1.11.17). All collapse to full width on mobile. The Help tab stays narrow on purpose (prose reads better in a column).

## [1.11.18] — 2026-06-13
### Fixed (SQL Explorer: TOP semantics + paging-cookie 400)
- **`TOP n` now actually limits the result.** Two bugs compounded: (1) the parser only recognized `TOP` right after `SELECT`, so the suffix form Colvio's own templates use (`… ORDER BY name ASC TOP 100`) was silently dropped; (2) when `TOP` *was* read it mapped to FetchXML `count` (a page size), so the query paginated through the entire table n-at-a-time instead of stopping. `TOP` is now parsed in either position and emitted as FetchXML `top` (a hard cap that disables paging), capped at the platform max of 5000.
- **No more "Paging Cookie And Query Do Not Match. The counts are not equal." (HTTP 400) on page 2.** The pagination loop used to re-encode the Web API paging cookie back into the fetchXml, which is brittle and triggered that error. It now pages by page **number** only and uses the cookie's *presence* purely as the "more pages remain" signal — the documented, reliable approach. Queries with no `TOP` still fetch every page; queries with `TOP n` return exactly n and never paginate.

## [1.11.17] — 2026-06-13
### Changed (Recycle Bin: pagination + full-screen layout)
- **True pagination** replaces the old "Top N" cap (max was 2000). The bin is now read one page at a time via FetchXML `count`+`page`, with **← Prev / Page N / Next →** controls and a page-size selector (100/250/500/1000 per page). Only the current page lives in the DOM, so a mass ETL delete of **hundreds of thousands** of records is browsable without ever loading everything — "Next" is enabled only when the server returns a paging cookie (more pages exist). The deleted-by audit lookup follows the page (best-effort; deep/old pages may show "—").
- **Layout now fills the screen**: the table grows to the viewport height (`calc(100vh - 300px)`) instead of a fixed 460 px, and the container widened from 1000 → 1500 px so all eight columns fit without horizontal scrolling on a normal window (narrow side-panel still scrolls as a fallback). The footer shows page / count / "more pages available".

## [1.11.16] — 2026-06-12
### Added (Recycle Bin: ownership & deletion columns)
- The deleted-records list now shows **Created by**, **Modified by** (standard ownership lookups on the retained record, resolved to user names) and **Deleted by / Deleted on**. "Deleted by/on" isn't stored on the bin record — Colvio pulls it from the **audit log** (the delete event) with a single best-effort query per load: it fills in when auditing is enabled for the table, and shows "—" otherwise (never blocks the list). The table scrolls horizontally and the Id is truncated (full value on hover).

## [1.11.15] — 2026-06-12
### Added
- **Recycle Bin: find a deleted record by name, beyond the page cap.** A name search box runs a **server-side** `like` filter on the bin query, so you can locate a specific deleted record even when there are more than the displayed page — it doesn't just filter the loaded rows. The page size now also offers Top 2000 (the list shows the most recently deleted first; the Dataverse FetchXML single-page hard cap is 5000). Changing the page size or table reloads automatically.

## [1.11.14] — 2026-06-12
### Added
- **Recycle Bin: the table picker now lists only tables that actually support restore.** Using Microsoft's documented detection (`recyclebinconfig` rows where `statecode=0` and `isreadyforrecyclebin=1`, joined to the `entity` table for the logical name), the picker hides tables that can't be restored on this environment (virtual/elastic/solution-component tables, tables with >600 columns, anything not yet enabled) — so you can't pick a table that would error. A small note shows the count. Fail-open: if the support list can't be read (e.g. no privilege, older org), all tables are shown as before. Cached 10 min, fetched lazily when the tab opens.

## [1.11.13] — 2026-06-12
### Fixed
- **Recycle Bin: selecting a table failed with "Could not find a property named 'CanBeDeleted'".** The shared entity-metadata query `$select`ed `CanBeDeleted`, a managed property that isn't selectable on every org/API version. The core query now requests only universally-selectable properties (display name, primary name/id, entity set); `CanBeDeleted` is fetched separately, best-effort and opt-in (only the Explorer bulk-delete pre-check asks for it), so a non-selectable property can never break the metadata call. Recycle Bin (and any other metadata consumer) works regardless. The org-level "recycle bin enabled" detection was already correct (the green banner) — this was a per-table metadata issue, not the activation check.

## [1.11.12] — 2026-06-12
### Fixed
- **Recycle Bin: the table picker was empty/unusable.** `getEntities()` returns `{logical, display, entitySet}`, but the Recycle Bin used the list without mapping it to the `{l, d}` shape every other module applies — so every entry rendered as "()" and selecting one sent `undefined` as the table name ("Invalid logicalName: undefined"). Now mapped (and sorted) like the Metadata Browser. The table list and restore flow work again.

## [1.11.11] — 2026-06-12
### Fixed
- **Change History: the "User" column is now populated.** The audit query didn't `$select` `_userid_value`, so the timeline showed who-did-it as blank. Added it (formatted user name resolved via the annotations Colvio already requests on reads). Found during the post-1.11 Microsoft-compliance + regression verification (10/11 PASS; this was the one data-completeness gap — 0 API-correctness or security regressions).

## [1.11.10] — 2026-06-12
### Fixed (rollback transparency)
- **The Rollback panel now reports records it cannot reach.** A created record whose GUID wasn't returned (rare `OData-EntityId` miss, or the serial-fallback path that creates via single PATCH) was silently absent from the rollback list. The panel now counts those rows and shows a clear warning ("N created record(s) had no GUID returned and cannot be rolled back here — delete them manually if needed"), and the panel appears even when *every* created GUID was un-captured, so the user is never told rollback succeeded when it didn't.
### Note
- The delta-mode behavior of always re-sending lookup `@odata.bind` values is **intended and correctly documented** ("lookup bindings are always sent — no cheap server-side compare"): skipping them would risk dropping a binding that actually changed. No change — it is not a bug, and the help does not overstate the savings.

## [1.11.9] — 2026-06-12
### Fixed (full-project code review)
- **Rollback now covers UPSERT-created records.** UPSERT rows that *create* a record return HTTP 201 (tagged CREATED) but their GUID was never captured from the `OData-EntityId` header — only `batchCreate` did. So "Rollback created records" after an upsert silently skipped exactly those records. The upsert batch parser now captures the created GUID too.
- **Owner lookups no longer mis-bind on throttling.** The user-vs-team probe treated a transient 429/5xx exactly like a clean 404, so a throttled *team* GUID could be bound to `/systemusers` and fail per row. It now distinguishes "not found" from "couldn't check": unresolved-by-throttling rows are reported as a clear per-row error ("re-run to retry") instead of being silently mis-owned.
- **Defense-in-depth: same-org host check in `dvRequest`.** Any absolute URL (e.g. an `@odata.nextLink`) is now verified to target the user's own org host at the single request chokepoint. Panel messages already can't be forged (`background.js` checks `sender.id`, no `externally_connectable`), so this isn't an exploitable path — it just guarantees no current or future caller can make the privileged content script fetch an off-org host.
- **Show All Data** validates the record id from a pasted D365 URL as a real GUID (like the other input forms) — a garbled URL now fails fast instead of building a malformed OData path.
- **System Ops**: the "select all" jobs checkbox no longer renders checked on an empty table.
- **Data Explorer**: lookup links are only rendered for genuine GUID values (and the entity name is URL-encoded), avoiding broken `main.aspx` links for alias/virtual-entity projections.
- **Change History**: a missing audit timestamp renders "—" instead of "Invalid Date".

The review confirmed the security posture is sound: no XSS / `innerHTML` / `eval` anywhere, CSV exports all carry the formula-injection guard, the message trust boundary is enforced, and the OData "query builder" surface is the user querying their own data with their own session — by design, not an injection vuln.

## [1.11.8] — 2026-06-12
### Changed (org-feature detection + performance pass)
- **Org-feature gates, everywhere.** One consolidated probe per session (`organization.isauditenabled`, `plugintracelogsetting`, recycle-bin config — 2 GETs, cached 10 min) now feeds the whole UI: when a Dataverse feature is disabled on the environment, its tab is **dimmed with a ● badge** ("Feature not enabled on this org") and the module shows a clear banner explaining the feature is not usable via Colvio **and the exact admin-center path to enable it**. Gated: Recycle Bin (bin setting), Login History + record Change History (auditing), Plugin Traces (trace logging Off). Unknown status (no read rights) never dims — fail-open, the module's own errors guide instead.
- **Performance pass over the 1.10.27→1.11.7 additions:**
  - **Startup un-blocked**: the publish-privilege probe (3 chained requests, added in 1.10.27) no longer gates the first paint of the tab bar — it resolves in the background and is **cached 6 h**. Startup is back to the 4 parallel one-shot probes.
  - **`entitySetFor` memoized** in the Loader: it runs per lookup per row (×400k rows in the prep loop and again in the log export) — the linear entity-list scan became O(1) per logical name, removing seconds of main-thread freeze on large loads.
  - **Owner user-vs-team probes parallelized** (5-way pool, abort-aware) instead of strictly sequential.
  - **Recycle-bin status served from the shared cached probe** — opening the tab no longer costs its own roundtrip.
  - Everything else added in 1.11 was already lazy by design: org probes after connect, module queries on tab open, audit details on expand, What's New from localStorage, palette renders nothing while closed, xlsx still a lazy chunk. Bundle: panel ~584 KB (+~92 KB for 7 new modules/features), xlsx chunk unchanged.

## [1.11.7] — 2026-06-12
### Documentation & distribution
- **EDGE_LISTING.md** — complete Microsoft Edge Add-ons submission guide: the package is Edge-ready as-is (no `update_url`, all APIs supported), free Partner Center account, permission justifications, certification notes, Edge-specific listing copy. Publishing to Edge is the biggest distribution win available (enterprise D365 users live in Edge).
- **README / Chrome Web Store listing** updated for the whole 1.11 arc (Recycle Bin, change history, System Ops, schema diff, dry run/rollback/delta, palette) and refreshed stats (~11,400 LOC, 48 API actions, 30 components, 215 tests).
- **All 6 Office documents regenerated** (training guides FR+EN with a new "Safety net & new modules" chapter, technical specs with the new module rows and stats, walkthrough deck with the 14-module map) — version-stamped v1.11.7.

## [1.11.6] — 2026-06-12
### Added (Data Loader power-ups)
- **Δ Delta mode** (UPSERT/UPDATE with a key) — Colvio fetches the current org values of the mapped columns up front and **sends only the fields that actually changed**; rows where nothing differs are skipped with status `UNCHANGED`. Tolerant comparison (number/string, boolean, datetime representations). On recurring syncs this slashes write volume and keeps `modifiedon`/audit clean for untouched records. Lookup bindings are always sent.
- **Owner lookups handle teams** — for direct-mode lookups on the polymorphic `ownerid`, each unique GUID is probed (user, then team) and bound to `/systemusers` or `/teams` accordingly. Team-owned imports no longer fail per row.
- **Fixed a 1.11.0 dry-run gap**: in dry runs the UPDATE-only existence gates no longer pre-empt classification — UPSERT dry runs now correctly report *Would create* for missing keys instead of erroring them.
### Roadmap (deliberately deferred, tracked)
- Composite (multi-attribute) alternate keys, resume-after-crash for interrupted runs, and a visual picklist label mapper are designed but not shipped in this arc — each touches the import core and deserves its own focused release with tests.

## [1.11.5] — 2026-06-12
### Added (UX layer)
- **⌘K / Ctrl+K command palette** — fuzzy-jump to any module (permission-filtered) or run quick actions (theme, language, shortcuts). Arrow keys + Enter.
- **"What's new" popup** — after an update, a one-time dialog lists the highlights of the new version (EN/FR, tracked per version, silent on first install).
- **Saved-query sharing** — the Explorer's 📂 saved-queries menu gains Export / Import (JSON): share query packs with colleagues, merged by name on import.

## [1.11.4] — 2026-06-12
### Added (Metadata Browser: schema snapshot & diff ⇄)
- **Export a JSON snapshot of the org's schema** (custom tables by default, or everything) — table by table: column types, requirement levels, custom flags. Progress shown, deterministic file name `schema_<org>_<YYYYMMDD>.json`.
- **Compare a snapshot against the current org**: load a snapshot taken on DEV while connected to UAT/PROD and get a ranked diff — missing tables and columns (HIGH), type mismatches (HIGH), requirement-level differences (MED), elements present only in the target (LOW) — with CSV export for the deployment checklist.
- Help section EN+FR.

## [1.11.3] — 2026-06-12
### Added (new module: System Ops ⚡ — jobs & plugin traces)
- **System Jobs**: the `asyncoperation` monitor with quick filters (Failed / Waiting-Suspended / In progress / Canceled / All recent), expandable details (started/completed, friendly message), and — for System Administrators — **bulk Cancel** (the documented `statecode 3` / `statuscode 32` transition) and **Resume** (from Suspended). Platform-maintenance jobs can't be cancelled (Microsoft restriction) — the error is translated when it happens.
- **Plugin Traces**: the `plugintracelog` viewer — exceptions highlighted, full trace text per entry (the platform caps `messageblock` at 10 KB and trims oldest lines), >2s duration warnings, filter by plug-in/message/entity, exceptions-only toggle, CSV export. The UI documents how to enable logging (System Settings → Customization → Off/Exception/All) and the ~24h auto-purge.
- Tab gated on user-read rights like the other admin modules; Help section EN+FR.

## [1.11.2] — 2026-06-12
### Added (Show All Data: record change history 📜)
- Every inspected record now has a collapsible **"Change history"** panel: the audit timeline (when, which user, which action — formatted labels) with a click-to-expand **field-level diff** (old value → new value, formatted values for lookups/option sets, additions in green, removals in red).
- Implementation grounded in the Microsoft docs: the Web API `RetrieveRecordChangeHistory` **omits the user/date per change** (documented limitation), so Colvio reads the `audits` table for the record and calls `RetrieveAuditDetails` per entry on expand. Requires auditing enabled (org + table) and audit-read privileges — a friendly hint explains this when the query fails or returns nothing.

## [1.11.1] — 2026-06-12
### Added (new module: Recycle Bin ♻)
- **View and restore deleted Dataverse records** — a true server-side restore via the platform's "Keep deleted Dataverse records" feature. Pick a table, see what's in the bin (name, created/modified, id), select and **Restore**; restored records come back with their original values.
- Grounded in the Microsoft docs: the bin is queried through FetchXML with `datasource='bin'` (the only Web API path), restore uses the unbound `Restore` action **by primary key** (platform limitation), and the module detects whether the org has the feature enabled (`recyclebinconfig` row, retention days shown). When disabled, it shows the exact admin-center path to enable it.
- **Documented limitations surfaced in the UI**: records deleted before enablement aren't restorable; retention 1-30 days; **virtual tables, elastic tables, solution-component tables and tables with more than 600 columns are excluded**; cascade-deleted records don't appear — restore the original parent first; conflicts (reused primary key, duplicate alternate-key values, removed choice options) block a restore. Restore failures are translated to actionable messages (e.g. "restore the parent record first").
- Help section EN+FR.

## [1.11.0] — 2026-06-12
### Added (Data Loader: Dry run & Rollback)
- **🔍 Dry run** — a new button next to Load simulates the **entire** import with zero writes: parsing, transforms, lookup resolution and existence classification all run for real, then the report shows row by row what would happen — *Would create / Would update / Would fail (UPDATE 404) / Would delete / Not found* — plus unmatched option-set labels. Works in all 4 modes (DELETE included, without the typed confirmation since nothing is deleted). In UPSERT mode the dry run always resolves key existence, so you see the exact create-vs-update split before committing.
- **↩ Rollback** — Colvio now captures the GUID of every record a run creates (from the `OData-EntityId` batch response headers). After a run that created records, the result panel offers *Rollback created records*: type `ROLLBACK` to confirm, and exactly those records are deleted through the same parallel batch engine (progress shown, per-record errors reported). Creations only — updates keep their new values.
- Help (EN+FR): new "Loader — Dry run & Rollback" section.

## [1.10.28] — 2026-06-12
### Changed
- **API Tester: two-step confirmation on DELETE.** The first Send (button or Ctrl+Enter) arms the button — it turns red and reads "⚠ Confirm DELETE" — and only a second activation within 3 seconds actually sends. It re-arms automatically when the method or path changes. DELETE is the one irreversible method (Dataverse has no recycle bin), and recalling an old DELETE from history + Ctrl+Enter muscle memory made an accidental send realistic. Other methods are untouched — no extra friction on GET/POST/PATCH/PUT. This closes the last destructive surface in Colvio without a UI safeguard (Explorer bulk delete and Loader DELETE mode already require typed confirmations).

## [1.10.27] — 2026-06-12
### Changed (finer permission-aware UI)
- **Translations opens read-only without the publish privilege.** On top of the existing tab gating (solutions read), Colvio now probes `prvPublishCustomization` at startup (new generic `hasPrivilege` action: WhoAmI → privilege id → `RetrieveUserPrivileges`). Without it, the Translations tab stays accessible for **browsing and CSV export**, but label inputs are locked and Save / Import are hidden, with a banner explaining which privilege is missing — no more failed saves discovered at the end of an editing session.
- **Explorer inline edit pre-checks write access.** Double-clicking a cell now verifies your rights via `RetrievePrincipalAccess` (one call per table, cached for the session) — if your roles don't grant write on that table, you're told immediately instead of typing a value and hitting a 403 on Enter. Fail-open on probe errors: Dataverse still enforces server-side.
- Help → Tab Visibility section rewritten (EN+FR) to document exactly which permission unlocks which module.

## [1.10.26] — 2026-06-10
### Changed
- **In-app Help fully rebuilt** (EN + FR): a search bar filters topics; 6 new sections — **API Tester**, **the 4 import modes** (CREATE / UPSERT / UPDATE-only with If-Match / DELETE), **column transforms** (label→value picklists, EU/US dates with time, locale numbers), **performance & speed boosters** (batching, 429 retry, cancel semantics, admin-gated MSCRM headers), **exports & file naming** (incl. why Excel shows the Protected View banner), and a **Troubleshooting / FAQ** (session expired, 404s in UPDATE, unmatched labels, 429, PROD badge, slow imports).
- **Docs refreshed across the board**: README (API Tester section added, Data Loader rewritten around the 4 modes/transforms/boosters, stats and security sections updated to v1.10.25 reality), Chrome Web Store listing (loader + API Tester paragraphs), privacy policy (API Tester history redaction, loader templates, org-scoped cache — and the guarantee that imported file contents are never persisted).

## [1.10.25] — 2026-06-10
### Fixed (full code-review pass — 10 findings)
- **XLSX export: numbers are numbers again.** The 1.10.17 formula-injection guard wrapped every cell in a string, turning numeric columns into text (SUM() = 0) and prefixing a visible apostrophe to negatives. `.xlsx` cells carry explicit types — a string cell holding `=…` is inert — so the guard belongs to CSV only; the XLSX export now writes raw typed values.
- **CSV values are trimmed again.** The RFC-4180 rewrite stopped trimming, so `"a, b"`-style files leaked leading spaces into upsert keys (`' A001'` → no match → duplicate created), lookup GUIDs and field values, and a whitespace-only cell could blank a field on UPDATE.
- **Picklist labels that start with a digit convert correctly.** `"3 - Hot"` was truncated by `parseInt` to option 3 before the label lookup ran; labels are now matched first and numeric passthrough only applies to strictly-numeric values.
- **`date ISO` handles times and US dates.** `13/06/2026 14:30` and `1/2/2026 3:45 PM` now produce valid ISO timestamps (they previously produced malformed strings that 400'd every row); `12/31/2026` auto-detects US month-day order. Unparseable time parts yield an explicit empty value instead of an invalid request.
- **Lookup resolution works for activities & co.** The resolve query `$select`ed `<entity>id`, a permanent 400 for entities whose primary key differs (task/email → `activityid`); combined with 1.10.17's stricter errors this could fail every row. It now selects the match field (Dataverse always returns the PK) — and resolve failures honor the chosen fallback (Skip/Null/Error) instead of always erroring.
- **UPDATE existence-check matches keys reliably.** GUIDs with braces/uppercase from exports are normalized on both sides (previously 100% of rows could be wrongly reported "No existing record"); integer alternate keys are no longer quoted in the filter; one malformed value now degrades to per-value checks and a per-row error instead of aborting the whole import; Cancel works during the check phase.
- **Cancel now reaches the content script.** Cancelling mid-throttle previously let in-flight batches sleep through `Retry-After` waits and re-send their writes (up to ~2 min of unwanted server writes). A run-scoped abort flag stops back-off retries and remaining chunks immediately.
- **429 retry at the right layer.** `dvRequest` (the funnel for lookups, existence checks, single-record ops) now honors `Retry-After` like the `$batch` path — a throttle during the pre-check no longer kills the run.
- **Pasted Excel data parses correctly again.** Delimiter detection treats an unquoted tab as decisive (cells containing commas out-counted the tab and mis-split columns).
- **Per-row request details match what was sent.** The request-log reconstruction now uses the same option-set label→value maps as the actual send (picklist fields no longer show as missing in the log); the option-set preload also runs in parallel.

## [1.10.24] — 2026-06-10
### Changed
- **All export filenames now follow `<object>_<YYYYMMDD>.<ext>`** — e.g. `account_20260610.csv`, `contact_fields_20260610.csv`, `security_role_Sales_Manager_20260610.csv`. Run logs (live log, load log, errors) also append `_HHMMSS` so several runs the same day don't collide. One shared `expName()` helper in shared.jsx replaces the ad-hoc names (`*_export.csv`, `load_errors.csv`, ISO timestamps).

## [1.10.23] — 2026-06-10
### Changed
- **UPDATE relies on `If-Match: *` by default — the existence pre-check is now opt-in (off).** Alternate-key UPDATE is fully supported by Dataverse, and `If-Match: *` (sent on every PATCH) is the documented native mechanism that makes Dataverse return 404 instead of creating when a record is missing — for both GUIDs and alternate keys. So the default UPDATE path adds no extra queries and is fast even on very large updates. The "pre-verify existence" pass remains available as an opt-in safety net for the rare org that doesn't honor `If-Match`. (The creates seen earlier came from pre-1.10.19 bugs — the serial-fallback PATCH missing `If-Match` and empty-key rows routed to create — both fixed.)

## [1.10.22] — 2026-06-10
### Changed
- **UPDATE existence-check is now optional and parallelized.** The "verify which records exist before writing" pass (added in 1.10.20 to guarantee no creates) was sequential — costly on very large updates (~5,000 queries for 400k rows). It now runs ~6 queries in parallel, and there's a checkbox **"Verify each record exists first"** in the UPDATE config:
  - **On (default):** bulletproof — zero creates even if the org ignores `If-Match` on alternate keys.
  - **Off:** relies on `If-Match: *` only (always sent) — no extra queries, fastest. Use once you've confirmed your org honors `If-Match` (test with one non-existent key).

## [1.10.21] — 2026-06-10
### Fixed
- **The upsert/update key is no longer duplicated in the request body.** The alternate key (or GUID) addresses the record in the URL — `entityset(field='value')` — and Dataverse applies that value to the record from the URL, so repeating it in the JSON body was redundant and could 400 if the key field isn't writable. The key is now sent in the URL only; the Preview "D365 record example" and the per-row request details reflect this. (Defense-in-depth: the content script also strips the key field from any body.)

## [1.10.20] — 2026-06-10
### Fixed (UPDATE mode now never creates — guaranteed)
- **UPDATE mode pre-checks which keys exist and skips the rest.** Relying on `If-Match: *` alone was not enough: some orgs don't honor the precondition when the record is addressed by an **alternate key**, so an UPDATE could still upsert (create) missing records. Colvio now queries which key values actually exist before writing, PATCHes only those, and reports every missing key as a per-row ERROR — so no create can happen regardless of how the org handles `If-Match`. `If-Match: *` is still sent as a second layer. (Adds an existence-check pass at the start of an UPDATE; the import aborts safely if that check itself fails, rather than risking accidental creates.)

## [1.10.19] — 2026-06-10
### Fixed (UPDATE mode is now strictly update-only)
- **Serial-fallback path didn't carry `If-Match: *`.** If the `$batch` endpoint failed and Colvio fell back to per-record PATCH, an UPDATE-mode import would silently upsert — creating records that don't exist. The fallback now passes `If-Match: *` (and `dvRequest` accepts extra headers), so it still 404s instead of creating.
- **Rows with an empty key value were routed to CREATE even in UPDATE mode.** Such a row can't target a record, so it's now reported as a per-row ERROR instead of being inserted. Result: UPDATE mode only ever updates existing records — a missing id/alt-key (or empty key) always yields an error, never a create.

## [1.10.18] — 2026-06-10
### Changed
- **Smaller initial bundle: the xlsx library is now lazy-loaded.** It's only fetched when an Excel file is actually dropped (Data Loader) or an XLSX export is run (Data Explorer). The panel bundle drops from ~890 KB to ~492 KB; the ~430 KB xlsx chunk loads on demand. Faster panel open for the common (no-Excel) case.
- **Data Loader: unmatched option-set labels are now reported.** When a `picklist`/`statecode` column uses a label that matches no option value, the result panel lists exactly which labels in which fields didn't convert (instead of those cells being silently left empty).

## [1.10.17] — 2026-06-10
### Fixed (data-integrity audit)
- **Data Loader: robust RFC-4180 CSV parser.** The previous parser did `split("\n")` then `split(delimiter)` and stripped all quotes — so a cell like `"Acme, Inc."`, an embedded newline, or escaped quotes silently mis-split into the wrong columns, corrupting every column after it. Replaced with a proper quoted-field parser that preserves each value as its exact string (leading zeros and SAP-style codes survive). Excel files now read straight to rows (no CSV round-trip that re-introduced the bug). Auto-detects `,` / `tab` / `;`.
- **Decimal locale.** The `float` transform now handles EU formats (`1,5` → 1.5, `1.234,56` → 1234.56) and strips thousands spaces, instead of `parseFloat` silently truncating at the first comma.
- **Lookup resolution no longer hides transient errors.** A 403/timeout/500 during resolve-mode lookup is now reported as an explicit per-row ERROR instead of being treated as "record not found" and silently skipped.
- **Formula-injection guard** added to the Explorer XLSX export and the Login History CSV export (the CSV exports already had it); also applied to the Loader log exports.
### Security / privacy
- API Tester history redacts secret-bearing headers (`Authorization`, `Cookie`, `x-api-key`, …) before writing to local storage.
### Internal
- Extracted the pure loader logic (CSV parsing, value transforms, EntitySetName resolution) into `src/loaderUtils.js` and added **31 unit tests** (169 total). De-duplicated the live-log writer across the 4 import modes; standardized EntitySetName resolution on one helper.

## [1.10.16] — 2026-06-10
### Fixed (audit hardening — D365 correctness + security)
- **Lookup binding now uses the real EntitySetName** instead of naive `logical + "s"`. This fixes `@odata.bind` (and the resolve-mode GET) for irregular plurals (`opportunity` → `opportunities`, not `opportunitys`) and abstract polymorphic targets (`owner` now binds to `/systemusers`, not the invalid `/owners`). Resolved via the already-loaded entity metadata.
- **Loader now knows which fields are writable.** `getFields` returns `IsValidForCreate` / `IsValidForUpdate`; a new pre-flight check warns when a read-only / calculated / rollup field is mapped for the current mode (CREATE/UPSERT vs UPDATE) — these would otherwise fail with a 400 on every row.
- **Picklist / State columns can convert option *labels* → values.** When the `picklist` or `statecode` transform is chosen, Colvio pre-loads the field's OptionSet and maps CSV labels (e.g. "Chaud") to the option value, instead of silently dropping non-numeric values.
- **`date ISO` transform is timezone- and format-safe.** Date-only `yyyy-mm-dd` is kept verbatim (no more UTC-midnight day shift), and `dd/mm/yyyy` / `dd-mm-yyyy` (FR/EU) are parsed explicitly instead of being misread or dropped.
- **429 (Service Protection) backoff on bulk loads.** `$batch` requests now honor `Retry-After` and retry instead of surfacing a throttle as a per-row error.
### Security (defense-in-depth)
- API Tester: the final request URL is re-validated against the org host after path assembly (blocks protocol-relative / backslash drift, on top of the existing same-origin guard).
- `upsert` single-record path strips control chars from the key value (parity with the batch builders).
- `background.js` only accepts runtime messages from the extension's own pages (`sender.id` check).

## [1.10.15] — 2026-06-09
### Added
- **Data Loader: DELETE mode** (fourth import mode). Bulk-delete records identified by primary key (GUID) or alternate key from a CSV — same parallel `$batch` engine, per-row log, request details, and cancel as the other modes.
  - **Safety rails (destructive, irreversible):** red warning banners; a **typed confirmation** on the Preview step (you must type the target entity's logical name) before the Delete button is enabled; Speed boosters are not applied (server-side logic stays active by default); the red "🗑 Delete records" button replaces "Load".
  - Rows whose key matches no record fail with a 404 (visible per row). Empty key values are skipped.
  - The result panel shows a "Deleted" count; the live log counts "deleted"; per-row request details show the `DELETE /entityset(key)` URL.
  - New `batchDeleteKeyed` action (content.js) + bridge wrapper with the same worker pool as `batchUpsert`.

## [1.10.14] — 2026-06-09
### Added
- **Data Loader: per-row request details in the import log.** Click any row in the live log or the result Import Log to expand the exact Dataverse request that was sent for it — HTTP method (POST/PATCH), the request URL (incl. the alt-key/GUID and `If-Match: *` for UPDATE), and the JSON payload (the mapped D365 attributes with their transformed values and `@odata.bind` lookups).
- **Exported logs now include Method, Request URL, and Payload columns** (both "Export current log" and "Download Log"), so the saved CSV is a full audit of what was sent per row — ideal for diagnosing failures offline.
- Request details are reconstructed on demand from the original CSV row + mapping config (nothing extra stored per row → no memory impact on large imports). Resolve-mode lookup GUIDs aren't retained after the run, so those bind values show `<resolved at runtime>`.

## [1.10.13] — 2026-06-09
### Added
- **Data Loader: UPDATE mode** (third import mode alongside CREATE and UPSERT). UPDATE only modifies records that already exist — rows whose key matches no record **fail instead of being created** (uses the `If-Match: *` header on each PATCH). Useful when you want to enrich/correct existing data without accidentally inserting new rows. The key configuration is shared with UPSERT; the Preview reassurance sentence, mode tile, and live counters reflect the chosen mode. UPDATE is also saved/restored in mapping templates.

## [1.10.12] — 2026-06-09
### Added
- **API Tester: multiple request tabs** (like Salesforce Inspector's multiple query tabs). Open several requests side by side — each tab keeps its own method, URL, headers, body, and response. "+ New" to add a tab, ✕ to close, double-click a tab to rename. Switching tabs preserves every tab's state.
### Changed
- **Data Loader: faster import + snappier cancel.** Each batch chunk is now sent as a single HTTP `$batch` roundtrip instead of being re-split into sequential 100-record sub-batches inside the content script. This means fewer Dataverse roundtrips (faster import) and a much quicker cancel — a worker drains in one roundtrip rather than several before it sees the abort. Batch size now reflects the real `$batch` size (1–500; the previous 1000 max gave no throughput benefit because the content script capped HTTP batches at 100). The default 200 is unchanged but now genuinely sends 200 records per roundtrip.

## [1.10.11] — 2026-06-09
### Added (Data Loader UX — less tedious to fill in, batch 2)
- **Saved mapping templates.** Configure a mapping once, save it as a named template, and reload it next time in one click — column mapping + transforms + parent lookups + upsert key + performance settings are all restored. Stored locally per entity (`chrome.storage.local`), up to 50 templates.
  - "💾 Save this mapping as a template" on the Preview step.
  - "📋 Templates" dropdown on the Mapping step lists templates for the current entity (with column/lookup/mode/date summary and a delete button).
  - Templates apply **only within the same entity** (no metadata reload, no risk to the in-progress config). Mapping is matched by CSV column name; if the file or the entity changed since the template was saved, columns/fields that no longer exist are reported (not silently mis-applied) instead of failing.
  - This goes beyond Salesforce Inspector, which re-derives mapping from headers every time and has no saved templates.

## [1.10.10] — 2026-06-09
### Changed (Data Loader UX — less tedious to fill in, batch 1)
- **Empty Lookups step is now skipped.** When no parent lookups are detected, the Mapping "→" button goes straight to Preview, and the Lookups stepper node is dimmed/labelled "(none)" and not clickable. No more clicking through an empty step.
- **Pre-flight checks on Preview.** A non-blocking warning panel surfaces misconfigurations *before* Run instead of as mass errors at the end: required D365 fields not mapped, lookups with no key field (would silently skip), option-set columns with no transform chosen, UPSERT with no CSV key column. Warnings only — you can still load if it's intentional.
- **Plain-language reassurance sentence on Preview.** Above the technical JSON example, a clear statement of exactly what Load will do: e.g. "Will UPSERT 12,400 records into Account — existing records matched on `fou_sapcustomernumber` are updated, the rest are created." Echoes a booster warning when Speed boosters are active.

## [1.10.9] — 2026-06-09
### Added
- **Data Loader: import start/finish timestamps** — the launch date & time is shown live during the run ("🕐 Started …") and on the result panel ("🕐 Started … 🏁 Finished …"). Both are also written into the exported log CSV summary header.
### Fixed
- **Data Loader: cancel message no longer hardcodes "100 records"** — now reflects the actual in-flight ceiling (batch size × threads).

## [1.10.8] — 2026-06-09
### Fixed (audit pass — security + correctness)
- **CRITICAL (regression in 1.10.7): unbounded live-log memory → tab crash on large imports.** The live import log kept every processed row (with its full CSV row object) in React state and spread-copied the whole growing array on every progress callback — O(n²) churn and ~1GB+ retained on a 600k-record import. Now a lightweight `fullLog` ref records every row (`{csvRowNumber, status, msg}` only, ~a few MB for 600k), while React state holds a bounded 2000-row buffer for the live table. The full log powers "Export current log" and the final "Download Log" (columns reconstructed from the parsed CSV at export time).
- **HIGH (security): HTTP-request/changeset injection via the upsert key value.** In `batchUpsert`, the alt-key / primary-key value flowed into the multipart `$batch` request line with only single-quote escaping. A key column containing `\r\n` (malformed or hostile CSV) could break out of its changeset and inject arbitrary operations. Now control characters are stripped from the key value, and primary-key (GUID) values are reduced to GUID characters only — neutralizing path/CRLF injection without aborting the batch (a bad value yields a clean per-record error instead).
- **HIGH (correctness): final Import Log fabricated row numbers.** The result log was rebuilt from success *counts* (`1..N` synthetic rows) instead of the real per-row results, so "OK" rows didn't map to actual CSV lines. It's now built from the real per-row `fullLog`, with accurate CSV line numbers, capped at 5000 in the table (note shown) — the full set is always available via Download Log.
- **MED (API Tester): URL preview and "Copy as cURL" showed no origin.** `fullUrl` read `orgInfo.clientUrl`, which only exists on the standalone mock; the extension exposes `orgUrl`. Now falls back through both, so the displayed URL and cURL command include the real org host.
- **MED (API Tester): history robustness.** Loading history now validates it's an array (a corrupted/older shape previously crashed the whole tab on render). Saving uses a functional state updater so two quick sends can't drop an entry.
- **LOW (theme): `localStorage` access in the OS-theme listener is now wrapped in try/catch** — no longer throws on every OS theme change in private/blocked-storage contexts.

### Known / accepted (reviewed, low risk)
- OData `$filter`/`$select` in the `query` action are interpolated without operator whitelisting — scoped to the user's own session privileges (no cross-tenant/privilege escalation), acceptable for a developer tool. The Builder mode sanitizes numeric/GUID/string values against injection.
- `$batch` response parsing splits on a `Content-Type: application/http` marker; a Dataverse error message containing that exact literal could mis-number a row in the log (cosmetic, very low probability). Padding logic bounds the impact.

## [1.10.7] — 2026-06-05
### Changed
- **Data Loader: Target entity picker is now searchable**
  - Replaced the dropdown listing all entities alphabetically with an autocomplete-style search input. Type any part of the display name or logical name to filter in real time. Much faster on orgs with 200+ entities.
  - Click outside or press Escape to dismiss without changing the selection. List capped at 200 visible matches with a hint to narrow down further.
- **Data Loader: Live import log keeps the full log in memory (no more 100-row cap)**
  - Previously, only the last 100 processed rows were kept in the live log state — older rows were lost during the import.
  - Now all rows are kept; the rendered DOM portion is capped at 2000 rows for browser perf, but the full log lives in memory.
  - New **Export current log** button in the live log header — downloads a CSV of every row processed so far, with all CSV columns + Success/Failed status + Dataverse error detail. Available mid-import or after completion.

## [1.10.6] — 2026-05-28
### Fixed
- **API Tester: History entries didn't visibly pre-fill the form**
  - Clicking a history (or template) entry now triggers a brief cyan border highlight on the request form for 700ms, so the user sees that the click took effect.
  - Defensive guards added on `loadHistory` and `loadTemplate`: missing or non-string fields in stored entries default to safe values (no more potential `undefined` reaching `setState`).
  - Headers values coerced to strings via `String(value ?? "")`.

## [1.10.5] — 2026-05-28
### Changed
- **Speed boosters: hidden for non-admin users**
  - The MSCRM bypass headers (`BypassCustomPluginExecution`, `SuppressDuplicateDetection`, `BypassSynchronousLogic`) require the `prvBypassCustomPlugins` privilege, granted by the System Administrator role.
  - Colvio now probes the current user's roles at connect time (new `isSystemAdmin` bridge action: `WhoAmI` → `systemusers(<id>)/systemuserroles_association` filtered by `name eq 'System Administrator'`) and sets `permissions.canBypassPlugins`.
  - The Speed boosters block in the Data Loader Preview step is hidden entirely for users without the role — no feature visibility they can't use, no need for Dataverse to return 403 mid-import.
  - Defense in depth: even if the toggles were somehow flipped on, the `doLoad` flow forces them to `false` for non-admin users before sending to the bridge.

## [1.10.4] — 2026-05-21
### Added
- **Data Loader: Speed boosters — server-side bypass headers**
  - New section in the Preview step with three opt-in toggles, each mapping to a Microsoft-documented `MSCRM.*` header injected on every individual request inside the multipart `$batch`:
    - **Bypass custom plugins** → `MSCRM.BypassCustomPluginExecution: true` — skips all custom plugins (sync + async). Typical gain: 100-500ms per record on orgs with active plugins.
    - **Suppress duplicate detection** → `MSCRM.SuppressDuplicateDetection: true` — skips duplicate-detection rules. Typical gain: 50-200ms per record.
    - **Bypass synchronous workflows** → `MSCRM.BypassSynchronousLogic: true` — broader scope, also covers sync workflows.
  - Warning banner appears when any booster is enabled (skipped business logic, requires `prvBypassCustomPlugins` privilege — typically System Administrator).
  - All boosters are off by default for safety.

## [1.10.3] — 2026-05-20
### Changed
- **Environment detection: now uses Microsoft's authoritative `OrganizationType`** instead of URL guessing
  - On connect, Colvio calls the `RetrieveCurrentOrganization` Web API bound function and reads `Detail.OrganizationType` (an enum returned by Dataverse itself)
  - Recognized values: `Production`, `Sandbox`, `CustomerTest` (→ UAT), `Trial`, `Preview`, `Support`, `Developer`, `Default`, `BCS`
  - Falls back to the URL heuristic only if the API call fails (older D365 versions, restricted permissions)
  - The badge tooltip now indicates the detection source: "Detected via Microsoft API (OrganizationType=CustomerTest)" or "Detected via URL pattern matching"
  - The connect call also captures `EnvironmentId`, `TenantId`, `Geo`, friendly name, and version for use across modules
- **`getContext` bridge call** now returns enriched org info — includes the Dataverse-authoritative env metadata in addition to the basic URL/orgName

## [1.10.2] — 2026-05-20
### Fixed
- **PROD/Sandbox detection: stop crying wolf on UAT, TEST, RECETTE, etc.**
  - Previously, the badge logic only checked `sandbox` and `dev` substrings in the URL — any URL like `org-uat.crm4.dynamics.com` was flagged as PROD (false positive).
  - New `detectEnv()` recognizes 14 non-prod indicators (sandbox, dev, test, uat, qa, staging, preprod, recette, demo, training, sit, trial, preview, hotfix) with word-boundary matching (surrounded by `-` or `.` so legit prod names like `interface.org.com` don't false-positive on `int`).
  - **Badge now shows the actual env type**: "UAT", "TEST", "RECETTE", "STAGING" instead of a generic "SANDBOX". Still red+⚠ for true PROD, green for everything else.

## [1.10.1] — 2026-05-20
### Added
- **API Tester: line numbers in the JSON body editor** — left gutter with synced scrolling, font-matched line-height for vertical alignment
- **API Tester: JSON error messages now include line numbers** — `"Unexpected token } at position 47"` becomes `"... (line 5)"`, so the user can jump straight to the issue using the gutter
- **API Tester: line count badge** — "✓ Valid JSON · 14 lines" when the body parses correctly

## [1.10.0] — 2026-05-20
### Added
- **New module: API Tester** — Postman-equivalent for Dataverse, built right into Colvio
  - Method picker (GET / POST / PATCH / PUT / DELETE) with color-coded indicator
  - URL field with the `/api/data/v9.2/` prefix shown as a fixed label (less typing, less typos)
  - Headers builder with autocomplete for common Dataverse headers (`Prefer`, `MSCRM.SuppressDuplicateDetection`, `MSCRM.BypassCustomPluginExecution`, `If-Match`, etc.)
  - JSON body editor with live validation + Format button (auto-indent)
  - Response panel: status code badge (colored by 2xx/3xx/4xx/5xx), elapsed time, body size, JSON-pretty-printed body, response headers table
  - **No auth setup needed** — uses your active D365 session cookies (same as the rest of Colvio); requests are scoped to your current org
  - **Templates** — 7 ready-to-go examples (WhoAmI, sample GET, CREATE, PATCH, UPSERT by alt-key, DELETE, etc.)
  - **History** — last 50 requests stored locally (chrome.storage.local), click any past request to reload it as the current draft
  - **Copy as cURL** for sharing in tickets / Slack / docs
  - Keyboard shortcut: Ctrl/Cmd+Enter in the URL field sends the request
  - **Same-origin guard** in content.js: requests are blocked if the target URL is not your active D365 host (no exfiltration risk)

## [1.9.6] — 2026-05-06
### Fixed
- **Data Explorer: stale FieldPicker state across entity changes**
  - When switching from one entity to another in Builder mode, the FieldPicker (popup that lists columns) kept its local search text, type filter, and "Custom only" toggle from the previous entity. The new entity's fields loaded correctly but appeared filtered/empty because the previous criteria still applied.
  - Fix: keyed the FieldPicker by entity logical name so React re-mounts a fresh instance with cleared filters whenever the user switches entity. Also applied the same pattern to ExpandCard's FieldPicker for safety.

## [1.9.5] — 2026-05-06
### Added
- **Metadata Browser: Export All Fields**
  - New CSV export button next to the existing OptionSets export
  - Columns: Logical Name, Display Name, OData Name (for $select), Type, Required, Custom
  - Available for any selected entity (not just those with picklists)
  - OData Name correctly reflects the `_logicalname_value` convention for Lookup/Customer types — paste directly into a `$select` clause
  - Useful for data dictionaries, documentation, custom field audits, and query-building

## [1.9.4] — 2026-05-03
### Added
- **Data Loader: massive overhaul**
  - Excel (XLSX/XLS) file support — drag-drop or paste, parsed via SheetJS to first sheet → CSV pipeline
  - Multipart `$batch` HTTP with **per-record changesets** for `batchUpsert` (was serial PATCH) and `batchCreate` — errors no longer cascade across the chunk
  - **Parallel worker pool** in bridge (CONCURRENCY=5, default) — ~5× speedup vs sequential
  - **Tunable performance** in Preview step: batch size (1-1000) × threads (1-10), defaults 200 × 6
  - **Live per-row import log** during the run: every line shown with its CSV columns + Success/Failed status + Dataverse error detail (last 100, newest first, content-driven column widths)
  - **Cancel mid-import** with graceful in-flight batch completion, partial-result preserved
  - **Alt-key direct bind** for Parent Lookups: when the lookup key is a registered alternate key on the target entity, skip the resolve query (no `?$filter=...` per unique value) and bind via `entity(field='value')` syntax — eliminates O(N unique values) extra GETs
  - **Smart upsert key dropdown**: alt-keys at top (recommended), primary key, then other fields. Default picks first alt-key over PK
  - **Smart parent lookup field dropdown**: shows all lookup fields on the load target with their target entity (`fou_accountextension → fou_accountextensionaviation`), auto-fills target entity on selection
  - **Auto-skip Lookup-type fields** in the Mapping step — prevents accidental writes to lookup `_value` columns that need `@odata.bind`
  - Auto-detect of dot-notation parent lookups now uses real D365 metadata (`bridge.getLookups`) instead of naive prefix-as-entity heuristic
  - Bridge: chunked IPC payloads (auto-splits batches > 500 records to stay under Chrome's 64 MB sendMessage cap)
  - New bridge action `getEntityKeys` (lists registered alternate keys for an entity)
- **Data Explorer: per-expand $filter**
  - Collection-typed expands (1:N) get a dedicated FILTER section in the ExpandCard with type-aware operators (string/numeric/date/lookup), AND/OR logic, identical UX to main WHERE
  - Single-valued expands (N:1) hide the filter section (Dataverse rejects $filter there)
  - Filters persisted in saved queries

### Fixed
- **Pagination silently capped at 5001 records** when filter expression contained parentheses (e.g. `(_field_value eq null)`). Root cause: `isDirectFetch` regex in `query` action used naive `path.includes("(")` which matched parens in `$filter` clause too — same bug already fixed in `queryRaw`. Tightened to `/^[^?]*\(/` (only matches paren before `?` query string)

## [1.9.1] — 2026-04-03
### Added
- Schema (ERD) tab: interactive Entity Relationship Diagram with multi-entity canvas, drag/zoom/pan, bezier relationship lines, expand/collapse cards, Tables/Fields toggle, Add Related button
- Schema export: PNG (2x retina), SVG (vector), Mermaid (.mmd) with auto-bounding box
- Translation Manager: non-renameable fields shown as read-only with lock icon (IsRenameable check)

### Fixed
- Translation Manager: fix label save — use GET+PUT pattern with typed cast and MSCRM.MergeLabels header (previous PATCH/SetLocLabels approaches returned HTTP 405/400)
- Translation Manager: lock non-renameable fields as read-only (IsRenameable check + lock icon)
- Translation Manager: show error message in UI on save failure
- Theme system: fix toggle regression — setThemeColors called before render, theme prop passed to all 11 tabs for instant re-render
- Theme system: dark mode by default on first launch (no flash)
- Theme audit: 38 findings fixed — Spin component, bt() helper, option elements, error backgrounds, type badges all use C.xxx tokens
- Custom field detection: exclude Microsoft solution prefixes (msdyn_, mspp_, msfp_, adx_, etc.) from "Custom only" filters
- Sidebar logo: use magnifying glass icon instead of lightning emoji
- Icons: all PNGs regenerated from SVG source
- content.js: include PUT in isWrite check for correct timeout handling

## [1.9.0] — 2026-03-27
### Added
- SQL query mode: 4th mode in Explorer (Builder | OData | FetchXML | SQL), recursive descent SQL parser, translates to FetchXML for reliable pagination
- Role-based tab access control: permission probes during connection phase, sensitive tabs hidden for non-admin users (zero flash)
- Help tab updated with 5 new sections (Login History, Users & Licenses, Security Audit, SQL Mode, Tab Visibility)
- Solution Explorer: resolve all 13 component types to display names
- User & License Monitor tab: load all D365 users with full pagination (no limit), display Access Mode, CAL Type, Business Unit, security roles, last login date
- Filter users by Active/Disabled/Non-Interactive, search by name/email/BU, sort by Name/Status/CAL/Access
- User detail panel: security roles list, last login from audit logs with "X days ago" indicator, Access Mode + CAL Type breakdown stats
- CSV export of full user list with formula injection protection
- Security Audit tab: browse all security roles with privilege viewer
- Readable privilege labels (prvDeleteAccount → Delete · Account)
- Org-level and sensitive privilege flags (30+ critical privileges detected)
- Privilege depth badges (User, BU, Parent:Child, Organization)
- Global privilege cache (loaded once, instant on subsequent role clicks)
- RetrieveRolePrivilegesRole OData function for accurate privilege retrieval
- 5 new API actions: getAllUsers, getUserRoles, getUserLastLogin, getAllRoles, getRolePrivileges
- ~25 i18n keys (EN + FR)

### Fixed
- OData mode now executes the raw user-typed OData URL instead of silently using Builder parameters
- FetchXML pagination: auto-fallback to page-number-only mode when paging cookie mismatch (0x80041129)
- getAllUsers: full pagination via @odata.nextLink, orderby=systemuserid for stable paging, 5min timeout

## [1.8.1] — 2026-03-26
### Security
- OData filter injection: validate numeric values (regex) and GUID format for Lookup/Customer types before unquoted insertion; invalid values fall back to quoted strings
- Bulk Update now requires confirm() dialog showing field, value, and record count
- CSV/TSV export: prefix formula-triggering characters (=, +, -, @) with single quote to prevent spreadsheet injection
- Query history strips $filter values before persisting to avoid storing PII
- D365 error messages parsed as JSON to extract user-facing message only (no server internals leaked)
- Content script fingerprint changed to non-enumerable property (anti-fingerprinting)
- Content Security Policy added to panel.html

### Fixed
- OData mode now executes the raw OData URL instead of silently using Builder parameters
- FetchXML pagination: auto-fallback to page-number-only mode when D365 returns paging cookie mismatch error (0x80041129), fixing systemuser and other plugin-affected entities
- 13 cross-feature state bugs fixed:
  - Explorer: race condition on fast entity switch (generation counter)
  - RelationshipGraph: depth-2 fetch loop not cancelled on re-selection
  - History click now restores mode (builder/odata/fetchxml)
  - loadSavedQuery/QueryTemplates: replaced setTimeout(500ms) with onFieldsReady callback
  - Results: sort/selection reset on new query
  - Loader: stale targetFields after entity change (generation counter)
  - TranslationManager: confirm dialog on unsaved edits before entity switch
  - LoginHistory: search timer moved from useState to useRef
  - Sidebar history stores mode and switches tab correctly

## [1.8.0] — 2026-03-26
### Added
- Help tab: built-in feature guide accessible from navigation
- Onboarding tour: 5-step first-launch walkthrough (persisted in localStorage)
- Keyboard shortcuts panel: Ctrl+/ to view all shortcuts
- Contextual tooltips: ? buttons on key features explaining what they do
- Query Templates: 5 pre-built queries for common consultant tasks
- Export feedback: shows row count after CSV/XLSX export
- Solution Explorer: resolve ALL 13 component types to display names (Entity, Attribute, OptionSet, Relationship, View, Chart, Web Resource, Plugin Type/Assembly, SDK Step, Security Role, Connection Role, Canvas App)
- Relationship Graph: section labels repositioned above cards with count badges
- ~60 new i18n keys (EN + FR)

### Fixed
- 30 production audit fixes (console.error removal, stale closures, missing deps, render-time side effects)
- French text remnants ("Tout", "Inspect un record") replaced with English
- RelationshipGraph labels no longer overlap entity cards
- Entity lists no longer capped at 50 in RelationshipGraph and TranslationManager
- Unused imports/exports cleaned across 7 files
- lang="fr" corrected to lang="en" in panel.html

## [1.7.0] — 2026-03-24
### Added
- Component architecture: split monolithic app.jsx into 15 component files
- Error boundaries: graceful crash recovery per tab
- i18n: English/French locale toggle
- Keyboard navigation: arrow keys in results table, Escape closes modals
- Session expired detection with reconnect banner
- Client-side rate limiting (10 req/sec max)
- System theme detection (prefers-color-scheme)
- Relationship Graph: N:N relationships + depth control (1-2 levels)
- Solution Explorer: component count badges
- Bulk delete safety: CanBeDeleted pre-check + typed confirmation

### Security
- OData injection: sanitizeSearchTerm for search inputs
- Input validation on all new API endpoints
- Rate limiting prevents API abuse

## [1.6.0] — 2026-03-24
### Added
- Relationship Graph tab: visual SVG entity relationship viewer
- Solution Explorer tab: browse D365 solutions and components
- Translation Manager tab: view/edit field labels, CSV export/import
- 6 new API endpoints (getSolutions, getSolutionComponents, getOrgLanguages, getAttributeLabels, updateAttributeLabel, publishEntity)
- Fix isExtension detection (chrome.runtime.id check)

## [1.5.0] — 2026-03-23
### Added
- Dark/Light theme toggle with localStorage persistence
- Query History: auto-save last 20 queries
- Bulk Update: select records and PATCH a field on all
- Bulk Delete: select and delete records with confirmation
- Export All OptionSets: bulk CSV export of Picklist/State/Status values

## [1.0.0] — 2026-03-15
### Added
- Data Explorer: query builder with SELECT, WHERE, EXPAND, LIMIT
- FetchXML mode with templates
- OData URL mode
- Virtual scrolling (60fps on 10,000+ records)
- Show All Data: record inspector
- Metadata Browser: entities, fields, OptionSets
- Login History: audit timeline with CSV export
- Data Loader: 5-step wizard with $batch OData
- XLSX, CSV, JSON export
- Saved queries (chrome.storage)
- Chrome Extension Manifest V3
