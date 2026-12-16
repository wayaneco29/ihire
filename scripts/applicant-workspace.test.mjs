import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";

const require = createRequire(import.meta.url);
function loadModule(path, overrides = {}, globals = {}) {
  const { outputText } = ts.transpileModule(
    readFileSync(new URL(path, import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } },
  );
  const loaded = { exports: {} };
  runInNewContext(outputText, {
    module: loaded, exports: loaded.exports,
    require: (name) => overrides[name] ?? require(name),
    ...globals,
  });
  return loaded.exports;
}

const { ApplicationProgress } = loadModule("../src/components/ui/ApplicationProgress.tsx");
const { matchesDocumentStatusFilter } = loadModule("../src/utils/document-status-filter.ts");
const applicationGuidance = loadModule("../src/utils/applicant-application-guidance.ts");
const { ApplicationOverview } = loadModule("../src/app/applicant/applications/[id]/components/ApplicationOverview.tsx", {
  "next/link": { default: ({ children, ...props }) => createElement("a", props, children), __esModule: true },
  "@/components/ui/WorkflowStatusTag": { WorkflowStatusTag: ({ status }) => createElement("span", null, status) },
  "@/utils/format-date": { formatDate: () => "Dec 15, 2026" },
  "@/utils/philippine-time": { formatPhilippineDateTime: () => "Dec 16, 2026, 9:00 AM" },
  "@/utils/applicant-application-guidance": applicationGuidance,
});
function renderOverview(overrides = {}) {
  return renderToStaticMarkup(createElement(ApplicationOverview, {
    applicationId: "application", jobId: "job", status: "SUBMITTED", reason: null,
    position: "Teacher I", school: "Example school", schoolDetails: null,
    appliedAt: "2026-12-15T00:00:00Z", evaluationAt: "2026-12-16T01:00:00Z",
    nowMs: Date.parse("2026-12-15T00:00:00Z"), canResubmit: false, specialOrder: "pending",
    ...overrides,
  }));
}
test("application overview only offers resubmission for eligible rejected applications", () => {
  assert.ok(renderOverview({ status: "REJECTED", canResubmit: true }).includes("Resubmit application"));
  for (const status of ["SUBMITTED", "UNDER_EVALUATION", "ASSESSMENT_SCORED", "QUALIFIED", "HIRED", "NOT_SELECTED", "NOT_QUALIFIED"]) {
    assert.ok(!renderOverview({ status, canResubmit: true }).includes("Resubmit application"));
    assert.ok(applicationGuidance.getApplicantApplicationGuidance(status, false).nextStep.length > 0);
  }
  assert.ok(!renderOverview({ status: "REJECTED" }).includes("Resubmit application"));
});
test("application overview distinguishes scheduled, past and missing evaluations", () => {
  assert.ok(renderOverview().includes("Upcoming evaluation"));
  const past = renderOverview({ nowMs: Date.parse("2026-12-17T00:00:00Z") });
  assert.ok(past.includes("Evaluation start date"));
  assert.ok(!past.includes("Upcoming evaluation"));
  assert.ok(renderOverview({ evaluationAt: null }).includes("No evaluation date has been announced"));
  assert.ok(!renderOverview({ status: "HIRED" }).includes("Upcoming evaluation"));
});
test("Special Order download is shown only when available for a hired applicant", () => {
  assert.ok(renderOverview({ status: "HIRED", specialOrder: "available" }).includes("Download Special Order"));
  assert.ok(!renderOverview({ status: "HIRED", specialOrder: "pending" }).includes("Download Special Order"));
  assert.ok(renderOverview({ status: "HIRED", specialOrder: "unavailable" }).includes("could not be checked"));
  assert.ok(!renderOverview({ status: "QUALIFIED", specialOrder: "available" }).includes("Download Special Order"));
});
test("certificate filters separate corrections, unsubmitted uploads, and reviewer work", () => {
  for (const status of ["PENDING", "FOR_REVIEW", "VERIFIED", "REJECTED", "FOR_RESUBMISSION"]) {
    assert.equal(matchesDocumentStatusFilter(status, "ALL"), true);
    assert.equal(matchesDocumentStatusFilter(status, "FOR_REVIEW"), status === "FOR_REVIEW");
    assert.equal(matchesDocumentStatusFilter(status, "PENDING"), status === "PENDING");
    assert.equal(matchesDocumentStatusFilter(status, "NEEDS_CORRECTION"), ["REJECTED", "FOR_RESUBMISSION"].includes(status));
  }
});
test("unsuccessful outcomes keep their distinct labels in both progress views", () => {
  for (const variant of ["segments", "milestones"]) {
    for (const [status, label] of [["NOT_QUALIFIED", "Not qualified"], ["REJECTED", "Rejected"], ["NOT_SELECTED", "Not selected"]]) {
      const html = renderToStaticMarkup(createElement(ApplicationProgress, { status, variant }));
      assert.ok(html.includes(label));
      if (status === "NOT_QUALIFIED") assert.ok(!html.includes("Rejected"));
    }
  }
});

test("workspace refresh pauses while hidden or editing and cleans up its listeners", () => {
  for (const pathname of ["/applicant/dashboard", "/applicant/pds"]) {
    const effects = [];
    const callbacks = new Map();
    let now = 10_000;
    let refreshes = 0;
    const document = {
      visibilityState: "visible", activeElement: null,
      querySelector: () => null,
      addEventListener: (name, fn) => callbacks.set(name, fn),
      removeEventListener: (name) => callbacks.delete(name),
    };
    const window = {
      setTimeout: (fn) => { callbacks.set("initial", fn); return "initial"; },
      setInterval: (fn) => { callbacks.set("interval", fn); return "interval"; },
      clearTimeout: (id) => callbacks.delete(id), clearInterval: (id) => callbacks.delete(id),
      addEventListener: document.addEventListener, removeEventListener: document.removeEventListener,
    };
    const { ApplicantWorkspaceRefresh } = loadModule("../src/app/applicant/components/ApplicantWorkspaceRefresh.tsx", {
      react: {
        useEffect: (fn) => effects.push(fn), useRef: (current) => ({ current }),
        useTransition: () => [false, (fn) => fn()],
      },
      "next/navigation": { usePathname: () => pathname, useRouter: () => ({ refresh: () => refreshes++ }) },
      "@/context/NotificationContext": { useNotifications: () => ({ refreshNotifications: async () => {} }) },
    }, { document, window, navigator: { onLine: true }, Date: { now: () => now } });
    ApplicantWorkspaceRefresh();
    const cleanups = effects.map((fn) => fn());
    callbacks.get("initial")();
    const expected = pathname.endsWith("/pds") ? 0 : 1;
    assert.equal(refreshes, expected);
    now += 30_000;
    document.visibilityState = "hidden";
    callbacks.get("interval")();
    assert.equal(refreshes, expected);
    document.visibilityState = "visible";
    document.activeElement = { closest: () => true };
    callbacks.get("focus")();
    assert.equal(refreshes, expected);
    document.activeElement = null;
    callbacks.get("focus")();
    assert.equal(refreshes, expected * 2);
    cleanups.forEach((cleanup) => cleanup?.());
    assert.equal(callbacks.size, 0);
  }
});

const id = "11111111-1111-4111-8111-111111111111";
for (const [action, input] of [
  ["submitSchoolCriterionScore", { applicationId: id, criterionId: id, points: 10 }],
  ["submitSchoolHeadDecision", { applicationId: id, result: "QUALIFIED", remarks: "" }],
  ["submitSchoolPhysicalDocumentFinding", { applicationId: id, documentId: id, finding: "LEGITIMATE", remarks: "" }],
]) {
  test(`${action} invalidates all applicant pages after success, but not failure`, async () => {
    for (const succeeds of [true, false]) {
      const invalidated = [];
      const actions = loadModule("../src/app/school-work/applications/actions.ts", {
        "next/cache": { revalidatePath: (...args) => invalidated.push(args) },
        "@/lib/auth/server": { getSchoolWorkspaceContext: async () => ({
          isHead: true,
          supabase: { rpc: async () => ({ error: succeeds ? null : { message: "failure" } }) },
        }) },
      });
      const result = await actions[action](input);
      assert.equal(result.success, succeeds);
      assert.equal(invalidated.some(([path, type]) => path === "/applicant" && type === "layout"), succeeds);
    }
  });
}

test("application list shows current statuses before qualification too", () => {
  const { ApplicationList } = loadModule("../src/app/applicant/applications/components/ApplicationList.tsx", {
    "next/link": { default: ({ children }) => children, __esModule: true },
    "@/components/ui/EmptyState": { EmptyState: () => null },
    "@/components/ui/ApplicationProgress": { ApplicationProgress: () => null },
    "@/components/ui/WorkflowStatusTag": { WorkflowStatusTag: ({ status }) => createElement("span", null, status) },
    "@/utils/format-date": { formatDate: () => "date" },
    "@/utils/philippine-time": { formatPhilippineDateTime: () => "date" },
  });
  for (const status of ["SUBMITTED", "UNDER_EVALUATION", "ASSESSMENT_SCORED", "HIRED"]) {
    const html = renderToStaticMarkup(createElement(ApplicationList, { applications: [{
      id, jobId: id, status, applied_at: "2026-12-15", evaluation_scheduled_at: null,
      jobTitle: "Teacher", positionLabel: "Teacher I",
    }] }));
    assert.ok(html.includes(status));
  }
});
