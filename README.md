# tokencap

[![npm version](https://img.shields.io/npm/v/@farryq/tokencap.svg)](https://www.npmjs.com/package/@farryq/tokencap)
[![CI](https://github.com/farryq/tokencap/actions/workflows/ci.yml/badge.svg)](https://github.com/farryq/tokencap/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Zero-dependency **LLM context-window budget & truncation simulator** — breaks down token consumption across `system` prompt, `tools` schemas, `ragChunks`, and `messages` history, flags 80%+ warning or overflow risks, and recommends an exact pruning plan.

## Quick Start

```bash
# Audit a payload against gpt-4o / claude-sonnet-4 context limits
npx @farryq/tokencap payload.json --model gpt-4o --max-utilization-pct 85 --ci --markdown

# List built-in model context windows
npx @farryq/tokencap models

# Run built-in demo simulating a tight 20k window
npx @farryq/tokencap --demo --window 20000 --markdown
```

## GitHub Actions

```yaml
- uses: farryq/tokencap@v0.1.0
  with:
    payload: payload.json
    model: claude-sonnet-4
    max-utilization-pct: "85"
    markdown-summary: "true"
```

## License

MIT © farryq
