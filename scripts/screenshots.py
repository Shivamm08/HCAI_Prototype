#!/usr/bin/env python3
"""Captures every main FairVoyage screen at 390x844 for the report.

Usage:
    python scripts/screenshots.py [BASE_URL] [OUTPUT_DIR]

    BASE_URL    where FairVoyage runs (default http://localhost:8080)
    OUTPUT_DIR  where the PNG files go (default docs/screenshots)

The script resets the demo data (POST /api/admin/reset) before and after, so only
point it at a demo instance. Screens are captured at 390x844 CSS pixels with a
device scale factor of 2, where the app runs full-screen without the phone frame
and the demo toolbar. Steps that are not the subject of a screenshot (resolving
conflicts, other members approving) go through the API to keep the run short.

Setup: pip install -r scripts/requirements.txt. The installed Google Chrome is used
when there is one, otherwise Playwright's own Chromium (`playwright install chromium`).
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path
from typing import Any

from playwright.sync_api import Browser, Locator, Page, Playwright, expect, sync_playwright
from playwright.sync_api import Error as PlaywrightError

VIEWPORT = {"width": 390, "height": 844}
MARK_ONBOARDED = "localStorage.setItem('fv.onboarded', '1')"
TIMEOUT_MS = 10000


def launch_browser(playwright: Playwright) -> Browser:
    """The system Chrome when it is installed, otherwise Playwright's bundled Chromium."""
    try:
        return playwright.chromium.launch(channel="chrome")
    except PlaywrightError:
        return playwright.chromium.launch()


class Camera:
    def __init__(self, playwright: Playwright, base_url: str, out_dir: Path) -> None:
        self.base = base_url.rstrip("/")
        self.out = out_dir
        self.browser = launch_browser(playwright)
        self.http = playwright.request.new_context(base_url=self.base)
        self.saved: list[str] = []
        self.console_errors: list[str] = []
        expect.set_options(timeout=TIMEOUT_MS)
        self.page = self.new_page("alex")

    # ---------- helpers ----------

    def new_page(self, label: str, onboarded: bool = True) -> Page:
        context = self.browser.new_context(viewport=VIEWPORT, device_scale_factor=2)
        context.set_default_timeout(TIMEOUT_MS)
        if onboarded:
            context.add_init_script(MARK_ONBOARDED)
        page = context.new_page()
        page.on("console", lambda message: self.console_errors.append(f"[{label}] {message.text}") if message.type == "error" else None)
        page.on("pageerror", lambda error: self.console_errors.append(f"[{label}] page error: {error}"))
        return page

    def call(self, method: str, path: str, body: dict[str, Any] | None = None, persona: str = "alex") -> Any:
        response = self.http.fetch(
            f"/api{path}",
            method=method,
            headers={"x-member-id": persona},
            data=body if body is not None else ({} if method != "GET" else None),
        )
        if not response.ok:
            raise RuntimeError(f"{method} /api{path} returned {response.status}: {response.text()[:200]}")
        return response.json()

    def open(self, path: str, persona: str = "alex", page: Page | None = None) -> Page:
        page = page or self.page
        joiner = "&" if "?" in path else "?"
        page.goto(f"{self.base}{path}{joiner}as={persona}")
        page.wait_for_load_state("networkidle")
        return page

    def shot(self, name: str, page: Page | None = None) -> None:
        page = page or self.page
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(350)  # transitions and sheet animations settle
        path = self.out / f"{name}.png"
        page.screenshot(path=str(path))
        self.saved.append(path.name)
        print(f"  {path.name}", flush=True)

    def scroll_main_to(self, target: Locator, offset: int = 12) -> None:
        """Scrolls the screen's main area so the target sits near the top (below the header)."""
        target.first.evaluate(
            """(element, offset) => {
                const main = element.closest('main');
                if (!main) { element.scrollIntoView(); return; }
                const top = element.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
                main.scrollTo(0, Math.max(0, top - offset));
            }""",
            offset,
        )

    def scroll_within(self, target: Locator, offset: int = 12) -> None:
        """Like scroll_main_to, for the nearest scrolling area around the target (a sheet's body)."""
        target.first.evaluate(
            """(element, offset) => {
                let box = element.parentElement;
                while (box && !(box.scrollHeight > box.clientHeight && /(auto|scroll)/.test(getComputedStyle(box).overflowY))) {
                    box = box.parentElement;
                }
                if (!box) { element.scrollIntoView(); return; }
                const top = element.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
                box.scrollTo(0, Math.max(0, top - offset));
            }""",
            offset,
        )

    def scroll_main_top(self, page: Page | None = None) -> None:
        (page or self.page).locator("main").first.evaluate("element => element.scrollTo(0, 0)")

    def close_sheet(self, page: Page | None = None) -> None:
        page = page or self.page
        page.keyboard.press("Escape")
        expect(page.get_by_role("dialog")).to_have_count(0)

    # ---------- screens ----------

    def onboarding(self) -> None:
        page = self.new_page("first-visit", onboarded=False)
        page.goto(f"{self.base}/welcome")
        expect(page.get_by_role("heading", name="Plan in the chat you already use.")).to_be_visible()
        self.shot("01-welcome", page)
        page.get_by_role("button", name="Next", exact=True).click()
        expect(page.get_by_role("heading", level=1, name="FairVoyage keeps track for you.")).to_be_visible()
        self.shot("02-welcome-keeps-track", page)
        page.get_by_role("button", name="Skip", exact=True).click()
        expect(page.get_by_role("heading", name="You're all set")).to_be_visible()
        self.shot("03-welcome-consent", page)
        page.context.close()

    def trips(self) -> None:
        self.open("/trips")
        expect(self.page.get_by_role("heading", name="Welcome, Alex")).to_be_visible()
        self.shot("04-trips")

    def chat(self) -> None:
        page = self.open("/trips/japan/chat")
        expect(page.get_by_role("region", name=re.compile("Since you were here"))).to_be_visible()
        self.shot("05-chat-catch-up-and-chips")
        page.get_by_role("button", name=re.compile(r"^\$150\/night max")).first.click()
        expect(page.get_by_role("dialog").locator("mark").first).to_be_visible()
        self.shot("06-chat-chip-source-sheet")
        self.close_sheet()
        page.get_by_role("button", name=re.compile(r"^Shibuya food walk: picked up from your message")).first.click()
        expect(page.get_by_role("dialog").get_by_role("button", name="Confirm", exact=True)).to_be_visible()
        self.shot("07-chat-confirm-suggested-wish")
        self.close_sheet()

    def ideas(self) -> None:
        page = self.open("/trips/japan/ideas")
        page.get_by_role("radio", name="Category").click()
        unreadable = page.locator("article").filter(has_text="Couldn't read this screenshot")
        expect(unreadable).to_be_visible()
        self.shot("08-ideas-unreadable-screenshot")
        self.scroll_main_to(page.get_by_role("heading", name=re.compile(r"^Stays")))
        self.shot("09-ideas-by-category")
        page.get_by_role("radio", name="City / area").click()
        expect(page.get_by_role("heading", name=re.compile(r"^Kyoto")).first).to_be_visible()
        self.scroll_main_to(page.get_by_role("radio", name="City / area"), offset=16)
        self.shot("10-ideas-by-city")
        page.get_by_role("button", name="Gion Ryokan", exact=True).click()
        sheet = page.get_by_role("dialog")
        expect(sheet.get_by_role("heading", name="Why it's here")).to_be_visible()
        self.shot("11-idea-detail-why-and-source")
        self.scroll_within(sheet.get_by_role("heading", name="Details", exact=True), offset=16)
        expect(sheet.get_by_text("Extracted").first).to_be_in_viewport()
        self.shot("12-idea-detail-with-badges")
        self.close_sheet()
        page.get_by_role("radio", name="Category").click()  # leave the default for the next run

    def decide(self) -> None:
        page = self.open("/trips/japan/decide")
        expect(page.get_by_role("heading", name="Wishes")).to_be_visible()
        self.shot("13-decide-wishes")
        self.scroll_main_to(page.get_by_role("heading", name=re.compile(r"^To sort out")))
        self.shot("14-decide-to-sort-out")
        page = self.open("/trips/japan/decide/conflicts/c-budget-ryokan")
        expect(page.get_by_role("heading", name="Split the stay")).to_be_visible()
        self.shot("15-conflict-suggestion")
        page = self.open("/trips/japan/decide/conflicts/c-pace-nara")
        expect(page.get_by_role("heading", name="Nara + Fushimi Inari")).to_be_visible()
        self.shot("16-conflict-pace-vs-nara")

    def plan(self) -> None:
        # Sort out Japan the way the walk-through does (SPEC 12, step 5).
        self.call("PATCH", "/trips/japan/wishes/japan-w-alex-foodwalk", {"status": "confirmed"})
        self.call("POST", "/trips/japan/conflicts/c-budget-ryokan/resolve", {"suggestionId": "c-budget-ryokan-s1"})
        self.call("POST", "/trips/japan/conflicts/c-pace-nara/resolve", {"suggestionId": "c-pace-nara-s1"})

        page = self.open("/trips/japan/plan")
        expect(page.get_by_role("button", name="Draft plan v1")).to_be_visible()
        self.shot("17-plan-empty-all-sorted")
        page.get_by_role("button", name="Draft plan v1").click()
        expect(page.get_by_role("img", name=re.compile("group fairness"))).to_be_visible()
        page = self.open("/trips/japan/plan")
        self.shot("18-plan-v1-fairness")
        self.scroll_main_to(page.get_by_role("heading", name=re.compile(r"^Plan v1 ·")), offset=0)
        self.shot("19-plan-v1-itinerary")
        self.scroll_main_top()
        page.get_by_role("button", name="How is this calculated?").click()
        expect(page.get_by_role("dialog")).to_be_visible()
        self.shot("20-fairness-explanation-sheet")
        self.close_sheet()
        page.get_by_role("button", name="Share v1 with the group").click()
        expect(page.get_by_text("Ready to approve?")).to_be_visible()

        self.call("POST", "/demo/japan/ken-eases-nara")
        page = self.open("/trips/japan/chat")
        expect(page.get_by_role("article").filter(has_text="Ken asked to ease Friday").last).to_be_visible()
        self.shot("21-chat-change-request")
        page = self.open("/trips/japan/plan/compare/1/2")
        expect(page.get_by_role("heading", name="What changed")).to_be_visible()
        self.shot("22-plan-diff-v1-to-v2")
        page.get_by_role("button", name="Send v2 for a vote").click()
        expect(page.get_by_text("Ready to approve?")).to_be_visible()

        self.call("POST", "/demo/japan/others-approve")
        page = self.open("/trips/japan/plan")
        expect(page.get_by_text("3 of 4 approved")).to_be_visible()
        self.shot("23-plan-approval")
        page.get_by_role("button", name="Approve v2").click()
        expect(page.get_by_role("heading", name="Your schedule")).to_be_visible()

        page = self.open("/trips/japan/plan")
        self.shot("24-final-plan")
        page.get_by_role("button", name=re.compile(r"Jun 17, Kyoto")).click()
        task = page.get_by_role("group", name=re.compile(r"^Book .*ryokan", re.I)).first
        task.get_by_label("Who books?").select_option(label="Sarah")
        expect(task.get_by_label("Who books?")).to_have_value("sarah")
        page = self.open("/trips/japan/plan")
        page.get_by_role("button", name=re.compile(r"Jun 17, Kyoto")).click()
        self.scroll_main_to(page.get_by_text("Mid-range ryokan, Kyoto", exact=True), offset=40)
        self.shot("25-final-plan-booking-task")

    def poll(self) -> None:
        page = self.open("/trips/iberia/decide/polls/p-where")
        expect(page.get_by_role("heading", name="Spain or Portugal?")).to_be_visible()
        self.shot("26-poll-blind-vote")
        page.get_by_role("button", name=re.compile(r"^Spain")).first.click()
        expect(page.get_by_text("It's a tie").first).to_be_visible()
        page = self.open("/trips/iberia/decide/polls/p-where")
        self.shot("27-poll-revealed-tie")
        self.scroll_main_to(page.locator("article").filter(has_text="Start in Seville, end in Lisbon"), offset=8)
        self.shot("28-poll-tie-breaker-compromises")

    def privacy(self) -> None:
        budget = next(w for w in self.call("GET", "/trips/japan")["wishes"] if w["memberId"] == "alex" and w["type"] == "budget")
        self.call("PATCH", f"/trips/japan/wishes/{budget['id']}", {"visibility": "private"})
        mia = self.new_page("mia")
        self.open("/trips/japan/decide", persona="mia", page=mia)
        expect(mia.get_by_text(re.compile("private limit", re.I)).first).to_be_visible()
        self.shot("29-decide-private-limit-as-mia", mia)
        mia.context.close()

    def import_flow(self) -> None:
        page = self.open("/trips/new")
        expect(page.get_by_role("heading", name="New trip")).to_be_visible()
        self.shot("30-new-trip")
        page.get_by_text("Import WhatsApp chat (.txt)").click()
        page.get_by_role("button", name="Use sample export").click()
        found = page.get_by_role("heading", name=re.compile(r"We found \d+ messages"))
        expect(found).to_be_visible()
        self.scroll_main_to(found, offset=24)
        self.shot("31-import-preview")
        # Starts at the suggested dates card, so no card is cut off under the header.
        self.scroll_main_to(page.get_by_text("Suggested from chat").first, offset=24)
        self.shot("32-import-name-matching")
        page.get_by_role("button", name="Import & organize").click()
        expect(page.get_by_role("heading", name=re.compile(r"is ready$"))).to_be_visible(timeout=20000)
        self.shot("33-import-result")
        page.get_by_role("link", name="See ideas").click()
        expect(page.locator("article").first).to_be_visible()
        self.shot("34-imported-ideas")

    def profile(self) -> None:
        page = self.open("/profile")
        expect(page.get_by_role("heading", name="Profile")).to_be_visible()
        self.shot("35-profile")
        page = self.open("/profile/permissions")
        expect(page.get_by_role("switch", name="AI processing")).to_be_visible()
        self.shot("36-data-permissions")
        page = self.open("/about-ai")
        self.shot("37-about-ai")

    def lisbon(self) -> None:
        page = self.open("/trips/lisbon/plan")
        expect(page.get_by_role("heading", name="Your schedule")).to_be_visible()
        self.shot("38-lisbon-final-plan")

    # ---------- whole run ----------

    def run(self) -> int:
        self.call("POST", "/admin/reset")
        print(f"Capturing {self.base} into {self.out}", flush=True)
        failures = 0
        for section in (self.onboarding, self.trips, self.chat, self.ideas, self.decide, self.plan, self.poll,
                        self.privacy, self.import_flow, self.profile, self.lisbon):
            try:
                section()
            except Exception as error:  # noqa: BLE001 - report and continue with the next screen
                failures += 1
                print(f"  FAILED in {section.__name__}: {' '.join(str(error).split())[:300]}", flush=True)
        self.call("POST", "/admin/reset")
        self.browser.close()
        self.http.dispose()
        print(f"{len(self.saved)} screenshots saved; {failures} section(s) failed.")
        if self.console_errors:
            print("Console errors:")
            for error in self.console_errors[:20]:
                print(f"  {error}")
        return 1 if failures or self.console_errors else 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Capture FairVoyage screens at 390x844 for the report.")
    parser.add_argument("base_url", nargs="?", default="http://localhost:8080", help="where the app runs")
    parser.add_argument("output_dir", nargs="?", default="docs/screenshots", help="where the PNG files go")
    args = parser.parse_args()
    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        return Camera(playwright, args.base_url, out_dir).run()


if __name__ == "__main__":
    sys.exit(main())
