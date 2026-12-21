import type { PlatformBootstrapPayload, QaReport, QaRequest, Task } from "../types/domain";

function ensureArray<T>(value: T[] | undefined | null): T[] {
  return Array.isArray(value) ? value : [];
}

function readCollections(payload: Partial<PlatformBootstrapPayload> = {}) {
  return {
    members: ensureArray(payload.members),
    subsystems: ensureArray(payload.subsystems),
    seasons: ensureArray(payload.seasons),
    projects: ensureArray(payload.projects),
    workTypes: ensureArray(payload.workTypes),
    responsibleGroups: ensureArray(payload.responsibleGroups),
    workstreams: ensureArray(payload.workstreams),
    vendors: ensureArray(payload.vendors),
    mechanisms: ensureArray(payload.mechanisms),
    tasks: ensureArray(payload.tasks),
    taskDependencies: ensureArray(payload.taskDependencies),
    events: ensureArray(payload.events),
    meetings: ensureArray(payload.meetings),
    attendanceRecords: ensureArray(payload.attendanceRecords),
    milestones: ensureArray(payload.milestones),
    workLogs: ensureArray(payload.workLogs),
    materials: ensureArray(payload.materials),
    materialTransactions: ensureArray(payload.materialTransactions),
    manufacturingProcesses: ensureArray(payload.manufacturingProcesses),
    purchaseItems: ensureArray(payload.purchaseItems),
    partDefinitions: ensureArray(payload.partDefinitions),
    partInstances: ensureArray(payload.partInstances),
    risks: ensureArray(payload.risks),
    reports: ensureArray(payload.reports),
    qaFindings: ensureArray(payload.qaFindings),
    artifacts: ensureArray(payload.artifacts),
    qaRequests: ensureArray(payload.qaRequests),
  };
}

export function createWorkspaceState() {
  let snapshot = readCollections();
  const listeners = new Set<() => void>();

  function publish(next: typeof snapshot) {
    snapshot = next;
    listeners.forEach((listener) => listener());
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    replaceFromBootstrap(payload: PlatformBootstrapPayload) {
      const next = readCollections(payload);
      publish(next);
      return next;
    },
    clear() {
      publish(readCollections());
    },
    receiveQaRequest({ item, task }: { item: QaRequest; task: Task | null }) {
      publish({
        ...snapshot,
        tasks: task ? snapshot.tasks.map((current) => current.id === task.id ? task : current) : snapshot.tasks,
        qaRequests: [item, ...snapshot.qaRequests.filter((request) => request.id !== item.id)],
      });
    },
    receiveQaReport(item: QaReport, linkedRequestId?: string) {
      publish({
        ...snapshot,
        reports: [item, ...snapshot.reports.filter((report) => report.id !== item.id)],
        qaRequests: linkedRequestId && item.status === "reviewed"
          ? snapshot.qaRequests.filter((request) => request.id !== linkedRequestId)
          : snapshot.qaRequests,
      });
    },
  };
}
