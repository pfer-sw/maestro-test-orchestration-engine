# Ad-hoc report — moments · reasoning · endpoints

The report for ad-hoc runs ([`docs/workflows/ad-hoc-run.md`](../../../docs/workflows/ad-hoc-run.md) §7). One `run.json` per run is the
source: the HTML report is generated from it, and so is the Hound spec (`npm run hound-from-run`), so nothing is typed twice.

```
python3 reports/_template/adhoc-report/generate.py reports/adhoc/<run>/run.json
npm run hound-from-run -- reports/adhoc/<run>/run.json      # → hound.json next to it, then npm run hound-report
```
A minimal spec to start from: [`example.run.json`](example.run.json) *(example — replace)*.

## One card per case
| Pane | Source |
|---|---|
| **Moment** — the exchange (`user` ↔ `agent`, plus `system` lines for off-screen actions) | chat helper output, screenshots |
| **Assistant reasoning** (optional) — one block per turn: trigger, tools, thinking excerpt, trace id | `npm run trace -- <id>` ([`docs/engine/llm-traces.md`](../../../docs/engine/llm-traces.md)) |
| **Endpoints & events** — app request (`net.sh`) → event the assistant saw → assistant action; optional dashed "open check" hop for what we can't see | `net.sh calls`, trace triggers |
| Screenshots | `screenshots/test_runs/<date>/`, embedded base64 |

A unit without an in-app assistant sets `"labels": {"reasoning": ""}`: the reasoning pane and its legend entries go away.

## `run.json` keys
`title` (2–4 words) · `out` · `shots_dir` · `eyebrow` · `h1` · `lede` (HTML) · `labels` (optional: `user`, `agent`, `system`,
`reasoning`, `app`, `log`, `agent_action`, `ask`) · `verdict[{k,pill,cls: ok|ask|bad,text}]` · `setup[[t, app|log|agent, text]]`
(optional) · `cases[{id,label,short,status:[cls,text],title,subtitle,note,ids[[k,v]],moments[{who: user|agent|system,t,text}],reasoning[{t,trigger,trace,tools[],text}],chain[[t,app|log|agent,what,detail]],ask:[what,detail]|null,shots[[file,caption]]}]` ·
`tables[{id,title,lede,head[],rows[[html]]}]` · `identity[[k,html]]` · `notes[html]` · `footer` ·
`hound` + `cases[].hound` (required for the report; ignored by the generator — the Hound mapping read by
[`scripts/hound-from-run.js`](../../../scripts/hound-from-run.js); `{"skip": "<reason>"}` when the run verifies no ticket).

**Audience: devs and PMs who want the verdict, not the day.** Include only cases that actually exercised the change. Leave out
attempts BLOCKED because the change wasn't deployed yet, burned/replaced accounts, re-runs, tooling hiccups and our own corrected
readings — those go to `RUN_LOG.md` and the KB. Ask before adding a case that isn't a pass/fail of the change.

Rules carried over from the release template: verdicts are falsifiable, `NOT TESTED` items are listed (Notes), tester-induced
steps are labelled, the account password is stated (template rule 10). Thinking excerpts are verbatim, trimmed with "…" only.
A delivered report is never overwritten — bump `out` to `_v2`, `_v3`… (`--overwrite` only for an undelivered draft).
