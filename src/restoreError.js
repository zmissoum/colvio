// Dataverse refuses a Restore when a record tied to the restored one no longer exists
// (RefCannotBeRestoredRecycleBinNotFound, 0x80049959). Its message names that missing record:
//   Entity with id '<guid>' and logical name '<table>' does not exist. We cannot restore the
//   reference '<key>' that must be restored as part of this Restore call. ValueToBeRestored:
//   <guid>, ReferencedEntityName: <table>, AttributeName: <column>
// Docs: learn.microsoft.com/power-apps/developer/data-platform/restore-deleted-records
// Pure: no React, no network.

const GUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const NAME = "[a-z_][a-z0-9_]*";

export function isMissingReference(msg) {
  return /RefCannotBeRestored|cannot restore the reference/i.test(msg || "");
}

// { logical, id, attribute } of the record to restore first, or null when the message doesn't name
// one. attribute is the lookup column that ties the two records ("" when absent).
export function parseMissingReference(msg, restoredId) {
  if (!isMissingReference(msg)) return null;
  const m = String(msg);
  const self = String(restoredId || "").toLowerCase();
  const attribute = m.match(new RegExp(`AttributeName:\\s*['"]?(${NAME})`, "i"))?.[1] || "";
  const missing = m.match(new RegExp(`Entity with id\\s*['"]?\\{?(${GUID})\\}?['"]?\\s*and logical name\\s*['"]?(${NAME})`, "i"));
  if (missing && missing[1].toLowerCase() !== self) return { logical: missing[2].toLowerCase(), id: missing[1].toLowerCase(), attribute };
  // The record being restored can't be its own blocker: the other end of the reference is.
  const value = m.match(new RegExp(`ValueToBeRestored:\\s*['"]?\\{?(${GUID})`, "i"))?.[1];
  const table = m.match(new RegExp(`ReferencedEntityName:\\s*['"]?(${NAME})`, "i"))?.[1];
  if (value && table && value.toLowerCase() !== self) return { logical: table.toLowerCase(), id: value.toLowerCase(), attribute };
  return null;
}
