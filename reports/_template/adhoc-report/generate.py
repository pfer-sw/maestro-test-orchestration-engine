"""Ad-hoc run report — one card per case: Moment (conversation / actions) · AI reasoning (optional) · Endpoints · screenshots.

Usage: python3 reports/_template/adhoc-report/generate.py <run.json> [out.html] [--overwrite]
Spec: see README.md next to this file; a minimal example is example.run.json.
Screenshots are embedded as base64 JPEG (CLAUDE.md → Evidence capture); a missing file renders "not captured".
Names on the cards come from the spec's optional `labels` block, so a unit without an in-app assistant drops the
reasoning pane and renames the rest (`labels` keys: user, agent, system, reasoning, app, log, agent_action, ask).
"""
import base64, html, io, json, pathlib, sys
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[3]
CSS = (pathlib.Path(__file__).with_name("adhoc.css")).read_text()
DEFAULT_LABELS = {
    "user": "User", "agent": "Assistant", "system": "Card",
    "reasoning": "Assistant reasoning",          # set to "" to drop the pane (no in-app AI)
    "app": "App request", "log": "Event seen by the assistant", "agent_action": "Assistant action", "ask": "Open check",
}
esc = html.escape


def img(shots_dir, name, alt):
    p = shots_dir / f"{name}.png"
    if not p.exists():
        return '<span class="screenshot-missing">not captured</span>'
    im = Image.open(p).convert("RGB"); im.thumbnail((420, 910))
    buf = io.BytesIO(); im.save(buf, "JPEG", quality=72)
    return f'<img src="data:image/jpeg;base64,{base64.b64encode(buf.getvalue()).decode()}" alt="{esc(alt)}" loading="lazy">'


def moments(ms, L):
    out = []
    for m in ms:
        who = m["who"]                                   # user | agent | system
        out.append(f'<li class="msg {who}"><span class="who">{esc(L[who])} · <time>{esc(m["t"])}</time></span>'
                   f'<span class="text">{esc(m["text"])}</span></li>')
    return '<ol class="moments">' + "".join(out) + "</ol>"


def reasoning(rs):
    out = []
    for r in rs:
        tools = "".join(f"<code>{esc(t)}</code>" for t in r.get("tools", []))
        out.append(f'''<article class="thought">
  <header><time>{esc(r["t"])}</time><code class="trigger">{esc(r["trigger"])}</code>{f'<span class="tools">{tools}</span>' if tools else ""}</header>
  <blockquote>{esc(r["text"])}</blockquote>
  {f'<footer>trace <code>{esc(r["trace"])}</code></footer>' if r.get("trace") else ""}
</article>''')
    return "".join(out)


def layer(key, L):
    return L["agent_action"] if key == "agent" else L[key]


def chain(cs, ask, L):
    rows = [f'<li class="hop {c[1]}"><time>{esc(c[0])}</time><span class="layer">{esc(layer(c[1], L))}</span>'
            f'<code class="what">{esc(c[2])}</code><span class="detail">{esc(c[3])}</span></li>' for c in cs]
    if ask:
        rows.append(f'<li class="hop ask"><time>—</time><span class="layer">{esc(L["ask"])}</span>'
                    f'<code class="what">{esc(ask[0])}</code><span class="detail">{esc(ask[1])}</span></li>')
    return '<ol class="chain">' + "".join(rows) + "</ol>"


def case(c, shots_dir, L):
    ids = "".join(f'<div><dt>{esc(k)}</dt><dd><code>{esc(v)}</code></dd></div>' for k, v in c.get("ids", []))
    shots = "".join(f'<figure>{img(shots_dir, f, cap)}<figcaption>{esc(cap)}</figcaption></figure>' for f, cap in c.get("shots", []))
    status = f'<span class="pill {c["status"][0]}">{esc(c["status"][1])}</span>' if c.get("status") else ""
    thinking = ""
    if L["reasoning"]:
        body = reasoning(c.get("reasoning", [])) or f'<p class="muted">No {esc(L["agent"].lower())} turn.</p>'
        thinking = f'<div class="pane"><h3>{esc(L["reasoning"])}</h3>{body}</div>'
    return f'''
<section class="case-card" id="{c["id"]}">
  <header class="case-head">
    <div class="case-top"><span class="case-label">{esc(c["label"])}</span>{status}</div>
    <h2>{esc(c["title"])}</h2>
    <p class="sub">{esc(c.get("subtitle", ""))}</p>
    {f'<p class="note">{c["note"]}</p>' if c.get("note") else ""}
    {f'<dl class="ids">{ids}</dl>' if ids else ""}
  </header>
  <div class="panes">
    <div class="pane"><h3>Moment</h3>{moments(c.get("moments", []), L)}</div>
    {thinking}
  </div>
  <div class="pane"><h3>Endpoints &amp; events</h3>{chain(c.get("chain", []), c.get("ask"), L)}</div>
  {f'<div class="shots">{shots}</div>' if shots else ""}
</section>'''


def table(t):
    head = "".join(f"<th>{esc(h)}</th>" for h in t["head"])
    rows = "".join("<tr>" + "".join(f"<td>{cell}</td>" for cell in r) + "</tr>" for r in t["rows"])
    return f'''<section class="block" id="{t["id"]}"><h2>{esc(t["title"])}</h2>
{f'<p class="lede">{t["lede"]}</p>' if t.get("lede") else ""}
<div class="tbl"><table><thead><tr>{head}</tr></thead><tbody>{rows}</tbody></table></div></section>'''


def build(spec):
    L = {**DEFAULT_LABELS, **spec.get("labels", {})}
    shots_dir = ROOT / spec["shots_dir"]
    verdict = "".join(f'<div class="vcell"><span class="k">{esc(v["k"])}</span><span class="v"><span class="pill {v["cls"]}">{esc(v["pill"])}</span></span><span>{esc(v["text"])}</span></div>' for v in spec["verdict"])
    sections = [("setup", "Setup")] if spec.get("setup") else []
    sections += [(c["id"], c["label"] + " · " + c["short"]) for c in spec["cases"]]
    sections += [(t["id"], t["title"]) for t in spec.get("tables", [])] + [("identity", "Run identity"), ("notes", "Notes")]
    jump = "".join(f'<a href="#{i}">{esc(n)}</a>' for i, n in sections)
    setup = ""
    if spec.get("setup"):
        setup = '<section class="block" id="setup"><h2>Setup</h2><ol class="chain setup">' + "".join(
            f'<li class="hop {s[1]}"><time>{esc(s[0])}</time><span class="layer">{esc(layer(s[1], L))}</span><span class="what plain">{esc(s[2])}</span></li>'
            for s in spec["setup"]) + "</ol></section>"
    identity = "".join(f"<tr><th>{esc(k)}</th><td>{v}</td></tr>" for k, v in spec["identity"] + [["Hound", hound_row(spec)]])
    notes = "".join(f"<li>{n}</li>" for n in spec["notes"])
    legend = [("app", L["app"]), ("log", L["log"]), ("agent", L["agent_action"]), ("ask", L["ask"])] if L["reasoning"] else [("app", L["app"]), ("ask", L["ask"])]
    legend_html = "".join(f'<span style="--c:var(--{k})">{esc(v)}</span>' for k, v in legend)
    return f"""<title>{esc(spec["title"])}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@700;800&family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:ital,wght@0,400;0,600;0,700;1,400&display=swap">
<style>{CSS}</style>
<div class="wrap">
<header class="top" id="top">
  <span class="eyebrow">{esc(spec["eyebrow"])}</span>
  <h1>{esc(spec["h1"])}</h1>
  <p class="lede">{spec["lede"]}</p>
  <div class="verdict">{verdict}</div>
  <nav class="jump" aria-label="Sections">{jump}</nav>
  <div class="legend">{legend_html}</div>
</header>
{setup}
{"".join(case(c, shots_dir, L) for c in spec["cases"])}
{"".join(table(t) for t in spec.get("tables", []))}
<section class="block" id="identity"><h2>Run identity</h2><div class="tbl"><table><tbody>{identity}</tbody></table></div></section>
<section class="block" id="notes"><h2>Notes</h2><ul class="plain">{notes}</ul></section>
<footer>{spec.get("footer", "")}</footer>
</div>
"""


def hound_row(spec):
    h = spec["hound"]
    if h.get("skip"):
        return f"Not filed — {esc(h['skip'])}"
    keys = [c["hound"]["key"] for c in spec["cases"] if c.get("hound", {}).get("key")]
    return f"Filed on <code>{esc(h['ticket'])}</code>" + (f" · {', '.join(keys)}" if keys else "")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    src = pathlib.Path(args[0]); spec = json.loads(src.read_text())
    # Hound is the mandatory reporting system: a report needs the ticket mapping, or a stated reason why not.
    h = spec.get("hound") or {}
    if not (h.get("ticket") or h.get("skip")):
        sys.exit('run.json has no "hound" block. Add {"ticket": …} plus a hound block per pass/fail case '
                 '(docs/workflows/hound-reporting.md), or {"skip": "<reason>"} when the run verifies no ticket.')
    out = pathlib.Path(args[1]) if len(args) > 1 else src.with_name(spec.get("out", "report.html"))
    # A delivered report is never overwritten (CLAUDE.md non-negotiable 9): bump `out` to _v2, _v3…
    if out.exists() and "--overwrite" not in sys.argv:
        sys.exit(f"{out.name} exists. Bump \"out\" to the next _vN, or pass --overwrite for an undelivered draft.")
    out.write_text(build(spec)); print(out, f"{out.stat().st_size/1024:.0f} KB")
