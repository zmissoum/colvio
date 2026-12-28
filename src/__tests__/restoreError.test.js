import { describe, it, expect } from "vitest";
import { isMissingReference, parseMissingReference } from "../restoreError.js";

const A = "11111111-aaaa-4bbb-8ccc-000000000001";
const B = "22222222-aaaa-4bbb-8ccc-000000000002";
const msg = (id, table, value, refTable) =>
  `HTTP 404: Entity with id '${id}' and logical name '${table}' does not exist. We cannot restore the reference 'accountid' that must be restored as part of this Restore call. ValueToBeRestored: ${value}, ReferencedEntityName: ${refTable}, AttributeName: parentcustomerid`;

describe("parseMissingReference", () => {
  it("names the record that no longer exists, not the one being restored", () => {
    expect(parseMissingReference(msg(B.toUpperCase(), "contact", A, "account"), A))
      .toEqual({ logical: "contact", id: B, attribute: "parentcustomerid" });
  });
  it("takes the other end of the reference when the message starts with the restored record", () => {
    expect(parseMissingReference(msg(A, "contact", B, "account"), A.toUpperCase()))
      .toEqual({ logical: "account", id: B, attribute: "parentcustomerid" });
  });
  it("returns null when no other record is named", () => {
    expect(parseMissingReference(msg(A, "account", A, "account"), A)).toBeNull();
    expect(parseMissingReference("RefCannotBeRestoredRecycleBinNotFound", A)).toBeNull();
  });
  it("ignores the other restore errors", () => {
    const other = `HTTP 404: Entity with id '${B}' and logical name 'contact' does not exist.`;
    expect(isMissingReference(other)).toBe(false);
    expect(parseMissingReference(other, A)).toBeNull();
    expect(parseMissingReference(undefined, A)).toBeNull();
  });
});
