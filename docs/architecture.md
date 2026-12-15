# Event Recommender architecture

The [project plan](project-plan.md) defines the scope, sprints and acceptance
checks. PostgreSQL is outside the project.

## Target system (built in Sprints 1–4)

```text
Browser (chat, cards, plan view, saved plans)
  │  Firebase Auth ID token
  ▼
Vercel: static assets and one Node.js 22 function (web/)
  ├─ /api/agent ── ADK Runner ── root LlmAgent (Gemini)
  │                               ├─ search_events      → search pipeline (below)
  │                               ├─ get_event_details  → catalog store
  │                               ├─ plan_outing        → timeline checks + plan_route
  │                               ├─ plan_route         → Google Maps Routes API
  │                               ├─ get_weather        → Open-Meteo
  │                               └─ save_plan / list_plans / save_favorite → Firestore
  ├─ /api/me/plans, /api/me/favorites → Firestore (signed-in user only)
  ├─ /api/health, /api/ready
  └─ /api/admin/* → read-only in bundled mode
Manual collector run → tracked catalog snapshot
```

- `web/agent/` holds the ADK agent, its instruction and the tool definitions.
  Each tool has an input schema and returns typed data.
- The ADK session service stores conversation state.
  `DocumentSessionService` (`web/agent/sessions.ts`) writes each session to
  `envs/{env}/agentSessions/{sha256(app, user, session)}` and checks the
  owner on read. It keeps at most 60 events and 600 KB, and sets `expiresAt`
  for a Firestore TTL policy. Without Firestore settings,
  `BoundedSessionService` keeps sessions in process memory.
- `web/lib/auth.ts` checks Firebase ID tokens on the server (RS256 with
  Google certificates, `aud`, `iss`, `exp`). Plans and favorites are stored at
  `envs/{env}/users/{uid}/...` (`web/lib/user-store.ts`). Write tools get the
  user ID from the verified token, never from the model.
- `web/agent/planner.ts` builds the outing timeline in code. It finds
  overlaps, too-short travel gaps and events on different days. `save_plan`
  refuses a plan with overlap or travel conflicts.
- `web/lib/search-deps.ts` builds the search dependencies for both
  `/api/recommend` and `search_events`.
- `search_events` keeps the user's complete words in `request`. Gemini also
  sends checked slots for dates, times, places, categories, topics, budget,
  audience, attendee ages and order. Included place and category lists use
  OR. Excluded lists become `not` conditions. Code converts these slots to a
  `Plan`, calls `validateSearchPlan`, and runs `recommendResolved`.
- Slot dates use Europe/Istanbul and the next 120 days. Code rejects an unknown
  place or category, a past date, a date outside the window, an invalid range,
  and an incomplete budget. The tool returns `needs_input` with a reason. It
  does not remove the invalid slot.
- A neighborhood slot resolves to its checked district or side. `anadolu` and
  `avrupa` resolve to the matching Istanbul side. Several districts use one
  `any` condition and one catalog search.
- A request-only call uses the old parser path. This keeps old recordings and
  callers compatible. The agent instruction requires structured slots for new
  calls that contain checkable conditions.
- The Plan assistant at `/` sends chat messages to `/api/agent`. The old
  `/plan` URL redirects to `/`. The API streams agent events. The chat shows
  model text and renders event cards only from tool results.
- Guardrails: message length and rate limits before the agent runs, schema
  checks on every tool call, user ID checks on write tools, provider text
  treated as data, and secrets only from runtime environment settings.
- The sections below describe the current search pipeline. It becomes the
  `search_events` tool without changes to its correctness rules.

## Data flow

Collect → local checkpoint → import → identity + published checkpoint → search.

The shared identity code lives in `collector/identity/`. The GCP store uses it
when publication prepares the search catalog. The collector's local checkpoint
holds source records before that preparation.

1. A manual collector run restores the private catalog
   checkpoint and the coverage backlog. It runs `collector/run.mjs` for Biletinial, Bubilet
   and Biletix. Each run has page, HTTP request and time limits. Later runs
   continue unfinished work.
2. The collector validates source records. `collector/pipeline.mjs` reconciles
   records and marks exact production identities. Failed, quarantined, retired
   and unvisited pages have separate states.
3. The collector saves `collector/state/events.json` as a local checkpoint.
   It saves the coverage backlog and JSON reports separately. Failed pages
   retain their original check times. A later run does not make old evidence fresh.
4. For the optional GCP path, `collector/publish.mjs` sends verified source
   pages to `/api/admin/import`.
   It then calls `/api/admin/collection` to publish a complete checkpoint.
   It reads the checkpoint back to verify publication.
5. `web/lib/store.gcp.ts` writes immutable snapshots to private Cloud Storage.
   `web/lib/materialized-catalog.ts` uses `collector/identity/resolve.ts` to
   prepare matching sessions. A merge requires supported title identity,
   matching session time and matching venue. Provider IDs, prices and links remain.
   Firestore holds source heads, the active catalog pointer, leases and request
   limits. A lease prevents concurrent writers from replacing newer data.
   Publication changes the pointer only after the complete snapshot exists.
6. The Vercel function loads `web/data/events.json` and prepares it with the
   same materialized catalog code. The optional Cloud Run service loads the
   published GCP catalog.

## Request flow

`web/app/api/recommend/route.ts` runs `recommendRequest` in `web/lib/recommend.ts`.
The API reads only `message`. It ignores legacy history, state, filters,
clarification text and excluded IDs. The server selects the parser protocol.
Every request to `/api/recommend` starts a new search plan.

`/api/agent` has a separate input boundary. Gemini fills the `search_events`
slots from the whole ADK conversation. Follow-up calls carry forward conditions
that still apply. Code, not Gemini text, decides catalog admission from the
resulting `Plan`. Mood words stay in `request` for retrieval and ranking only.

- `web/parser/reader-v3.ts` and `web/lib/span-interpreter.ts` interpret Turkish
  and English requests (`span-v2` plan protocol, `INPUT_READER=v3` by default;
  `fields` selects the older `web/parser/fields.ts`). One Jev request answers
  independent questions over candidates that code proposes: the next 120 days
  with their relations ("Kasım'ın 1. cuması"), months and seasons, every number
  occurrence with its nearby words, place lists, event types (with the clause
  that names each) and the topics the message uses. Jev selects; code does the
  calendar math, the place hierarchy and the plan composition (TypeSafe value
  extraction and date-extraction cookbooks). A stated field that code cannot
  resolve returns a clarification for that field, never a search without it.
- Hard conditions are checkable facts: date, time, place, price, event type,
  a named genre or topic, a checkable format (outdoors, seated, wheelchair),
  attendee ages, children or family as the audience, and exclusions of these.
  An exclusion needs a negation in the clause that names the item. Moods,
  vibes and subjective qualities only rank. A judgment without a clear margin
  becomes a preference.
  Earlier requests do not affect parsing, retrieval or ranking. To change a
  request, edit the full message and submit it as a new search.
- Code resolves exact dates in Europe/Istanbul. `web/lib/plan-evidence.ts`
  checks hard constraints against catalog evidence.
- Collection-time labels (`web/lib/event-labels.ts`) give each document an
  audience, an attendee age rule, the place of the activity, a category and
  format probabilities, with supporting source text. The snapshot store
  attaches them to search candidates by label hash. Plan evidence uses them:
  "with children" and "family" need a child-suitable event, attendee ages use
  the labeled age rule, an activity outside Istanbul or online never matches,
  and a labeled district, category or outdoor/seated format fills gaps in the
  provider fields. An unlabeled event keeps the text checks.
- `web/lib/hybrid.ts` combines BM25 word matching and Voyage vector matching.
  Retrieval uses the full eligible catalog before the shortlist.
- The shortlist contains at most 16 distinct candidates. `web/lib/jev.ts`
  asks TypeSafe Jev whether those candidates support the request.
- Code applies mandatory checks and removes duplicate results before display.
  Cards use recorded titles, times, venues, prices and provider links.
- Missing vectors retain word matching. Provider failures use an explicit
  fallback. Unknown prices or policies do not satisfy a hard constraint.

During an approved staging test (`EVENT_REC_PREVIEW_TESTING=true`),
`web/lib/request-log.ts` stores each search as one object under
`event-rec/staging/requestLog/<UTC day>/` in the collection bucket: the request,
the field reader's judgments, the plan and the returned
event IDs. It stores no IP address or identifier.
These entries are the evaluation and training data for the request parser.

Search consumes the prepared catalog. It does not collect provider pages or
enrich the full catalog. Labeling runs in the collector workflow.
The catalog remains searchable when the vector index is incomplete.
Semantic coverage requires cached vectors for each current document.
Optional Voyage indexing needs a separate approved budget and bounded window.

## Phase 1 golden replay

`web/fixtures/golden-v1.json` defines 40 requests, their expected plans and a
fixed Istanbul reference time. Each request uses the same stateless entry point
as the API. `tr25` and `en15` now state all their conditions in one message.
The user delegated review of those two replacements on 2026-10-08. The revised
fixture passed the frozen parser and source checks with the approved paid budget.
The new human sample review and staging latency check remain open. Earlier scored
runs retain their original fixture hash and evidence.

The catalog manifest pins collection run `37181072133`, its source-record file,
byte count and SHA-256. The large file stays outside Git. A verified private GCS
copy preserves it after the GitHub artifact expires. From the repository root,
restore the file with `gh run download 37181072133 -n
gcp-event-data-staging-37181072133 -D web/work/phase-one/artifact`. After artifact
expiry, use `gcloud storage cp` with the manifest's `privateArchive` URI and
`web/work/phase-one/artifact/collector/state/events.json` as the destination.

From `web/`, run `npm run test:golden -- --prepare`. This validates the frozen
bytes, prepares identities with the production code, estimates all current and
future document versions, and writes a request review page. It makes no network
calls. Repeated preparation needs a new `--output work/phase-one/<name>.json`.

For a scored replay, provide a GCS vector export with `schemaVersion: 1`, the
exact Voyage `profile`, `dimensions: 1024` and `entries: [{ hash, vector }]`.
The runner requires vectors for every eligible frozen session. Run
`npm run test:golden -- --vectors work/phase-one/vectors.json`. This mode is
offline. Cache misses fail; they cannot become passing fallback results.

After the user approves the phase budget, a first live run can add `--live
--budget work/phase-one/budget.json`. That local file records `scope: "phase-1"`,
`jevCapUsd`, `voyageCapUsd`, `approvedBy` and `approvedAt`. A null Voyage cap
records explicit approval of unrestricted Voyage use. Keys come from `TYPESAFE_API_KEY` and
`VOYAGE_API_KEY`. The runner reserves each attempt before the call, retains failed
reservations, settles successful calls from reported usage, stops new live calls
after a provider failure, and does not retry.
Live query and document jobs share a 21-second Voyage pacer and the phase ledger
lock. A diagnostic baseline may use `--allow-partial-vectors`; its recorded
coverage prevents it from passing the frozen quality gate. The final run requires
full coverage. Live cases also have a minimum 13-second interval.
After inspecting a failed attempt and correcting its cause, an explicit
`--reviewed-retry work/phase-one/<recovery>.json` can identify one failed cache
`key`, a nonempty `reason` and a unique `attemptId`. The recovery has a separate
reservation. The original failed reservation stays charged. Repeating that
recovery cannot make another paid call if its response is missing.
All cache directories share `web/work/phase-one/budget-ledger.jsonl`. Account for
indexing and staging reservations in that same phase budget before those calls.

Raw parser, query-embedding and Jev responses are cached by request context,
catalog hash, reference time and exact provider body. They are replayed through
the current production code; the final recommendation list is never cached.
Changing constraints, prompts, candidates or models invalidates the relevant
response. The output preserves top-10 cards, canonical and source IDs, full
results, elapsed time, cache hits, errors and expected-constraint audits.

Labels in `web/fixtures/golden-v1-labels.json` start pending. Bind them to the
fixture, catalog and `resultSha256` printed by the runner. Preserve the first
labelled run's `runSha256` as evidence. Label every returned card in rank order,
review each empty result against all saved hard-match IDs, and review each list
for semantic duplicates. Record at least 10 user-reviewed request IDs. A changed
result invalidates labels; an unchanged cached replay can reuse them.
Exit 0 means frozen quality passed; exit 1 means a runner/provider failure; exit 2
means labels or quality checks remain incomplete. Local elapsed times do not
establish the separate staging p95 requirement, so the runner never declares
Phase 1 complete.

## Operations

Vercel serves the course demo. The optional GCP staging path uses Cloud Run,
Cloud Storage, Firestore, Secret Manager and Artifact Registry.

`/api/health` checks the application. `/api/ready` checks catalog and checkpoint
readiness. A successful health check does not prove catalog readiness.

The GCP deployment files are `infra/gcp/` ([guide](../infra/gcp/README.md))
and `.github/workflows/gcp-staging.yml`. Nothing is applied yet.

## Vercel deployment

Vercel is the course demo target. `npm run build:vercel` writes Build Output
API v3 files to `web/.vercel/output/`. Vercel serves client assets as static
files. One Node.js 22 function runs the vinext standalone server for pages and
API routes. The function has a 60 second limit and keeps `/api/agent` responses
streamed.

Set these Vercel environment variables:

- `EVENT_REC_CATALOG`: Set this to `bundled` to use `web/data/events.json`.
- `DEPLOYMENT_ENV`: Firestore namespace. Use one stable name for the demo.
- `GEMINI_API_KEY`: Free-tier Gemini API key for the ADK agent.
- `AI_DAILY_LIMIT`: Daily agent turn limit. The default is 25.
- `EVENT_REC_GCP_PROJECT`: Firebase project ID for Firestore.
- `GOOGLE_SERVICE_ACCOUNT_JSON_BASE64`: Base64 service-account JSON. Keep it
  secret.
- `FIRESTORE_DATABASE`: Firestore database ID. It defaults to `(default)`.
- `FIREBASE_WEB_API_KEY`: Public Firebase web configuration for sign-in.
- `FIREBASE_PROJECT_ID`: Firebase Auth token audience and issuer project.
- `FIREBASE_AUTH_DOMAIN`: Public Firebase Auth domain.
- `FIREBASE_SIGN_IN_PROVIDERS`: Sign-in buttons to show (`google`, `anonymous`). The default is both.
- `EVENT_REC_AGENT_MODEL`: Optional Gemini model override.
- `EVENT_REC_EVIDENCE_MAX_HOURS`: Maximum source evidence age in hours. It
  accepts an integer from 1 through 720. The default is 72. Invalid values use
  72.
- `GOOGLE_MAPS_API_KEY`: Optional Routes API key. Omit it for the free demo.

The function loads and materializes the bundled catalog once per warm
instance. Admin catalog writes return `405` in this mode. Firestore stores
users, plans, favorites, ADK sessions and rate-limit counters. It does not need
`GCP_STORAGE_BUCKET`. Without the Firestore project and credentials, these
records use the existing in-memory fallback.
