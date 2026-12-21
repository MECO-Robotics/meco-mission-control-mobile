# Feature Guide

On screens up to 480 logical pixels wide, swipe the tabs next to the account button to reach more views. Tap a title marked ▾ for guidance. Sync issues remain visible. Kanban keeps blockers and frequent actions up front. Use **More** for the checklist and secondary actions. Work logs lead with the task, date and duration.

This guide describes the mobile domain views. Home provides cross-project triage; Kanban is the single human execution workflow. Schedule presents meetings, events, and milestones together while retaining their distinct records.

## Home and Kanban

Compact cards preview the latest recorded work note. Search Kanban by that note or a checklist step. Tap More for the full text. Paste one checklist step per line. Commas and repeated steps are preserved. A newer text update keeps the latest work photo visible. Blocking risks show their owner and follow-up task alongside any hard prerequisite. Task cards reuse the latest dated work note and distinguish risks you can mitigate from those blocking the task. Check the help request and its owner on the card before asking again. In Need help, choose **Use latest work note** to edit a copy as the reason. Open QA stays visible without entering a second handoff.

Select a material for goods without a linked part before the first receipt. The destination stays fixed for later deliveries. When receiving a linked stock order, enter inventory units or count full packs and supply the units per pack. Review the stock and order balances. Retries reuse the original unit quantity.

Home highlights attention across the season's Robot, Media, Outreach, Operations, Strategy, and Training projects. Kanban presents executable work as Tasks with project-specific work types, responsible groups, and workstreams as separate dimensions.

Kanban cards, filters and summary counts share readiness and logged-hour rules. The queue marks unfinished tasks due today through seven days from today as due soon. Home uses a three-day window for its action list and counts dependency waits as blocked work. Procurement cards open the named purchase, or Purchasing for historical records. All order states includes delivered and cancelled purchases. Counts cover all visible sections before pagination. Queue and Timeline show up to 30 tasks per page. Timeline uses the same summary rules for its own filtered rows. Agenda searches meeting notes and locations as well as tasks. Type filters and sorting apply to the combined list. Calendar opens on the next day with activity, including today, or the last recorded day for a past season. Tap a day to see meeting times, location and notes. Date-only entries stay on their calendar day. Schedule filters distinguish meetings, events and milestones even when their IDs match. Replacing the first schedule link retains secondary links. The task editor also supports removing a part or milestone prerequisite.

Task actions include create, edit, claim, unclaim, mentor reassign, start work, log work, request QA, and delete. When two clients edit a task, independent field changes can both save. A conflicting change keeps the editor open and refreshes the workspace so the operator can review the latest task. Dependencies remain linked across valid project and work-type boundaries. Blocked state and readiness are derived from dependencies, risk, QA, schedule, and inventory context rather than maintained as duplicate free-text blockers.

Robot work types include Design, Manufacturing, Assembly, Electrical/Wiring, Programming, Testing, Driving, and Planning. Robot Planning is technical/build planning; game and scouting strategy belongs to the Strategy project.

## Schedule

Agenda, Calendar, and Timeline are Schedule presentations. They include upcoming Meetings, Events, Milestones, and Task deadlines while preserving stored record identities. Task deadlines project from `Task.dueDate`; selecting a Milestone opens its Milestone editor.

## Attendance

Mentors and admins can open **Record attendance** from Home or People. Choose an eligible meeting, check the people who attended and confirm daily totals once. The meeting duration is the default for new entries. Adjust it once for everyone or override individual hours. Saved totals and manual overrides stay fixed. Only changed totals are submitted. Existing daily hours are shown for correction, including when several meetings share a date. Confirm actual attendance separately from planned availability and work logs. If a teammate changes a total, reselect the affected person to review the latest hours.

## Work Logs

Work logs capture hours, participants, task linkage, and notes. The screen supports searching by task or note text and sorting by newest, oldest, longest, or shortest.

When the backend is unreachable, newly created work logs are saved as
XChaCha20-Poly1305 encrypted, account-bound local drafts. Same-account drafts are
retained for seven days across logout and retry during normal workspace sync.
Choose **Review failed drafts** to inspect failures across the account even when search or subsystem filters hide them. **Retry sync** also retries failed photo uploads. While the app is open, eligible drafts retry after 15 seconds with increasing delays up to two minutes. Returning to the foreground also retries them. Automatic retries skip failed photos and rejected drafts. Correct or delete drafts rejected by the server before they can sync. A confirmed lost reply releases waiting notes in the same sync. Drafts sync oldest first per task and date. Only confirmed work contributes to logged hours. **Back to logs** restores the previous list, including its search, subsystem, and sort settings.
Only mentors/admins may edit or delete a work log after it reaches the server.

Start the work timer from **Work logs → Add**. Pause for a break, then choose **Resume** to continue the same timer or **Log Time** to record the accumulated hours. The timer survives an app restart. Pauses do not count toward logged time or the 30, 60, and 90 minute reminders, which require notification permission.

Work-log note templates cover CAD, machining, wiring, programming, testing, and meeting notes.

## Robot and Manufacturing

Robot Kanban Tasks are the human execution identity. A Manufacturing Task may have one ManufacturingDetails technical extension for part/revision, quantity, extensible process, material, files/tolerances, due date, and QA requirements. Selecting a process starts a manufacturing draft. New drafts use a provisional part number and revision, plus an inventory material or a typed material specification. In-house versus outsourced fulfillment is independent of process. Outsourced custom work links to Purchasing for commercial state; COTS acquisition is a PurchaseItem without ManufacturingDetails. There is no separate manufacturing human work queue.

## Inventory

Purchasing, Materials, Tools and Parts show up to 30 records per page. Part definitions and physical instances have separate page controls. Search, filters and totals cover all pages. Changing filters returns the affected list to its first page. Long dropdown menus load more choices as you scroll. You can also tap **Show more**.

Use **Reset filters** after an empty search in Purchasing, Materials, Tools, or Parts to clear search and selections in that view. Materials and Tools keep separate filters.

In **Purchasing → Filters**, search by item, procurement task, vendor, PO number, or tracking number. The result count updates as you type. Purchase cards show the selected vendor and any tracking number. Mentors and admins can open an approved order to update tracking and the expected delivery date without editing the purchase terms.

Inventory covers physical stock, not documents or procurement workflows:

- Materials manager: search stock by bin location or name. Review balances, reorder points and open purchases. Restock suggests the active preferred vendor and leaves price blank. Historical orders are excluded. Unknown open quantities or a covered shortage leave the quantity blank. New orders require at least one unit. After an interrupted movement, reopen it on the same device and account and choose **Confirm previous movement** to recover the original receipt. **Clear retry and keep ledger unchanged** leaves any recorded debit or credit in place.
- Part manager: part definitions plus subsystem part instances and lifecycle state.
- Materials represent raw/bulk stock and its storage location. PartInstance represents an individual finished or installed part and its physical location/state; readiness is derived separately.

Part lifecycle statuses:

- Planned
- Needed
- Available
- Installed
- Retired

PartDefinition records the reusable part and its default acquisition method (Stock, Purchase COTS, or Manufacture). A PurchaseItem owns its procurement Task relationship and commercial fields such as vendor, quote, approval, order, cost, expected delivery, and tracking.

## Subsystems and Robot structure

The subsystem manager tracks ownership, mentor coverage, descriptions, hierarchy, and mechanisms. Canonical Risk records may link to Robot entities; Subsystems do not store separate free-text risk lists.

## QA / Reports

QA results and reports are a first-class domain view. Typed targets connect QA evidence to the owning Task, Robot entity, schedule record, manufacturing technical record, project, or other supported domain entity.

Open a task’s QA report editor to preview the latest recorded work photo and choose **Use work photo**. This reuses the existing link without another upload. Changing tasks removes the attachment. Inspection notes and the result remain separate.

QA results:

- Pass
- Minor fix
- Iteration-worthy

Iteration-worthy QA can generate follow-up Tasks. QA outcomes remain owned by QA and link to the target records they verify.

## Risks

Risk is the canonical stored unresolved-problem record. Derived dependency, readiness, schedule, and QA signals may surface or create a Risk, but they are not separate persisted blocker/risk stores.

## Documents

Documents and evidence are accessible independently from Inventory and can carry typed links to Tasks, Robot entities, Schedule records, ManufacturingDetails, projects, QA targets, and other supported domain entities.

## Roster

Roster groups members by role and supports member creation/editing. Roles are student, lead, mentor, and admin.

Selecting a member opens a pop-out card with basic roster details such as name, email, planned attendance days, and attendance notes. Mentor/admin users see an Edit action from the selected-member details; student users can inspect the details without an edit button.

## Localization And Themes

The device locale selects the app language and date format. The app supports English plus Turkish, Hebrew, French, Chinese, Spanish, Portuguese, Dutch, German, and Arabic translations. RTL text direction is enabled for RTL languages.

The UI uses `AppThemeProvider` and app theme tokens from `src/theme.ts`, with automatic color-scheme awareness.


## Team

People owns the roster, attendance, availability, and individual workload. Teams manages arbitrary ResponsibleGroups and derives member capacity and task workload from the bootstrap data; group metrics are never stored separately.

Search Kanban by assignee or owner. Owner needed includes assigned tasks with no named owner. Photo links are visible on compact cards. Unlink uploaded photos before moving work logs between tasks. Unlinking leaves the file in team storage.

Only pending, unordered purchase requests allow commercial edits. Edits and approvals check the original terms. A conflict refreshes the list without replaying approval. In an open editor, discard the stale draft to review the latest terms before editing again. Restock suggestions round up for countable items. Countable stock such as screws requires whole quantities. Measured materials can receive partial units. Retry unconfirmed deliveries with the original details, or check history before discarding an unconfirmed retry.
