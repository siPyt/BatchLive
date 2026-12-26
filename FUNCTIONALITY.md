# BatchLive sandbox verification

## Opening a lyophilizer

In DeltaV Explorer, expand **System Configuration → Control Strategies → LYO → LYO_CELL**. Select **LYO_UNIT**. Click **Open with Control Studio** beside either dryer. Double-clicking the tag or pressing Enter on a focused row also opens the module. The plus sign expands a tree branch.

![Both equipment modules in the unit contents pane](docs/equipment/explorer.png)

Use **Diagram** for the live module blocks or **Details** for their descriptions and values. Double-click a control module to see its logic, then choose **Back Out** to return. The equipment selector at the top of Studio switches to another EM.

| Equipment | Shelf temperature | Chamber vacuum | Product temperature | Isolation valve | Related chart |
|---|---|---|---|---|---|
| EM-LYO-1 | TIC-601 | PIC-601 | AT-601 | XV-601 | LYO-CYCLE-1 |
| EM-LYO-2 | TIC-611 | PIC-611 | AT-611 | XV-611 | LYO-CYCLE-2 |

![Four live control modules with a related cycle](docs/equipment/studio.png)

Click the cycle in **Related SFCs** to see the executing step, actions and transitions. Expand **Configuration and graph tools** for editing. Return with **Diagram**. The sample equipment groups its assigned modules. Its cycle remains a separate chart. The editor follows chart membership and module references, so renaming or editing a chart can change the links.

![Control Studio showing the first dryer running its own cycle](docs/equipment/cycle.png)

For a reusable command-driven or state-driven EM, open **Library → Advanced Definitions → Equipment Module Classes**. Right-click to create a category, then create an equipment module class. Select a named set with an idle entry at 255, such as `EM_COMMAND`. Add child modules, edit the class, save it and add it as a module block on a unit class. Instantiate the unit in a process cell, assign a controller and download the unit with its contained modules. Double-click the deployed EM for online parameters. Set `A_COMMAND` and observe `A_TARGET` and `A_PV`. The two sample dryers have no preconfigured command class.

## Where to work

| Activity | Sandbox location | What was checked |
|---|---|---|
| Control module engineering | Advanced Definitions → Control Module Classes | Create ANALOG, copy a saved definition, instantiate, override a limit, edit a class, retain the override, assign and download |
| Draft editing | Studio class editors | CM annotation, undo, redo, cancel, save, reopen and discard. Draft history also applies to EM and phase classes |
| Equipment behavior | Equipment Module Classes and unit module instances | Queue and abort-on-new behavior, immediate and requested restart, sequence number, re-drive and valve readback |
| Phase behavior | Phase Classes, Unit Classes and unit phase faceplates | Create a controller phase, assign, download, reject competing manual ownership, reset and unload |
| Batch operation | Recipe Studio, Batch Application Manager and Batch Operator Interface | Download an operation, verify ID uniqueness, start, hold, restart, complete, abort and remove. Warm and cold restarts are distinct |
| Campaigns and history | Campaign Manager, Batch Historian administrator and viewer | Run two lots on one unit, compare runs, comment and archive after removal |
| Devices and I/O | Explorer → Physical Network → Control Network → controller → I/O | Add a simulated serial card. Fieldbus options depend on the project feature settings |
| Virtual input | Explorer → Physical Network → Virtual I/O | Map a PLC tag to `FEED/R1`, download, write a simulated value and use the register in an AI block's `IO_IN`. Verify stale and removed inputs |
| Access and revisions | User Manager → Users, Groups and Locks. Explorer → Tools → Version Control | Area scopes, database reconnect, checkout, check-in, labels, snapshots and simulated approval |
| Project recovery | Top bar → File → Save Project, Restore Saved Project or Restore Previous Save | The current and previous explicit saves share a local IndexedDB transaction. Recovered projects start paused. Accounts, pending signatures, live trend buffers and training progress are excluded. This is per browser profile and origin. Switching machines or clearing site data loses access to those saves |

## What the evidence covers

[The 133 activity checks](ACTIVITIES.md) describe workflows and their remaining acceptance checks. The browser sweep opened all 15 sample EMs, 186 CMs and eight SFCs. It checked the editor titles, member lists and logic pages. A separate test opened both dryer cycles, ran, held, restarted and stopped each, drilled down to the shelf PID and returned. The suite also tested a fresh project, custom classes and a previous-save restore. The screenshots above come from the built sandbox.

`npm run typecheck`, `npm run build` and `npm run build:web` passed. The full Node suite passed 771 tests. The web build reports a large bundle warning. A hidden Electron smoke test loaded the built desktop renderer and Explorer with HTTP and HTTPS blocked. The desktop installer was outside this check.

### Reproducible Trainer comparison

With a read-only checkout of [BatchLiveTrainer at 86b44fc](https://github.com/siPyt/BatchLiveTrainer/tree/86b44fc16048cbd8ab8da2681741595103dd4669) and BatchLive dependencies installed, run the following from BatchLive.

```sh
node scripts/compare-activities.cjs ../batchTrainerLive
node --test tests/batch-engineering.test.cjs tests/engineering-creation-ui.test.cjs
```

The [line-level inventory](docs/activity-comparison.tsv) locates TypeScript renderer controls, event handlers, menu objects and engine functions. Its 13,076 entries include 7,011 classified by filename as course-related. Those entries are separate so that course screens can be inspected for reusable gestures without importing lesson data. Some general files also contain course-specific branches.

| General source entries | Same code | Changed | No match at the same path |
|---|---:|---:|---:|
| Buttons | 882 | 56 | 379 |
| Menus | 269 | 20 | 515 |
| Toolbars | 99 | 7 | 18 |
| Dialogs | 310 | 3 | 116 |
| Inputs and other event handlers | 1,429 | 27 | 582 |
| Store actions | 523 | 58 | 27 |
| Exported functions | 626 | 41 | 78 |
| **Total** | **4,138** | **212** | **1,715** |

The scanner pairs one entry at a time by file, control, event and source label. It compares the parsed handler or function after formatting and removing comments. It marks conditional or static disablement separately. A row may represent one event on a button, or a template that renders many objects. The scan cannot establish that a handler is reachable, its dependencies are equivalent, or every runtime-generated menu is present. An unmatched entry may have moved to a different file. For example, Explorer now delegates to `EngineeringClasses` and `ControllerIo`. Do not convert these counts into a percentage of working DeltaV features.

### PDF checks

The December 26 review indexed 36 local PDF files in `newImage`, comprising 28 distinct files by content and 4,307 pages. The following are targeted text checks using one-based PDF page positions. Numbers in the first column identify local filenames. Different editions and product versions describe different workstations. The references support individual behavior checks, without establishing full version equivalence. The PDFs, source extracts and exercise datasets stay outside the app.

| Local reference and pages | Rule or check | Implementation or limit |
|---|---|---|
| 828617362 p.120, 740124885 pp.119,123, 316166572 p.363 | Select a specific module in Explorer and open its editor | Tree, contents row, context action, Enter and visible launch button |
| 339250821 p.2, 164969262 p.3 | Inspect executing logic and sequence transitions | Live module values and linked SFC displayed within Studio |
| 916156357 pp.29–31, 74–77, 89–91, 958791105 pp.124,159 | Class creation, named commands, queue versus immediate restart, state sequence feedback and re-drive | EM engine and online parameter editor. Idle sequence number is −1. A pending request is visible to the running command |
| 916154038 pp.4,7,10,17–19 | Phase class assignment precedes a controller unit phase download | Fresh unit and phase tests |
| 958791105 pp.286–287,294 | Query, warm and cold restart, action confirmation, recipe assignment, verification and download | Restart choices and simulated executive lifecycle. Hold propagation by recipe level still needs more work |
| 979586779 pp.417–422 | Device setpoint source, feedback, travel and failure states | CAS ownership and two-stage setpoints. Full device tracking, individual confirm timers and every failure code remain unverified |
| 235392189 pp.7–12, 288907873 pp.16–18, 700289630 pp.5–8 | Dataset register addressing, device mapping and tag references | Local input register resolution. No network protocol or redundant VIM commissioning |
| 729782550 pp.161–177,328–330, 933750924 pp.12,17,20 | Loop analysis, bulk editing, display sets and operator navigation | Additional comparison targets. General tuning studies and bulk editing remain incomplete |
| 343879551 pp.1–3, 402487554, 895908857 and virtualization references | Industrial networks, hardware setup and workstation deployment | Reference material only. The sandbox does not connect to or commission physical systems |

### Known limits

- The sample EM view is a live hierarchy with links to the site's existing logic. The diagram shows membership. It does not invent signal connections or assign a command algorithm to a site device.
- The class editor supports a limited set of module templates. General reusable composite authoring, arbitrary block and SFC clipboard operations, and some ribbon commands remain incomplete.
- Multi-level hold propagation, complex recipe branches, phase failure monitors, backup recovery after a frozen scan, custom alarm column dialogs and rollback conflicts need further checks. The standalone SFC stop and abort buttons currently share the chart reset path. The Batch Executive has distinct stop and abort handling.
- Security, signatures, device outputs and batch records are sandbox simulations. This review does not certify equivalence to a licensed DeltaV installation.
