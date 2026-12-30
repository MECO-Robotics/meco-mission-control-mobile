import { load } from "js-yaml";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { spawnSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
const workflowsDirectory = path.join(root, ".github", "workflows");

async function readWorkflow(name) {
  return load(await readFile(path.join(workflowsDirectory, name), "utf8"));
}

async function workflows() {
  const files = (await readdir(workflowsDirectory)).filter((name) => /\.ya?ml$/.test(name));
  return Promise.all(files.map(async (name) => [name, await readWorkflow(name)]));
}

test("third-party actions and reusable workflows are pinned to commit SHAs", async () => {
  for (const [name, workflow] of await workflows()) {
    for (const job of Object.values(workflow.jobs)) {
      for (const { uses } of [job, ...(job.steps ?? [])]) {
        if (uses && !uses.startsWith("./")) assert.match(uses, /@[0-9a-f]{40}$/, name);
      }
    }
  }
});

function usesSecrets(value) {
  if (typeof value === "string") {
    // GitHub expressions allow braces inside single-quoted strings.
    const expressions = value.matchAll(/\$\{\{((?:[^'}]|}(?!})|'(?:''|[^'])*')*)}}/g);
    for (const [, expression] of expressions) {
      const code = expression.replace(/'(?:''|[^'])*'/g, " ");
      if (/(?:^|[^\w.\s])\s*secrets\b/i.test(code)) return true;
    }
    return false;
  }
  return value != null && typeof value === "object" && Object.entries(value).some(
    ([key, child]) => key.toLowerCase() === "secrets" || usesSecrets(child),
  );
}

test("pull requests cannot access repository secrets", async () => {
  for (const [name, workflow] of await workflows()) {
    const triggers = typeof workflow.on === "string" ? [workflow.on] : Array.isArray(workflow.on) ? workflow.on : Object.keys(workflow.on);
    if (!triggers.some((event) => ["pull_request", "pull_request_target"].includes(event))) continue;
    assert.equal(usesSecrets(workflow.jobs), false, name);
    assert.equal(usesSecrets(workflow.env ?? {}), false, name);
  }
});

test("release credentials stay in approved build steps and only publication may write", async () => {
  const release = await readWorkflow("mobile-release.yml");
  const { build, publish } = release.jobs;
  assert.deepEqual(release.permissions, { contents: "read" });
  assert.equal(build.environment, "production");
  assert.equal(publish.environment, "production");
  assert.deepEqual(publish.permissions, { contents: "write" });
  assert.equal(usesSecrets(release.env ?? {}), false);
  for (const [id, job] of Object.entries(release.jobs)) {
    if (id !== "publish") assert.deepEqual(job.permissions ?? release.permissions, { contents: "read" }, id);
    if (id !== "build") assert.equal(usesSecrets(job), false, id);
  }
  const { steps, ...buildSettings } = build;
  assert.equal(usesSecrets(buildSettings), false);
  const install = steps.findIndex(({ run }) => run?.trim() === "npm ci");
  assert.ok(install >= 0, "dependency installation is required");
  for (const [index, { env, ...step }] of steps.entries()) {
    assert.equal(usesSecrets(step), false);
    if (usesSecrets(env)) {
      assert.ok(index > install && step.run && !step.uses, "release secrets belong to shell steps after npm ci");
    }
  }
});

test("bootstrap verification never falls back from the selected remote revision", () => {
  for (const branch of ["missing-revision", "development"]) {
    const result = spawnSync(process.execPath, ["--input-type=module", "--eval", `
      globalThis.fetch = async (url) => { console.log("FETCH " + url); return new Response("missing", { status: 404 }); };
      await import("./scripts/verify-bootstrap-contract.mjs");
    `], { cwd: root, encoding: "utf8", env: {
      ...process.env, CI: "true", PLATFORM_BOOTSTRAP_CONTRACT_SOURCE_PATH: "",
      PLATFORM_BOOTSTRAP_CONTRACT_URL: "https://example.test/%s/contract.json",
      PLATFORM_BOOTSTRAP_CONTRACT_BRANCH: branch,
    } });
    assert.equal(result.status, 1);
    assert.deepEqual(result.stdout.trim().split("\n"), [`FETCH https://example.test/${branch}/contract.json`]);
  }
});

test("promotion carries forward unchanged jobs only within the latest successful run", async () => {
  const workflow = await readWorkflow("ci.yml");
  const block = workflow.jobs["cross-repo-production-gate"].steps.find(({ run }) => run?.includes("const promotionSourceRef")).run;
  const script = block.match(/node <<'NODE'\n([\s\S]*?)\n\s*NODE/)[1];
  async function evaluate(attempts) {
    const fetch = async (url) => {
      let data;
      if (url.endsWith("/branches/development")) data = { commit: { sha: "abc" } };
      else if (url.includes("/workflows/ci.yml/runs?")) data = { workflow_runs: [
        { id: 42, status: "completed", conclusion: "success", run_attempt: attempts.length, head_sha: "abc" },
      ] };
      else {
        const attempt = Number(url.match(/\/runs\/42\/attempts\/(\d+)\/jobs/)[1]);
        data = { jobs: Object.entries(attempts[attempt - 1]).map(([name, conclusion]) => ({ name, conclusion })) };
      }
      return { ok: true, json: async () => data };
    };
    await runInNewContext(`(async () => { ${script} })()`, { fetch, process: { env: {} }, console });
  }
  await evaluate([{ "ci-validate": "success", "snapshot-validate": "failure" }, { "snapshot-validate": "success" }]);
  await assert.rejects(evaluate([{ "ci-validate": "success", "snapshot-validate": "success" }, { "snapshot-validate": "skipped" }]), /snapshot-validate/);
  await assert.rejects(evaluate([{ "snapshot-validate": "success" }]), /ci-validate/);
});

test("production OTA requires manual dispatch and skips native release publication", async () => {
  const release = await readWorkflow("mobile-release.yml");
  assert.equal(release.on.workflow_dispatch.inputs.ota.default, false);
  const { build, publish } = release.jobs;
  const updates = build.steps.filter(({ run }) => run?.includes("eas update "));
  assert.equal(updates.length, 1);
  assert.equal(updates[0].env.EXPO_TOKEN, "${{ secrets.EXPO_TOKEN_OTA }}");
  assert.equal(updates[0].if, "github.event_name == 'workflow_dispatch' && inputs.ota");
  assert.match(updates[0].run, /--channel production --environment production --platform all/);
  for (const step of build.steps.filter(({ run }) => run?.includes("eas build "))) {
    assert.equal(step.if, "inputs.ota != true");
  }
  assert.equal(publish.if, "inputs.ota != true");
});
