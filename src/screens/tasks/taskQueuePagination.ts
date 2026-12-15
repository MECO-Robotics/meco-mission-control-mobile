import type { TaskQueueSection } from "../../data/taskQueueOrdering";

export function getVisibleTaskQueueSections(
  sections: TaskQueueSection[],
  page: { start: number; end: number },
): (TaskQueueSection & { totalTasks: number })[] {
  let sectionOffset = 0;

  return sections.map((section) => {
    const start = sectionOffset;
    sectionOffset += section.tasks.length;

    return {
      ...section,
      totalTasks: section.tasks.length,
      tasks: section.tasks.slice(
        Math.max(0, page.start - start),
        Math.max(0, page.end - start),
      ),
    };
  });
}
