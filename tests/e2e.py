#!/usr/bin/env python3
"""End-to-end test of AgentCV in a real browser, across two origins.

  node tools/build.mjs --config agentcv.local.json
  python3 tests/e2e.py [--headed] [--shots DIR]

It serves .local-site twice: candidates on http://127.0.0.1:8080 and the Shortlist desk
on http://localhost:8081 (another origin), with the agentic-web repository's own
server, and runs a scripted fake LLM on :9000. The browser runtime, consent cards, action
bridges, cross-origin network loading and the interview window all run for real.
"""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / ".local-site"
SERVE = ROOT / "tools/serve.mjs"
LOGS = ROOT / "tests/.logs"
SHOTS = Path(sys.argv[sys.argv.index("--shots") + 1]) if "--shots" in sys.argv else ROOT / "tests/.shots"
HEADED = "--headed" in sys.argv

CANDIDATE = "http://127.0.0.1:8080"
DESK = "http://localhost:8081"
FAKE = "http://127.0.0.1:9000/v1"

PROFILE = {
    "version": 1,
    "selectedId": "fake",
    "updatedAt": "2026-11-26T00:00:00.000Z",
    "profiles": [{"id": "fake", "name": "Fake LLM", "key": "test-key-not-real", "model": "fake-model", "router": FAKE, "runner": False, "updatedAt": "2026-11-26T00:00:00.000Z"}],
}
INIT_KEY = "localStorage.setItem('nsweb-byok-profiles-v1', %s);" % json.dumps(json.dumps(PROFILE))

results = []
PROCS = {}


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("  PASS " if ok else "  FAIL ") + name + (f" — {detail}" if detail and not ok else ""))


def start(cmd, log):
    return subprocess.Popen(cmd, stdout=open(log, "w"), stderr=subprocess.STDOUT, cwd=ROOT)


def wait_http(url, seconds=15):
    import urllib.request
    end = time.time() + seconds
    while time.time() < end:
        try:
            urllib.request.urlopen(url, timeout=1)
            return True
        except Exception:
            time.sleep(0.2)
    return False


def answer_cards(page, choice="allow", timeout=20000):
    """Answer every consent card that appears until the chat is idle."""
    end = time.time() + timeout / 1000
    answered = 0
    while time.time() < end:
        cards = page.locator(f"#ns-msgs .ns-consent-actions button[data-d='{choice}']")
        if cards.count():
            cards.first.click()
            answered += 1
            continue
        if page.locator("#ns-msgs .ns-msg.bot").count() and page.locator(".ns-inputbar[data-turn-active='false']").count():
            if answered or time.time() > end - timeout / 1000 + 3:
                break
        time.sleep(0.25)
    return answered


LAST_SENT = {"bots": 0}


def send(page, text):
    LAST_SENT["bots"] = page.locator("#ns-msgs .ns-msg.bot:not(.ns-consent)").count()
    page.fill("#ns-input", text)
    page.click("#ns-send")


def wait_idle(page, timeout=60000):
    """Wait until a new bot reply has arrived and the turn has ended."""
    page.wait_for_function(
        """n => document.querySelectorAll('#ns-msgs .ns-msg.bot:not(.ns-consent)').length > n
              && document.querySelector('.ns-inputbar').dataset.turnActive === 'false'""",
        arg=LAST_SENT["bots"], timeout=timeout)
    time.sleep(0.3)


def last_bot(page):
    return page.locator("#ns-msgs .ns-msg.bot").last.inner_text()


def main():
    LOGS.mkdir(parents=True, exist_ok=True)
    SHOTS.mkdir(parents=True, exist_ok=True)
    for f in LOGS.glob("*"):
        f.unlink()
    procs = [
        start(["node", str(SERVE), str(SITE), "--port", "8080", "--log", str(LOGS / "candidate-requests.jsonl")], LOGS / "serve-8080.txt"),
        start(["node", str(SERVE), str(SITE), "--port", "8081", "--log", str(LOGS / "desk-requests.jsonl")], LOGS / "serve-8081.txt"),
    ]
    PROCS["fake"] = start(["node", "tests/fake-llm.mjs", "--port", "9000", "--log", str(LOGS / "llm-calls.jsonl")], LOGS / "fake-llm.txt")
    procs.append(PROCS["fake"])
    try:
        assert wait_http(f"{CANDIDATE}/ayush/"), "candidate server did not start"
        assert wait_http(f"{DESK}/shortlist/"), "desk server did not start"
        assert wait_http(f"{FAKE}/models"), "fake LLM did not start"
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=not HEADED, executable_path="/usr/bin/google-chrome")
            run(browser)
            browser.close()
    finally:
        for proc in procs:
            proc.terminate()
    failed = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)


def collect_errors(page, sink):
    page.on("console", lambda m: sink.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: sink.append(str(e)))


def run(browser):
    print("1. Candidate page, no key")
    ctx = browser.new_context(viewport={"width": 1280, "height": 900})
    page = ctx.new_page()
    errors = []
    collect_errors(page, errors)
    page.goto(f"{CANDIDATE}/ayush/")
    page.wait_for_selector("#experience-list li")
    check("résumé renders from cv.json", page.locator("#experience-list li").count() >= 8)
    check("hero has no stray text", not page.inner_text("#hero").startswith("null"))
    check("network URL shown", page.inner_text("#network-url") == f"{CANDIDATE}/ayush/agentcv")
    page.wait_for_function("document.querySelector('#assistant-status').textContent.includes('key')", timeout=15000)
    page.screenshot(path=str(SHOTS / "00-candidate-hero.png"))
    check("assistant boots and asks for a key", "key" in page.inner_text("#assistant-status"))
    page.click("#fit-example")
    page.wait_for_selector("#fit-result .coverage")
    fit = page.inner_text("#fit-result")
    check("no-AI fit check shows coverage and evidence", "requested skills have evidence" in fit and "GraphSentinel" in fit, fit[:200])
    check("no-AI fit check lists not-found skills", "Kubernetes" in fit and "Rust" in fit)
    page.screenshot(path=str(SHOTS / "01-candidate-top.png"))
    page.locator("#fit").screenshot(path=str(SHOTS / "02-fit-check.png"))
    page.screenshot(path=str(SHOTS / "03-candidate-full.png"), full_page=True)
    unexpected = [e for e in errors if "agent-manifest.json" not in e and "favicon" not in e]
    check("no console errors on candidate page", not unexpected, "; ".join(unexpected)[:400])
    ctx.close()

    print("2. Shortlist desk, no key")
    ctx = browser.new_context(viewport={"width": 1280, "height": 900})
    page = ctx.new_page()
    errors = []
    collect_errors(page, errors)
    page.goto(f"{DESK}/shortlist/")
    page.screenshot(path=str(SHOTS / "00-desk-hero.png"))
    page.click("#job-example")
    page.wait_for_selector("#job-skills .chip")
    page.locator("#job").screenshot(path=str(SHOTS / "03b-job-post.png"))
    page.click("#quick-compare")
    page.wait_for_selector("#board-body tr:nth-child(3)")
    rows = page.locator("#board-body tr")
    check("Compare without AI fills 3 rows from 3 cross-origin cv.json", rows.count() == 3)
    check("rows are verified", page.locator("#board-body .check-verified").count() == 3)
    page.locator("#board").screenshot(path=str(SHOTS / "04-board-no-ai.png"))
    unexpected = [e for e in errors if "agent-manifest.json" not in e and "favicon" not in e]
    check("no console errors on desk page", not unexpected, "; ".join(unexpected)[:400])
    ctx.close()

    print("3. Shortlist desk asks three AgentCVs on another origin (fake LLM)")
    ctx = browser.new_context(viewport={"width": 1280, "height": 1000})
    ctx.add_init_script(INIT_KEY)
    page = ctx.new_page()
    errors = []
    collect_errors(page, errors)
    page.goto(f"{DESK}/shortlist/")
    page.wait_for_function("document.querySelector('#assistant-status').textContent.includes('connected')", timeout=15000)
    page.click("#job-example")
    page.wait_for_selector("#job-skills .chip")
    send(page, "Check all the candidates against the job post and fill the board.")
    page.wait_for_selector("#ns-msgs .ns-consent-actions", timeout=20000)
    page.locator("#assistant").screenshot(path=str(SHOTS / "05-consent-card.png"))
    card = page.locator("#ns-msgs .ns-consent").first.inner_text()
    check("consent card names the candidate site and origin", "AgentCV" in card and "127.0.0.1:8080" in card, card)
    answered = answer_cards(page, "allow", 60000)
    wait_idle(page, 60000)
    check("three consent cards were answered", answered == 3, f"answered {answered}")
    page.wait_for_selector("#board-body tr:nth-child(3)", timeout=20000)
    check("assistant filled 3 board rows", page.locator("#board-body tr").count() == 3)
    check("all assistant rows verified against published data", page.locator("#board-body .check-verified").count() == 3, page.inner_text("#board-body")[:500])
    check("desk reply reports the checks", "verified" in last_bot(page), last_bot(page)[:300])
    page.locator("#board").screenshot(path=str(SHOTS / "06-board-assistant.png"))
    page.locator("#assistant").screenshot(path=str(SHOTS / "07-desk-chat.png"))

    print("4. Interview request opens a window on the candidate's site")
    send(page, "Request an interview with Ayush for the AI Engineer Intern role.")
    page.wait_for_selector("#ns-msgs .ns-consent-actions button[data-d='allow']", timeout=20000)
    page.locator("#ns-msgs .ns-consent-actions button[data-d='allow']").first.click()
    page.wait_for_selector("#ns-msgs .ns-action-window button[data-d='open']", timeout=30000)
    page.locator("#assistant").screenshot(path=str(SHOTS / "08-open-window-prompt.png"))
    with page.expect_popup(timeout=15000) as pop:
        page.locator("#ns-msgs .ns-action-window button[data-d='open']").click()
    popup = pop.value
    popup.wait_for_selector("#write-recruiterName", timeout=20000)
    check("interview window shows the role cleanly", "Role: AI Engineer Intern" in popup.inner_text("body") and "Start 2027" not in popup.inner_text("body").split("Role:")[1].split("\n")[0], popup.inner_text("body")[:400])
    check("interview window is on the candidate's origin", popup.url.startswith(CANDIDATE), popup.url)
    check("window names the calling site", "localhost:8081" in popup.inner_text("body"))
    popup.fill("#write-recruiterName", "Test Recruiter")
    popup.fill("#write-company", "Example Labs")
    popup.fill("#write-recruiterEmail", "recruiter@example.com")
    popup.screenshot(path=str(SHOTS / "09-interview-window.png"), full_page=True)
    popup.click("button[type=submit]")
    try:
        popup.wait_for_selector("text=Drafted, reference", timeout=5000)
        popup.screenshot(path=str(SHOTS / "10-interview-drafted.png"), full_page=True)
    except Exception:
        pass
    wait_idle(page, 60000)
    reply = last_bot(page)
    check("chat gets the reference, not the recruiter's details", "AGCV-" in reply and "recruiter@example.com" not in reply and "Test Recruiter" not in reply, reply[:300])
    page.locator("#assistant").screenshot(path=str(SHOTS / "11-interview-done.png"))
    only_favicon_404s = all("favicon" in json.loads(l)["path"] for f in LOGS.glob("*-requests.jsonl") for l in f.read_text().splitlines() if json.loads(l)["status"] == 404)
    unexpected = [e for e in errors if "agent-manifest.json" not in e and "favicon" not in e and "mailto" not in e and not ("status of 404" in e and only_favicon_404s)]
    check("no console errors during agent runs", not unexpected, "; ".join(unexpected)[:600])
    ctx.close()

    print("5. Candidate page assistant (fake LLM)")
    ctx = browser.new_context(viewport={"width": 1280, "height": 1000})
    ctx.add_init_script(INIT_KEY)
    page = ctx.new_page()
    page.goto(f"{CANDIDATE}/ayush/")
    page.wait_for_function("document.querySelector('#assistant-status').textContent.includes('connected')", timeout=15000)
    send(page, "Check fit: Match role AI Engineer Intern. Skills: Python, LLM agents, MCP, FastAPI, Kubernetes. Start 2027-02-01.")
    wait_idle(page, 60000)
    reply = last_bot(page)
    check("fit_checker answers with coverage and not-found", "Coverage:" in reply and "Kubernetes" in reply, reply[:300])
    page.locator("#assistant").screenshot(path=str(SHOTS / "12-candidate-chat.png"))
    send(page, "I'd like to request an interview for an AI Security Research Intern role.")
    wait_idle(page, 60000)
    check("on its own page, the agent fills the interview form", page.input_value("#interview-role").startswith("AI Security Research Intern"), page.input_value("#interview-role"))
    ctx.close()

    print("5b. Résumé checker: check, share link, assistant")
    ctx = browser.new_context(viewport={"width": 1280, "height": 1000})
    ctx.add_init_script(INIT_KEY)
    page = ctx.new_page()
    errors = []
    collect_errors(page, errors)
    page.goto(f"{CANDIDATE}/check/")
    page.screenshot(path=str(SHOTS / "16-check-top.png"))
    page.click("#check-example")
    page.wait_for_selector("#result .sheet.resume")
    res = page.inner_text("#result")
    check("checker marks up the résumé with highlights and margin notes", page.locator("#result mark.hl-shown").count() >= 6 and page.locator("#line-8 .notes").inner_text().startswith("Python"), res[:300])
    check("checker flags Kubernetes as only listed", page.locator("#result mark.hl-listed", has_text="Kubernetes").count() == 1 and "Not on the résumé (4)" in res, res[:600])
    page.locator("#check").screenshot(path=str(SHOTS / "17-check-result.png"))
    page.click("#make-link")
    page.wait_for_selector("#share-out:not([hidden])")
    link = page.input_value("#share-url")
    check("share link carries the résumé in the #fragment", "/check/#r=" in link and len(link) < 8000, link[:80])
    check("share note says contacts were removed", "Removed 1" in page.inner_text("#share-note"), page.inner_text("#share-note"))
    page.locator("#share").screenshot(path=str(SHOTS / "18-share-link.png"))
    page.wait_for_function("document.querySelector('#assistant-status').textContent.includes('connected')", timeout=15000)
    send(page, "How well does this résumé fit the job post?")
    wait_idle(page, 60000)
    reply = last_bot(page)
    check("assistant answers from the check with line numbers", "Coverage:" in reply and "(line " in reply, reply[:300])
    real = [e for e in errors if not ("status of 404" in e and all("favicon" in json.loads(l)["path"] for l in (LOGS / "candidate-requests.jsonl").read_text().splitlines() if json.loads(l)["status"] == 404))]
    check("no console errors on the checker", not real, "; ".join(real)[:300])
    ctx.close()
    ctx = browser.new_context(viewport={"width": 1280, "height": 1000})
    page = ctx.new_page()
    page.goto(link)
    page.wait_for_selector("#shared-banner:not([hidden])")
    check("shared link opens with banner and résumé filled", "shared" in page.inner_text("#shared-banner") and "Alex Rivera" in page.input_value("#resume-text"))
    check("shared résumé has no email", "alex@example.com" not in page.input_value("#resume-text"))
    page.screenshot(path=str(SHOTS / "19-shared-open.png"))
    reqs = [json.loads(l) for l in (LOGS / "candidate-requests.jsonl").read_text().splitlines()]
    check("the résumé never reached the server (fragment not sent)", not any("Alex" in r.get("path", "") or "r=" in r.get("path", "") for r in reqs))
    ctx.close()

    print("5c. Résumé upload: PDF, Word, scanned PDF")
    ctx = browser.new_context(viewport={"width": 1280, "height": 1000})
    page = ctx.new_page()
    errors = []
    collect_errors(page, errors)
    page.goto(f"{CANDIDATE}/check/")
    fixtures = ROOT / "tests/fixtures"
    page.set_input_files("#resume-file", str(fixtures / "resume.pdf"))
    page.wait_for_function("document.querySelector('#file-status').textContent.startsWith('Read ')", timeout=20000)
    text = page.input_value("#resume-text")
    check("PDF upload fills the résumé text, line by line", "Built Spark and Airflow pipelines" in text and "\nPROJECTS\n" in text, text[:300])
    page.fill("#job-text", "Data engineer: Python, Spark, Airflow, Kubernetes, AWS, Tableau dashboards")
    page.click("#check-form button[type=submit]")
    page.wait_for_selector("#result .sheet.resume")
    res = page.inner_text("#result")
    check("check runs on the uploaded PDF", page.locator("#result mark.hl-shown", has_text="Spark").count() >= 1 and "AWS" in res.split("Not on the résumé")[1], res[:300])
    page.locator("#check").screenshot(path=str(SHOTS / "20-pdf-upload.png"))
    page.set_input_files("#resume-file", str(fixtures / "resume.docx"))
    page.wait_for_function("document.querySelector('#file-status').textContent.includes('resume.docx')", timeout=20000)
    check("Word upload fills the résumé text", "Fraud alerts" in page.input_value("#resume-text") and "EXPERIENCE" in page.input_value("#resume-text"))
    page.set_input_files("#resume-file", str(fixtures / "scanned.pdf"))
    page.wait_for_function("document.querySelector('#file-status').classList.contains('error')", timeout=20000)
    check("scanned PDF gets a helpful message", "scanned" in page.inner_text("#file-status"), page.inner_text("#file-status"))
    reqs = [json.loads(l) for l in (LOGS / "candidate-requests.jsonl").read_text().splitlines()]
    check("uploaded files never reach the server", not any(r["method"] != "GET" for r in reqs))
    real = [e for e in errors if "favicon" not in e and "404" not in e]
    check("no console errors during uploads", not real, "; ".join(real)[:300])
    ctx.close()

    print("6. Security checks from server and LLM logs")
    llm = [json.loads(l) for l in (LOGS / "llm-calls.jsonl").read_text().splitlines()]
    peer_calls = [c for c in llm if c["agent"] in ("cv_guide", "fit_checker") and c["origin"] == DESK]
    check("candidate networks ran in the recruiter's browser on the recruiter's router", len(peer_calls) >= 6, f"{len(peer_calls)} calls")
    reqs = [json.loads(l) for l in (LOGS / "candidate-requests.jsonl").read_text().splitlines()]
    from_desk = [r for r in reqs if r.get("origin") == DESK]
    check("desk fetched candidate files cross-origin", any("agent-manifest.json" in r.get("path", "") for r in from_desk))
    check("no request to the candidate origin carried an Authorization header", not any(r.get("authorization") for r in reqs), str([r for r in reqs if r.get("authorization")])[:300])
    check("no request to the candidate origin carried the key cookie", not any("nsweb_byok" in json.dumps(r.get("cookies", "")) for r in from_desk))

    print("7. A misreported row is flagged (lying desk)")
    PROCS["fake"].terminate()
    PROCS["fake"].wait()
    liar = start(["node", "tests/fake-llm.mjs", "--port", "9000", "--lie"], LOGS / "fake-llm-lie.txt")
    try:
        wait_http(f"{FAKE}/models")
        ctx = browser.new_context(viewport={"width": 1280, "height": 1000})
        ctx.add_init_script(INIT_KEY)
        page = ctx.new_page()
        page.goto(f"{DESK}/shortlist/")
        page.wait_for_function("document.querySelector('#assistant-status').textContent.includes('connected')", timeout=15000)
        page.click("#job-example")
        page.wait_for_selector("#job-skills .chip")
        send(page, "Check all the candidates against the job post and fill the board.")
        answer_cards(page, "always", 60000)
        wait_idle(page, 60000)
        page.wait_for_selector("#board-body tr:nth-child(3)", timeout=20000)
        differs = page.locator("#board-body .check-differs")
        check("page flags the misreported row as differs", differs.count() == 1, page.inner_text("#board-body")[:400])
        check("flag explains the false claim", "Kubernetes" in page.inner_text("#board-body"))
        page.locator("#board").screenshot(path=str(SHOTS / "13-board-differs.png"))
        ctx.close()
    finally:
        liar.terminate()


if __name__ == "__main__":
    main()
