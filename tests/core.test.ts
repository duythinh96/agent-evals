import { describe, it, expect } from "vitest";
import { parseSuite, parseRunInput } from "../packages/contracts/index.js";
import {
  buildPlan,
  aggregate,
  compareReports,
} from "../packages/core/index.js";
import { gradeOutcome, gradeActivation } from "../packages/graders/index.js";

const cases = Array.from({ length: 10 }, (_, i) => ({
  id: `c${i}`,
  name: `Case ${i}`,
  prompt: "Summarize input",
  expectedActivation: true,
  expected: { row_count: 3, total_cents: 1350 },
}));
export const suite = {
  id: "suite",
  name: "CSV suite",
  skillId: "skill",
  approved: true,
  cases,
};
export const skill = {
  id: "skill",
  name: "csv-summary",
  description: "Summarize CSV",
  content:
    "---\nname: csv-summary\ndescription: Summarize CSV\n---\nRead data.",
  hash: "abc",
  files: [],
  findings: [],
  createdAt: new Date().toISOString(),
};
describe("contracts and planning", () => {
  it("rejects unknown schema and duplicate case IDs", () => {
    expect(() => parseSuite({ ...suite, schemaVersion: 8 })).toThrow();
    expect(() =>
      parseSuite({ ...suite, cases: [cases[0], cases[0]] }),
    ).toThrow();
  });
  it("rejects empty suites and unsafe limits", () => {
    expect(() => parseSuite({ ...suite, cases: [] })).toThrow();
    expect(() =>
      parseRunInput({
        skillId: "skill",
        suiteId: "suite",
        mode: "benchmark",
        backend: "mock",
        repetitions: 0,
      }),
    ).toThrow();
  });
  it("quick check has three diagnostic trials and benchmark has sixty matched trials", () => {
    const quick = buildPlan(
      { skillId: "skill", suiteId: "suite", backend: "mock", mode: "quick" },
      skill,
      suite,
    );
    expect(quick.trials).toHaveLength(3);
    expect(quick.claimsLift).toBe(false);
    const b = buildPlan(
      {
        skillId: "skill",
        suiteId: "suite",
        backend: "mock",
        mode: "benchmark",
      },
      skill,
      suite,
    );
    expect(b.trials).toHaveLength(60);
    expect(new Set(b.trials.map((t) => t.id)).size).toBe(60);
  });
  it("freezes conditions, deterministic schedule and no secrets", () => {
    const a = buildPlan(
      {
        skillId: "skill",
        suiteId: "suite",
        backend: "mock",
        mode: "benchmark",
      },
      skill,
      suite,
    );
    const b = buildPlan(
      {
        skillId: "skill",
        suiteId: "suite",
        backend: "mock",
        mode: "benchmark",
      },
      skill,
      suite,
    );
    expect(a.trials.map((t) => [t.caseId, t.arm, t.repetition])).toEqual(
      b.trials.map((t) => [t.caseId, t.arm, t.repetition]),
    );
    cases[0].name = "Changed";
    expect(a.suite.cases[0].name).not.toBe("Changed");
    cases[0].name = "Case 0";
    expect(a.suiteHash).toBe(b.suiteHash);
  });
  it("live previews require model profile and budget for dispatch", () => {
    const p = buildPlan(
      { skillId: "skill", suiteId: "suite", backend: "codex", mode: "quick" },
      skill,
      suite,
    );
    expect(p.blockers).toContain("Chưa chọn provider profile");
    expect(p.blockers.some((x) => x.includes("ngân sách"))).toBe(true);
  });
});
describe("grading and measurement", () => {
  it("reports candidate quality separately from a failing no-skill baseline", () => {
    const r = aggregate(
      [
        {
          id: "a",
          caseId: "c",
          arm: "candidate",
          status: "pass",
          scores: [],
          durationMs: 1,
          costUsd: 0,
        },
        {
          id: "b",
          caseId: "c",
          arm: "no-skill",
          status: "fail",
          scores: [],
          durationMs: 1,
          costUsd: 0,
        },
      ] as any,
      2,
    );
    expect(r.successRate).toBe(1);
    expect(r.conclusion).toBe("pass");
    expect(r.liftPp).toBe(100);
  });
  it("checks artifacts instead of self-reported success", () => {
    expect(
      gradeOutcome(cases[0], '{"row_count":3,"total_cents":1350}').verdict,
    ).toBe("pass");
    expect(
      gradeOutcome(cases[0], '{"row_count":3,"total_cents":1}').verdict,
    ).toBe("fail");
    expect(gradeOutcome(cases[0], undefined).verdict).toBe("fail");
  });
  it("rejects extra keys and invalid JSON", () => {
    expect(
      gradeOutcome(cases[0], '{"row_count":3,"total_cents":1350,"extra":true}')
        .verdict,
    ).toBe("fail");
    expect(gradeOutcome(cases[0], "done")).toMatchObject({ verdict: "fail" });
  });
  it("unknown activation is not a negative or a false pass", () => {
    expect(gradeActivation(true, undefined, "candidate").verdict).toBe(
      "unscored",
    );
    expect(gradeActivation(true, true, "no-skill").verdict).toBe(
      "not_applicable",
    );
    expect(gradeActivation(false, true, "candidate").verdict).toBe("fail");
  });
  it("keeps infra and unscored outside scored denominator", () => {
    const results: any[] = [
      { status: "pass", arm: "candidate", caseId: "1" },
      { status: "pass", arm: "candidate", caseId: "2" },
      { status: "fail", arm: "candidate", caseId: "3" },
      { status: "infra_error", arm: "candidate", caseId: "4" },
      { status: "unscored", arm: "candidate", caseId: "5" },
    ];
    const r = aggregate(results, 5);
    expect(r.scored).toBe(3);
    expect(r.successRate).toBeCloseTo(2 / 3);
    expect(r.coverage).toBe(0.6);
    expect(r.costUsd).toBeNull();
  });
  it("does not compare unlike suites", () => {
    expect(() =>
      compareReports(
        { suiteHash: "a", results: [] } as any,
        { suiteHash: "b", results: [] } as any,
      ),
    ).toThrow();
  });
});

it("does not invent candidate quality from baseline-only evidence", () => {
  const m = aggregate(
    [
      { id: "b", caseId: "c", arm: "no-skill", status: "pass", scores: [] },
    ] as any,
    1,
  );
  expect(m.successRate).toBeNull();
  expect(m.conclusion).toBe("inconclusive");
});
it("excludes unlabeled and previous-arm activation from candidate confusion counts", () => {
  const results = [
    {
      arm: "candidate",
      activation: true,
      scores: [gradeActivation(undefined, true, "candidate")],
    },
    {
      arm: "previous",
      activation: true,
      scores: [gradeActivation(false, true, "previous")],
    },
    {
      arm: "candidate",
      activation: true,
      scores: [gradeActivation(true, true, "candidate")],
    },
  ].map((r, i) => ({ ...r, id: String(i), caseId: String(i), status: "pass" }));
  const m = aggregate(results as any, 3);
  expect(m.activation.fp).toBe(0);
  expect(m.activation.tp).toBe(1);
  expect(m.activation.precision).toBe(1);
});
