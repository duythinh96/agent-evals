import { createHash, randomUUID } from "node:crypto";
import {
  parseRunInput,
  parseSuite,
  type Plan,
  type Skill,
  type Suite,
  type Result,
  type Metrics,
  type Run,
} from "../contracts/index.js";
export const hash = (v: unknown) =>
  createHash("sha256")
    .update(typeof v === "string" ? v : JSON.stringify(v))
    .digest("hex");
export function buildPlan(
  raw: unknown,
  skill: Skill,
  suiteInput: unknown,
  previous?: Skill,
): Plan {
  const input = parseRunInput(raw),
    suite = structuredClone(parseSuite(suiteInput));
  if (suite.skillId !== skill.id) throw Error("Suite không thuộc skill này");
  let selected = input.caseIds
    ? suite.cases.filter((c) => input.caseIds!.includes(c.id))
    : suite.cases;
  if (input.caseIds && selected.length !== new Set(input.caseIds).size)
    throw Error("Case không tồn tại");
  if (input.mode === "quick") selected = selected.slice(0, 3);
  if (!selected.length) throw Error("Chưa chọn test case");
  const reps = input.mode === "quick" ? 1 : (input.repetitions ?? 3);
  const arms: ("candidate" | "no-skill" | "previous")[] =
    input.mode === "quick" ? ["candidate"] : ["candidate", "no-skill"];
  if (input.previousSkillId) {
    if (!previous) throw Error("Không tìm thấy phiên bản trước");
    if (previous.name !== skill.name)
      throw Error("Phiên bản trước phải cùng tên skill");
    arms.push("previous");
  }
  const trials = [];
  let n = input.seed >>> 0;
  const rnd = () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
  for (const c of selected)
    for (let r = 0; r < reps; r++) {
      const shuffled = [...arms];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      for (const arm of shuffled)
        trials.push({ id: randomUUID(), caseId: c.id, arm, repetition: r });
    }
  const blockers: string[] = [];
  if (skill.findings.some((f) => f.severity === "error"))
    blockers.push("Skill có lỗi cấu trúc");
  if (input.backend !== "mock") {
    if (!input.profileId) blockers.push("Chưa chọn provider profile");
    if (!input.model) blockers.push("Chưa chọn model");
    if (!input.budgetUsd) blockers.push("Chưa đặt ngân sách");
    if (!suite.approved) blockers.push("Bộ test chưa được duyệt");
  }
  const suiteHash = hash(suite),
    fingerprint = {
      input: { ...input, previewHash: undefined },
      skillHash: skill.hash,
      suiteHash,
      previousHash: previous?.hash,
    };
  return {
    input,
    hash: hash(fingerprint),
    skill: structuredClone(skill),
    suite,
    suiteHash,
    previous: previous && structuredClone(previous),
    trials,
    blockers,
    claimsLift: input.mode === "benchmark",
    estimate: {
      maxTrials: trials.length,
      costUsd: input.backend === "mock" ? 0 : null,
    },
    createdAt: new Date().toISOString(),
  };
}
export function aggregate(results: Result[], scheduled: number): Metrics {
  const scored = results.filter(
      (r) => r.status === "pass" || r.status === "fail",
    ),
    passed = scored.filter((r) => r.status === "pass").length;
  const arms: Metrics["arms"] = {};
  for (const arm of ["candidate", "no-skill", "previous"]) {
    const a = scored.filter((r) => r.arm === arm);
    if (a.length)
      arms[arm] = {
        passed: a.filter((r) => r.status === "pass").length,
        scored: a.length,
        rate: a.filter((r) => r.status === "pass").length / a.length,
      };
  }
  const pairs: number[] = [];
  for (const id of new Set(scored.map((r) => r.caseId))) {
    const a = results.filter((r) => r.caseId === id && r.arm === "candidate"),
      b = results.filter((r) => r.caseId === id && r.arm === "no-skill");
    if (
      !a.length ||
      a.length !== b.length ||
      [...a, ...b].some((r) => !["pass", "fail"].includes(r.status))
    )
      continue;
    pairs.push(
      a.filter((r) => r.status === "pass").length / a.length -
        b.filter((r) => r.status === "pass").length / b.length,
    );
  }
  const activation = {
    tp: 0,
    fp: 0,
    fn: 0,
    tn: 0,
    unknown: 0,
    precision: null as number | null,
    recall: null as number | null,
  };
  for (const r of results.filter((r) => r.arm === "candidate")) {
    const s = r.scores?.find((s) => s.criterion === "activation");
    if (s?.verdict === "not_applicable") continue;
    if (!s || s.verdict === "unscored") {
      activation.unknown++;
      continue;
    }
    const expected = s.reason.startsWith("expected:true");
    if (r.activation === true) expected ? activation.tp++ : activation.fp++;
    else if (r.activation === false)
      expected ? activation.fn++ : activation.tn++;
  }
  activation.precision =
    activation.tp + activation.fp
      ? activation.tp / (activation.tp + activation.fp)
      : null;
  activation.recall =
    activation.tp + activation.fn
      ? activation.tp / (activation.tp + activation.fn)
      : null;
  const coverage = scheduled ? scored.length / scheduled : 0;
  return {
    scheduled,
    scored: scored.length,
    passed,
    failed: scored.length - passed,
    errors: results.filter(
      (r) => r.status === "infra_error" || r.status === "agent_limit",
    ).length,
    unscored: results.filter((r) => r.status === "unscored").length,
    coverage,
    successRate: arms.candidate?.rate ?? null,
    costUsd:
      results.length &&
      results.every((r) => r.costUsd !== null && r.costUsd !== undefined)
        ? results.reduce((s, r) => s + r.costUsd!, 0)
        : null,
    durationMs: results.reduce((s, r) => s + (r.durationMs ?? 0), 0),
    arms,
    liftPp: pairs.length
      ? (pairs.reduce((s, v) => s + v, 0) / pairs.length) * 100
      : null,
    pairedCases: pairs.length,
    conclusion:
      coverage < 0.95 || !arms.candidate
        ? "inconclusive"
        : scored.some((r) => r.arm === "candidate" && r.status === "fail")
          ? "fail"
          : "pass",
    activation,
    ci: bootstrap(pairs),
  };
}
function bootstrap(pairs: number[]) {
  if (pairs.length < 20) return null;
  let n = 42;
  const means = [];
  for (let k = 0; k < 10000; k++) {
    let total = 0;
    for (let i = 0; i < pairs.length; i++) {
      n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
      total += pairs[Math.floor((n / 4294967296) * pairs.length)];
    }
    means.push((total / pairs.length) * 100);
  }
  means.sort((a, b) => a - b);
  return { low: means[250], high: means[9750] };
}
export function compareReports(a: Run | any, b: Run | any) {
  const ah = a.suiteHash ?? a.plan?.suiteHash,
    bh = b.suiteHash ?? b.plan?.suiteHash;
  if (ah !== bh)
    throw Error("Không thể so sánh matched: bộ test khác phiên bản");
  if (
    a.plan &&
    b.plan &&
    hash({
      ...a.plan.input,
      skillId: undefined,
      previousSkillId: undefined,
      previewHash: undefined,
    }) !==
      hash({
        ...b.plan.input,
        skillId: undefined,
        previousSkillId: undefined,
        previewHash: undefined,
      })
  )
    throw Error("Khác cấu hình model/host/budget hoặc trial");
  return {
    candidate: a.id,
    baseline: b.id,
    deltaPp:
      a.metrics?.successRate != null && b.metrics?.successRate != null
        ? (a.metrics.successRate - b.metrics.successRate) * 100
        : null,
  };
}
