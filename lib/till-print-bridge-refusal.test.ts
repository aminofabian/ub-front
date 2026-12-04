import { describe, expect, it } from "bun:test";

import {
  TILL_BRIDGE_NOT_APPROVED_ERROR,
  TILL_BRIDGE_TARGET_HINT,
  TILL_BRIDGE_TARGET_NOT_ALLOWED_ERROR,
  isTillBridgeRefusal,
  tillBridgeApprovalHint,
  tillBridgeErrorFromBody,
  tillBridgeNeedsApproval,
} from "@/lib/till-print-bridge";

describe("tillBridgeNeedsApproval", () => {
  it("is true only when a running helper says this site is not approved", () => {
    expect(tillBridgeNeedsApproval({ ok: true, approved: false })).toBe(true);
    expect(tillBridgeNeedsApproval({ ok: true, approved: true })).toBe(false);
  });

  it("treats helpers that do not check sites as approved", () => {
    expect(tillBridgeNeedsApproval({ ok: true, platform: "win32" })).toBe(false);
  });

  it("is false when the helper is not running", () => {
    expect(tillBridgeNeedsApproval(null)).toBe(false);
    expect(tillBridgeNeedsApproval({ ok: false, approved: false })).toBe(false);
  });
});

describe("tillBridgeErrorFromBody", () => {
  it("names a site the helper has not allowed", () => {
    const e = tillBridgeErrorFromBody(
      403,
      '{"error":"origin-not-approved","origin":"https://duka.example.co.ke"}',
      "fallback",
      "duka.example.co.ke",
    );
    expect(e.name).toBe(TILL_BRIDGE_NOT_APPROVED_ERROR);
    expect(e.message).toBe(tillBridgeApprovalHint("duka.example.co.ke"));
    expect(e.message).toContain("allow duka.example.co.ke");
    expect(isTillBridgeRefusal(e)).toBe(true);
  });

  it("names a printer address the helper will not send to", () => {
    const e = tillBridgeErrorFromBody(400, '{"error":"printer-target-not-allowed"}', "fallback");
    expect(e.name).toBe(TILL_BRIDGE_TARGET_NOT_ALLOWED_ERROR);
    expect(e.message).toBe(TILL_BRIDGE_TARGET_HINT);
    expect(isTillBridgeRefusal(e)).toBe(true);
  });

  it("keeps an older helper's plain-text error", () => {
    const e = tillBridgeErrorFromBody(500, "  Printer XP-80 is offline \n", "fallback");
    expect(e.message).toBe("Printer XP-80 is offline");
    expect(isTillBridgeRefusal(e)).toBe(false);
  });

  it("uses the fallback for an empty body or unknown JSON", () => {
    expect(tillBridgeErrorFromBody(502, "", "Bridge returned HTTP 502").message).toBe(
      "Bridge returned HTTP 502",
    );
    const other = tillBridgeErrorFromBody(400, '{"error":"something-else"}', "fallback");
    expect(isTillBridgeRefusal(other)).toBe(false);
    expect(other.message).toBe('{"error":"something-else"}');
  });

  it("does not treat a not-approved code on another status as a site refusal", () => {
    const e = tillBridgeErrorFromBody(500, '{"error":"origin-not-approved"}', "fallback");
    expect(isTillBridgeRefusal(e)).toBe(false);
  });
});

describe("isTillBridgeRefusal", () => {
  it("ignores other errors", () => {
    expect(isTillBridgeRefusal(new Error("x"))).toBe(false);
    expect(isTillBridgeRefusal("origin-not-approved")).toBe(false);
    expect(isTillBridgeRefusal(null)).toBe(false);
  });
});
