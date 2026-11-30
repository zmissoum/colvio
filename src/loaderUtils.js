// Pure, dependency-free helpers used by the Data Loader. Extracted so they can be unit-tested
// (the component itself isn't easily testable). No React, no DOM, no network.

// Migration mode — map an overridable audit field + value to the exact Web API key/value to send
// on a CREATE (POST). createdby/modifiedby are systemuser lookups → @odata.bind; createdon maps to
// overriddencreatedon (the only writable created-date attribute — setting createdon directly is a
// no-op in Dataverse); modifiedon / overriddencreatedon are written as direct values. Requires the
// prvOverrideCreatedOnCreatedBy privilege at runtime.
export function migrationOverridePair(logical, value) {
  const ln = String(logical || "").toLowerCase();
  if (ln === "createdby" || ln === "modifiedby") return { key: `${ln}@odata.bind`, value: `/systemusers(${String(value).trim()})` };
  if (ln === "createdon" || ln === "overriddencreatedon") return { key: "overriddencreatedon", value };
  return { key: ln, value };
}

// Classify a per-row load error as TRANSIENT (worth retrying as-is) vs deterministic. Transient =
// timeouts / aborts, throttling (429 / service-protection limits), 5xx, SQL deadlocks/locks, network
// blips. Deterministic 400/403/404 (bad data, no privilege, not found) are NOT matched — a blind
// retry sends the same payload and fails identically. Patterns avoid bare 3-digit numbers (a "max 504
// chars" length error must not read as a 504 gateway timeout) by anchoring 5xx/429 on "HTTP <code>".
export function isTransientError(msg) {
  const s = String(msg || "").toLowerCase();
  if (!s) return false;
  // A create that may have been written already (no answer came back) is never a blind retry, even
  // when its cause reads transient ("Failed to fetch", a timeout): re-sending it could duplicate.
  if (/may already exist/.test(s)) return false;
  return (
    /timeout|timed out|\baborted?\b|operation was aborted/.test(s) ||
    /http 429|too many requests|service protection|0x8007232[123]|number of requests|request limit|throttl|re-run to retry/.test(s) ||
    /http 50[234]|service unavailable|bad gateway|gateway timeout/.test(s) ||
    /deadlock|generic sql error|lock request time/.test(s) ||
    /failed to fetch|network error|connection reset|econnreset|socket hang up/.test(s)
  );
}

// Explicit "clear this field" token for the Data Loader. An EMPTY cell always means "leave the
// field untouched" (so partial files can't wipe data) — typing NULL (any case) is the opt-in way
// to actually erase a value. For lookups the request sends the bare navigation property set to
// null, the documented Web API disassociate.
export function isNullToken(v) {
  return typeof v === "string" && /^null$/i.test(v.trim());
}

// RFC-4180 delimited parser — handles quoted fields, embedded delimiters/newlines, and ""
// escaping. Preserves every value as its exact string (no number coercion → leading zeros and
// SAP-style codes survive). Returns an array of string arrays.
export function parseDelimited(text, sep) {
  const rows = []; let row = []; let field = ""; let inQ = false; const n = text.length;
  for (let i = 0; i < n; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += c;
    } else {
      if (c === '"') inQ = true;
      else if (c === sep) { row.push(field); field = ""; }
      else if (c === '\r') { /* skip */ }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ""; }
      else field += c;
    }
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

// Detect the most likely delimiter from the first (unquoted) line.
export function detectSep(text) {
  const firstLine = text.split(/\r?\n/, 1)[0] || "";
  const counts = { ",": 0, "\t": 0, ";": 0 };
  let inQ = false;
  for (const c of firstLine) { if (c === '"') inQ = !inQ; else if (!inQ && counts[c] !== undefined) counts[c]++; }
  // An unquoted tab is decisive: pasted Excel/TSV always tab-separates cells, while commas and
  // semicolons commonly appear INSIDE cell content ("Revenue, gross" would out-count the tab).
  if (counts["\t"] > 0) return "\t";
  return counts[";"] > counts[","] ? ";" : ",";
}

// Strip HTML down to readable plain text — for importing rich-text (HTML) sources into PLAIN-text
// columns. Pure regex (this file is DOM-free): drops <script>/<style>/comments with their content,
// turns <br> and closing block tags into line breaks and <li> into "- " bullets, strips the
// remaining tags, decodes the common entities (numeric ones included, &amp; decoded LAST so
// "&amp;lt;" can't double-decode), then tidies the whitespace.
export function stripHtml(s) {
  let t = String(s ?? "");
  t = t.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "");
  t = t.replace(/<!--[\s\S]*?-->/g, "");
  t = t.replace(/<br\s*\/?>/gi, "\n");
  t = t.replace(/<li[^>]*>/gi, "\n- ");
  t = t.replace(/<\/(p|div|ul|ol|h[1-6]|tr|table|blockquote|pre)>/gi, "\n"); // not </li> — the <li> opener already breaks the line
  t = t.replace(/<[^>]+>/g, "");
  t = t
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&(#39|apos);/gi, "'")
    .replace(/&#(\d+);/g, (m, n) => { const c = parseInt(n, 10); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : m; })
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => { const c = parseInt(n, 16); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : m; })
    .replace(/&amp;/gi, "&");
  t = t.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ");
  return t.trim();
}

export const STATECODE_MAP = { active: 0, inactive: 1, actif: 0, inactif: 1, "0": 0, "1": 1 };
export const BOOLEAN_YESNO = { yes: true, no: false, oui: true, non: false, true: true, false: false, "1": true, "0": false, vrai: true, faux: false };

// Convert a raw CSV value into the Dataverse-ready value for the chosen transform.
// optionMap (optional): { "<label lowercased>": <int value> } enables label→value for option sets.
// Dataverse serializes Edm.Decimal/Int/Double/Money as JSON NUMBERS (no IEEE754Compatible
// header) and Edm.Boolean as JSON booleans — a raw CSV STRING in those fields 400s with the
// cryptic "conflict between input format string/number and parameter 'IEEE754Compatible'".
// Coerce clean values by field TYPE at build time; refuse ambiguous ones with a readable
// reason ("1,5" could be 1.5 or 1500 — that's what the locale Number transform is for).
export const COERCE_NUMERIC_TYPES = new Set(["Integer", "BigInt", "Decimal", "Double", "Money"]);
export function coerceForFieldType(val, fieldType) {
  if (typeof val !== "string") return { ok: true, value: val }; // transforms already produced a typed value
  const s = val.trim();
  if (COERCE_NUMERIC_TYPES.has(fieldType)) {
    if (fieldType === "Integer" || fieldType === "BigInt") {
      if (/^-?\d+$/.test(s)) return { ok: true, value: Number(s) };
      if (/^-?\d+[.,]\d+$/.test(s)) return { ok: false, reason: `"${val}" has decimals but the field is ${fieldType}` };
      return { ok: false, reason: `"${val}" is not a whole number — for locale formats (thousand separators) use the Number transform` };
    }
    if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(s)) return { ok: true, value: Number(s) };
    return { ok: false, reason: `"${val}" is not a valid number for a ${fieldType} field — comma decimals ("1,5") and thousand separators need the locale Number transform` };
  }
  if (fieldType === "Boolean") {
    if (/^(true|1|yes)$/i.test(s)) return { ok: true, value: true };
    if (/^(false|0|no)$/i.test(s)) return { ok: true, value: false };
    return { ok: false, reason: `"${val}" is not a boolean — expected true/false, 1/0 or yes/no (or use the Boolean transform for FR/EN words)` };
  }
  return { ok: true, value: val };
}

export function applyTransform(val, transform, optionMap, dateMD = false) {
  if (val === undefined || val === null || val === "") return null;
  const low = String(val).toLowerCase().trim();
  switch (transform) {
    case "statecode": {
      if (STATECODE_MAP[low] !== undefined) return STATECODE_MAP[low];
      if (optionMap && optionMap[low] !== undefined) return optionMap[low];
      if (/^-?\d+$/.test(low)) return parseInt(low, 10);
      return null;
    }
    case "picklist": {
      // Label lookup FIRST: a label like "3 - Hot" must map to its real option value, not be
      // truncated to 3 by a loose parseInt. Numeric passthrough only for strictly-numeric strings.
      if (optionMap && optionMap[low] !== undefined) return optionMap[low];
      if (/^-?\d+$/.test(low)) return parseInt(low, 10);
      return null;
    }
    case "boolean_yesno": {
      if (BOOLEAN_YESNO[low] !== undefined) return BOOLEAN_YESNO[low];
      return null;
    }
    case "boolean": return low === "true" || low === "1" || low === "oui" || low === "yes";
    case "int": {
      // Strip whitespace (incl. NBSP/narrow-NBSP) and thousands-grouping commas, THEN require a clean
      // number - avoids parseInt silent partial parse: "1,000"->1 (comma stops parse), "12abc"->12;
      // now "1,000"/"1 000"->1000 and garbage -> null.
      const s = String(val).trim().replace(/[\s  ]/g, "").replace(/,/g, "");
      if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return null;
      return Math.trunc(parseFloat(s));
    }
    case "float": {
      // Same discipline as int: normalise the separators, then require a CLEAN number — parseFloat's
      // partial parse made "1,234,567" → 1.234 and "12abc" → 12, loaded silently wrong.
      let s = String(val).trim().replace(/[\s ]/g, "");
      if (s.includes(",") && s.includes(".")) {
        if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
        else s = s.replace(/,/g, "");
      } else if (s.includes(",")) {
        // one comma = decimal mark (EU); several = thousands separators ("1,234,567")
        s = (s.match(/,/g) || []).length > 1 ? s.replace(/,/g, "") : s.replace(",", ".");
      } else if ((s.match(/\./g) || []).length > 1) {
        s = s.replace(/\./g, ""); // "1.234.567" — dots as thousands separators
      }
      if (!/^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(s)) return null;
      const n = parseFloat(s); return isNaN(n) ? null : n;
    }
    case "date_iso": {
      const s = String(val).trim();
      // ISO date-only: keep verbatim — avoids the UTC-midnight shift on DateOnly fields.
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
      // ISO date-time: keep as given (a trailing Z / offset is the author's intent).
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) { const d = new Date(s); return isNaN(d.getTime()) ? null : d.toISOString(); }
      // yyyy/mm/dd or yyyy.mm.dd (unambiguous: year first)
      const ymd = s.match(/^(\d{4})[\/.](\d{1,2})[\/.](\d{1,2})(?:[T\s]+(.*))?$/);
      // d/m/y, m/d/y, with "/", "-" or "." and a 2- or 4-digit year — a 2-digit year (Excel's default
      // short date "1/15/24") used to fall through to new Date(), which parses month-first whatever
      // the day/month setting AND shifts local midnight to UTC: 15 Jan became "14 Jan 23:00Z".
      const m = ymd ? [s, ymd[3], ymd[2], ymd[1], ymd[4]] : s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})(?:[T\s]+(.*))?$/);
      if (m) {
        // Day-first by default (EU d/m); dateMD forces month-first (US m/d). Either way, if the chosen
        // order is impossible (the "month" part is >12), swap — that case is unambiguous.
        let dd = ymd ? +m[1] : (dateMD ? +m[2] : +m[1]);
        let mm = ymd ? +m[2] : (dateMD ? +m[1] : +m[2]);
        if (!ymd && mm > 12 && dd <= 12) { const t = dd; dd = mm; mm = t; }
        if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
        const yyyy = m[3].length === 2 ? String((+m[3] < 30 ? 2000 : 1900) + +m[3]) : m[3]; // Excel's pivot: 00–29 → 20xx, 30–99 → 19xx
        const dateStr = `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
        const rest = (m[4] || "").trim();
        if (!rest) return dateStr; // DateOnly — no time, no TZ shift
        // Time part: HH:mm[:ss] with optional AM/PM → build a LOCAL Date, emit UTC ISO.
        const t = rest.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i);
        if (!t) return null; // unrecognized time → explicit null beats sending invalid ISO (400)
        let hh = +t[1];
        if (t[4]) { const pm = /p/i.test(t[4]); if (pm && hh < 12) hh += 12; if (!pm && hh === 12) hh = 0; }
        const d = new Date(`${dateStr}T${String(hh).padStart(2, "0")}:${t[2]}:${t[3] || "00"}`);
        return isNaN(d.getTime()) ? null : d.toISOString();
      }
      // Anything else: let the engine parse it, but a value WITHOUT a time of day stays a calendar
      // date (local), never a UTC instant that lands on the previous day west of Greenwich.
      try {
        const d = new Date(s);
        if (isNaN(d.getTime())) return null;
        if (!/\d:\d/.test(s)) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        return d.toISOString();
      } catch { return null; }
    }
    case "strip_html": {
      // HTML source → plain-text target: keep the visible text, drop the markup.
      const t = stripHtml(val);
      return t === "" ? null : t;
    }
    case "upper": return String(val).toUpperCase();
    case "lower": return String(val).toLowerCase();
    default: return val;
  }
}

// Default match key for UPSERT / UPDATE / DELETE. Prefers the first registered alternate key over
// the primary key. The CSV column is auto-paired ONLY when a header actually matches the key name
// (case-insensitive) or the mapper already matched a column to that field (`maps`, see
// matchKeyColumn) — it must NEVER fall back to the first column: doing so silently matched on the
// wrong column, which fails as 404 in UPDATE-only and, far worse, creates mass duplicates in UPSERT
// (no match on the wrong column → "create"). An unmatched key returns c:"" so the UI warns instead.
export function defaultMatchKey(altKeys, pkField, headers, maps) {
  const d = (altKeys && altKeys[0]) || pkField || "";
  return { d, c: matchKeyColumn(d, headers, maps, pkField) };
}

// The file column that holds the key field `d`: a header spelled like it, else the mapping row the
// mapper matched to it — an export writes display names ("Account Number" → accountnumber) and
// names its record-id column after the table ("(Do Not Modify) Account", flagged isPK), so the
// logical name alone paired nothing on those files. "" when no column holds it (never a guess).
export function matchKeyColumn(d, headers, maps, pkField) {
  const dl = String(d || "").toLowerCase();
  if (!dl) return "";
  const h = (headers || []).find(x => String(x).toLowerCase() === dl);
  if (h) return h;
  const isPK = !!pkField && dl === String(pkField).toLowerCase();
  const m = (maps || []).find(x => x && x.csv && (String(x.d365 || "").toLowerCase() === dl || (isPK && x.isPK)));
  return m ? m.csv : "";
}

// Abstract / polymorphic owner-like targets that can't be bound directly.
export const ABSTRACT_ENTITY_SETS = { owner: "systemusers", principal: "systemusers" };

// Resolve the real EntitySetName for @odata.bind. `entities` is the loaded entity list
// (objects with { l: logicalName, p: entitySetName }). Falls back to logical+"s" only when unknown.
export function resolveEntitySet(logical, entities, abstractMap = ABSTRACT_ENTITY_SETS) {
  if (!logical) return "";
  const found = (entities || []).find(e => e.l === logical);
  if (found && found.p) return found.p;
  if (abstractMap[logical]) return abstractMap[logical];
  return logical + "s";
}

// Tolerant equality for delta mode: compares a value we are about to send with the value
// currently in the org. Coerces number-vs-string, boolean-vs-string, null/undefined-vs-"",
// and datetimes that differ only in representation (offset/ms).
export function deltaEqual(orgVal, newVal) {
  let a = orgVal, b = newVal;
  if (a === null || a === undefined) a = "";
  if (b === null || b === undefined) b = "";
  if (a === b) return true;
  if (typeof a === "number" || typeof b === "number") {
    const na = Number(a), nb = Number(b);
    if (!isNaN(na) && !isNaN(nb)) return na === nb;
  }
  if (typeof a === "boolean" || typeof b === "boolean") return String(a) === String(b);
  const sa = String(a), sb = String(b);
  if (sa === sb) return true;
  if (/^\d{4}-\d{2}-\d{2}/.test(sa) && /^\d{4}-\d{2}-\d{2}/.test(sb)) {
    const da = new Date(sa), db = new Date(sb);
    if (!isNaN(da.getTime()) && !isNaN(db.getTime())) return da.getTime() === db.getTime();
  }
  return false;
}

// When a batch run stops early (a chunk timeout fired abortBatch, or the user cancelled), the
// chunks that were never dispatched must STILL show up in the result — as retryable per-row
// errors — otherwise the tail of the file silently disappears and the run looks "done".
// "Aborted" + "timeout" in the message make isTransientError() classify these rows as retryable.
// SCALE-SAFE by contract (regression-tested at 300k): NO argument spreads — `push(...arr)` throws
// RangeError past the JS argument limit (~100k), which once turned this very safety net into a
// crashed 308k run. Rows are handed to onProgress in bounded slices; a UI callback failure must
// never kill the accounting.
export function flushNeverSent(agg, chunks, nextIdx, totalItems, processedRecords, onProgress) {
  if (!agg.aborted || nextIdx >= chunks.length) return;
  const NOT_SENT = "Aborted before send — the run stopped early (chunk timeout or cancel); retry to send this row";
  const SLICE = 5000;
  let done = processedRecords;
  let sErr = [], sLog = [];
  const emit = () => {
    if (!sLog.length) return;
    for (const e of sErr) agg.errors.push(e);
    for (const e of sLog) agg.log.push(e);
    done += sLog.length;
    try { onProgress?.({ done: Math.min(done, totalItems), total: totalItems, errorCount: agg.errors.length, newErrors: sErr, newLog: sLog }); } catch { /* accounting must survive a UI hiccup */ }
    sErr = []; sLog = [];
  };
  for (let ci = Math.min(nextIdx, chunks.length); ci < chunks.length; ci++) {
    const { start, slice } = chunks[ci];
    for (let i = 0; i < slice.length; i++) {
      sErr.push({ row: start + i + 1, msg: NOT_SENT, payload: "" });
      sLog.push({ row: start + i + 1, status: "ERROR", msg: NOT_SENT });
      if (sLog.length >= SLICE) emit();
    }
  }
  emit();
}

// Existence / lookup checks query OR-chunks of N values with $top = N. When the match field is
// NOT unique in the org, duplicates fill that page and push other existing values out, which
// then read as "not found" (an UPSERT would create yet another duplicate). A page that comes back
// full may be truncated: its values not seen in it must be re-checked one by one.
export function valuesToVerifyOneByOne(slice, recordCount, isSeen) {
  if (slice.length < 2 || recordCount < slice.length) return [];
  return slice.filter(v => !isSeen(v));
}
