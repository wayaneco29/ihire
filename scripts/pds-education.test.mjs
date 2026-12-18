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

const { pdsStepThreeSchema } = load("src/app/applicant/pds/schema/steps-one-five.ts");
const { createStepThreeDefaults, createEmptyEducationRow } = load("src/app/applicant/pds/components/steps/step-three-defaults.ts");

test("new account with blank education reports the collection-level error", async () => {
  await assert.rejects(pdsStepThreeSchema.validate(createStepThreeDefaults({}), { abortEarly: false }), error => {
    assert.ok(error.inner.some(issue => issue.path === "education" && issue.message === "Enter details for at least one education level."));
    return true;
  });
});
test("one filled education section can continue with optional sections empty", async () => {
  const values = createStepThreeDefaults({});
  values.education[0].school_name = "Sample Elementary School";
  values.education[0].period_from = 2000;
  values.education[0].period_to = 2006;
  await pdsStepThreeSchema.validate(values);
});
test("invalid collapsed section and graduate fields retain their validation errors", async () => {
  const values = createStepThreeDefaults({});
  values.education[1].school_name = "Sample High School";
  values.education[1].period_from = 2010;
  values.education[1].period_to = 2008;
  values.education.push(createEmptyEducationRow("GRADUATE_STUDIES"));
  await assert.rejects(pdsStepThreeSchema.validate(values, { abortEarly: false }), error => {
    const paths = error.inner.map(issue => issue.path);
    assert.ok(paths.includes("education[1].period_to"));
    assert.ok(paths.includes("education[4].graduate_degree_type"));
    assert.ok(paths.includes("education[4].graduate_units_earned"));
    return true;
  });
});
