import test from "node:test";
import assert from "node:assert/strict";
import { verifyDependencyAudit } from "./verify-dependencies.mjs";

const exception = { id: "GHSA-vfj7-8cjw-p6xm", package: "braces", version: "3.0.3", severity: "high", expires: "2026-11-10", reason: "Verified build-only dependency" };
const lock = { packages: { "node_modules/braces": { version: "3.0.3" } } };
const advisory = { name: "braces", severity: "high", url: `https://github.com/advisories/${exception.id}` };
const report = { auditReportVersion: 2, metadata: { vulnerabilities: { high: 2, critical: 0, info: 0, low: 0, moderate: 0, total: 2 } }, vulnerabilities: { braces: { severity: "high", via: [advisory] }, parent: { severity: "high", via: ["braces"] } } };
const now = new Date("2026-10-10T00:00:00Z");
test("expired exception fails even after advisory disappears", () => assert.throws(() => verifyDependencyAudit({ ...report, vulnerabilities: {} }, lock, [exception], new Date("2026-11-10T00:00:00Z")), /expired/));
test("aggregate downgrade cannot hide an unknown critical source", () => {
  const downgraded = { ...report, metadata: { vulnerabilities: { high: 0, critical: 0, info: 0, low: 1, moderate: 0, total: 1 } }, vulnerabilities: { braces: { severity: "low", via: [{ ...advisory, severity: "critical", url: "https://github.com/advisories/GHSA-new-risk-here" }] } } };
  assert.throws(() => verifyDependencyAudit(downgraded, lock, [exception], now), /Unaccepted/);
});
