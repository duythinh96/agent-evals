import { z } from "zod";
const safePath = z
  .string()
  .min(1)
  .max(300)
  .refine(
    (p) =>
      !p.startsWith("/") &&
      !p.includes("\\") &&
      !p.split("/").some((s) => s === ".." || s === "." || !s),
    "Path must be relative and bounded",
  );
export const caseSchema = z
  .object({
    id: z.string().min(1).max(80),
    name: z.string().min(1).max(160),
    prompt: z.string().min(1).max(30000),
    expectedActivation: z.boolean().optional(),
    expected: z.record(z.string(), z.unknown()).optional(),
    input: z.string().max(500000).optional(),
    outputPath: safePath.default("result.json"),
    mode: z.enum(["auto", "explicit"]).default("auto"),
    fixtures: z
      .array(z.object({ path: safePath, content: z.string().max(500000) }))
      .max(20)
      .optional(),
    assertions: z
      .array(
        z.object({
          type: z.enum(["contains", "equals", "regex"]),
          value: z.string().min(1).max(2000),
        }),
      )
      .max(20)
      .optional(),
    commandGrader: z
      .object({
        command: z.array(z.string().max(10000)).min(1).max(30),
        timeoutSeconds: z.number().int().min(1).max(60).default(10),
      })
      .optional(),
  })
  .refine(
    (c) =>
      !c.fixtures ||
      new Set(c.fixtures.map((f) => f.path)).size === c.fixtures.length,
    "Duplicate fixture paths",
  );
export const suiteSchema = z
  .object({
    schemaVersion: z.literal(1).default(1),
    id: z.string().min(1),
    name: z.string().min(1).max(160),
    skillId: z.string(),
    approved: z.boolean().default(false),
    split: z.enum(["development", "holdout"]).default("development"),
    cases: z.array(caseSchema).min(1).max(200),
  })
  .refine(
    (s) => new Set(s.cases.map((c) => c.id)).size === s.cases.length,
    "Duplicate case IDs",
  );
export const runSchema = z.object({
  skillId: z.string(),
  suiteId: z.string(),
  mode: z.enum(["quick", "benchmark"]),
  backend: z.enum(["mock", "codex", "claude", "pi"]),
  profileId: z.string().optional(),
  model: z.string().max(200).optional(),
  budgetUsd: z.number().positive().max(10000).optional(),
  repetitions: z.number().int().min(1).max(10).optional(),
  caseIds: z.array(z.string()).optional(),
  previousSkillId: z.string().optional(),
  seed: z.number().int().default(42),
  timeoutSeconds: z.number().int().min(10).max(3600).default(120),
  previewHash: z.string().optional(),
  judgeProfileId: z.string().optional(),
});
export type Case = z.infer<typeof caseSchema>;
export type Suite = z.infer<typeof suiteSchema>;
export type RunInput = z.infer<typeof runSchema>;
export function parseSuite(v: unknown): Suite {
  return suiteSchema.parse(v);
}
export function parseRunInput(v: unknown): RunInput {
  return runSchema.parse(v);
}
export interface Skill {
  id: string;
  name: string;
  description: string;
  content: string;
  hash: string;
  files: { path: string; size: number; hash: string }[];
  findings: { severity: "error" | "warning" | "info"; message: string }[];
  createdAt: string;
}
export type Arm = "candidate" | "no-skill" | "previous";
export interface Trial {
  id: string;
  caseId: string;
  arm: Arm;
  repetition: number;
}
export interface Plan {
  runtime?: { imageDigest: string };
  providerSnapshot?: {
    provider: string;
    model: string;
    inputUsdPerMillion: number;
    outputUsdPerMillion: number;
    recordedAt: string;
  };
  judgeSnapshot?: {
    provider: string;
    model: string;
    inputUsdPerMillion: number;
    outputUsdPerMillion: number;
    recordedAt: string;
  };
  input: RunInput;
  hash: string;
  skill: Skill;
  suite: Suite;
  suiteHash: string;
  previous?: Skill;
  trials: Trial[];
  blockers: string[];
  claimsLift: boolean;
  estimate: { maxTrials: number; costUsd: number | null };
  createdAt: string;
}
export interface Score {
  criterion: string;
  verdict: "pass" | "fail" | "unscored" | "not_applicable";
  reason: string;
  evidence?: string[];
}
export interface Event {
  seq: number;
  type: string;
  text: string;
  source?: string;
  certainty?: "native" | "read-proxy" | "unknown";
}
export interface Result extends Trial {
  status:
    "pass" | "fail" | "unscored" | "infra_error" | "cancelled" | "agent_limit";
  scores: Score[];
  events: Event[];
  output?: string;
  activation?: boolean;
  durationMs: number;
  costUsd: number | null;
  inputTokens?: number;
  outputTokens?: number;
  error?: string;
  artifacts?: { path: string; size: number }[];
}
export interface Run {
  id: string;
  name: string;
  status:
    | "queued"
    | "running"
    | "grading"
    | "completed"
    | "cancelled"
    | "interrupted"
    | "blocked"
    | "failed";
  executionBackend: string;
  plan: Plan;
  results: Result[];
  metrics: Metrics;
  createdAt: string;
  completedAt?: string;
  error?: string;
  reviews?: {
    criterion: string;
    trialId: string;
    verdict: string;
    reason: string;
    at: string;
  }[];
}
export interface Metrics {
  scheduled: number;
  scored: number;
  passed: number;
  failed: number;
  errors: number;
  unscored: number;
  coverage: number;
  successRate: number | null;
  costUsd: number | null;
  durationMs: number;
  arms: Record<string, { passed: number; scored: number; rate: number | null }>;
  liftPp: number | null;
  pairedCases: number;
  conclusion: string;
  activation: {
    tp: number;
    fp: number;
    fn: number;
    tn: number;
    unknown: number;
    precision: number | null;
    recall: number | null;
  };
  ci?: { low: number; high: number } | null;
}
export interface Profile {
  id: string;
  name: string;
  provider: "openai" | "anthropic";
  model: string;
  maskedKey: string;
  inputUsdPerMillion: number;
  outputUsdPerMillion: number;
  available: boolean;
  createdAt: string;
}
