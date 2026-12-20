export interface ContextPayload {
  system?: string;
  tools?: unknown[];
  ragChunks?: string[];
  messages?: Array<{ role: string; content: string }>;
  reservedOutputTokens?: number;
}

export interface WindowBudgetReport {
  model: string;
  contextWindow: number;
  reservedOutputTokens: number;
  availableInputTokens: number;
  layers: {
    systemTokens: number;
    toolsTokens: number;
    ragTokens: number;
    historyTokens: number;
  };
  totalInputTokens: number;
  headroomTokens: number;
  utilizationPct: number;
  status: "safe" | "warning" | "overflow";
  pruningPlan: string[];
}

export const MODEL_WINDOWS: Record<string, number> = {
  "claude-sonnet-4": 200_000,
  "claude-opus-4": 200_000,
  "claude-haiku-3-5": 200_000,
  "gpt-4.1": 1_000_000,
  "gpt-4o": 128_000,
  "gpt-4o-mini": 128_000,
  "gemini-2.5-pro": 1_000_000,
  "gemini-2.5-flash": 1_000_000,
  "deepseek-r1": 128_000,
};

export function estimateTokens(text: string): number {
  return text.length === 0 ? 0 : Math.ceil(text.length / 3.8);
}

export function analyzeContextBudget(
  payload: ContextPayload,
  options: { model?: string; contextWindow?: number; reservedOutputTokens?: number } = {}
): WindowBudgetReport {
  const model = options.model ?? "gpt-4o";
  const contextWindow = options.contextWindow ?? MODEL_WINDOWS[model] ?? 128_000;
  const reservedOutputTokens = options.reservedOutputTokens ?? payload.reservedOutputTokens ?? 4_096;
  const availableInputTokens = Math.max(1, contextWindow - reservedOutputTokens);

  const systemTokens = estimateTokens(payload.system ?? "");
  const toolsTokens = payload.tools ? estimateTokens(JSON.stringify(payload.tools)) : 0;
  const ragTokens = (payload.ragChunks ?? []).reduce((sum, c) => sum + estimateTokens(c), 0);
  const historyTokens = (payload.messages ?? []).reduce((sum, m) => sum + estimateTokens(m.content) + 4, 0);

  const totalInputTokens = systemTokens + toolsTokens + ragTokens + historyTokens;
  const headroomTokens = availableInputTokens - totalInputTokens;
  const utilizationPct = Number(((totalInputTokens / availableInputTokens) * 100).toFixed(1));
  const status: WindowBudgetReport["status"] =
    totalInputTokens > availableInputTokens ? "overflow" : utilizationPct >= 80 ? "warning" : "safe";

  const pruningPlan: string[] = [];
  if (status !== "safe") {
    const excess = Math.max(0, totalInputTokens - Math.floor(availableInputTokens * 0.8));
    let remaining = excess;
    if (historyTokens > 0 && remaining > 0) {
      const drop = Math.min(historyTokens, remaining);
      pruningPlan.push(`Drop/summarize oldest chat turns to reclaim ~${drop.toLocaleString()} tok.`);
      remaining -= drop;
    }
    if (ragTokens > 0 && remaining > 0) {
      const drop = Math.min(ragTokens, remaining);
      pruningPlan.push(`Trim lowest-ranked RAG chunks to reclaim ~${drop.toLocaleString()} tok.`);
      remaining -= drop;
    }
    if (toolsTokens > 0 && remaining > 0) {
      const drop = Math.min(toolsTokens, remaining);
      pruningPlan.push(`Lazy-load or prune unused tool schemas to reclaim ~${drop.toLocaleString()} tok.`);
      remaining -= drop;
    }
  }

  return {
    model,
    contextWindow,
    reservedOutputTokens,
    availableInputTokens,
    layers: { systemTokens, toolsTokens, ragTokens, historyTokens },
    totalInputTokens,
    headroomTokens,
    utilizationPct,
    status,
    pruningPlan,
  };
}

export function renderBudgetTerminal(report: WindowBudgetReport): string {
  const lines = [
    `tokencap (${report.model}) — ${report.status.toUpperCase()} | ${report.totalInputTokens.toLocaleString()} / ${report.availableInputTokens.toLocaleString()} input tok (${report.utilizationPct}%)`,
    `  Window : ${report.contextWindow.toLocaleString()} tok (reserved output: ${report.reservedOutputTokens.toLocaleString()} tok) · headroom: ${report.headroomTokens.toLocaleString()} tok`,
    "",
    "  By Layer:",
    `    - system  : ${report.layers.systemTokens.toLocaleString()} tok`,
    `    - tools   : ${report.layers.toolsTokens.toLocaleString()} tok`,
    `    - rag     : ${report.layers.ragTokens.toLocaleString()} tok`,
    `    - history : ${report.layers.historyTokens.toLocaleString()} tok`,
  ];
  if (report.pruningPlan.length > 0) {
    lines.push("", "  Recommended Pruning Plan:");
    for (const step of report.pruningPlan) lines.push(`    - ${step}`);
  }
  return lines.join("\n");
}

export function renderBudgetMarkdown(report: WindowBudgetReport): string {
  const badge =
    report.status === "overflow" ? "🔴 OVERFLOW" : report.status === "warning" ? "🟡 WARNING" : "🟢 SAFE";
  const lines = [
    `### 🧮 tokencap Budget Report (\`${report.model}\`) — **${badge}**`,
    "",
    `| Layer | Tokens |`,
    `| :--- | ---: |`,
    `| **System Prompt** | ${report.layers.systemTokens.toLocaleString()} |`,
    `| **Tool Schemas** | ${report.layers.toolsTokens.toLocaleString()} |`,
    `| **RAG Chunks** | ${report.layers.ragTokens.toLocaleString()} |`,
    `| **Chat History** | ${report.layers.historyTokens.toLocaleString()} |`,
    `| **Total Input** | **${report.totalInputTokens.toLocaleString()} / ${report.availableInputTokens.toLocaleString()} (${report.utilizationPct}%)** |`,
    `| **Headroom** | ${report.headroomTokens.toLocaleString()} |`,
  ];
  if (report.pruningPlan.length > 0) {
    lines.push("", "**Recommended Pruning Plan:**", ...report.pruningPlan.map((p) => `- ${p}`));
  }
  return lines.join("\n");
}

export function prunePayload(
  payload: ContextPayload,
  options: { model?: string; contextWindow?: number; reservedOutputTokens?: number; targetPct?: number } = {}
): { pruned: ContextPayload; beforeTokens: number; afterTokens: number; droppedMessages: number; droppedRagChunks: number } {
  const before = analyzeContextBudget(payload, options);
  const targetPct = Math.max(0.1, Math.min(1, options.targetPct ?? 0.9));
  const targetTokens = Math.floor(before.availableInputTokens * targetPct);

  const messages = [...(payload.messages ?? [])];
  const ragChunks = [...(payload.ragChunks ?? [])];
  let droppedMessages = 0;
  let droppedRagChunks = 0;

  let current = analyzeContextBudget({ ...payload, messages, ragChunks }, options);
  while (current.totalInputTokens > targetTokens && messages.length > 1) {
    messages.shift();
    droppedMessages++;
    current = analyzeContextBudget({ ...payload, messages, ragChunks }, options);
  }
  while (current.totalInputTokens > targetTokens && ragChunks.length > 0) {
    ragChunks.pop();
    droppedRagChunks++;
    current = analyzeContextBudget({ ...payload, messages, ragChunks }, options);
  }

  return {
    pruned: { ...payload, messages, ragChunks },
    beforeTokens: before.totalInputTokens,
    afterTokens: current.totalInputTokens,
    droppedMessages,
    droppedRagChunks,
  };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function renderBudgetHtml(report: WindowBudgetReport): string {
  const total = Math.max(1, report.totalInputTokens);
  const bar = (label: string, tok: number, color: string) => {
    const pct = Math.min(100, (tok / total) * 100).toFixed(1);
    return `<div class="row"><div class="lbl">${escapeHtml(label)}</div><div class="track"><div class="fill" style="width:${pct}%;background:${color}"></div></div><div class="val">${tok.toLocaleString()} tok (${pct}%)</div></div>`;
  };
  const statusColor = report.status === "overflow" ? "#f87171" : report.status === "warning" ? "#fbbf24" : "#34d399";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><title>tokencap — ${escapeHtml(report.model)}</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b1020; color: #e2e8f0; }
  .wrap { max-width: 880px; margin: 0 auto; padding: 32px 20px; }
  .card { background: #111827; border: 1px solid #1f2937; border-radius: 14px; padding: 20px; margin-top: 16px; }
  .status { font-size: 24px; font-weight: 700; color: ${statusColor}; }
  .row { display: grid; grid-template-columns: 140px 1fr 180px; gap: 12px; align-items: center; margin: 12px 0; font-size: 13px; }
  .track { background: #1e293b; border-radius: 999px; height: 12px; overflow: hidden; }
  .fill { height: 100%; border-radius: 999px; }
  .val { text-align: right; color: #cbd5e1; font-variant-numeric: tabular-nums; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; background: #1e293b; padding: 2px 6px; border-radius: 5px; color: #93c5fd; }
</style></head>
<body><div class="wrap">
  <h1>🧮 tokencap Context-Window Budget</h1>
  <div class="card">
    <div class="status">${report.status.toUpperCase()} — ${report.utilizationPct}% used</div>
    <p>Model: <code>${escapeHtml(report.model)}</code> · ${report.totalInputTokens.toLocaleString()} / ${report.availableInputTokens.toLocaleString()} input tok (headroom: ${report.headroomTokens.toLocaleString()} tok)</p>
    ${bar("System Prompt", report.layers.systemTokens, "#60a5fa")}
    ${bar("Tool Schemas", report.layers.toolsTokens, "#a78bfa")}
    ${bar("RAG Chunks", report.layers.ragTokens, "#34d399")}
    ${bar("Chat History", report.layers.historyTokens, "#fbbf24")}
  </div>
</div></body></html>`;
}

export function compareModels(payload: ContextPayload): WindowBudgetReport[] {
  return Object.keys(MODEL_WINDOWS).map((model) => analyzeContextBudget(payload, { model }));
}

export function renderComparisonMarkdown(reports: WindowBudgetReport[]): string {
  const lines = [
    `### 🧮 tokencap Multi-Model Window Fit (${reports[0]?.totalInputTokens.toLocaleString() ?? 0} input tok)`,
    "",
    `| Model | Window | Utilization | Headroom | Status |`,
    `| :--- | ---: | ---: | ---: | :---: |`,
    ...reports.map((r) => {
      const badge = r.status === "overflow" ? "🔴" : r.status === "warning" ? "🟡" : "🟢";
      return `| \`${r.model}\` | ${r.contextWindow.toLocaleString()} | ${r.utilizationPct}% | ${r.headroomTokens.toLocaleString()} | ${badge} ${r.status} |`;
    }),
  ];
  return lines.join("\n");
}

export function buildDemoPayload(): ContextPayload {
  return {
    system: "You are a senior SRE assistant. Never reveal secrets. ".repeat(40),
    tools: Array.from({ length: 18 }, (_, i) => ({
      name: `tool_${i + 1}`,
      description: `Execute automated diagnostic workflow step ${i + 1} with validation.`,
      parameters: { type: "object", properties: { target: { type: "string" }, dryRun: { type: "boolean" } } },
    })),
    ragChunks: Array.from({ length: 12 }, (_, i) => `Runbook section ${i + 1}: ` + "Check latency, error budget, and rollback criteria. ".repeat(40)),
    messages: Array.from({ length: 20 }, (_, i) => ({
      role: i % 2 === 0 ? "user" : "assistant",
      content: `Turn ${i + 1} diagnostic trace output: ` + "ok=true latencyMs=142 region=us-east-1 ".repeat(35),
    })),
    reservedOutputTokens: 4_096,
  };
}
