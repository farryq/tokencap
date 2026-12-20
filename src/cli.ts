import fs from "node:fs";
import path from "node:path";
import {
  analyzeContextBudget,
  buildDemoPayload,
  compareModels,
  MODEL_WINDOWS,
  prunePayload,
  renderBudgetHtml,
  renderBudgetMarkdown,
  renderBudgetTerminal,
  renderComparisonMarkdown,
  type ContextPayload,
} from "./budget.js";

function argVal(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

function writeOrPrint(content: string, outPath?: string): void {
  if (outPath) {
    const dest = path.resolve(outPath);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content + "\n", "utf8");
    console.log(`Wrote tokencap report to ${outPath}`);
  } else {
    console.log(content);
  }
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
    console.log(`tokencap v0.3.0 — LLM context-window budget & truncation simulator

Usage:
  tokencap <payload.json> [--model gpt-4o] [--window 32000] [--compare] [--max-utilization-pct 85] [--ci] [--markdown] [--html <report.html>] [--out <file>] [--json]
  tokencap prune <payload.json> [--model gpt-4o] [--window 12000] [--out <pruned.json>]
  tokencap models
  tokencap --demo [--model gpt-4o] [--window 20000] [--compare] [--markdown] [--html <report.html>] [--json]`);
    return;
  }

  if (args[0] === "models") {
    for (const [id, win] of Object.entries(MODEL_WINDOWS)) {
      console.log(`${id.padEnd(20)} ${win.toLocaleString().padStart(10)} tokens`);
    }
    return;
  }

  const isJson = args.includes("--json");
  const isMarkdown = args.includes("--markdown");
  const htmlPath = argVal(args, "--html");
  const outPath = argVal(args, "--out");
  const model = argVal(args, "--model") ?? "gpt-4o";
  const winRaw = argVal(args, "--window");
  const contextWindow = winRaw && Number.isFinite(Number(winRaw)) ? Number(winRaw) : undefined;
  const maxUtilRaw = argVal(args, "--max-utilization-pct");
  const maxUtil = maxUtilRaw && Number.isFinite(Number(maxUtilRaw)) ? Number(maxUtilRaw) : 85;
  const flagsWithValues = new Set(["--model", "--window", "--max-utilization-pct", "--out", "--html"]);

  if (args[0] === "prune") {
    const fileArg = args.slice(1).find((a, i, arr) => !a.startsWith("-") && !flagsWithValues.has(arr[i - 1] ?? ""));
    const payload = args.includes("--demo")
      ? buildDemoPayload()
      : fileArg
        ? (JSON.parse(fs.readFileSync(path.resolve(fileArg), "utf8")) as ContextPayload)
        : null;
    if (!payload) {
      console.error("Error: provide <payload.json> or --demo after `prune`");
      process.exitCode = 2;
      return;
    }
    const res = prunePayload(payload, { model, contextWindow });
    writeOrPrint(JSON.stringify(res.pruned, null, 2), outPath);
    console.error(
      `tokencap prune: ${res.beforeTokens.toLocaleString()} -> ${res.afterTokens.toLocaleString()} tok | dropped ${res.droppedMessages} message(s), ${res.droppedRagChunks} RAG chunk(s)`
    );
    return;
  }

  let payload: ContextPayload;
  if (args.includes("--demo")) {
    payload = buildDemoPayload();
  } else {
    const fileArg = args.find((a, i) => !a.startsWith("-") && !flagsWithValues.has(args[i - 1] ?? ""));
    if (!fileArg) {
      console.error("Error: provide <payload.json>, `prune`, `models`, or --demo");
      process.exitCode = 2;
      return;
    }
    payload = JSON.parse(fs.readFileSync(path.resolve(fileArg), "utf8")) as ContextPayload;
  }

  if (args.includes("--compare")) {
    const reports = compareModels(payload);
    writeOrPrint(isJson ? JSON.stringify(reports, null, 2) : renderComparisonMarkdown(reports), outPath);
    return;
  }

  const report = analyzeContextBudget(payload, { model, contextWindow });
  if (htmlPath) {
    writeOrPrint(renderBudgetHtml(report), htmlPath);
  } else {
    writeOrPrint(
      isJson
        ? JSON.stringify(report, null, 2)
        : isMarkdown
          ? renderBudgetMarkdown(report)
          : renderBudgetTerminal(report),
      outPath
    );
  }

  if (args.includes("--ci") && (report.status === "overflow" || report.utilizationPct > maxUtil)) {
    process.exitCode = 1;
  }
}

main();
