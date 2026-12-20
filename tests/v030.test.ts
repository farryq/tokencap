import { describe, expect, it } from "vitest";
import { buildDemoPayload, compareModels, renderComparisonMarkdown } from "../src/budget.js";

describe("tokencap v0.3.0 --compare", () => {
  it("compares payload fit across all built-in model windows", () => {
    const reports = compareModels(buildDemoPayload());
    expect(reports.length).toBeGreaterThanOrEqual(8);
    const md = renderComparisonMarkdown(reports);
    expect(md).toContain("Multi-Model Window Fit");
    expect(md).toContain("`claude-sonnet-4`");
    expect(md).toContain("`gpt-4o`");
  });
});
