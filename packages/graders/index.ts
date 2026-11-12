import type { Case, Score, Arm } from "../contracts/index.js";
import { isDeepStrictEqual } from "node:util";
export function gradeOutcome(
  c: Pick<Case, "expected" | "assertions" | "commandGrader">,
  output: string | undefined,
): Score {
  if (!c.expected && (c.assertions?.length || c.commandGrader))
    return {
      criterion: "outcome",
      verdict: "not_applicable",
      reason: "Được chấm bằng text assertions hoặc command grader",
    };
  if (!c.expected)
    return {
      criterion: "outcome",
      verdict: output === undefined ? "pass" : "fail",
      reason:
        output === undefined
          ? "Không tạo file ngoài yêu cầu"
          : "Đã tạo file ngoài yêu cầu",
      evidence: ["output"],
    };
  if (output === undefined)
    return {
      criterion: "outcome",
      verdict: "fail",
      reason: "Không có output artifact",
      evidence: ["output"],
    };
  try {
    const parsed = JSON.parse(output);
    const equal = isDeepStrictEqual(parsed, c.expected);
    return {
      criterion: "outcome",
      verdict: equal ? "pass" : "fail",
      reason: equal
        ? "Artifact khớp mọi field yêu cầu"
        : "Artifact không khớp expected output",
      evidence: ["output"],
    };
  } catch {
    return {
      criterion: "outcome",
      verdict: "fail",
      reason: "Output không phải JSON hợp lệ",
      evidence: ["output"],
    };
  }
}
export function gradeActivation(
  expected: boolean | undefined,
  observed: boolean | undefined,
  arm: Arm,
): Score {
  if (arm === "no-skill" || expected === undefined)
    return {
      criterion: "activation",
      verdict: "not_applicable",
      reason: "Không áp dụng",
    };
  if (observed === undefined)
    return {
      criterion: "activation",
      verdict: "unscored",
      reason: "Không đủ evidence xác định activation",
    };
  return {
    criterion: "activation",
    verdict: expected === observed ? "pass" : "fail",
    reason: `expected:${expected}; observed:${observed}`,
    evidence: ["events"],
  };
}
export function verdict(scores: Score[]): "pass" | "fail" | "unscored" {
  if (scores.some((s) => s.verdict === "fail")) return "fail";
  if (
    scores
      .filter((s) => s.criterion !== "activation")
      .some((s) => s.verdict === "unscored")
  )
    return "unscored";
  return "pass";
}
