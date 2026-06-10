# Module Tasks: Users and Roles

Route: `/accounting/users-roles`  
Source stories: `QBY-SETUP-UAM-001`, `QBY-SETUP-UAM-002`, `QBY-SETUP-UAM-003`  
Priority: P0

## Scope

Maintain the single Super Administrator account, context assignments, and security status.

## Tasks

- [ ] Build page-specific users table, metrics, status tabs, search, filters, detail view, and edit modal.
- [ ] Display role as Super Administrator only.
- [ ] Remove all legacy role creation or role switching behavior.
- [ ] Support name, email, active status, company context, branch context, terminal access, password status, locked status, last login, last review date, and notes.
- [ ] Allow context assignment to active company, branch, and terminal.
- [ ] Show security status values Active, Password Change Required, Locked, Disabled, and Archived.
- [ ] Protect the last active Super Administrator from deactivation.
- [ ] Add setup-complete check for one active Super Administrator linked to required context.

## Validation

- [ ] Require name.
- [ ] Require email.
- [ ] Require Super Administrator role value.
- [ ] Validate email uniqueness.
- [ ] Validate assigned company, branch, and terminal are active.
- [ ] Block deactivation if it would leave zero active Super Administrators.

## Data, Audit, Seed, And Tests

- [ ] Confirm schema uses only the SuperAdmin user type for application access.
- [ ] Seed one active Super Administrator with context assignments.
- [ ] Audit user update, context assignment, activation/deactivation, lock/unlock, and password status changes.
- [ ] Test role restriction, last-admin protection, context validation, security status, setup completeness, and direct route load.

## Done

- [ ] The app has exactly one role model and one active Super Administrator path through setup and operations.
