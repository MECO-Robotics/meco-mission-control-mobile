import type { QaFinding, QaReport, TestResult } from "../domain";

// TypeScript checks the optional evidence fields consumed from the bootstrap contract.
export const qaEvidence = {
  targetRevisions: { "part-1": "revision-4" }, inspectedPartInstanceIds: ["instance-1"], reviewOrder: 3,
  needsReverification: false, followUpTaskId: null, followUpRiskId: "risk-1",
} satisfies Partial<QaReport>;

export const testEvidence = {
  createdAt: "2026-10-02", observedAt: "2026-10-01", verificationOrder: 4,
  targetRevisions: { "part-1": "revision-4" }, inspectedPartInstanceIds: ["instance-1"], needsReverification: false,
} satisfies Partial<TestResult>;

export const retestEvidence = {
  operationId: "op-1", sourceType: "qa", result: "pass", notes: "Secure", reviewedAt: "2026-10-03",
  reviewedById: "mentor-1", order: 1, verificationOrder: 5, targetRevisions: { "part-1": "revision-4" },
  inspectedPartInstanceIds: ["instance-1"], supersedesId: "retest-old",
} satisfies NonNullable<QaFinding["retests"]>[number];
