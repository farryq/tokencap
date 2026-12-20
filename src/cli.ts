import fs from "node:fs";
import path from "node:path";
import {
  analyzeContextBudget,
  buildDemoPayload,
  MODEL_WINDOWS,
  renderBudgetMarkdown,
  renderBudgetTerminal,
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
    console.log(`tokencap v0.1.0 — LLM context-window budget & truncation simulator

Usage:
  tokencap <payload.json> [--model gpt-4o] [--window 32000] [--max-utilization-pct 85] [--ci] [--markdown] [--out <file>] [--json]
  tokencap models
  tokencap --demo [--model gpt-4o] [--window 20000] [--markdown] [--json]`);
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
  const outPath = argVal(args, "--out");
  const model = argVal(args, "--model") ?? "gpt-4o";
  const winRaw = argVal(args, "--window");
  const contextWindow = winRaw && Number.isFinite(Number(winRaw)) ? Number(winRaw) : undefined;
  const maxUtilRaw = argVal(args, "--max-utilization-pct");
  const maxUtil = maxUtilRaw && Number.isFinite(Number(maxUtilRaw)) ? Number(maxUtilRaw) : 85;

  let payload: ContextPayload;
  if (args.includes("--demo")) {
    payload = buildDemoPayload();
  } else {
    const flagsWithValues = new Set(["--model", "--window", "--max-utilization-pct", "--out"]);
    const fileArg = args.find((a, i) => !a.startsWith("-") && !flagsWithValues.has(args[i - 1] ?? ""));
    if (!fileArg) {
      console.error("Error: provide <payload.json>, `models`, or --demo");
      process.exitCode = 2;
      return;
    }
    payload = JSON.parse(fs.readFileSync(path.resolve(fileArg), "utf8")) as ContextPayload;
  }

  const report = analyzeContextBudget(payload, { model, contextWindow });
  writeOrPrint(
    isJson
      ? JSON.stringify(report, null, 2)
      : isMarkdown
        ? renderBudgetMarkdown(report)
        : renderBudgetTerminal(report),
    outPath
  );

  if (args.includes("--ci") && (report.status === "overflow" || report.utilizationPct > maxUtil)) {
    process.exitCode = 1;
  }
}

main();
