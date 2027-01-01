import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export function otaDue(head, firstPush, read, weekly) {
  const threshold = weekly ? 1 : 12;
  const { workflow_runs: runs } = read(`actions/workflows/ci.yml/runs?branch=main&event=push&per_page=${threshold}`);
  if (runs.length < threshold || runs[0].head_sha !== head || runs[0].conclusion !== "success") return false;
  for (const [index, run] of runs.entries()) {
    const { check_runs: checks } = read(`commits/${run.head_sha}/check-runs?check_name=Production%20OTA&filter=all&per_page=100`);
    if (checks.some(check => check.app.slug === "github-actions" && check.conclusion === "success")) return false;
    if (run.head_sha === firstPush) return index + 1 >= threshold;
  }
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const firstPush = execFileSync("git", ["log", "--first-parent", "--diff-filter=A", "-1", "--format=%H", "--", "scripts/ota-cadence.mjs"], { encoding: "utf8" }).trim();
  const read = path => JSON.parse(execFileSync("gh", ["api", `repos/${process.env.GITHUB_REPOSITORY}/${path}`], { maxBuffer: 8 * 1024 * 1024 }));
  console.log(`due=${otaDue(process.env.GITHUB_SHA, firstPush, read, process.env.WEEKLY === "true")}`);
}
