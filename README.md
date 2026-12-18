<div align="center">

# 🧪 Maestro + Claude Test Engine

**Claude drives your mobile app, judges what it sees, and files the evidence.**
You bring a build and a tester; it brings the plan, the taps, the verdicts and the report.

![Maestro](https://img.shields.io/badge/Maestro-CLI%20%2B%20MCP-6C47FF)
![Claude Code](https://img.shields.io/badge/Claude-Code-D97757)
![Android](https://img.shields.io/badge/Android-device%20%2F%20emulator-3DDC84?logo=android&logoColor=white)
![iOS](https://img.shields.io/badge/iOS-simulator-000000?logo=apple&logoColor=white)
![Hound](https://img.shields.io/badge/reports-Hound%20%2F%20Gyro-2F80ED)

</div>

---

## ✨ What you get

| | |
|---|---|
| 🎯 **Release & ad-hoc runs** | Persona-led journeys on a real build — Claude drives everything with a locator, the tester does what only a human can (camera, hardware). |
| 🧠 **Verdicts with sources** | Every pass/fail cites the requirement; unclear intent is `NEEDS INPUT`, undeployed is `BLOCKED` — never a guess. |
| 📸 **Evidence by default** | Screenshots, view hierarchy and network calls for every step; one `run.json` → HTML report **and** Hound filing. |
| 🩹 **Self-healing flows** | A broken selector triggers re-inspection and a healed copy — passing flows are never overwritten. |
| 🗺️ **Testability register** | Every element without an id becomes a dev-facing work item. |
| 🛡️ **Guardrails that bite** | Hooks block secrets, unsafe flows and risky calls per account type — rules are enforced, not just written. |

---

## 🔁 How a run goes

```mermaid
flowchart LR
    A[📋 Ticket + KB] --> B[🗺️ Plan<br/>scope & depth]
    B --> C[📱 Drive<br/>Maestro CLI]
    C --> D[🔍 Judge<br/>vs requirements]
    D --> E[📄 run.json]
    E --> F[🌐 HTML report]
    E --> G[🐾 Hound cases<br/>+ evidence]
    D -->|finding| H[🐞 Bug ticket<br/>inline screenshots]
```

**Phone** → Maestro **CLI** (`maestro test`, `maestro hierarchy`) · **Web back office** → Maestro **MCP** / Claude in Chrome.

---

## 🚀 Quick start

```bash
npm install
cp .env.example .env        # fill it yourself — Claude never reads env files
claude mcp add maestro -- ~/.maestro/bin/maestro mcp --working-dir "$PWD"
claude                      # then just ask
```

> **Needs:** Node ≥ 20 · [Maestro](https://docs.maestro.dev) · `adb` · a device or emulator — for iOS, Xcode + a **simulator** build (`.app`, see [`ios-simulator-notes`](docs/engine/ios-simulator-notes.md)).

### 💬 What to ask Claude

| Say | Runs | Procedure |
|---|---|---|
| `bootstrap` | 🏁 Onboard your unit (interview → fill the slots → first exploration) | [bootstrap.md](docs/workflows/bootstrap.md) |
| "release test …" | 📦 Persona-led release evaluation + report | [CLAUDE.md → Release testing](CLAUDE.md) |
| "check if X works on …" | ⚡ Ad-hoc run | [ad-hoc-run.md](docs/workflows/ad-hoc-run.md) |
| `explore --flavor=<id>` | 🗺️ Map the app, generate flows | [explorer.md](docs/workflows/explorer.md) |
| `test --flavor=<id> --heal` | 🔁 Run the suite, heal failures, fill gaps | [orchestrator.md](docs/workflows/orchestrator.md) |
| `test … --compare-figma=<url>` | 🎨 Design audit vs Figma | [design-audit.md](docs/design-audit.md) |

<details>
<summary>🧰 <b>npm scripts</b> (the plumbing Claude calls — also usable on their own)</summary>

| Script | Does |
|---|---|
| `test` · `full-run` · `coverage` · `dashboard` | Run flows, coverage snapshot, local dashboard |
| `hound-from-run` → `hound-report` · `hound-status` | `run.json` → Hound spec → file it · what is still unfiled |
| `gyro` · `gyro-file-bug` · `gyro-comment` | Read a ticket · file a bug · post a QA comment (screenshots inline) |
| `kb-lint` | Links, anchors, rules index, accounts, taxonomy — no device |
| `sync-kb` · `fetch-wiki` · `backend-repos` · `trace` | KB sync · wiki mirror · backend commit digest · LLM trace |
| `prd-eval` · `explore` | Scripted scenario eval · Explorer helpers |

</details>

---

## 🧩 Adopting it in your unit

1. **Fork** this repo (private once it holds your accounts and rules).
2. **Set up** the machine (Quick start) and your `.env`.
3. **Say `bootstrap`** — Claude interviews you and fills every slot below, replacing the *Example Notes* samples.

| Slot | Holds |
|---|---|
| `config/flavors.json` · `accounts.json` · `gyro.json` · `guard.json` | Apps, test accounts, tracker ids, per-account safety rules |
| `kb/local/rules/` · `kb/local/release/` | Product rules (with verification status) · release runbooks |
| `docs/app/` · `docs/personas.md` | Your app's ids & quirks · the personas that drive release runs |
| `flows/` · `coverage/taxonomy.json` | Maestro flows (`baseline/` gates every run) · the coverage map |
| `CLAUDE.md` → *Unit-specific rules* | Your never-do list |

🔄 **Updates:** keep this repo as a remote and merge it — engine changes stay in `scripts/`, `prompts/`, `docs/engine/`,
`reports/_template/` and the generic parts of `CLAUDE.md`, so conflicts stay small. Generic improvements → PR back here.

---

## ⚙️ Configuration (`.env`)

| Variable | For |
|---|---|
| `MAESTRO_DEVICE_ID` · `APP_ID` / `<FLAVOR>_APP_ID` | Target device · app under test |
| `ACCOUNT_<ID>_PASS` | One per account in `config/accounts.json` (only the *name* is committed) |
| `GYRO_API_KEY` (or `HOUND_API_KEY`) · `HOUND_BASE_URL` · `HOUND_PROJECT` | Tickets, bugs, comments, Hound filing |
| `FIGMA_TOKEN` · `WIKI_BASE_URL` / `WIKI_API_KEY` · `GITHUB_TOKEN` / `GITHUB_ORG` | Design audit · wiki mirror · KB sync *(optional)* |
| `NET_LOG_TAG` · `EVENTS_TAG` · `SPLASH` · `FLAVOR` | Device tools in `scripts/release-tools/` |

🔒 Deny `Read(./.env*)` / `Edit(./.env*)` in your Claude Code settings · no model API key needed — all judgement runs in Claude Code · optional integrations fail soft.

---

## 📏 Rules that are not optional

- 🎯 **Locators:** resource-id → content description → exact text → regex. Coordinates only as a last resort, with a `# COORDINATES:` comment and a register row.
- 🔍 **Inspect before writing or healing** a flow — ids change between builds.
- 🚫 **`BLOCKED ≠ FAILED`** (backend not deployed) · **ambiguous = `NEEDS INPUT`** with both readings · **backend-driven values are never findings.**
- 🗂️ **Never overwrite** a passing flow, a delivered report (`_v2`, `_v3`) or `taxonomy.json` on conflict.
- 🐾 **Every ticket run is filed in Hound** — out-of-scope platforms as **N/A**, never "not run".

👉 The full contract — modes, error handling, escalation, reporting — is [`CLAUDE.md`](CLAUDE.md). It is the framework's control logic: **edit it to change behaviour.**

---

<details>
<summary>📁 <b>Repository layout</b></summary>

```
CLAUDE.md           ⭐ Claude's operating instructions — start here
scripts/            runners · lib/ · hooks/ (guard, session) · release-tools/ (device helpers)
prompts/            screen analysis, flow generation, healing, evaluation, design audit
config/             flavors · accounts · gyro · guard · test-cases · guardrails · kb   (schemas: config/README.md)
flows/              baseline/ · ai/ · generated/
kb/local/           rules/ (product rules) · release/ (runbooks)
docs/               engine/ (generic Maestro & device know-how) · app/ · workflows/ · personas · testability register
reports/_template/  report formats + the run.json → HTML generator
```

Run artefacts (screenshots, synced KB, delivered reports) are git-ignored — outputs, not sources.

</details>

<details>
<summary>🤖 <b>Testing an in-app assistant</b> (optional)</summary>

Set `aiTesting` on a flavor and each interaction gets two verdicts: **Maestro** (did it execute?) and **Claude**
(did the assistant do the right thing?). Happy paths pass on *any* run; out-of-scope and adversarial cases must hold on
*every* run; inconsistency across identical runs is itself a finding. Adversarial failures escalate mid-run.
See [`ai-behavioural-run.md`](docs/workflows/ai-behavioural-run.md).

</details>
