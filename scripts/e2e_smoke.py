#!/usr/bin/env python3
"""End-to-end smoke test: the twelve acceptance steps of docs/SPEC.md, section 12.

Usage:
    python scripts/e2e_smoke.py [BASE_URL] [OUTPUT_DIR]

    BASE_URL    where FairVoyage runs (default http://localhost:8080, as with
                `docker compose up` or `npm start`)
    OUTPUT_DIR  folder for one screenshot per step (default ./e2e-output)

The script resets the demo data first (POST /api/admin/reset), so only point it at a
demo instance. It drives the app at 390x844 as Alex. Demo actions and "Viewing as"
go through the desktop demo toolbar, the way a presenter uses them. The exit status
is 1 when a step fails or the browser logs a console error.

Setup: pip install -r scripts/requirements.txt. The installed Google Chrome is used
when there is one, otherwise Playwright's own Chromium (`playwright install chromium`).
"""

from __future__ import annotations

import argparse
import re
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

from playwright.sync_api import Browser, BrowserContext, Page, Playwright, expect, sync_playwright
from playwright.sync_api import Error as PlaywrightError

MOBILE = {"width": 390, "height": 844}
DESKTOP = {"width": 1280, "height": 900}
MARK_ONBOARDED = "localStorage.setItem('fv.onboarded', '1')"
TIMEOUT_MS = 8000
SUSHI_MESSAGE = "Can we add a sushi lunch at Tsukiji?"


@dataclass
class StepResult:
    number: int
    title: str
    status: str  # "PASS", "FAIL" or "SKIP"
    detail: str
    seconds: float
    screenshot: str | None


def launch_browser(playwright: Playwright) -> Browser:
    """The system Chrome when it is installed, otherwise Playwright's bundled Chromium."""
    try:
        return playwright.chromium.launch(channel="chrome")
    except PlaywrightError:
        return playwright.chromium.launch()


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:48]


class Walkthrough:
    def __init__(self, playwright: Playwright, base_url: str, out_dir: Path) -> None:
        self.base = base_url.rstrip("/")
        self.out = out_dir
        self.browser = launch_browser(playwright)
        self.http = playwright.request.new_context(base_url=self.base)
        self.console_errors: list[str] = []
        self.results: list[StepResult] = []
        self.notes: list[str] = []
        self.captured: str | None = None
        self._desktop: Page | None = None
        expect.set_options(timeout=TIMEOUT_MS)
        # Alex's phone for steps 2-11 (step 1 uses a fresh profile of its own).
        self.page = self.new_page("alex")

    # ---------- helpers ----------

    def new_page(self, label: str, viewport: dict[str, int] = MOBILE, onboarded: bool = True) -> Page:
        context: BrowserContext = self.browser.new_context(viewport=viewport, device_scale_factor=2, accept_downloads=True)
        context.set_default_timeout(TIMEOUT_MS)
        if onboarded:
            context.add_init_script(MARK_ONBOARDED)
        page = context.new_page()
        page.on("console", lambda message: self.console_errors.append(f"[{label}] {message.text}") if message.type == "error" else None)
        page.on("pageerror", lambda error: self.console_errors.append(f"[{label}] page error: {error}"))
        return page

    def url(self, path: str, persona: str | None = None) -> str:
        if persona is None:
            return f"{self.base}{path}"
        joiner = "&" if "?" in path else "?"
        return f"{self.base}{path}{joiner}as={persona}"

    def call(self, method: str, path: str, body: dict[str, Any] | None = None, persona: str = "alex") -> Any:
        """A JSON API call as one of the demo personas."""
        response = self.http.fetch(
            f"/api{path}",
            method=method,
            headers={"x-member-id": persona},
            data=body if body is not None else ({} if method != "GET" else None),
        )
        if not response.ok:
            raise AssertionError(f"{method} /api{path} returned {response.status}: {response.text()[:200]}")
        return response.json()

    def note(self, text: str) -> None:
        self.notes.append(text)
        print(f"      {text}", flush=True)

    def capture(self, page: Page, name: str) -> None:
        """The one screenshot of the current step."""
        page.wait_for_timeout(250)  # let transitions settle
        path = self.out / name
        page.screenshot(path=str(path))
        self.captured = path.name

    def close_sheet(self, page: Page) -> None:
        page.keyboard.press("Escape")
        expect(page.get_by_role("dialog")).to_have_count(0)

    @property
    def desktop(self) -> Page:
        """A desktop tab (with the demo toolbar), viewing as Alex unless switched."""
        if self._desktop is None:
            self._desktop = self.new_page("desktop", DESKTOP)
        return self._desktop

    def demo_action(self, trip_id: str, label: str) -> None:
        """Runs a demo action from the toolbar, as a presenter would."""
        page = self.desktop
        page.goto(self.url(f"/trips/{trip_id}/plan", "alex"))
        toolbar = page.get_by_role("region", name=re.compile("Demo toolbar"))
        toolbar.get_by_role("button", name="Demo actions").click()
        action = toolbar.get_by_role("button", name=re.compile(re.escape(label)))
        expect(action).to_be_visible()
        if action.is_disabled():
            raise AssertionError(f"Demo action '{label}' is disabled: {action.inner_text()}")
        action.click()
        expect(page.get_by_text(f"Done: {label}")).to_be_visible(timeout=15000)
        self.note(f"demo action: {label}")

    # ---------- runner ----------

    def run(self, number: int, title: str, step: Callable[[], None], needs: tuple[int, ...] = ()) -> None:
        failed = [n for n in needs if not self.passed(n)]
        print(f"[{number:>2}] {title}", flush=True)
        if failed:
            detail = f"skipped because step {', '.join(map(str, failed))} did not pass"
            print(f"      SKIP: {detail}", flush=True)
            self.results.append(StepResult(number, title, "SKIP", detail, 0.0, None))
            return
        self.notes, self.captured = [], None
        errors_before = len(self.console_errors)
        started = time.monotonic()
        status, detail = "PASS", ""
        try:
            step()
            new_errors = self.console_errors[errors_before:]
            if new_errors:
                raise AssertionError("console errors: " + " | ".join(new_errors[:3]))
        except Exception as error:  # noqa: BLE001 - every failure is reported, then the next step runs
            status = "FAIL"
            detail = " ".join(str(error).split())[:600]
            try:
                target = self._desktop if self._desktop and number == 12 else self.page
                path = self.out / f"step-{number:02d}-{slugify(title)}-FAILED.png"
                target.screenshot(path=str(path))
                self.captured = path.name
            except PlaywrightError:
                pass
        seconds = time.monotonic() - started
        if status == "PASS":
            detail = "; ".join(self.notes)
        print(f"      {status} in {seconds:.1f}s{': ' + detail if status == 'FAIL' else ''}", flush=True)
        self.results.append(StepResult(number, title, status, detail, seconds, self.captured))

    def passed(self, number: int) -> bool:
        return any(result.number == number and result.status == "PASS" for result in self.results)

    def shot_name(self, number: int, name: str) -> str:
        return f"step-{number:02d}-{name}.png"

    # ---------- the twelve steps ----------

    def step1_welcome(self) -> None:
        """First visit: Welcome -> Get started -> Trips. Japan shows "2 to sort out"."""
        page = self.new_page("first-visit", onboarded=False)
        page.goto(self.url("/"))
        expect(page).to_have_url(re.compile(r"/welcome"))
        expect(page.get_by_role("heading", name="Plan in the chat you already use.")).to_be_visible()
        for title in ("FairVoyage keeps track for you.", "Fair options, everyone agrees."):
            page.get_by_role("button", name="Next", exact=True).click()
            expect(page.get_by_role("heading", level=1, name=title)).to_be_visible()
        page.get_by_role("button", name="Next", exact=True).click()
        expect(page.get_by_role("heading", name="You're all set")).to_be_visible()
        expect(page.get_by_role("main").get_by_text("Alex", exact=True)).to_be_visible()
        page.get_by_role("button", name="Get started").click()
        expect(page).to_have_url(re.compile(r"/trips$"))
        expect(page.get_by_role("heading", name="Welcome, Alex")).to_be_visible()
        japan = page.get_by_role("link", name=re.compile(r"^Japan Trip"))
        expect(japan.get_by_text("2 to sort out", exact=True)).to_be_visible()
        self.note("Welcome steps 1-3, consent, Get started; Japan Trip shows '2 to sort out'")
        self.capture(page, self.shot_name(1, "trips-after-welcome"))
        page.context.close()

    def step2_chat(self) -> None:
        """Japan chat: catch-up card, the "$150/night max" source sheet, confirm "Shibuya food walk"."""
        page = self.page
        page.goto(self.url("/trips/japan/chat", "alex"))
        catch_up = page.get_by_role("region", name=re.compile("Since you were here"))
        expect(catch_up).to_be_visible()
        for item in ("5 messages", "3 new ideas", "1 wish to confirm", "1 new conflict"):
            expect(catch_up.get_by_text(item)).to_be_visible()
        self.note("catch-up: 5 messages · 3 new ideas · 1 wish to confirm · 1 new conflict")
        self.capture(page, self.shot_name(2, "chat-catch-up"))

        page.get_by_role("button", name=re.compile(r"^\$150\/night max")).first.click()
        sheet = page.get_by_role("dialog")
        expect(sheet).to_be_visible()
        expect(sheet.locator("mark").filter(has_text="my max is $150 a night")).to_be_visible()
        expect(sheet.get_by_text("Hard limit").first).to_be_visible()
        self.note("source sheet quotes 'my max is $150 a night'")
        self.close_sheet(page)

        page.get_by_role("button", name=re.compile(r"^Shibuya food walk: picked up from your message")).first.click()
        sheet = page.get_by_role("dialog")
        sheet.get_by_role("button", name="Confirm", exact=True).click()
        expect(page.get_by_role("dialog")).to_have_count(0)
        expect(page.get_by_role("button", name=re.compile(r"^Shibuya food walk: wish picked up")).first).to_be_visible()
        wish = next(w for w in self.call("GET", "/trips/japan")["wishes"] if w["label"] == "Shibuya food walk")
        assert wish["status"] == "confirmed", wish["status"]
        self.note("Shibuya food walk confirmed")

    def step3_send(self) -> None:
        """Send "Can we add a sushi lunch at Tsukiji?": an idea and a chip appear within about 1 s."""
        page = self.page
        if "/trips/japan/chat" not in page.url:
            page.goto(self.url("/trips/japan/chat", "alex"))
        page.get_by_label("Message", exact=True).fill(SUSHI_MESSAGE)
        started = time.monotonic()
        page.get_by_role("button", name="Send", exact=True).click()
        sent = page.get_by_role("listitem").filter(has_text=SUSHI_MESSAGE)
        expect(sent).to_be_visible()
        expect(sent.get_by_role("button", name=re.compile("sushi", re.I)).first).to_be_visible(timeout=5000)
        elapsed = time.monotonic() - started
        ideas = self.call("GET", "/trips/japan")["ideas"]
        sushi = [idea for idea in ideas if "sushi" in idea["title"].lower()]
        assert sushi, "no sushi idea was created"
        self.note(f"chip after {elapsed:.2f}s; new idea '{sushi[0]['title']}' ({sushi[0]['category']})")
        self.capture(page, self.shot_name(3, "chat-new-chips"))

    def step4_ideas(self) -> None:
        """Ideas: group by City; Gion Ryokan's Extracted $220 with its source; skip the unreadable
        screenshot; vote for teamLab; the external link opens."""
        page = self.page
        page.goto(self.url("/trips/japan/ideas", "alex"))
        page.get_by_role("radio", name="City / area").click()
        expect(page.get_by_role("heading", name=re.compile(r"^Kyoto")).first).to_be_visible()
        expect(page.get_by_role("heading", name=re.compile(r"^Tokyo")).first).to_be_visible()

        page.get_by_role("button", name="Gion Ryokan", exact=True).click()
        sheet = page.get_by_role("dialog")
        expect(sheet.get_by_text("$220/night").first).to_be_visible()
        expect(sheet.get_by_text("Extracted").first).to_be_visible()
        expect(sheet.locator("mark").filter(has_text="$220").first).to_be_visible()
        self.note("Gion Ryokan: $220/night Extracted, source highlighted")
        self.close_sheet(page)

        unreadable = page.locator("article").filter(has_text="Couldn't read this screenshot")
        expect(unreadable).to_have_count(1)
        unreadable.get_by_role("button", name="Skip").click()
        expect(page.locator("article").filter(has_text="Couldn't read this screenshot")).to_have_count(0)
        self.note("unreadable IMG_2041.jpg skipped")

        team = page.locator("article").filter(has=page.get_by_role("button", name="teamLab Planets", exact=True))
        vote = team.get_by_role("button", name=re.compile(r"^Vote for teamLab Planets"))
        vote.click()
        expect(vote).to_have_attribute("aria-pressed", "true")
        idea = next(i for i in self.call("GET", "/trips/japan")["ideas"] if i["title"] == "teamLab Planets")
        assert "alex" in idea["votes"], idea["votes"]
        self.note(f"teamLab vote on ({len(idea['votes'])} votes)")

        link = team.get_by_role("link", name=re.compile("Tickets|Open|Website"))
        expect(link.first).to_have_attribute("target", "_blank")
        with page.expect_popup() as popup_info:
            link.first.click()
        popup = popup_info.value
        target = popup.url
        popup.close()
        assert target.startswith("https://"), target
        self.note(f"external link opened a new tab ({target[:40]}…)")
        page.locator("main").evaluate("element => element.scrollTo(0, 0)")
        self.capture(page, self.shot_name(4, "ideas-by-city"))

    def step5_decide(self) -> None:
        """Decide: accept "Split the stay", Undo, accept again, next conflict, accept
        "Nara + Fushimi Inari", then "All sorted. Draft the plan?"."""
        page = self.page
        page.goto(self.url("/trips/japan/decide", "alex"))
        expect(page.get_by_role("heading", name="Wishes")).to_be_visible()
        for name in ("Sarah", "Ken", "Mia"):
            expect(page.get_by_text(name, exact=True).first).to_be_visible()
        page.get_by_role("link", name="Review 2 conflicts").click()
        expect(page.get_by_role("heading", name="Budget vs. Ryokan")).to_be_visible()
        expect(page.get_by_role("heading", name="Split the stay")).to_be_visible()
        page.get_by_role("button", name="Accept & update plan").click()
        expect(page.get_by_text("Plan updated")).to_be_visible()
        page.get_by_role("button", name="Undo").click()
        expect(page.get_by_role("button", name="Accept & update plan")).to_be_visible()
        conflict = next(c for c in self.call("GET", "/trips/japan")["conflicts"] if c["id"] == "c-budget-ryokan")
        assert conflict["status"] == "open", conflict["status"]
        self.note("Split the stay accepted, undone (open again)")
        page.get_by_role("button", name="Accept & update plan").click()
        expect(page.get_by_text("Plan updated")).to_be_visible()
        page.get_by_role("link", name="Next conflict").click()
        expect(page.get_by_role("heading", name="Pace vs. Nara day")).to_be_visible()
        expect(page.get_by_role("heading", name="Nara + Fushimi Inari")).to_be_visible()
        page.get_by_role("button", name="Accept & update plan").click()
        expect(page.get_by_text("All sorted. Draft the plan?")).to_be_visible()
        statuses = {c["id"]: c["status"] for c in self.call("GET", "/trips/japan")["conflicts"]}
        assert all(status == "resolved" for status in statuses.values()), statuses
        self.note("both conflicts resolved: 'All sorted. Draft the plan?'")
        self.capture(page, self.shot_name(5, "all-sorted"))

    def step6_plan(self) -> None:
        """Plan: Draft v1, fairness about 85-92%, "How is this calculated?", Share v1."""
        page = self.page
        page.goto(self.url("/trips/japan/plan", "alex"))
        page.get_by_role("button", name="Draft plan v1").click()
        expect(page.get_by_text("Balanced Split-Stay").first).to_be_visible()
        ring = page.get_by_role("img", name=re.compile(r"group fairness"))
        expect(ring).to_be_visible()
        score = int(re.search(r"(\d+)%", ring.get_attribute("aria-label") or "").group(1))  # type: ignore[union-attr]
        assert 85 <= score <= 92, f"group fairness {score}% is outside 85-92"
        self.note(f"v1 'Balanced Split-Stay' at ≈{score}% group fairness")
        page.get_by_role("button", name="How is this calculated?").click()
        sheet = page.get_by_role("dialog")
        expect(sheet).to_be_visible()
        expect(sheet.get_by_text(re.compile("hard", re.I)).first).to_be_visible()
        self.capture(page, self.shot_name(6, "fairness-explained"))
        self.close_sheet(page)
        page.get_by_role("button", name="Share v1 with the group").click()
        expect(page.get_by_text("Ready to approve?")).to_be_visible()
        plan = self.call("GET", "/trips/japan")["plans"][-1]
        assert plan["version"] == 1 and plan["status"] == "voting", (plan["version"], plan["status"])
        messages = self.call("GET", "/trips/japan")["messages"]
        assert any(m["kind"] == "ai" and "shared Plan v1" in m["text"] for m in messages), "no 'shared Plan v1' message"
        self.note("v1 shared for a vote; chat message posted")

    def step7_change_request(self) -> None:
        """Demo action "Ken asks to ease the Nara day": AI message -> Review v2 -> diff -> Send v2 for a vote."""
        self.demo_action("japan", "Ken asks to ease the Nara day")
        page = self.page
        page.goto(self.url("/trips/japan/chat", "alex"))
        ai_message = page.get_by_role("article").filter(has_text="Ken asked to ease Friday")
        expect(ai_message.last).to_be_visible()
        self.note("AI message: " + " ".join(ai_message.last.inner_text().split())[:90])
        ai_message.last.get_by_role("link", name="Review v2").click()
        expect(page).to_have_url(re.compile(r"/plan/compare/1/2"))
        expect(page.get_by_role("heading", name="What changed")).to_be_visible()
        expect(page.get_by_text("Eased").first).to_be_visible()
        expect(page.get_by_text("Moved").first).to_be_visible()
        diff = self.call("GET", "/trips/japan/plans/compare/1/2")
        changes = {day["date"]: day["change"] for day in diff["days"] if day["change"] != "Same"}
        self.note(f"diff {changes}, group {diff['fairnessDelta']['group']:+d}")
        self.capture(page, self.shot_name(7, "diff-v1-v2"))
        page.get_by_role("button", name="Send v2 for a vote").click()
        expect(page.get_by_text("Ready to approve?")).to_be_visible()
        plan = self.call("GET", "/trips/japan")["plans"][-1]
        assert plan["version"] == 2 and plan["status"] == "voting", (plan["version"], plan["status"])

    def step8_approve(self) -> None:
        """Demo action "Others approve the plan", Approve v2 as Alex, assign "Book ryokan" to Sarah, Export .ics."""
        self.demo_action("japan", "Others approve the plan")
        page = self.page
        page.goto(self.url("/trips/japan/plan", "alex"))
        expect(page.get_by_text("3 of 4 approved")).to_be_visible()
        page.get_by_role("button", name="Approve v2").click()
        expect(page.get_by_role("heading", name="Your schedule")).to_be_visible()
        bundle = self.call("GET", "/trips/japan")
        assert bundle["trip"]["stage"] == "agreed", bundle["trip"]["stage"]
        self.note("v2 approved by all 4; stage 'agreed'")
        page.get_by_role("button", name=re.compile(r"Jun 17, Kyoto")).click()
        task = page.get_by_role("group", name=re.compile(r"^Book .*ryokan", re.I)).first
        expect(task).to_be_visible()
        task.get_by_label("Who books?").select_option(label="Sarah")
        expect(task.get_by_label("Who books?")).to_have_value("sarah")
        page.wait_for_timeout(400)
        plan = next(p for p in self.call("GET", "/trips/japan")["plans"] if p["status"] == "approved")
        assignees = [item.get("booking", {}).get("assigneeId") for day in plan["days"] for item in day["items"] if item["kind"] == "stay"]
        assert "sarah" in assignees, assignees
        self.note("ryokan booking assigned to Sarah")
        self.capture(page, self.shot_name(8, "final-plan-booking"))
        with page.expect_download() as download_info:
            page.get_by_role("button", name="Export .ics").click()
        download = download_info.value
        path = self.out / download.suggested_filename
        download.save_as(str(path))
        text = path.read_text(encoding="utf-8")
        assert text.startswith("BEGIN:VCALENDAR") and "BEGIN:VEVENT" in text, "not an iCalendar file"
        self.note(f"exported {download.suggested_filename} ({text.count('BEGIN:VEVENT')} events)")

    def step9_iberia(self) -> None:
        """Iberia: open the vote from the chat, vote Spain, 2-2 tie, 3 compromises, everyone picks,
        pick Seville -> Lisbon, decided, Draft plan."""
        page = self.page
        page.goto(self.url("/trips/iberia/chat", "alex"))
        page.get_by_role("link", name="Vote", exact=True).last.click()
        expect(page).to_have_url(re.compile(r"/decide/polls/p-where"))
        expect(page.get_by_role("heading", name="Spain or Portugal?")).to_be_visible()
        poll = self.call("GET", "/trips/iberia")["polls"][0]
        assert "results" not in poll and "votes" not in poll, "votes leaked before the reveal"
        self.note(f"blind vote: {len(poll['votedMemberIds'])} of 4 voted, no results sent")
        page.get_by_role("button", name=re.compile(r"^Spain")).first.click()
        expect(page.get_by_text("It's a tie").first).to_be_visible()
        cards = page.get_by_role("button", name="Pick this")
        expect(cards).to_have_count(3)
        self.note("revealed 2–2 tie with 3 compromise cards")
        self.demo_action("iberia", "Everyone picks a compromise")
        card = page.locator("article").filter(has_text="Start in Seville, end in Lisbon").first
        card.scroll_into_view_if_needed()
        card.get_by_role("button", name="Pick this").click()
        expect(page.get_by_text("Decided").first).to_be_visible()
        trip = self.call("GET", "/trips/iberia")["trip"]
        assert trip["destinations"] == ["Seville", "Lisbon"], trip["destinations"]
        self.note(f"decided: {' → '.join(trip['destinations'])}")
        page.locator("main").evaluate("element => element.scrollTo(0, 0)")
        self.capture(page, self.shot_name(9, "iberia-decided"))
        page.get_by_role("button", name="Draft plan v1").first.click()
        expect(page).to_have_url(re.compile(r"/trips/iberia/plan"))
        expect(page.get_by_text("Seville → Lisbon").first).to_be_visible()
        self.note("Iberia plan v1 drafted: Seville → Lisbon")

    def step10_import(self) -> None:
        """New trip -> Import WhatsApp -> sample export -> map names -> import -> Ideas."""
        page = self.page
        page.goto(self.url("/trips/new", "alex"))
        page.get_by_text("Import WhatsApp chat (.txt)").click()
        page.get_by_role("button", name="Use sample export").click()
        found = page.get_by_role("heading", name=re.compile(r"We found \d+ messages from 4 people"))
        expect(found).to_be_visible()
        self.note(found.inner_text())
        expect(page.get_by_label("Who is Alex Morgan in FairVoyage?")).to_have_value("member:alex")
        expect(page.get_by_label("Who is Sarah Kim in FairVoyage?")).to_have_value("member:sarah")
        expect(page.get_by_label("Who is Marco Rossi in FairVoyage?")).to_have_value("new")
        page.get_by_role("button", name="Import & organize").click()
        expect(page.get_by_role("heading", name="Iceland Road Trip is ready")).to_be_visible(timeout=20000)
        result = page.get_by_text(re.compile(r"^Organized \d+ messages"))
        self.note(result.inner_text())
        page.get_by_role("link", name="See ideas").click()
        expect(page).to_have_url(re.compile(r"/trips/[a-z0-9-]+/ideas"))
        expect(page.locator("article").filter(has_text="Blue Lagoon").first).to_be_visible()
        expect(page.locator("article").filter(has_text="Couldn't read").first).to_be_visible()
        expect(page.get_by_text("Not found").first).to_be_visible()
        self.note("Ideas show the organized cards, the unreadable photo and a 'Not found' price")
        self.capture(page, self.shot_name(10, "imported-ideas"))

    def step11_ai_off(self) -> None:
        """Profile -> Data permissions -> AI processing off -> the chat says AI is off."""
        page = self.page
        page.goto(self.url("/profile", "alex"))
        page.get_by_role("link", name=re.compile("Data permissions")).click()
        expect(page).to_have_url(re.compile(r"/profile/permissions"))
        switch = page.get_by_role("switch", name="AI processing")
        expect(switch).to_be_checked()
        switch.click()
        expect(switch).not_to_be_checked()
        assert self.call("GET", "/profile")["permissions"]["aiProcessing"] is False
        page.goto(self.url("/trips/japan/chat", "alex"))
        expect(page.get_by_text("AI is off for you").first).to_be_visible()
        self.note("chat shows 'AI is off for you'")
        self.capture(page, self.shot_name(11, "chat-ai-off"))
        # Turn it back on for the rest of the demo.
        self.call("PATCH", "/profile", {"permissions": {"aiProcessing": True}})

    def step12_mia(self) -> None:
        """Viewing as Mia (demo toolbar): her own suggested chips are confirmable, and Alex's
        private wish shows as "Private limit"."""
        # Alex makes his budget private first (Decide -> Edit your wishes).
        page = self.page
        page.goto(self.url("/trips/japan/decide", "alex"))
        page.get_by_role("button", name="Edit your wishes").click()
        page.get_by_role("button", name="Edit $150/night max").click()
        editor = page.get_by_role("dialog", name="Edit wish")
        editor.get_by_role("radio", name="Private").click()
        editor.get_by_role("button", name="Save", exact=True).click()
        expect(page.get_by_text("Wish updated")).to_be_visible()
        self.close_sheet(page)
        self.note("Alex switched '$150/night max' to Private")

        desk = self.desktop
        desk.goto(self.url("/trips/japan/chat", "alex"))
        toolbar = desk.get_by_role("region", name=re.compile("Demo toolbar"))
        toolbar.get_by_role("button", name=re.compile(r"^Viewing as")).click()
        toolbar.get_by_role("button", name="Mia", exact=True).click()
        expect(desk.get_by_text("Viewing as Mia").first).to_be_visible()
        desk.get_by_label("Message", exact=True).fill("I'd love a day in Hiroshima too")
        desk.get_by_role("button", name="Send", exact=True).click()
        mine = desk.get_by_role("button", name=re.compile(r"picked up from your message\. Confirm"))
        expect(mine.first).to_be_visible(timeout=5000)
        mine.first.click()
        sheet = desk.get_by_role("dialog")
        for action in ("Confirm", "Edit", "Dismiss"):
            expect(sheet.get_by_role("button", name=action, exact=True)).to_be_visible()
        self.note("Mia's own new chip is confirmable (Confirm / Edit / Dismiss)")
        self.close_sheet(desk)

        desk.get_by_role("link", name="Decide", exact=True).click()
        expect(desk.get_by_role("heading", name="Wishes")).to_be_visible()
        expect(desk.get_by_text(re.compile(r"private limit", re.I)).first).to_be_visible()
        bundle = self.call("GET", "/trips/japan", persona="mia")
        alex_budget = [w for w in bundle["wishes"] if w["memberId"] == "alex" and w["type"] == "budget"]
        assert alex_budget and alex_budget[0]["label"] == "Private limit" and not alex_budget[0].get("value"), alex_budget
        self.note("Mia sees Alex's budget only as 'Private limit' (no value in her data)")
        self.capture(desk, self.shot_name(12, "mia-sees-private-limit"))

    # ---------- whole run ----------

    def run_all(self) -> bool:
        self.call("POST", "/admin/reset")
        print(f"Demo reset at {self.base}", flush=True)
        self.run(1, "Welcome -> Get started -> Trips", self.step1_welcome)
        self.run(2, "Japan chat: catch-up, source sheet, confirm a wish", self.step2_chat)
        self.run(3, "Send a message: new idea and chip", self.step3_send)
        self.run(4, "Ideas: city groups, details, skip, vote, link", self.step4_ideas)
        self.run(5, "Decide: resolve both conflicts with Undo", self.step5_decide)
        self.run(6, "Plan: draft v1, fairness, share", self.step6_plan, needs=(5,))
        self.run(7, "Change request: v2 and its diff", self.step7_change_request, needs=(6,))
        self.run(8, "Approval, final plan, booking, .ics", self.step8_approve, needs=(7,))
        self.run(9, "Iberia: blind vote, tie-breaker, decision", self.step9_iberia)
        self.run(10, "Import a WhatsApp export", self.step10_import)
        self.run(11, "AI processing off", self.step11_ai_off)
        self.run(12, "Viewing as Mia: confirmable chips, private limit", self.step12_mia)
        self.browser.close()
        self.http.dispose()
        return self.report()

    def report(self) -> bool:
        print("\nResults")
        for result in self.results:
            shot = f" [{result.screenshot}]" if result.screenshot else ""
            print(f"  {result.status:<4} {result.number:>2}. {result.title} ({result.seconds:.1f}s){shot}")
            if result.detail:
                print(f"        {result.detail}")
        if self.console_errors:
            print(f"\nConsole errors ({len(self.console_errors)}):")
            for error in self.console_errors[:20]:
                print(f"  {error}")
        else:
            print("\nNo console errors.")
        passed = sum(result.status == "PASS" for result in self.results)
        print(f"\n{passed} of {len(self.results)} steps passed. Screenshots in {self.out}")
        return passed == len(self.results) and not self.console_errors


def main() -> int:
    parser = argparse.ArgumentParser(description="FairVoyage end-to-end smoke test (SPEC section 12).")
    parser.add_argument("base_url", nargs="?", default="http://localhost:8080", help="where the app runs")
    parser.add_argument("output_dir", nargs="?", default="e2e-output", help="folder for the screenshots")
    args = parser.parse_args()
    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("step-*.png"):  # screenshots from an earlier run
        old.unlink()
    with sync_playwright() as playwright:
        ok = Walkthrough(playwright, args.base_url, out_dir).run_all()
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
