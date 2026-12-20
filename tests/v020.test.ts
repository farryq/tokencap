import { describe, expect, it } from "vitest";
import { analyzeContextBudget, buildDemoPayload, prunePayload, renderBudgetHtml } from "../src/budget.js";

describe("tokencap v0.2.0 prune & HTML report", () => {
  it("prunes oldest messages and RAG chunks to fit within target window", () => {
    const res = prunePayload(buildDemoPayload(), { model: "gpt-4o", contextWindow: 12_000, targetPct: 0.9 });
    expect(res.droppedMessages).toBeGreaterThan(0);
    expect(res.afterTokens).toBeLessThan(res.beforeTokens);
    expect(res.afterTokens).toBeLessThanOrEqual(7_904);
  });

  it("renders a self-contained dark-mode HTML budget breakdown", () => {
    const report = analyzeContextBudget(buildDemoPayload(), { model: "gpt-4o", contextWindow: 12_000 });
    const html = renderBudgetHtml(report);
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("tokencap Context-Window Budget");
    expect(html).toContain("OVERFLOW");
  });
});
