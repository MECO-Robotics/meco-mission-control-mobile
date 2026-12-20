# MECO Mission Control Mobile

Expo/React Native mobile client for MECO Mission Control manufacturing, planning, and operations workflows.

## What this repo covers

- Mobile dashboard for subsystem status, blockers, and priority work.
- Enter a task title of at least three characters. The summary is optional.
- Task workflow states: not started, in progress, waiting for QA, complete.
- Task claiming, releasing, reassignment, blocker resolution, and QA handoff flows.
- Meeting RSVP, attendance, and required work-log visibility.
- In Materials or Tools, scan a web bin label or search manually by name or `#material-id`. Scans select local records only. Camera support requires a new native build.
- Start a timer without leaving the task card. Tap Stop & review there or in Activity to pause and prefill the task, member and elapsed minutes. Closing the draft keeps the paused timer and original work date. Editing a log or syncing work from a previous day leaves task ownership and status unchanged. Tap the clock for pause, resume or discard. Activity also supports unassigned timers. Enter minutes (minimum one) or tap a preset. Notes are optional. Logs retain decimal hours on the wire and support offline draft retry.
- Mentors and admins can receive an outstanding order from Purchases or its matching material bin. Confirm actual quantity and location, including partial deliveries. A retry reuses the same receipt ID. Check receipt history before discarding an unresolved attempt.
- Manufacturing and purchase queues with mentor review checkpoints.
- Inventory views for materials, part definitions, part instances, and purchase requests.
- QA outcomes that separate minor rework from iteration-worthy failures.
- Role-aware mentor and student flows, including mentor-only QA decisions.
- Planning metrics surfaced from the same operational data.
- Mobile auth states for expired sessions, unavailable network, and backend auth configuration failures.
- Localization for English, Turkish, Hebrew, French, Chinese, Spanish, Portuguese, Dutch, German, and Arabic.
- Automatic light/dark theme support and portrait/landscape orientation support.

## Why this is separate from the hosted backend

The mobile client is built with Expo/React Native. The companion `meco-mission-control-platform` repo is the piece intended for DigitalOcean hosting and database management.

The `meco-mission-control-web` repo complements this app with browser-first dashboards for mentors and admin workflows.

## Local development

Use the Node version in `.nvmrc`, then `npm ci` and `npm start`.
`npm run android` launches Expo for Android; `npm run ios` requires macOS/Xcode.
See [CONTRIBUTING.md](CONTRIBUTING.md) for validation and PR guidance and
[development setup](docs/development.md) for emulator and API configuration.

## Project map

- `src/app/`: app shell, auth/config state, navigation, overlays, and editor modals.
- `src/screens/`: feature screens for dashboard, tasks, work logs, inventory, manufacturing, reports, roster, subsystems, and risks.
- `src/data/`: API access, mock/fallback workspace data, task ordering, assignment, help request, and bootstrap mapping logic.
- `src/services/`: secure auth-session storage, work-log draft sync, timer notifications, and live activity helpers.
- `src/ui/`: shared UI primitives, theme helpers, responsive utilities, and landscape timeline components.
- `src/i18n/`: translations and RTL-aware localization setup.
- `contracts/platform/bootstrap/v1/contract.json`: mobile-facing bootstrap payload contract.
- `docs/`: deeper product, architecture, API, development, release, data-model, and contributor documentation.
- `scripts/`: simulator reset, workflow security checks, contract verification, and optional shared-skill sync helpers.

Start with `docs/overview.md`, `docs/development.md`, `docs/features.md`, and `docs/api-integration.md` when onboarding.

## Auth configuration (no secrets in source)

- `EXPO_PUBLIC_API_BASE_URL` (required): shared platform API base URL for auth/bootstrap and data calls.
- `EXPO_PUBLIC_IOS_API_BASE_URL`: optional iOS-specific API override.
- `EXPO_PUBLIC_ANDROID_API_BASE_URL`: optional Android-specific API override.
- `EXPO_PUBLIC_GOOGLE_CLIENT_ID`: fallback Google client ID for sign-in.
- `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`: optional Google web override.
- `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`: optional iOS override.
- `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`: optional Android override.
- `EXPO_PUBLIC_DEV_AUTH_BYPASS=true`: optional development-only local sign-in bypass that uses bundled workspace data when the backend/auth service is unavailable.

Do not put bearer tokens, API secrets, or third-party secret keys in
`EXPO_PUBLIC_` variables because Expo bakes them into the mobile bundle.

Refer to `mobile-auth-smoke-tests.md` for the mobile-auth smoke checklist before shipping.

## Navigation

Four bottom tabs organize the workspace:

- **Home:** a bounded attention list and shortcuts to tasks, schedule, activity, purchasing and session attendance.
- **Work:** Tasks (queue or Pending QA), Schedule (Agenda or Timeline), Risks (including help requests), and Activity (work logs or QA results).
- **Resources:** Materials, Parts, Purchases, Manufacturing, and Structure. Manufacturing uses a process filter; Structure owns subsystems and mechanisms.
- **Team:** People (roster, attendance, availability and individual workload) and Teams (responsible groups, membership and derived capacity/workload).

All views use visible labeled controls; horizontal swipes are not required. Switching bottom tabs restores the last selected view. Task and record editors retain their own fields and permissions; QA details open in context. Work timers and queued work logs belong to the API endpoint and signed-in account that created them. Older device records missing that identity stay separate after upgrade. They do not sync or restore into a guessed workspace. Older encrypted drafts follow their existing seven-day expiration.

The old navigation drawer, project overlay, unused attendance modal, standalone QA destination and local-only season create/delete controls were removed. No development data reset or API migration is required. The mobile bootstrap currently has no project/document scope model or change-history feed, so the app does not invent Documents, project switching, or a Changes filter. Attendance controls remain session-only and say so; they are not server attendance writes.

### Work photos

On a new work log, select **Add work photo**, capture one JPEG and check the preview. **Save & upload photo** authorizes upload when online. The app uses Expo Camera, Expo FileSystem, and the existing platform media endpoint. It requires HTTPS upload and public URLs. Keep faces and personal information out of frame. Anyone with the public link can view the image.

Offline photos live in the app’s private document directory, partitioned by account and API endpoint. The encrypted queue holds a file identifier and project, never image bytes or a signed upload URL. After upload, the queue saves the public URL before posting the log. Local files are removed on successful handoff, draft removal or queue expiry. Starting a session clears abandoned photo directories without a saved queue. Opening an account’s queue also clears abandoned files inside it.

If storage is unavailable, the file is missing or transfer is interrupted, open the failed draft in **Activity** to retry or remove the photo and save text only. When a log response is uncertain, refresh to confirm it before editing. Unlinking an uploaded photo leaves the stored object in place. Open photos from Activity or check a help request in Risks for the latest dated photo from its task.

### Navigation verification

`npm run verify` covers labeled navigation, domain/view restoration, portrait/landscape task routing, QA submission, roles, offline drafts and timers through the existing suites. Native bundle validation uses `npx expo export --platform android --output-dir /tmp/mission-control-mobile-export`. Device checks still need a running Android/iOS device: bottom tabs, scroll restoration, large text, dark mode, keyboard dismissal, back navigation, and offline/restart timer and draft flows.

## API and data contract

The app reads public auth settings from `GET /api/auth/config`, exchanges email
codes through platform auth endpoints, and loads workspace state from
`GET /api/bootstrap`.

Local fallback data keeps the app usable when the backend is unavailable. When connected to the platform API, successful mutations refresh `/api/bootstrap` so derived lists and summaries reflect server state.

Run the contract verifier after changing mobile API mapping, backend bootstrap shape, or `contracts/platform/bootstrap/v1/contract.json`:

```bash
npm run verify:bootstrap-contract
```

See `docs/api-integration.md` for endpoint details and the current mutation paths used by the app.

## Release automation

- `CI` runs the full secretless verification suite on pull requests and protected branches.
- `Mobile Release` builds iOS + Android only from protected `main` or an optional `release-*` source tag whose commit is contained in `main`.
- Configure the GitHub `production` environment with required reviewers before enabling releases.
- Set `EXPO_TOKEN` and `EXPO_PUBLIC_API_BASE_URL` as `production` environment secrets; release credentials are exposed only to their EAS steps.
- Manual releases must be dispatched from `main`; use `source_tag` to build a qualifying `release-*` tag.
- Ensure `expo.ios.bundleIdentifier` and `expo.android.package` are set in `app.json` for non-interactive EAS builds.
- Production EAS builds use Expo SDK 57 and the exact EAS CLI version in `eas.json`, with Android output as an app bundle.

See `docs/release.md` for the fuller release checklist.
