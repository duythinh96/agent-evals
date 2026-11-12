import { it, expect } from "vitest";
import { parseSuite } from "../packages/contracts/index.js";
import { gradeOutcome } from "../packages/graders/index.js";
it("accepts text assertions and multiple safe fixture files without forcing JSON", () => {
  const s = parseSuite({
    id: "s",
    skillId: "k",
    name: "Code review",
    cases: [
      {
        id: "c",
        name: "Review",
        prompt: "Review input/src/app.ts",
        fixtures: [{ path: "src/app.ts", content: "export const x=1" }],
        assertions: [{ type: "contains", value: "finding" }],
      },
    ],
  });
  expect(s.cases[0].assertions).toHaveLength(1);
  expect(gradeOutcome(s.cases[0], "A finding").verdict).toBe("not_applicable");
  expect(() =>
    parseSuite({
      ...s,
      cases: [
        { ...s.cases[0], fixtures: [{ path: "../private", content: "x" }] },
      ],
    }),
  ).toThrow();
});
