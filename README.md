# Luméra · Creator outreach for Glowleaf Skincare

**Live app:** https://glowleaf-eta.vercel.app (upload a roster right here) · **Demo video:** https://glowleaf-eta.vercel.app/demo · **About:** https://glowleaf-eta.vercel.app/welcome

The root URL is the working app. You can also POST the roster `.xlsx` straight to it (multipart field `file`, or the raw bytes), and you get the same JSON as `POST /api/campaigns`.

Luméra is the creator-partnerships tool built for Glowleaf, a Mumbai skincare brand. Emails to creators are still sent as the Glowleaf Partnerships Team.

Glowleaf's brand manager uploads one Excel roster for a campaign. The app then:

1. **Validates the file.** If anything is wrong (a missing sheet, an invitation for a creator who isn't on the list, a creator with no email, an invitation with no manager email, bad fees, duplicate IDs, bad dates), the manager is told exactly what's wrong and **no creator is emailed**.
2. **Invites every creator** at the standard fee on file. Every subject starts with `[INV-xxx]`.
3. **Reads replies and negotiates within fixed rules:**
   - A yes means the deal is **CONFIRMED** at the fee on the table.
   - An ask above the standard fee but at or below the approved max is agreed and **CONFIRMED** at that fee.
   - An ask above the max gets **one** counter-offer at the max. The system never goes higher, whatever the creator says about followers or other offers. If they still want more, they get a polite no and the invite is **DECLINED**.
   - A request for exclusivity or ad-usage rights that the brief doesn't cover is neither agreed nor refused. The manager gets an email titled `ESCALATION [INV-xxx]` and the invite is **ESCALATED**.
   - An unclear reply gets **one** clarification question. If it's still unclear, it counts as a no and the invite is **DECLINED**.
   - A creator who hasn't replied gets **one** reminder after 30 minutes. If there's still nothing 30 minutes later, the invite is **NO_RESPONSE** and the creator is not contacted again. A creator who replied but then goes quiet on our clarification or final offer isn't chased; after the same 60 minutes it counts as a no.
   - "Don't email me again" is always honoured. No further email goes to that creator.
4. **Reports once.** When every invitation is settled (at most 110 minutes after upload), the manager gets one email titled `Creator outreach summary`:

```
INV-001 | CONFIRMED | 12000
INV-002 | DECLINED | -
INV-003 | NO_RESPONSE | -
INV-004 | ESCALATED | -
```

## Manager console

- **Needs your call:** escalated requests show at the top. The manager approves (at a fee up to the approved max, with an optional note) or declines from the creator's side panel, and the creator gets the matching email.
- **Budget:** money committed against the total approved ceiling, how far confirmed deals came in under max, and a check that no deal is above max.
- **Invitations:** filter by status, search by creator or invite ID, and export to CSV.
- **Side panel per creator:** fee terms, why the system did what it did, the full email thread, and sample replies to simulate a creator.

## Design: the AI reads, the rules decide

| Step | File | Uses AI? |
|---|---|---|
| Parse + validate roster | `lib/roster.ts` | No |
| Read a creator's reply into signals (yes/no, fee, extra asks, opt-out) | `lib/interpret.ts` (+ optional `lib/ai.ts`) | Optional |
| Decide what to do, fees, counters, timers, summary | `lib/engine.ts` | **No** |
| Human review gate: escalations + the summary go to the manager | `lib/engine.ts` | No |

The reply reader only extracts signals. Every fee decision is made by fixed code that compares against `max_fee`, so no wording in a reply can push a deal past the approved rate.
The rule-based reader works without any API key. If `ANTHROPIC_API_KEY` is set, Claude is asked for a second opinion **only** on replies the rules found unclear, and its answer is checked (for example, a fee must actually appear in the reply).

## Input format

The Excel file (see `/api/template`) has two sheets:

- **Creators**: `creator_id, name, email, niche, standard_fee, max_fee`
- **Invitations**: `invite_id, creator_id, campaign, deliverables, post_deadline, manager_email` (an optional `product` column is also accepted)
- Sample files are in `samples/`.
- **Replies** (optional, for one-shot test runs): `invite_id, reply`. Rows are played in order. A blank reply means "creator stays silent". After the replies, the clock runs to the end and the summary is produced in the same response. Download `/api/template?demo=1` for an example.

## API

All responses are JSON with `ok: true|false`. Errors include a readable `error` message and never crash the app.

| Method & path | Body | What it does |
|---|---|---|
| `POST /api/campaigns` (alias `/api/upload`) | multipart `file=<roster.xlsx>` (or raw xlsx bytes, or JSON `{creators:[...], invitations:[...], replies?:[...]}`); optional `fast_forward=1` | Validates the roster and starts outreach. `201` with the campaign view; `422` with `errors[]` if the roster is invalid; `400` if the file is unreadable |
| `GET /api/campaigns/:id` | – | Statuses, every email sent, summary when complete |
| `POST /api/campaigns/:id/replies` | `{"invite_id":"INV-001","body":"Yes, happy to!"}` | A creator's reply. Returns the action taken, new status and emails sent |
| `POST /api/replies` | `{"invite_id":"INV-001","body":"..."}` (or `subject` containing `[INV-001]`) | Same, without a campaign id (uses the latest campaign with that invite) |
| `POST /api/campaigns/:id/advance` | `{"minutes":30}` or `{}` to settle everything | Moves the campaign clock forward (reminders and no-response closures) |
| `POST /api/campaigns/:id/escalations/:invite_id` | `{"decision":"approve","fee":11500,"note":"..."}` or `{"decision":"decline"}` | The manager's decision on an escalated request. The creator is emailed. Approval can never exceed `max_fee`. The summary line stays `ESCALATED` and the decision is recorded next to it |
| `GET /api/campaigns/:id/export` | – | Results as CSV, one row per invitation |
| `GET /api/campaigns/:id/summary` | – | The summary lines as `text/plain` (`409` while invitations are open) |
| `GET /api/template` / `?demo=1` | – | Blank template / demo roster with replies |
| `GET /api/health` | – | Storage, AI reader and email delivery mode |

Example:

```bash
curl -F "file=@Glowleaf_Input_Template.xlsx" https://<app>/api/campaigns
curl -X POST https://<app>/api/replies -H 'content-type: application/json' \
  -d '{"invite_id":"INV-001","body":"Could you do 12000?"}'
```

## Email delivery

Every email is recorded in the campaign outbox, visible in the UI and the API. To also deliver real email, set
`SMTP_USER` and `SMTP_PASS` (for Gmail, an app password; `SMTP_HOST`/`SMTP_PORT` default to Gmail). Set
`EMAIL_REDIRECT_TO=<your inbox>` to send every real email to one test inbox instead of the creators.

## Run locally

```bash
npm install
npm run dev     # http://localhost:3000 (in-memory storage without DATABASE_URL)
```

## Testing

Each test type from Atlassian's [types of software testing](https://www.atlassian.com/continuous-delivery/software-testing/types-of-software-testing):

| Type | Command | What it covers |
|---|---|---|
| Unit | `npm test` | Roster validation, the reply reader and the negotiation engine, one function at a time (79 tests) |
| Integration | `npm run test:integration` | The real API routes, engine and store working together. Set `DATABASE_URL` to run them against Postgres, including replies that arrive at the same moment |
| Functional / acceptance | `npm run check:live -- <url>` | 68 black-box checks of every rule in the brief and the rubric against a deployed URL |
| End-to-end | `npm run e2e -- <url>` | A real browser runs the main user journeys: landing → creator chat, upload, reply, escalation decision, settle, export, reload, phone layout |
| Performance | `npm run perf -- <url>` | Latency under concurrent load, a 15-reply burst on one campaign, and a 500-creator roster |
| Template walkthrough | `npm run check:template -- <url>` | Runs the instructor's `Glowleaf_Input_Template.xlsx` through every rule in the brief (11 scenarios and 4 broken versions, 88 checks), listing each email's recipient and subject |
| Smoke | `npm run smoke -- <url>` | A 2-second post-deploy check that the major features work |

CI (`.github/workflows/ci.yml`) runs type-check, unit tests, integration tests and the build on every push. After each push to `main`, it waits until production reports that same commit (via `/api/health`), then runs the smoke and functional checks against the live site.

Environment variables: `DATABASE_URL` (Neon/Postgres; the table is created automatically), and optionally `ANTHROPIC_API_KEY`, `SMTP_*`, `EMAIL_REDIRECT_TO`.

## Image credits

Creator photos on the landing page are from [Unsplash](https://unsplash.com) and used under the [Unsplash License](https://unsplash.com/license). They are resized and stored in `public/creators/`, and the handles shown on them are fictional.

- `c01.jpg`: https://images.unsplash.com/photo-1488426862026-3ee34a7d66df
- `c02.jpg`: https://images.unsplash.com/photo-1494790108377-be9c29b29330
- `c03.jpg`: https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d
- `c04.jpg`: https://images.unsplash.com/photo-1570172619644-dfd03ed5d881
- `c05.jpg`: https://images.unsplash.com/photo-1531123897727-8f129e1688ce
- `c06.jpg`: https://images.unsplash.com/photo-1517841905240-472988babdf9
- `c07.jpg`: https://images.unsplash.com/photo-1544005313-94ddf0286df2
- `c08.jpg`: https://images.unsplash.com/photo-1596462502278-27bfdc403348
- `c09.jpg`: https://images.unsplash.com/photo-1580489944761-15a19d654956
- `c10.jpg`: https://images.unsplash.com/photo-1529626455594-4ff0802cfb7e
- `c11.jpg`: https://images.unsplash.com/photo-1534528741775-53994a69daeb
- `c12.jpg`: https://images.unsplash.com/photo-1506794778202-cad84cf45f1d
