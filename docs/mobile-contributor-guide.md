# Mobile Contributor Guide

This guide orients mobile contributors to the current Expo/React Native app
structure, shared state model, backend bootstrap contract, offline/no-auth
assumptions, and device testing expectations.

## Screen Structure

`App.tsx` is the top-level application shell. It coordinates navigation,
workspace state, bootstrap, editor state, mutation wiring, responsive layout,
and cross-screen services. Session persistence, refresh, logout ordering, and
encrypted draft storage live in focused modules under `src/services/`.

Screen components live in feature folders under `src/screens/`. They should stay
focused on rendering and screen-local interactions. Shared screen inputs are
typed through `AppScreenProps` in `src/screens/types.ts`, and `App.tsx` passes
the relevant data, setters, and action callbacks into each screen.

Shared UI primitives, form widgets, responsive helpers, constants, and styles
live under `src/ui/`. Domain data contracts live in `src/types/domain.ts`.
Shared editor and screen test data lives under `src/data/__tests__/fixtures/`; it is not imported by the application bundle.

Follow [CONTRIBUTING.md](../CONTRIBUTING.md) for contribution workflow and review criteria. Prefer cohesive feature ownership and explicit dependencies over arbitrary file-size splits.

## Shared State Model

The app currently lifts most shared state into `App.tsx`. This includes
workspace arrays, active navigation tabs, filters, selected IDs, editor drafts,
sync/auth status, and timer state.

Workspace arrays start empty and are populated only after authentication succeeds and the backend bootstrap response arrives. Test fixtures under `src/data/__tests__/fixtures/` provide representative graph data for isolated feature tests.

`usePurchaseBrowse`, `useMaterialsBrowse`, and `usePartsBrowse` own their
feature filters and derived browse data. Manufacturing requirements are edited
as Task.ManufacturingDetails from the Kanban task editor; there is no separate
manufacturing work queue.
`useSubsystemBrowse` also owns expansion, grouped mechanisms and subsystem health;
search hiding a card retains its expansion, while explicit collapse survives refresh. App mounts
these hooks above tab switching, so filters survive screen unmounts and bootstrap
refreshes. Screens receive readonly filters and explicit `updateFilters` commands;
canonical workspace collections remain in App for other consumers.

Materials owns bulk stock quantity and location. Part definitions own design/CAD
identity and default acquisition method; each PartInstance records one physical
unit's tagged location and derived readiness separately. Parts filters
definitions by search while instance rows also use location filters.

App retains shared projections such as ID maps, current member/session resolution,
and timeline data. Home owns its priority list and links each action to its record. Screens consume prepared
values through `AppScreenProps` rather than duplicating cross-domain calculations.

Mutations use the shared `runMutation` helper in `App.tsx`. After a successful
mutation, the app refreshes workspace state from `GET /api/bootstrap` so all
screens render from the same server-confirmed snapshot.

## Backend Bootstrap Contract

The API base URL is resolved by `resolveApiBaseUrl` in `src/data/api.ts`.
`EXPO_PUBLIC_IOS_API_BASE_URL` or `EXPO_PUBLIC_ANDROID_API_BASE_URL` is used
first for the active platform when set. Otherwise the app uses
`EXPO_PUBLIC_API_BASE_URL`, then defaults to `http://10.0.2.2:8080` on Android or `http://localhost:8080` otherwise.

The mobile app expects these bootstrap and auth endpoints:

- `GET /api/auth/config` returns `PublicAuthConfig`.
- `GET /api/bootstrap` returns `PlatformBootstrapPayload`.
- `POST /api/auth/dev-bypass` returns `SessionResponse` when development bypass
  is available.
- `POST /api/auth/email/start` starts the email-code flow.
- `POST /api/auth/mobile/email/verify` verifies an email code and returns the
  opaque mobile session envelope.
- `POST /api/auth/mobile/refresh` rotates the single-use refresh credential.
- `POST /api/auth/mobile/logout` and `POST /api/auth/mobile/logout-all` revoke
  device sessions.
- `GET /api/auth/mobile/sessions` and `DELETE
  /api/auth/mobile/sessions/:sessionId` support the Personal settings device
  manager.

`PlatformBootstrapPayload` is defined in `src/types/domain.ts` and verified
against `contracts/platform/bootstrap/v1/contract.json`, copied from the
platform contract. It carries seasons, projects, work types, responsible groups,
workstreams, vendors, members, robot structure, inventory, Tasks with optional
ManufacturingDetails, dependencies, PurchaseItems, meetings, events, milestones,
Risks, reports, QA records, artifacts, work logs, and attendance. Schedule
projections retain each record's meeting/event/milestone identity.

Mutating flows use `POST`, `PATCH`, and `DELETE` endpoints for Tasks (including
ManufacturingDetails), manufacturing-process catalog records, milestones,
Risks, work logs, purchases, members, subsystems, and part definitions. Purchase
records own commercial state and link to procurement Tasks; Task has no purchase
or manufacturing ID arrays. Mutations refresh from `/api/bootstrap` after
success.

Requests go through `requestJson` in `src/data/api.ts`. Authenticated requests
are coordinated by `MobileSessionClient`, which refreshes five minutes before
the one-hour access expiry, uses one single-flight refresh, and retries a failed
request at most once after successful rotation. The v3 session envelope is
stored with `expo-secure-store`; v1/v2 credentials are deleted and require one
fresh sign-in. The per-install device number remains in AsyncStorage and saved
sessions restore only on the installation that created them.

## Offline And No-Auth Assumptions

Upload drafts oldest first. If a draft fails, keep later entries for that task
and day pending so the handoff remains chronological. Other tasks can sync.
Only confirmed entries count toward tracked time and budget flags.
Background refresh skips failed photo transfers. Retry sync from the error
banner or the failed drafts list explicitly includes those transfers.

The app remains usable from last fetched data when the backend is offline.

If auth config cannot load, the app treats auth as unavailable and keeps the
user on the login screen. Email sign-in must start the email-code flow and then
verify the submitted code before a session is created. If development bypass is
available, contributor testing may use `POST /api/auth/dev-bypass` for
backend-issued development sessions.

Most local fallback data is not durable backend sync. Work-log creation is the
exception: failed offline creates are encrypted with XChaCha20-Poly1305 under
an installation key held in SecureStore. AsyncStorage contains only the
account-bound ciphertext envelope. Same-account drafts remain recoverable for
seven days after the last draft write; other accounts cannot view them. Other failed sync and
mutation paths surface `syncError`, set backend status to offline, and leave an
already-loaded same-account workspace in place.

A newly signed-in or restored account is not shown workspace data until its
bootstrap succeeds. Network failure stays on a retry state; `401` or `403`
clears credentials and identity-scoped state.

Mock data and development bypass are contributor conveniences, not production
authorization behavior.

## Device Testing Checklist

For changes to device behavior, validate on a simulator or device matching the change.
Use the relevant scenarios below and report any untested platform or behavior.

- Install dependencies with a Node version compatible with the repo engines:
  `npm ci`.
- Run TypeScript validation: `npm run typecheck`.
- Start Expo with one of the supported commands: `npm run start`,
  `npm run ios`, or `npm run android`.
- For Android emulator backend testing, use `10.0.2.2` as the emulator route to
  a backend running on the host machine.
- For iOS simulator or local browser-adjacent testing, use the localhost base
  URL that matches the active backend process.
- Verify the app starts with the backend online and can refresh from the Home
  screen.
- Verify the app remains usable when the backend is offline and clearly surfaces
  sync failure state.
- Verify the intended auth path: email-code sign-in or dev bypass.
- Navigate the core screens touched by the change: Home, Attendance, Tasks, Work
  Logs, Inventory, QA/Reports, Risks, and related subviews.
- Exercise relevant editor flows, including create, edit, delete, save error,
  and post-save refresh behavior when applicable.
- Check portrait and landscape layouts, including compact screens where text,
  buttons, chips, and rows are most likely to wrap.
- If work-log timing changed, verify timer persistence, reminders, and live
  activity behavior on a supported device or simulator.
- Confirm visible text does not overlap or clip on small mobile viewports.
