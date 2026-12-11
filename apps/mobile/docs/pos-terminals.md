# POS Terminals (SET-6)

`/more/terminals` (`features/setup/presentation/screens/pos_terminals_screen.dart`):
the company's registered terminals. Viewing needs the `/accounting/pos-terminals`
page grant; adding, editing, archiving and restoring need
`setup.terminal.manage` (that grant in a workspace that is not read-only).

**This phone is not a terminal.** The app creates no terminal or invoice series
on install, launch or open, and sends no device identifier. A terminal exists
only when somebody fills in the form and taps Add terminal.

## Endpoints

| Call | Use |
| --- | --- |
| `GET /workspace-data/pos-terminals` | The list. Each record carries `branchId` beside the branch name (added by SET-6). |
| `GET /workspace-data/branches` | The branch choices (the web form's source; it needs no branch-setup grant). |
| `POST /workspace-data/pos-terminals` | Create or edit (`{mode, id, ...draft, branchId}`), archive and restore. |

The body is `PosTerminalSaveSchema`
(`packages/contracts/src/pos-terminal-dto.ts`).

## Rules

- The branch is sent as `branchId` only, so a renamed branch keeps its
  terminals. A `branchId` and a branch name that disagree are refused (400).
- Only an active branch of the company can be chosen. A terminal already on a
  branch that became inactive can still be edited or archived there.
- An Active terminal with training off needs a Permit to Use number, an
  accreditation number and a software version.
- Terminal code, MIN and serial number are required and must be unique. The
  database enforces MIN and serial across all terminals and the code within a
  branch; the form, like the web, also refuses a code another terminal of the
  company uses.
- A new terminal starts as a draft, in training mode, offline (as on the web).
- Archive and Restore as draft send the saved record with only its status
  changed. A restored terminal is a draft, never active again by itself.
- The assigned invoice series is shown read-only. No `sequence*` or `series*`
  key is ever sent, so a save never changes numbering.

## Writes

`pos-terminal.save` (`WriteOperation.terminalSave`) carries an
`Idempotency-Key` and is never resent automatically. A lost answer is shown and
the list reloaded; saving the same entries again uses the same key.
