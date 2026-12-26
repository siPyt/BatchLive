# BatchLive activity checklist

Use this list to walk an operator or engineer through the sandbox. Start with a fresh sample plant or an exported copy. Use the blank project to check that the same actions work with user-created tags. All controllers, I/O, alarms, faults and downloads below are simulated.

**Scope** BatchLive keeps its site graphics, editable plant, recipes, users and local storage. [BatchLiveTrainer at 86b44fc](https://github.com/siPyt/BatchLiveTrainer/tree/86b44fc16048cbd8ab8da2681741595103dd4669/src/renderer/src) is the read-only reference for gestures, window layout, command rules and feedback. Course databases, exercises, assessments and learner records stay in Trainer. There is no runtime connection between the apps.

## Coverage at a glance

| Activity group | Browser | Test | Review | Partial | Gap | Total |
|---|---:|---:|---:|---:|---:|---:|
| [E · Explorer and application windows](#group-e) | 12 | 0 | 3 | 0 | 0 | 15 |
| [H · Project, hierarchy and library](#group-h) | 1 | 9 | 3 | 1 | 0 | 14 |
| [C · Control Studio and module engineering](#group-c) | 0 | 13 | 2 | 2 | 0 | 17 |
| [S · Sequential function charts and expressions](#group-s) | 1 | 10 | 0 | 1 | 0 | 12 |
| [B · Recipe Studio, batch operation and recovery](#group-b) | 2 | 8 | 4 | 0 | 0 | 14 |
| [X · Batch Executive, arbitration, campaigns and batch history](#group-x) | 0 | 8 | 2 | 0 | 0 | 10 |
| [O · Operator station and graphics](#group-o) | 1 | 8 | 3 | 0 | 0 | 12 |
| [A · Alarms, trends and events](#group-a) | 0 | 5 | 3 | 0 | 0 | 8 |
| [D · Physical network, I/O and troubleshooting](#group-d) | 0 | 15 | 3 | 0 | 0 | 18 |
| [P · Administration, project data and audit](#group-p) | 2 | 9 | 1 | 1 | 0 | 13 |
| **All activities** | **19** | **85** | **24** | **5** | **0** | **133** |

Each row reports its strongest available evidence. A browser or test result can cover just part of an activity. Read the last column for remaining checks. [See the source comparison, PDF references and current limitations](FUNCTIONALITY.md).

## How to read the checks

Each row is one user outcome with a way to check it. File names in each section refer to Trainer under `src/renderer/src`. BatchLive implementation paths use the same root unless a different one is given. The last column names the evidence in BatchLive. Test names are under [tests](tests) with the suffix `.test.cjs`.

- **Browser** means the indicated path was exercised in Chrome on the built web app. Details and limits are in [the smoke test](#repeat-the-navigation-check).
- **Test** means a named automated suite exercises the underlying rule or rendering. It does not establish visual parity or cover every gesture.
- **Review** means a BatchLive implementation exists and needs an end-to-end comparison.
- **Partial** means part of the stated outcome works. The row describes what remains.
- **Gap** means the requested workflow needs a sandbox implementation. A similarly named button or a separate chart editor is insufficient.

**Start here** For the Explorer question, run E01–E10. For hands-on operations, use O01–O12 and A01–A08. For an interrupted batch, follow B01–B09. The remaining sections cover engineering, batch expansion, configuration and troubleshooting.

<a id="group-e"></a>

## E · Explorer and application windows

Trainer uses `components/AppWindows.tsx`, `components/LibraryExplorer.tsx`, `components/EmExplorer.tsx` and `displays/ExplorerDisplay.tsx`. Follow the selected object's kind and tag through every entry point. In BatchLive, `ui/uiStore.ts` identifies the target, `ui/windowStore.ts` manages the windows and `utils/strategyMembers.ts` supplies the same members to Explorer and Studio.

| ID | Activity and expected result | Evidence |
|---|---|---|
| E01 | Open DeltaV Explorer over a running picture. Minimize, restore, maximize and close it without changing the underlying display. | Browser |
| E02 | Move and resize each editor and its panes. Switch windows and confirm the working layout survives focus changes. | Review · `AppWindows.tsx`, `PaneResizer.tsx` |
| E03 | Expand System Configuration → Control Strategies → area → process cell → unit. Select an equipment module (EM) once to see its members. Use + to expand the tree in place. | Browser |
| E04 | Use Find to locate a tag or description. Reveal collapsed ancestors and highlight the exact result. | Browser |
| E05 | Double-click an EM. Check the Control Studio title and compare its member list with the Explorer tree. | Browser |
| E06 | Double-click a control module (CM). Check the exact tag and its device logic or function block diagram (FBD). | Browser |
| E07 | Select a member, inspect Alarm View, use Drill Down, then Back Out to its EM. Use Back Out again to locate that EM in Explorer. | Browser |
| E08 | Right-click an EM or CM and choose Open with Control Studio. Check the toolbar and Contents pane for the same target. | Browser |
| E09 | Right-click a CM for Open Faceplate. In Studio choose Properties and confirm Explorer selects that CM. | Browser |
| E10 | Double-click a sequential function chart (SFC) and check its name in SFC Charts. Restore Explorer and open a different chart. | Browser |
| E11 | Drag a library template onto a site area. Check the selected type, then cancel without creating an object. | Browser |
| E12 | Open empty equipment, create a CM or SFC inside it and confirm area and EM are preselected. Reopen the new member from its parent. | Browser |
| E13 | Use arrow keys to navigate and Enter to open the selected object. Compare keyboard, context menu and double-click targets. | Review · `ExplorerDisplay.tsx` |
| E14 | Look up a tag from a faceplate and return to the originating graphic. Check that a second tag replaces a previous selection. | Review · `FaceplateHost.tsx` |
| E15 | Close a dirty editor, resolve Save, Discard or Cancel, and retain the draft on Cancel. Trainer uses `StudioSaveReminder.tsx`. | Browser · class edit, undo, redo, Cancel, Save, reopen and Discard. The close prompt covers CM, EM and phase class drafts. |

<a id="group-h"></a>

## H · Project, hierarchy and library

Trainer separates class definitions, instances and controller assignments in `engine/classLibrary.ts`, `libraryStore.ts`, `batchStore.ts` and `emStore.ts`. Compare `components/BatchExplorer.tsx` and `displays/ClassStudio.tsx`. BatchLive currently builds the site tree from `engine/store.ts`, `hierarchy.ts`, `equipment.ts` and `plant.ts`.

| ID | Activity and expected result | Evidence |
|---|---|---|
| H01 | Start a blank project or initialize the sample plant. Check for leftover graphics links, charts, windows and pending commands after reset. | Test · simulator-session, hierarchy, engineering-creation-ui |
| H02 | Create and rename an area. Check duplicate names, references and area-scoped access after the rename. | Test · control-strategy, security-area-writes |
| H03 | Add process cells and units under the correct area. Prevent deletion that would strand child objects. | Test · hierarchy |
| H04 | Create an EM, assign it to a unit, change its parent or detach it. Reject a unit from another area. | Test · hierarchy |
| H05 | Create, assign, move and delete a user CM. Verify actual membership after each action and protect built-in plant objects. | Review · `store.ts`, `ExplorerDisplay.tsx` |
| H06 | Assign an SFC to equipment. Reflect the configured chart placement before download and keep runtime definition separate. | Test · sfc-properties, engineering-creation-ui |
| H07 | Create analog, discrete, motor, valve and logic modules. Validate tag conflicts, range, units and descriptors. | Review · `NewModuleForm`, `plant.ts` |
| H08 | Create the supported PID loop and interlocked motor templates. Inspect their owned blocks and default connections. | Test · fic102-template, motor-template |
| H09 | Define named sets, edit labels and values, then download changed setup. Check saved and active values independently. | Test · named-sets |
| H10 | Organize library categories and create, copy, rename or delete user-defined classes. Check references before deletion. | Test · batch-engineering covers CM class copy, delete and reference checks. Also exercised category creation and EM editing in Chrome. |
| H11 | Instantiate a class and override permitted parameters. Compare inherited values, override retention and propagation after class edits. | Test · batch-engineering covers assignment, download, an inherited limit and an instance override that survives a class edit. |
| H12 | Bind module blocks to instances. Drill into the bound block and find all references to it. | Review · ModuleInstanceRows and bindBlock expose binding. Private EM creation is tested. Check shared and variant blocks. |
| H13 | From Explorer open a specific controller and a saved recipe. Verify the controller header receives focus and browsing another recipe leaves the next batch selection unchanged. | Browser |
| H14 | Use cut, copy, paste and rename on supported engineering objects. Validate dependent references and destination permissions before applying changes. | Partial · CM Copy As, rename, EM and phase duplication and input parameter clipboard are available. General cross-object cut and paste is incomplete. |

<a id="group-c"></a>

## C · Control Studio and module engineering

Use Trainer `displays/ControlStudioDisplay.tsx`, `DeviceStudio.tsx`, `components/FbdCanvas.tsx`, `engine/functionBlockPalette.ts`, `moduleLifecycle.ts`, `deviceLifecycle.ts` and `pidLifecycle.ts`. In BatchLive compare `engine/controlPalette.ts`, `controlDiagram.ts`, `analogStrategy.ts`, `fb.ts` and the lifecycle controls. Check each change against the simulated runtime.

| ID | Activity and expected result | Evidence |
|---|---|---|
| C01 | Show or hide hierarchy, parameters, alarms and palette. Resize the panes and zoom without changing the strategy. | Review · `ControlStudioDisplay.tsx` |
| C02 | Find a block by abbreviation or full name. Create it with a unique tag and confirm its location. | Review · `controlPalette.ts`, `PaletteView` |
| C03 | Position blocks, connect compatible pins, replace a signal and remove a connection. Verify the affected output and execution order. | Test · control-strategy, control-studio-logic |
| C04 | Read the online block values and compare their quality, mode and source with the faceplate and logic explanation. | Test · control-studio-logic, device-logic |
| C05 | Build math, Boolean, delay, condition and first-out logic. Check a bad input, a latched cause and reset. | Test · fb-condition, fb-first-out, control-strategy |
| C06 | Configure PID input, output, cascade, tracking and feedforward. Check applied output and limits when a source becomes unavailable. | Test · control-strategy, pid-modes |
| C07 | Configure a standalone AO, its scale, permitted mode and input parameter. Check a value written through the block. | Test · sandbox-behavior, control-strategy |
| C08 | Configure permissives, interlocks, reset behavior, descriptors and confirmation timing. Drill into owned motor logic and return to its owner. | Test · device-permissive, device-logic, motor-template |
| C09 | Set module scan periods and verify the applicable scan schedule and dependency order. | Test · module-scheduling |
| C10 | Edit a managed module offline. Save or reload the draft, assign it, verify, cancel or confirm download, and compare with online values. | Test · device-lifecycle, download-status, engineering-creation-ui |
| C11 | Change live tuning, compare with saved tuning and choose which values to upload or download. Confirm unrelated parameters survive. | Test · fic102-template, control-strategy |
| C12 | Check pending download and last good status after an invalid transfer. Confirm the running definition remains intact. | Test · download-status, device-lifecycle |
| C13 | Create linked composite block definitions, expose interface parameters and reuse instances. | Partial · linked TIMER_SEC and built-in composites are available. Arbitrary reusable composite authoring remains open. |
| C14 | Use block clipboard, diagram annotations and undo or redo across an editing session. | Partial · CM class text boxes, input parameter clipboard and class draft history. Clipboard support for arbitrary function blocks and chart steps remains open. |
| C15 | Edit a state-driven EM's Items and State Parameters grids. Validate state ordering, write paths and readback on each child. | Test · batch-engineering verifies state sequence numbers, CAS before BULK, re-drive, readback and idle -1. |
| C16 | Define command-driven EM sequences, assign, download and issue commands online. Check command, feedback, busy and failure states. | Test · batch-engineering covers a command-driven EM instance, child devices, command queue and restart. Check custom command sequence failure handling separately. |
| C17 | Capture a simulated PID tuning test, analyze the loop response and review suggested tuning before applying any changes. | Test · fic102-template |

<a id="group-s"></a>

## S · Sequential function charts and expressions

Trainer separates the chart model (`engine/sfc.ts`, `sfcGraph.ts`), expression validation (`sfcExpressions.ts`), block execution (`sfcBlocks.ts`) and saved lifecycle (`sfcLifecycle.ts`). Use `displays/SfcDisplay.tsx` and `components/SfcPropertiesDialog.tsx` to check the editing sequence. A standalone chart and a batch phase have different command rules.

| ID | Activity and expected result | Evidence |
|---|---|---|
| S01 | Create a chart, set its description and location, then open the same definition from Explorer and SFC Charts. | Browser |
| S02 | Add, edit, reorder and remove steps, actions and transitions. Check invalid references before running. | Test · sfc-chart, sfc-properties, sfc-graph |
| S03 | Build a selective branch and converge it. Test both conditions and verify which route runs when more than one is true. | Test · sfc-graph, sfc-routing |
| S04 | Fork parallel paths and join them. Each active branch advances independently and the join waits for its predecessors. | Test · sfc-parallel |
| S05 | Define local parameters and use numeric, Boolean and named values. Reject unknown states and invalid writes. | Test · sfc-logic, sfc-boolean, named-sets |
| S06 | Write a device through `DC1/SP_D.CV`. Read verified feedback through `DC1/PV_D.CV` and distinguish bad quality from a false value. | Test · sandbox-behavior |
| S07 | Reference configured AO inputs, relative paths and other modules. Reject malformed expressions, missing targets and incompatible parameter types. | Test · sfc-course-paths, sandbox-behavior |
| S08 | Try continuous, stored, reset, pulse, delayed and timed actions. Check when they begin and what remains on step exit. | Test · sfc-qualifiers, sfc-level-reset |
| S09 | Configure a confirmation and timeout. Observe pending, satisfied and failed actions, then retry after correcting the cause. | Test · sfc-confirm |
| S10 | Invoke nested logic, show a message and inspect block alarms. Check the affected step in the running chart. | Test · sfc-nested, sfc-message, sfc-block-alarm |
| S11 | Save a draft, verify and download it, then compare online values with offline changes. Check run, hold and reset eligibility. | Test · sfc-lifecycle, sfc-confirm |
| S12 | Use the same path browser and expression feedback in standalone charts, phase actions and EM sequences. | Partial · Phase Studio and EM Studio resolve child paths. The standalone chart editor has a separate expression browser. |

<a id="group-b"></a>

## B · Recipe Studio, batch operation and recovery

Trainer uses `engine/recipes.ts`, `batchConfig.ts`, `phaseGraph.ts`, `phaseExpr.ts`, `phaseConfirm.ts` and `phaseBlocks.ts`. Compare `displays/PhaseStudio.tsx` and `BoiDisplay.tsx`. In BatchLive `engine/batch.ts` accepts commands, captures the run state and advances the active sequence on simulation scans. `displays/BatchDisplay.tsx` exposes the operator commands. Test on the local sample reactor.

| ID | Activity and expected result | Evidence |
|---|---|---|
| B01 | Open Batch Operator and Recipe Studio. Select a recipe and a phase, then switch between running and recovery sequences. | Browser |
| B02 | Create, edit, save, select and delete a recipe. Validate the name, version, formula limits and procedure order. | Test · recipes |
| B03 | Set the charge level, reaction temperature, soak time and discharge level. Start a batch and confirm later edits cannot change its captured recipe. | Test · recipes, sandbox-behavior |
| B04 | Start, Hold, Restart, Abort and Reset. Wait for each transitional state to finish and check which commands become available. | Browser |
| B05 | Edit the running, holding, restarting, stopping and aborting sequences independently. Verify that recovery does not advance the suspended run clock. | Test · sandbox-behavior |
| B06 | Restart from the saved step or the beginning. Check elapsed time, active step and retained action state. | Test · sandbox-behavior |
| B07 | Inject a simulated device or signal failure on a directly referenced run step. Check Holding, Held and the latched cause. Clear and restart with the cause present, then with it removed. | Test · sandbox-behavior |
| B08 | Stop or abort during recovery. Verify configured exit actions, terminal status and Reset eligibility. Empty recovery sequences finish on the next scan. | Test · sandbox-behavior |
| B09 | Follow charge, heat, react and discharge to completion. Compare phase progress, event timestamps, current outputs and final batch status. | Review · `BatchDisplay.tsx`, `batch.ts` |
| B10 | Create reusable phase and unit classes. Define unit aliases, recipe inputs, reports and equipment requirements, then resolve them on two different units. | Review · BatchExplorer, BatchDialogs, PhaseStudio. A new unit with a new phase runs in the test fixture. Check alias and report propagation across two units. |
| B11 | Assign and download a unit and its phase instances. Confirm pending changes, controller assignment and upload conflicts. | Test · batch-engineering assigns and downloads a unit with a controller phase and contained modules. Review upload conflicts separately. |
| B12 | Load, acquire, manually command, release and unload a unit phase independently of an active recipe. Reject a competing owner. | Test · batch-engineering checks duplicate load, external versus batch ownership, start, reset and unload. |
| B13 | Build a phase failure monitor with condition, first-out and calculation blocks. Check inhibited causes, first failure index and messages. | Review · PhaseFbd and phaseBlocks provide CND, BFI and CALC. Compare failure ordering and inhibit behavior on a user-authored monitor. |
| B14 | Use linked timer composites, confirmation counts and selective restart branches with explicit step selection. | Review · phaseBlocks, phaseGraph and phaseConfirm support composite timing and selective restart. Exercise the complete path in a live sandbox project. |

<a id="group-x"></a>

## X · Batch Executive, arbitration, campaigns and batch history

Follow Trainer `engine/executive.ts`, `arbitration.ts`, `campaignManager.ts` and `batchHistorian.ts`. Compare `displays/RecipeStudioDisplay.tsx`, `BatchManagerDisplay.tsx`, `BoiDisplay.tsx`, `CampaignDisplay.tsx` and `HistorianDisplays.tsx`. These activities depend on stable instance identity and persisted batch IDs. BatchLive keeps its local reactor and offers separate Recipe Studio, Batch Executive and operator displays for multi-batch projects.

| ID | Activity and expected result | Evidence |
|---|---|---|
| X01 | Configure the simulated executive, its assigned areas and clients. Check per-client command availability and confirmation settings. | Test · batch-engineering covers area assignment, service startup and query, warm and cold restarts. Verify every client policy separately. |
| X02 | Build procedure, unit procedure, operation and phase levels. Link formula values, transitions, branches and repeated phase instances. | Review · RecipeStudioDisplay and executive implement the hierarchy. Automated execution covers a single operation. Validate parallel recipes and binding. |
| X03 | Assign, verify and download a versioned recipe. Refuse a run when a required definition or unit binding is missing. | Test · batch-engineering covers assignment, equipment and recipe download, execution and approval state. Review negative cases for complex recipes. |
| X04 | Add a unique batch ID, load its formula, bind a unit and queue it. Select, start, monitor and remove batches independently. | Test · batch-engineering checks unique IDs, start, hold, restart, abort and removal. |
| X05 | Answer prompts, record comments and inspect the responsible user and time in the batch journal. | Review · BoiDisplay, ExecutiveUi and executive. Compare unanswered prompts and comment attribution for each client. |
| X06 | Request a shared resource from two units. Check capacity, waiting, acquisition, release and abort cleanup. | Test · batch-engineering checks contention and release at the shared resource limit. Review arbitration during concurrent batch aborts. |
| X07 | Create a campaign, edit its batch list, release and start batches manually or automatically. Terminate it and reconcile executive status. | Test · batch-engineering runs two lots with one active batch. Review editing and termination during execution. |
| X08 | Configure historian inputs and output destinations. Ingest batch events and process data without duplicate entries after restart. | Test · batch-engineering checks disabled connection, input and output setup, download and completed history. Check duplicate events after restarting. |
| X09 | Open completed batch history, compare two runs and align trends and event comments with phase boundaries. | Test · batch-engineering compares two batch histories and adds a comment. Review trend alignment in the viewer. |
| X10 | Create archives, select a time range, configure retention and locate archived records. | Test · batch-engineering creates an archive, rejects an active entry and archives after removal. Review retention and filters separately. |

<a id="group-o"></a>

## O · Operator station and graphics

Use Trainer `components/TopBar.tsx`, `NavSidebar.tsx`, `faceplates/FaceplateHost.tsx`, `engine/pidModes.ts`, `simulate.ts`, `pictureStore.ts`, `pictureDynamics.ts` and `displays/DisplayBuilder.tsx`. Exercise BatchLive's own graphics. Some reference pictures and symbols are static. Use linked objects or the module directory when a live faceplate is needed.

| ID | Activity and expected result | Evidence |
|---|---|---|
| O01 | Navigate the overview, area pictures, module directory, favorites and search. Check Back, Forward, Up and Home. | Test · operator-ribbons |
| O02 | Follow a live graphic to its faceplate. Move, close and reopen faceplates while the picture updates. | Review · `FaceplateHost.tsx` |
| O03 | Open FIC-101 and check that the permitted PID controls fit. Inspect PV, setpoint, output, target, normal and actual mode. | Browser |
| O04 | Change permitted PID modes and test MAN, AUTO, CAS, OOS, tracking and explicitly configured remote modes. Verify rejected requests and actual mode. | Test · pid-modes, remote-host, sandbox-behavior |
| O05 | Change setpoint, manual output, gain, reset and rate. Check mode gating, cascade source, clamps and resulting feedback. | Test · control-strategy, pid-modes |
| O06 | Start and stop motors, open and close valves, and compare requested and confirmed states. Check travel time, runtime and failure indication. | Test · device-logic, device-alarms |
| O07 | Simulate a failed permissive or interlock. Clear the cause, test reset requirements and observe command eligibility. | Test · device-permissive, device-logic |
| O08 | Inspect analog input quality and discrete descriptors. Drive an allowed output and compare its applied state with the requested value. | Test · device-descriptors, do-output-options |
| O09 | Inspect the site utilities, including water, sterilizers, freeze dryers, cleaning systems, temperature control and process waste. Distinguish bound equipment from reference art. | Review · site graphics, `processWaste.ts` |
| O10 | Exercise simulated tank use and sanitation, process-waste states and flow indicators. Check feedback-driven colors. | Test · photo-plant, process-waste, picture-flow |
| O11 | Create a picture from a template or blank canvas. Add, edit, group and remove objects. Bind values, states, visibility, colors and flow. | Test · picture-objects, picture-flow |
| O12 | Assign primary, detail and related pictures to modules. Run the picture, test permitted data entry and reload the saved picture. | Review · `pictureStore.ts`, `DisplayBuilder.tsx` |

<a id="group-a"></a>

## A · Alarms, trends and events

Compare Trainer `components/AlarmBanner.tsx`, `displays/AlarmSummary.tsx`, `TrendDisplay.tsx`, `EventJournalDisplay.tsx`, `engine/deviceAlarms.ts`, `alarmPriorities.ts` and `eventChronicle.ts`.

| ID | Activity and expected result | Evidence |
|---|---|---|
| A01 | Set priorities, limits and enable flags. Trigger an alarm and compare the faceplate, banner and summary. | Test · alarm-fields, alarm-priorities |
| A02 | Trigger two alarms on one module. Verify active unacknowledged precedence, rank and acknowledgement retention when priority changes. | Test · sandbox-behavior, device-alarms |
| A03 | Silence the horn, acknowledge one alarm or an eligible group, return to normal and check the remaining count. | Test · device-alarms, area-alarm-eligibility |
| A04 | Filter and sort the summary by area, module, priority and state. Change columns and follow a row back to its source. | Review · `AlarmSummary.tsx` |
| A05 | Shelve and unshelve an alarm. Check expiry, operator permissions and event trace. | Review · `store.ts`, `AlarmSummary.tsx` |
| A06 | Create a custom type or delayed condition alarm. Apply setup changes and verify timing, fields and message text. | Test · control-strategy, alarm-fields |
| A07 | Use History Recorder to isolate a PID or AI tag. Add and remove pens, change the time window and compare the trend with live values. | Review · `TrendDisplay.tsx`, `trendPens.ts` |
| A08 | Filter Event Journal and inspect Event Chronicle configuration. Trace a command, alarm, change and diagnostic back to the source. | Test · event-chronicle |

<a id="group-d"></a>

## D · Physical network, I/O and troubleshooting

Follow Trainer `displays/PhysicalNetworkDisplay.tsx`, `TraditionalIoPanel.tsx`, `components/ControllerUi.tsx`, `SerialIoPanel.tsx`, `FieldbusUi.tsx` and `engine/commissioning.ts`, `traditionalIo.ts`, `serialIo.ts`, `fieldbus.ts`. Use simulated signals and verify the same change at configuration, controller and operator levels.

| ID | Activity and expected result | Evidence |
|---|---|---|
| D01 | Create a placeholder, identify a controller, commission or decommission it, set its properties and check node names and assignment. | Test · commissioning |
| D02 | Inspect controller LEDs, communications, power and time synchronization. Compare healthy and failed states. | Test · controller-leds, controller-help |
| D03 | Configure traditional cards and channels. Bind analog, discrete or device signals and check direction, channel availability and scaling. | Test · device-dst, control-strategy |
| D04 | Set input filters and output options. Compare simulated channel state, downloaded configuration and feedback. | Test · do-output-options, control-strategy |
| D05 | Check device signal tag usage, duplicates, limits and licensing estimates when adding and removing assignments. | Test · dst-usage, licensing |
| D06 | Auto-sense I/O, simulate a missing CHARM, reinsert it and check data quality and recovery at the affected point. | Review · `PhysicalNetworkDisplay.tsx`, `hardware.ts` |
| D07 | Add a serial card, configure ports and devices, define Modbus datasets and test address, direction and encoding checks. | Test · serial-modbus |
| D08 | Configure H1 slot placement, ports, devices, block capacity and macrocycle. Check conflict and overload diagnostics. | Test · fieldbus-h1 |
| D09 | Trace a fieldbus device through address assignment, block links, scheduling, download, diagnostics and simulated replacement. | Review · Explorer now includes FieldbusUi and SerialExplorerUi with card, port, device, dataset, schedule and diagnostic dialogs. |
| D10 | Resolve virtual I/O module datasets and PLC tag references in a local mock database. Inspect mapping errors and stale values. | Test · batch-engineering maps a local PLC tag to a register and verifies download, stale quality, bounds and removal in an AI instance. This covers simulated inputs only. |
| D11 | Verify and transfer managed modules at controller scope. Compare full download, last good resend and restart memory updates. | Test · cold-restart, control-strategy, download-status |
| D12 | Fail the simulated controller or remove power, restore it and check retained configuration, alarms and recovery after cold restart. | Test · cold-restart, controller-leds |
| D13 | Stop updates from a remote host. Observe stale data, mode shedding and recovery following a valid host write. | Test · remote-host |
| D14 | Pause or accelerate the simulation. Check achieved rate and initialization, including warnings for missing configuration. | Test · simulator-session |
| D15 | Start from a symptom, locate the source through alarms, history, faceplate and logic, correct the cause and verify return to service. | Review · repeat with bad input, lost permissive, stale assignment and failed phase. |
| D16 | Commission a fieldbus device, set its block mode, check write locks and calibrate the simulated transducer. | Test · fieldbus-h1 |
| D17 | Assign fieldbus blocks, set their rates, link outputs to inputs, compare parameter differences and transfer selected values. | Test · fieldbus-h1 |
| D18 | Configure a device alarm, area, primary display and reannunciation. Check banner eligibility for the subscribed area. | Test · device-alarms, area-alarm-eligibility |

<a id="group-p"></a>

## P · Administration, project data and audit

Use Trainer `displays/UserManagerDisplay.tsx`, `SystemPreferencesDisplay.tsx`, `components/FlexLockOverlay.tsx`, `SecurityPropertiesPanel.tsx`, `SignatureSetupPanel.tsx`, `ExportImportPanel.tsx`, `VersionControlUi.tsx` and `engine/security.ts`, `electronicSignatures.ts`, `projectTransfer.ts`, `versionControl.ts`. Local simulation of these actions does not certify production security or regulatory compliance.

| ID | Activity and expected result | Evidence |
|---|---|---|
| P01 | Open the Applications catalog. Launch Run, Configure, diagnostics and administration tools and verify their stated limits. | Test · applications |
| P02 | Create and disable users, change group memberships and check inherited keys and area restrictions. | Test · security-groups, security-area-writes |
| P03 | Set password policy, test expiry and lockout, log in or switch users and verify the permissions that follow. | Test · password-policy, security-groups |
| P04 | Lock and unlock the operator station. Download workstation access changes and check allowed and denied actions under a restricted account. | Review · `FlexLockOverlay.tsx`, `UserManagerDisplay.tsx` |
| P05 | Assign parameter, field and function permissions. Check both direct edits and the same write from a second UI entry point. | Test · security-targets, security-area-writes |
| P06 | Configure a signature policy. Stage a write and test cancellation, invalid credentials, verification and successful application, including SFC changes. | Test · electronic-signatures, electronic-signatures-sfc |
| P07 | Change optional system features, check active database clients and restart the simulated server. Confirm pending settings become active only after restart. | Test · system-preferences |
| P08 | Export and import the physical network, control strategies, named sets and operator pictures in a fresh project. Check associations and rejected data. | Test · project-export |
| P09 | Save, close and reopen the sandbox. Check which edits, runtime states and picture links survive each storage and project boundary. | Browser · save in IndexedDB, start a blank project, reload, restore and reopen the custom class in Studio. batch-engineering also checks pending signatures and paused recovery. |
| P10 | Compare versions, check out and check in objects, undo checkout and restore a prior revision. Preserve the working copy on conflicts. | Test · batch-engineering verifies reconnect, checkout, check-in and undo checkout. Review rollback conflicts. |
| P11 | Label a baseline, save a snapshot, review differences, collect approvals and retrieve the history report. | Test · batch-engineering verifies label, snapshot, authorization and approval. Check report and recovery outcomes separately. |
| P12 | Launch the desktop app without a network connection. Separately build the static renderer for Vercel and check that opening the web app requires no Trainer resources. | Browser · built web and Electron. A hidden Electron smoke test loaded Explorer from disk with HTTP and HTTPS blocked. |
| P13 | Recover the workspace after a simulated interrupted save, unexpected exit or frozen scan. Detect stale state and offer a safe choice of recovery points. | Partial · explicit current and previous saves use one IndexedDB transaction. Browser recovery from the previous copy passed. No automatic frozen-scan or crash detection. |

## Repeat the navigation check

[Open either lyophilizer in Control Studio](FUNCTIONALITY.md#opening-a-lyophilizer) to inspect its four live module blocks, open its linked cycle, or drill into an individual control loop.

1. Open a fresh sample project. In Explorer use Find for `EM-FEED-SUPPLY`. Select it, compare the Contents pane and tree, and double-click it.
2. Select `P-101` in the equipment view. Choose Alarm View, Drill Down, then Back Out. The equipment view should highlight `P-101`. Double-click `FIC-101` and choose Properties. Explorer should select `FIC-101`.
3. Open the selected control module from the toolbar. Use Back Out twice. The first returns to its equipment and the second locates that equipment in Explorer. Repeat using the right-click menu and the Contents pane.
4. Create an empty equipment module in FEED. Inside Studio create one FBD and one SFC using unique names. Confirm both belong to the new EM, and double-click the SFC to see its own editor.
5. Open Batch Operator. Start, hold until Held, restart until Running, abort until Aborted and reset. Select a phase, switch to Holding and open Recipe Studio. Check all commands against the current state.
6. Save a second recipe without selecting it for execution. From Explorer double-click each recipe under System Configuration → Recipes. Check the editor name and the unchanged next batch selection. Open Physical Network → Control Network → `CTLR-01` and check the focused controller header.

On 2026-12-26 the Chrome sweep double-clicked **15 equipment modules, 186 control modules and 8 SFCs** in the built sample site. Each opened its own named editor. The sweep compared every EM's visible member tags against the Explorer tree and required every CM to render its logic page. It did not manipulate each device or prove the logic of every module. The additional creation and recovery checks used an isolated browser profile. Existing saved projects can have different assignments.

## Remaining work

See the [comparison and verification notes](FUNCTIONALITY.md) and [reference inventory](docs/activity-comparison.tsv). Test the remaining review and partial rows with fresh sandbox tags. Include an invalid action, reopen the editor, and check the downloaded behavior. Keep examples and learner records separate from project data.
