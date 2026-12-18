import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);
const cache = new Map();
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file);
  const loadedModule = { exports: {} };
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  runInNewContext(outputText, { module: loadedModule, exports: loadedModule.exports, require: (name) => {
    if (name.startsWith("@/") || name.startsWith(".")) {
      const base = name.startsWith("@/") ? path.resolve("src", name.slice(2)) : path.resolve(path.dirname(file), name);
      if (existsSync(base + ".ts")) return load(base + ".ts");
    }
    return require(name);
  } });
  cache.set(file, loadedModule.exports);
  return loadedModule.exports;
}
const { postingSchema, postingDraftSchema } = load("src/app/hr/postings/schema.ts");
const { postingDeadlineToIso, postingDeadlineInput } = load("src/utils/posting-deadline.ts");
const draft = { title: "Teacher recruitment", description: "", requirements: [""], slots: 1,
  deadline: "", evaluationScheduledAt: "", status: "DRAFT", positionIds: [], scoring: [], minimumScores: [] };

test("an unfinished draft saves without positions, description, requirements or deadline", async () => {
  const result = await postingDraftSchema.validate(draft);
  assert.equal(result.title, draft.title);
  assert.equal(result.positionIds.length, 0);
  assert.equal(result.description, "");
});
test("drafts still reject invalid titles and unsafe values", async () => {
  for (const invalid of [{ title: "" }, { slots: -1 }, { deadline: "invalid" }, { positionIds: ["bad-id"] }]) {
    await assert.rejects(postingDraftSchema.validate({ ...draft, ...invalid }));
  }
});
test("publishing cannot use the relaxed draft requirements", async () => {
  await assert.rejects(postingSchema.validate({ ...draft, status: "OPEN" }));
  const filled = { ...draft, description: "A teaching position at the division.", requirements: ["Submitted PDS"],
    hiringTrack: "TEACHING", positionIds: ["11111111-1111-4111-8111-111111111111"], deadline: "2027-01-15T17:00" };
  await postingSchema.validate({ ...filled, status: "OPEN" });
  for (const missing of [{ description: "" }, { requirements: [] }, { deadline: "" }, { positionIds: [] }]) {
    await assert.rejects(postingSchema.validate({ ...filled, ...missing, status: "OPEN" }));
  }
});
test("posting deadlines use Philippine time and round trip without browser timezone drift", () => {
  assert.equal(postingDeadlineToIso("2027-01-15T17:30"), "2027-01-15T09:30:00.000Z");
  assert.equal(postingDeadlineInput("2027-01-15T09:30:00Z"), "2027-01-15T17:30");
  assert.equal(postingDeadlineToIso("2027-01-01T00:00"), "2026-12-31T16:00:00.000Z");
  assert.equal(postingDeadlineInput("2027-01-15T17:30"), "2027-01-15T17:30");
  for (const value of ["2027-02-30T12:00", "2027-01-15T25:00", "invalid"]) {
    assert.throws(() => postingDeadlineToIso(value));
  }
});
