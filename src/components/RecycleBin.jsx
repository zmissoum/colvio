import { useState, useEffect } from "react";
import { bridge } from "../d365-bridge.js";
import { C, I, Spin, ENTS, mono, inp, bt, crd, ths, tds, confirmProdAsk, exportTable } from "../shared.jsx";
import { t } from "../i18n.js";
import { isMissingReference, parseMissingReference } from "../restoreError.js";

const FMT = "@OData.Community.Display.V1.FormattedValue";

// Recycle Bin — list & restore deleted records via Dataverse "keep deleted records".
// Querying the bin is only possible through FetchXML with datasource='bin';
// restore is the unbound Restore action by PRIMARY KEY (platform limitation).
// Docs: learn.microsoft.com/power-platform/admin/restore-deleted-table-records

// Maps the documented Restore error codes to actionable guidance.
function friendlyRestoreError(msg) {
  const m = msg || "";
  if (isMissingReference(m)) return t("recyclebin.ref_missing");
  if (m.includes("Duplicate entity key"))
    return "A live record now uses the same alternate key values. Delete that record first, then retry the restore.";
  if (m.includes("conflicting record") || m.includes("DuplicateExceptionRestore"))
    return "A live record now uses the same primary key. Delete that record first, then retry the restore.";
  if (m.includes("Picklist value not valid"))
    return "This record used an option-set value that has since been removed. Re-add the option to the choice, then retry.";
  if (/timeout/i.test(m))
    return "The restore did not finish before Colvio's timeout — Dataverse may STILL complete it in the background (cascade restores are slow). Refresh the list: if the record left the bin, it was restored; retry only if it is still here.";
  return m;
}

// The record that blocks a restore, looked up in the bin by id: its table's label, its name, and
// inBin true / false, or null when the bin couldn't be read (table not kept, no privilege).
async function describeBlocker(ref) {
  const out = { ...ref, table: ref.logical, name: "", inBin: null };
  try {
    const m = await bridge.getEntityMetadata(ref.logical);
    out.table = m.displayName || ref.logical;
    const data = await bridge.executeFetchXml(`<fetch count='1' datasource='bin'><entity name='${ref.logical}'>` +
      `<attribute name='${m.primaryId}' /><attribute name='${m.primaryName}' />` +
      `<filter><condition attribute='${m.primaryId}' operator='eq' value='${ref.id}' /></filter></entity></fetch>`);
    const rec = data?.records?.[0];
    out.inBin = !!rec;
    out.name = rec?.[m.primaryName] || "";
  } catch { /* table and id alone still say what to look for */ }
  return out;
}

export default function RecycleBin({ bp, orgInfo, theme }) {
  const isLive = orgInfo?.isExtension;
  const [status, setStatus] = useState(null);          // {enabled, retentionDays, unknown}
  const [entities, setEntities] = useState(ENTS);
  const [search, setSearch] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [entity, setEntity] = useState(null);          // {l, d}
  const [pageSize, setPageSize] = useState(250);       // rows per page (count attribute)
  const [page, setPage] = useState(1);                 // current 1-based page
  const [moreRecords, setMoreRecords] = useState(false); // server reports a paging cookie ⇒ more pages
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState(null);              // deleted records
  const [meta, setMeta] = useState(null);              // {primaryName, primaryId, entitySet, displayName}
  const [selected, setSelected] = useState(new Set());
  const [restoring, setRestoring] = useState(null);    // {done, total}
  const [results, setResults] = useState(null);        // [{id, name, ok, error}]
  const [error, setError] = useState("");
  const [supported, setSupported] = useState(null);    // Set of restore-enabled logical names, or null (= show all)
  const [recordSearch, setRecordSearch] = useState(""); // server-side name filter for the deleted list — as typed
  const [appliedSearch, setAppliedSearch] = useState(""); // …and as applied (Enter): Prev/Next/Refresh keep THIS one, a half-typed term never slips in
  const [deletedBy, setDeletedBy] = useState(null);     // { objectIdLower: {by, on} } from the audit log

  // The status probe isn't cached when it failed (bridge), so ↻ on the "couldn't be determined" card asks again.
  const readStatus = () => { setStatus(null); bridge.recycleBinStatus().then(setStatus).catch(() => setStatus({ enabled: false, unknown: true })); };
  useEffect(() => {
    readStatus();
    // getEntities returns {logical, display, entitySet} — map to the {l, d, p} shape this UI uses
    // (same mapping MetadataBrowser applies). Without it, e.l/e.d are undefined → "()" in the
    // picker and "Invalid logicalName: undefined" on query.
    bridge.getEntities().then(list => {
      if (list?.length) setEntities(list.map(e => ({ l: e.logical, d: e.display, p: e.entitySet || e.logical + "s" })).sort((a, b) => (a.d || "").localeCompare(b.d || "")));
    }).catch(() => {});
    // Restrict the picker to tables actually enabled for restore. null (no privilege / older org)
    // → keep all tables (fail-open) so the user is never locked out.
    bridge.recycleBinTables().then(list => { if (Array.isArray(list) && list.length) setSupported(new Set(list)); }).catch(() => {});
  }, []);

  // Exports the CURRENT page (the bin is paged server-side — that's the loaded truth, stated in
  // the button title). Deleted-by/on come from the audit lookup when it has resolved.
  const exportDeleted = (format = "csv") => {
    if (!rows?.length || !meta) return;
    exportTable(["name", "deletedBy", "deletedOn", "modifiedBy", "modifiedOn", "createdBy", "createdOn", "id"],
      rows.map(r => {
        const id = r[meta.primaryId];
        const del = deletedBy && id ? deletedBy[String(id).toLowerCase()] : null;
        return [r[meta.primaryName] || "", del?.by || "", del?.on || "", r["_modifiedby_value" + FMT] || "", r.modifiedon || "", r["_createdby_value" + FMT] || "", r.createdon || "", id || ""];
      }),
      `recyclebin_${entity?.l || "records"}_p${page}`, format, "Deleted records");
  };

  const loadDeleted = async (ent, pageVal = page, sizeVal = pageSize, searchVal = appliedSearch) => {
    setLoading(true); setError(""); setRows(null); setSelected(new Set()); setResults(null); setDeletedBy(null);
    setPage(pageVal);
    try {
      const m = await bridge.getEntityMetadata(ent.l);
      setMeta(m);
      // Server-side name filter: lets you find a specific deleted record by name even when there
      // are more than the page cap — the `like` runs in Dataverse, not on the loaded rows.
      let filterXml = "";
      const term = (searchVal || "").trim();
      if (term) {
        const esc = term.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/'/g, "&#39;").replace(/"/g, "&quot;");
        filterXml = `<filter><condition attribute='${m.primaryName}' operator='like' value='%${esc}%' /></filter>`;
      }
      // datasource='bin' is the documented (and only) Web API way to read the recycle bin.
      // count+page walks the bin one page at a time — a mass ETL delete of hundreds of thousands
      // of rows never loads in full; only the current page lives in the DOM. createdby/modifiedby
      // are ownership lookups on the retained record (formatted names via the include-annotations
      // Prefer header dvRequest adds on reads).
      const xml = `<fetch count='${sizeVal}' page='${pageVal}' datasource='bin'><entity name='${ent.l}'>` +
        `<attribute name='${m.primaryId}' /><attribute name='${m.primaryName}' />` +
        `<attribute name='createdby' /><attribute name='createdon' />` +
        `<attribute name='modifiedby' /><attribute name='modifiedon' />` +
        filterXml +
        `<order attribute='modifiedon' descending='true' /></entity></fetch>`;
      const data = await bridge.executeFetchXml(xml);
      const records = data?.records || [];
      setRows(records);
      setMoreRecords(!!data?.moreRecords);   // paging cookie present ⇒ at least one more page exists
      // "Deleted by / on" isn't on the bin record — pull it from the audit log (best-effort,
      // one query, non-blocking). Most-recent deletes ⇒ aligns with page 1; deep pages may show
      // "—". Blank columns if auditing is off or the table isn't audited.
      // {} (not null) on failure/empty: null means "still loading" and renders a spinner — a
      // user without audit privileges got a PERPETUAL spinner in the Deleted-by column (audit finding).
      if (records.length) bridge.recordsDeletedBy(ent.l, Math.min(Math.max(sizeVal * 4, 200), 5000)).then(map => setDeletedBy(map || {})).catch(() => setDeletedBy({}));
    } catch (e) {
      setError(e.message || String(e));
    }
    setLoading(false);
  };

  const doRestore = async () => {
    if (!selected.size || !meta) return;
    if (!(await confirmProdAsk(orgInfo?.isProduction, `Restore ${selected.size} deleted record${selected.size > 1 ? "s" : ""} (${entity?.l || ""}) back into the live table.`))) return;
    const ids = [...selected];
    setResults(null);
    setRestoring({ done: 0, total: ids.length });
    const out = [];
    for (const id of ids) {
      const rec = rows.find(r => r[meta.primaryId] === id);
      try {
        await bridge.restoreRecord(meta.entitySet, id);
        out.push({ id, name: rec?.[meta.primaryName] || id, ok: true });
      } catch (e) {
        out.push({ id, name: rec?.[meta.primaryName] || id, ok: false, error: friendlyRestoreError(e.message),
          raw: isMissingReference(e.message) ? e.message : "", ref: parseMissingReference(e.message, id) });
      }
      setRestoring({ done: out.length, total: ids.length });
    }
    // After the loop, not in it: a blocker restored later in the same run has left the bin by now.
    for (const r of out) if (r.ref) r.blocker = await describeBlocker(r.ref);
    setRestoring(null);
    // Refresh FIRST, report AFTER: loadDeleted clears `results`, so the old order wiped the
    // partial-failure report in the same render batch — "3/5 restored, 2 failed" never showed
    // and the failed records just silently stayed in the bin (audit finding).
    if (out.some(r => r.ok)) await loadDeleted(entity, page, pageSize, appliedSearch);
    setResults(out);
  };

  const filtered = entities
    .filter(e => !supported || supported.has(e.l))   // only restore-enabled tables (when known)
    .filter(e => !search || e.l.includes(search.toLowerCase()) || e.d?.toLowerCase().includes(search.toLowerCase()));
  const fmtDate = (v) => v ? new Date(v).toLocaleString() : "";

  return (
    <div style={{ padding: bp.mobile ? 12 : 20, maxWidth: bp.mobile ? "100%" : 1500, margin: "0 auto" }}>
      <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}><I.Trash /> {t("recyclebin.title")}</h2>
      <p style={{ color: C.txm, fontSize: 14, marginBottom: 14 }}>{t("recyclebin.subtitle")}</p>

      {status === null && <div style={{ textAlign: "center", marginTop: 40 }}><Spin s={20} /></div>}

      {status && !status.enabled && status.unknown && (
        <div style={{ ...crd({ padding: 16 }), marginBottom: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.yw, marginBottom: 8, display: "flex", alignItems: "center", gap: 10 }}>⚠ Recycle-bin status couldn't be determined <button onClick={readStatus} style={bt(null, { fontSize: 12 })}>↻ Retry</button></div>
          <div style={{ fontSize: 13, color: C.txm, lineHeight: 1.7 }}>The probe failed or your security roles don't grant access to the recycle-bin configuration — so we can't tell whether it's enabled. This does <b>not</b> mean it's off. Ask an administrator, or check Power Platform admin center → Environment → Settings → Product → Features. The bin itself can still be queried: pick a table below — if the bin is on, its deleted records list and restore as usual.</div>
        </div>
      )}
      {status && !status.enabled && !status.unknown && (
        <div style={{ ...crd({ padding: 16 }) }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.yw, marginBottom: 8 }}>⚠ {t("recyclebin.disabled_title")}</div>
          <div style={{ fontSize: 13, color: C.txm, lineHeight: 1.7, whiteSpace: "pre-line" }}>{t("recyclebin.disabled_body")}</div>
        </div>
      )}

      {/* an undetermined status doesn't gate the module: the bin query answers for itself (its own error maps to a hint below) */}
      {(status?.enabled || status?.unknown) && (
        <>
          {status.enabled && <div style={{ fontSize: 12, color: C.gn, marginBottom: supported ? 4 : 12 }}>
            ● {t("recyclebin.enabled_label")}{status.retentionDays != null ? ` — ${t("recyclebin.retention")} ${status.retentionDays} ${t("recyclebin.days")}` : ""}
          </div>}
          {supported && <div style={{ fontSize: 11, color: C.txd, marginBottom: 12 }}>{t("recyclebin.supported_only").replace("{n}", supported.size)}</div>}

          <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap", alignItems: "center" }}>
            <div style={{ position: "relative", minWidth: 260 }}>
              <input value={entity ? `${entity.d || entity.l} (${entity.l})` : search} placeholder={t("recyclebin.pick_entity")}
                onChange={e => { setEntity(null); setSearch(e.target.value); setPickerOpen(true); }}
                onFocus={() => setPickerOpen(true)} style={inp({ fontSize: 13 })} />
              {pickerOpen && !entity && (
                <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 10, background: C.sf, border: `1px solid ${C.bd}`, borderRadius: 6, marginTop: 4, maxHeight: 240, overflow: "auto", boxShadow: "0 8px 24px rgba(0,0,0,.4)" }}>
                  {filtered.slice(0, 50).map(e => (
                    <button key={e.l} onClick={() => { setEntity(e); setSearch(""); setRecordSearch(""); setAppliedSearch(""); setPickerOpen(false); loadDeleted(e, 1, pageSize, ""); }}
                      style={{ width: "100%", textAlign: "left", padding: "7px 10px", border: "none", cursor: "pointer", background: "transparent", color: C.tx, fontSize: 13 }}
                      onMouseEnter={ev => ev.currentTarget.style.background = C.sfh} onMouseLeave={ev => ev.currentTarget.style.background = "transparent"}>
                      {e.d || e.l} <span style={{ color: C.txd, ...mono, fontSize: 11 }}>({e.l})</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {entity && <input value={recordSearch} onChange={e => setRecordSearch(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") { const term = recordSearch.trim(); setAppliedSearch(term); loadDeleted(entity, 1, pageSize, term); } }}
              title="Enter applies the filter (server-side) and goes back to page 1"
              placeholder={t("recyclebin.search_records")} style={inp({ fontSize: 13, maxWidth: 200 })} />}
            {entity && recordSearch.trim() !== appliedSearch && <span style={{ fontSize: 11, color: C.txd }}>Enter to apply</span>}
            <select value={pageSize} onChange={e => { const v = +e.target.value; setPageSize(v); if (entity) loadDeleted(entity, 1, v, appliedSearch); }} style={inp({ width: "auto", fontSize: 13, padding: "6px 10px" })}>
              <option value={100}>100 {t("recyclebin.per_page")}</option><option value={250}>250 {t("recyclebin.per_page")}</option><option value={500}>500 {t("recyclebin.per_page")}</option><option value={1000}>1000 {t("recyclebin.per_page")}</option>
            </select>
            {entity && rows && !loading && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <button onClick={() => page > 1 && loadDeleted(entity, page - 1, pageSize, appliedSearch)} disabled={page <= 1}
                  style={bt(null, { fontSize: 12, opacity: page <= 1 ? 0.4 : 1, cursor: page <= 1 ? "default" : "pointer" })}>← {t("recyclebin.prev")}</button>
                <span style={{ fontSize: 12, color: C.txm, fontWeight: 600 }}>{t("recyclebin.page")} {page}</span>
                <button onClick={() => moreRecords && loadDeleted(entity, page + 1, pageSize, appliedSearch)} disabled={!moreRecords}
                  style={bt(null, { fontSize: 12, opacity: !moreRecords ? 0.4 : 1, cursor: !moreRecords ? "default" : "pointer" })}>{t("recyclebin.next")} →</button>
              </span>
            )}
            {entity && <button onClick={() => loadDeleted(entity, page, pageSize, appliedSearch)} style={bt(null, { fontSize: 12 })}>↻ {t("recyclebin.refresh")}</button>}
            {entity && rows?.length > 0 && !loading && <>
              <button onClick={() => exportDeleted("csv")} title="Export the CURRENT page of deleted records (an evidence list before restoring)" style={bt(null, { fontSize: 12 })}><I.Download /> CSV</button>
              <button onClick={() => exportDeleted("xlsx")} title="Export the CURRENT page of deleted records (an evidence list before restoring)" style={bt(null, { fontSize: 12 })}><I.Download /> Excel</button>
            </>}
            {selected.size > 0 && !restoring && (
              <button onClick={doRestore} style={bt(`linear-gradient(135deg,${C.gn},${C.cyd})`, { fontSize: 13, fontWeight: 700 })}>
                ♻ {t("recyclebin.restore")} ({selected.size})
              </button>
            )}
            {restoring && <span style={{ fontSize: 13, color: C.cy, fontWeight: 600 }}><Spin s={12} /> {t("recyclebin.restoring")} {restoring.done}/{restoring.total}…</span>}
          </div>

          {error && <div style={{ ...crd({ padding: 12, borderColor: C.rd + "66" }), color: C.rd, fontSize: 13, marginBottom: 12 }}>
            {error.includes("datasource") || error.includes("bin")
              ? `${error} — ${t("recyclebin.not_supported_hint")}` : error}
          </div>}

          {results && (
            <div style={{ ...crd({ padding: 12 }), marginBottom: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                ♻ {results.filter(r => r.ok).length}/{results.length} {t("recyclebin.restored")}
              </div>
              {results.filter(r => !r.ok).map((r, i) => (
                <div key={i} style={{ fontSize: 12, color: C.rd, marginBottom: 3 }}>
                  ✗ <b>{r.name}</b> — {r.error}
                  {r.blocker && <div style={{ color: C.tx, margin: "4px 0 0 14px", lineHeight: 1.7, overflowWrap: "anywhere" }}>
                    <div>{t("recyclebin.blocker")} <b>{r.blocker.name || t("recyclebin.blocker_unnamed")}</b> · {r.blocker.table} <span style={{ ...mono, fontSize: 11, color: C.txm }}>({r.blocker.logical}) {r.blocker.id}</span></div>
                    {r.blocker.attribute && <div style={{ color: C.txm }}>{t("recyclebin.blocker_column")} <span style={{ ...mono, fontSize: 11 }}>{r.blocker.attribute}</span></div>}
                    <div style={{ whiteSpace: "pre-line" }}>{t(r.blocker.inBin === true ? "recyclebin.blocker_in_bin" : r.blocker.inBin === false ? "recyclebin.blocker_not_in_bin" : "recyclebin.blocker_unknown").replaceAll("{table}", () => r.blocker.table).replaceAll("{name}", () => r.name)}</div>
                  </div>}
                  {r.raw && <div style={{ color: C.txd, fontSize: 11, margin: "3px 0 0 14px", overflowWrap: "anywhere" }}>{t("recyclebin.server_message")} {r.raw}</div>}
                </div>
              ))}
            </div>
          )}

          {loading && <div style={{ textAlign: "center", marginTop: 30 }}><Spin s={20} /></div>}

          {rows && !loading && (
            rows.length === 0
              ? <div style={{ textAlign: "center", color: C.txd, marginTop: 30, fontSize: 13 }}>{t("recyclebin.empty")}</div>
              : <div style={{ ...crd({ padding: 0, overflow: "hidden" }) }}>
                <div style={{ maxHeight: bp.mobile ? 420 : "calc(100vh - 300px)", minHeight: 260, overflow: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, whiteSpace: "nowrap" }}>
                    <thead><tr style={{ background: C.bg, position: "sticky", top: 0, zIndex: 1 }}>
                      <th style={{ ...ths(), width: 30 }}>
                        <input type="checkbox" checked={selected.size === rows.length && rows.length > 0}
                          onChange={() => setSelected(selected.size === rows.length ? new Set() : new Set(rows.map(r => r[meta.primaryId])))} style={{ accentColor: C.vi }} />
                      </th>
                      <th style={ths()}>{t("recyclebin.col_name")}</th>
                      <th style={ths()}>{t("recyclebin.col_deleted_by")}</th>
                      <th style={ths()}>{t("recyclebin.col_deleted_on")}</th>
                      <th style={ths()}>{t("recyclebin.col_modified_by")}</th>
                      <th style={ths()}>{t("recyclebin.col_modified")}</th>
                      <th style={ths()}>{t("recyclebin.col_created_by")}</th>
                      <th style={ths()}>{t("recyclebin.col_created")}</th>
                      <th style={ths()}>Id</th>
                    </tr></thead>
                    <tbody>{rows.map((r, i) => {
                      const id = r[meta.primaryId];
                      const del = deletedBy && id ? deletedBy[String(id).toLowerCase()] : null;
                      return (
                        <tr key={id || i} style={{ borderBottom: `1px solid ${C.bd}33`, background: selected.has(id) ? C.vi + "11" : i % 2 ? C.sfh + "22" : "transparent" }}>
                          <td style={{ ...tds, width: 30 }}>
                            <input type="checkbox" checked={selected.has(id)}
                              onChange={() => setSelected(p => { const s = new Set(p); s.has(id) ? s.delete(id) : s.add(id); return s; })} style={{ accentColor: C.vi }} />
                          </td>
                          <td style={{ ...tds, fontWeight: 600 }}>{r[meta.primaryName] || <span style={{ color: C.txd, fontStyle: "italic" }}>(no name)</span>}</td>
                          <td style={{ ...tds, fontSize: 12, color: C.txm }}>{del ? del.by : (deletedBy === null ? <Spin s={10} /> : <span style={{ color: C.txd }}>—</span>)}</td>
                          <td style={{ ...tds, fontSize: 12, color: C.txm }}>{del ? fmtDate(del.on) : ""}</td>
                          <td style={{ ...tds, fontSize: 12, color: C.txm }}>{r["_modifiedby_value" + FMT] || ""}</td>
                          <td style={{ ...tds, fontSize: 12, color: C.txm }}>{fmtDate(r.modifiedon)}</td>
                          <td style={{ ...tds, fontSize: 12, color: C.txm }}>{r["_createdby_value" + FMT] || ""}</td>
                          <td style={{ ...tds, fontSize: 12, color: C.txm }}>{fmtDate(r.createdon)}</td>
                          <td style={{ ...tds, ...mono, fontSize: 11, color: C.txd }} title={id}>{String(id || "").substring(0, 8)}…</td>
                        </tr>
                      );
                    })}</tbody>
                  </table>
                </div>
                <div style={{ padding: "6px 10px", borderTop: `1px solid ${C.bd}`, fontSize: 11, color: C.txd, display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <span>{t("recyclebin.page")} {page} · {rows.length} {t("recyclebin.deleted_records")} · {moreRecords ? t("recyclebin.more_available") : t("recyclebin.end_of_list")}</span>
                  <span>{t("recyclebin.footer_hint")}</span>
                </div>
              </div>
          )}

          <div style={{ marginTop: 14, fontSize: 11.5, color: C.txd, lineHeight: 1.7, whiteSpace: "pre-line" }}>
            {t("recyclebin.limitations")}
          </div>
        </>
      )}
    </div>
  );
}
