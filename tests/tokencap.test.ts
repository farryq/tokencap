import { describe, expect, it } from "vitest";
import { analyzeContextBudget, buildDemoPayload, renderBudgetMarkdown } from "../src/budget.js";

describe("tokencap context-window budget simulator", () => {
  it("reports safe utilization on a large context window", () => {
    const report = analyzeContextBudget(buildDemoPayload(), { model: "claude-sonnet-4" });
    expect(report.status).toBe("safe");
    expect(report.headroomTokens).toBeGreaterThan(0);
    expect(report.layers.systemTokens).toBeGreaterThan(0);
    expect(report.layers.toolsTokens).toBeGreaterThan(0);
    expect(report.layers.ragTokens).toBeGreaterThan(0);
    expect(report.layers.historyTokens).toBeGreaterThan(0);
  });

  it("detects overflow and produces a pruning plan on tight windows", () => {
    const report = analyzeContextBudget(buildDemoPayload(), { model: "gpt-4o", contextWindow: 12_000 });
    expect(report.status).toBe("overflow");
    expect(report.pruningPlan.length).toBeGreaterThan(0);
    expect(renderBudgetMarkdown(report)).toContain("OVERFLOW");
  });
});
