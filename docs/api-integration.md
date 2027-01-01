# API Integration

The mobile app is designed to work with the hosted platform API, while still being usable during local development when the backend is not available.

## Base URL

See [API and device environment setup](development.md#api-and-device-environment) for emulator defaults, physical-device URLs and the development-only private-LAN opt-in. `resolveApiBaseUrl()` in `src/data/api.ts` owns URL validation.

## Request Behavior

`requestJson`:

- sets `Accept: application/json`,
- sets `Content-Type: application/json` when a body is present,
- adds `Authorization: Bearer <token>` when a token is available,
- parses JSON response bodies,
- throws `ApiRequestError` with `status` and parsed `body` for failed responses.

## Auth Configuration

The app reads public auth settings from:

```text
GET /api/auth/config
```

Expected shape:

```ts
type PublicAuthConfig = {
  enabled: boolean;
  googleClientId: string | null;
  hostedDomain: string;
  emailEnabled: boolean;
  devBypassAvailable?: boolean;
};
```

The hosted domain defaults in app behavior to `mecorobotics.org` when config is missing.

## Email Sign-In

Email auth is controlled by `PublicAuthConfig.emailEnabled`.

Start code flow:

```text
POST /api/auth/email/start
```

Body:

```json
{ "email": "person@mecorobotics.org" }
```

Verify code:

```text
POST /api/auth/mobile/email/verify
```

Body:

```json
{ "email": "person@mecorobotics.org", "code": "123456", "deviceId": "123456789012" }
```

The response includes independent opaque access and refresh tokens plus access,
device-session, and activity timestamps. Access tokens are refreshed five
minutes before their one-hour expiry. Refresh tokens rotate exactly once; a
definitive authentication rejection clears the local session, while ambiguous
transport or server failures retain it for a later retry. Rotated credentials
are published to app state only after the v3 envelope is stored successfully in
`expo-secure-store`; the envelope is bound to the app installation. Legacy v1/v2
credentials are deleted and require one fresh sign-in.

Session management uses `POST /api/auth/mobile/refresh`, `POST
/api/auth/mobile/logout`, `POST /api/auth/mobile/logout-all`, `GET
/api/auth/mobile/sessions`, and `DELETE /api/auth/mobile/sessions/:sessionId`.
The Personal settings device view exposes the latter three operations.

## Development Bypass

When `devBypassAvailable` is true, the app can request a backend-issued
development session:

```text
POST /api/auth/dev-bypass
```

This is used when the app needs a backend-issued development token for
bootstrap/mutation testing.

For backend-offline mobile development, `EXPO_PUBLIC_DEV_AUTH_BYPASS=true`
enables the dev-mode sign-in fallback. That path signs in as a local admin user
and keeps the bundled workspace snapshot instead of requesting a backend token.
Email sign-in still starts and verifies the email-code flow.

## Bootstrap Data

Workspace data is loaded from:

```text
GET /api/bootstrap
```

The generated bootstrap contract in `contracts/platform/bootstrap/v1/contract.json` is authoritative for collection names and exact fields. It includes:

- members
- subsystems
- workTypes
- responsibleGroups
- workstreams
- mechanisms
- partDefinitions
- partInstances
- tasks
- events
- milestones
- workLogs
- manufacturingProcesses
- reports
- purchaseItems
- qaRequests
- qaFindings
- testFindings
- designIterations
- actions

The app presents Meetings, Events, Milestones, and dated Task deadlines through Schedule presentations: Calendar, Timeline, and Agenda. These presentations do not collapse the distinct stored record types. Manufacturing execution remains represented by Tasks with optional nested ManufacturingDetails; there is no standalone manufacturing queue or `manufacturingItems` collection. PurchaseItem owns the one-way `taskId` link to procurement work.

Schedule record fields are `startAt` and `endAt`. Artifacts use `uri` and typed `targetRefs`. Task owns human execution; ManufacturingDetails is a technical 1:1 extension nested on a Robot Manufacturing Task. PurchaseItem owns the optional one-way `taskId` relationship and all commercial state. COTS purchase does not require ManufacturingDetails. Task purchase/manufacturing ID arrays, free-text subsystem risks, and stored PartInstance readiness are not part of the contract.

`actions` are platform audit history. Automatic expiration and privacy maintenance are not implemented. Before deployment, establish the [platform audit retention policy](https://github.com/MECO-Robotics/meco-mission-control-platform/blob/development/docs/backend-overview.md) and its enforcement; the policy is a requirement, not an existing background process.

The platform owns snapshot schema versioning. Startup rejects an incompatible snapshot and leaves the file in place. To reset disposable development data, stop the platform and run `npm run snapshot:reset` in its checkout. The command archives the snapshot and the next startup creates canonical seed data. Mobile does not migrate ambiguous prototype records or maintain compatibility fields.

## Mutation Endpoints Used By The App

The mobile app writes to these resource paths (manufacturing technical details are part of Task writes; commercial purchase state is owned by PurchaseItem):

- `POST /api/tasks`
- `POST /api/tasks/:id/claim`
- `POST /api/tasks/:id/release`
- `POST /api/tasks/:id/reassign`
- `PATCH /api/tasks/:id`
- `DELETE /api/tasks/:id`
- `POST /api/meetings/:id/attendance` confirms reviewed daily totals for the selected members. On a conflict, refresh and review the changed totals before resubmitting.
- `POST /api/milestones`
- `PATCH /api/milestones/:id`
- `DELETE /api/milestones/:id`
- `POST /api/work-logs`
- `PATCH /api/work-logs/:id`
- `DELETE /api/work-logs/:id`
- `POST /api/purchases`
- `PATCH /api/purchases/:id` sends the original item as `expected` alongside edits or a mentor decision (`decision` of `approved` or `rejected`). Review fresh terms after a conflict.
- `POST /api/purchases/:id/transition`
- `DELETE /api/purchases/:id`
- `POST /api/members`
- `PATCH /api/members/:id`
- `DELETE /api/members/:id`
- `POST /api/subsystems`
- `PATCH /api/subsystems/:id`
- `DELETE /api/subsystems/:id`
- `POST /api/part-definitions`
- `PATCH /api/part-definitions/:id`
- `DELETE /api/part-definitions/:id`

After a successful mutation, the app refreshes `/api/bootstrap` so derived lists and summaries are recalculated from server state. Do not add standalone `/api/manufacturing` records or queues; Task and PurchaseItem route semantics are platform-owned.

Work-log creation has an offline-safe mobile fallback. Draft payloads are
encrypted with XChaCha20-Poly1305 under an installation key held in SecureStore;
only ciphertext and expiry metadata are kept in AsyncStorage. The account and
schema version are authenticated as associated data. Same-account drafts remain
available for seven days after the last draft write, while other accounts' drafts stay hidden.
Corrupt, expired, or undecryptable envelopes are purged.

The server remains authoritative for permissions: any internal user may create
work logs and pending purchase requests, but only mentors/admins may edit/delete
synced work logs, approve purchases/reviews, progress purchases, or delete
purchase records or record purchase receipts. Purchase receipt history is
displayed from bootstrap when present; older snapshots without `receipts` remain
supported and display the full purchase quantity as remaining.
The platform exposes `POST /api/purchases/:itemId/receipts` for this receiving
workflow; mobile consumes its bootstrap result without submitting receipts.
