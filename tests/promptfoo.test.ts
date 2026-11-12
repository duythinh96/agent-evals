import { it, expect } from "vitest";
import { gradeAssertion } from "../packages/graders/promptfoo.js";
it("uses the public Promptfoo assertion API without model inference", async () => {
  const yes = await gradeAssertion("The amount is 1350", {
    type: "contains",
    value: "1350",
  });
  expect(yes.verdict).toBe("pass");
  const no = await gradeAssertion("The amount is 1", {
    type: "contains",
    value: "1350",
  });
  expect(no.verdict).toBe("fail");
});
