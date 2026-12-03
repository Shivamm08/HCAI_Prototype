# Browser checks

Two Python scripts drive the real app in a browser with Playwright.

| Script | What it does |
|---|---|
| `e2e_smoke.py` | Walks through the 12 acceptance steps in section 12 of [`docs/SPEC.md`](../docs/SPEC.md) as the personas would: chat, ideas, conflicts, plan and fairness, change request and approval, the Iberia blind vote, the WhatsApp import, AI turned off, and private wishes. It checks the result of every step, saves one screenshot per step, and fails on any browser console error |
| `screenshots.py` | Captures every main screen at phone size (390×844, without the demo toolbar) into `docs/screenshots/` |

Both scripts reset the demo data first (`POST /api/admin/reset`). Run them only against a demo instance, never against data you want to keep.

## Setup (once)

From the repository root:

```sh
python3 -m venv .venv
.venv/bin/pip install -r scripts/requirements.txt
```

On Windows: `py -m venv .venv`, then `.venv\Scripts\pip install -r scripts\requirements.txt`.

The scripts use Google Chrome if it is installed. Otherwise, install Playwright's own Chromium once with `.venv/bin/playwright install chromium` (a separate browser download). The `.venv` folder is ignored by git.

## Running

Start the app first, with Docker or with `npm run build` and `npm start` (both serve on port 8080). Then run:

```sh
.venv/bin/python scripts/e2e_smoke.py http://localhost:8080 e2e-output
.venv/bin/python scripts/screenshots.py http://localhost:8080 docs/screenshots
```

Both take two optional arguments: the app's address (default `http://localhost:8080`) and an output folder. To test the development server instead, use `http://localhost:5173`.

`e2e_smoke.py` prints PASS or FAIL for each step and ends with a line such as "12 of 12 steps passed". Its exit code is non-zero when a step fails. The `e2e-output` folder is ignored by git.
