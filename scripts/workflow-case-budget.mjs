import { tap } from "node:test/reporters";

async function* checkBudget(events) {
  let cases = 0;
  for await (const event of events) {
    if ((event.type === "test:pass" || event.type === "test:fail") && event.data.details.type !== "suite") {
      cases++;
    }
    yield event;
  }
  if (cases > 8) throw new Error(`Mobile workflow test budget exceeded: ${cases} cases (limit 8).`);
}

export default async function* report(events) {
  yield* tap(checkBudget(events));
}
