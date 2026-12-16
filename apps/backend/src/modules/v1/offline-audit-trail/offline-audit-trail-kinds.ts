import { OFFLINE_ISSUE_AUDIT } from "@/modules/v1/einvoice-functional/offline-issued-invoice"
import {
	OFFLINE_DRAFT_AUDIT_ENTITY,
	OFFLINE_DRAFT_AUDIT_MODULE,
} from "@/modules/v1/workspace-data/offline-audit-events"

/**
 * RON-357: which existing `audit_logs` rows the administrator audit trail
 * reads, and the kind each one is shown as. Nothing here writes a row.
 */

/**
 * RON-355/356 write these rows (an invoice number given to the earlier
 * invoice, a later one renumbered). The same strings are defined there; the
 * merge keeps one copy.
 */
export const INVOICE_NUMBER_CHANGE_AUDIT_MODULE = "sales-invoice"
export const INVOICE_NUMBER_CHANGE_AUDIT_ENTITY = "Invoice number change"

/**
 * The reservation binding row (`RESERVATION_AUDIT` in
 * `einvoice-functional/offline-number-reservation.service.ts`). Repeated here
 * so this read does not load the reservation service; a spec checks they match.
 */
export const OFFLINE_RESERVATION_AUDIT_MODULE = "offline-numbers"
export const OFFLINE_RESERVATION_AUDIT_ENTITY = "Offline number reservation"

/** The draft events a phone recorded (RON-339), by `new_values.event`. */
export const OFFLINE_DRAFT_EVENT_KINDS = {
	created: "draft_captured",
	edited: "draft_edited",
	printed: "draft_printed",
	removed: "draft_removed",
} as const

export const OFFLINE_AUDIT_TRAIL_SOURCES = {
	numberChange: {
		module: INVOICE_NUMBER_CHANGE_AUDIT_MODULE,
		entityName: INVOICE_NUMBER_CHANGE_AUDIT_ENTITY,
	},
	reservation: {
		module: OFFLINE_RESERVATION_AUDIT_MODULE,
		entityName: OFFLINE_RESERVATION_AUDIT_ENTITY,
	},
	draft: { module: OFFLINE_DRAFT_AUDIT_MODULE, entityName: OFFLINE_DRAFT_AUDIT_ENTITY },
	offlineIssued: { module: OFFLINE_ISSUE_AUDIT.module, entityName: OFFLINE_ISSUE_AUDIT.issued },
	review: { module: OFFLINE_ISSUE_AUDIT.module, entityName: OFFLINE_ISSUE_AUDIT.review },
	refused: { module: OFFLINE_ISSUE_AUDIT.module, entityName: OFFLINE_ISSUE_AUDIT.refused },
} as const

/** A refused read of the trail is audited under this module and entity (P15). */
export const OFFLINE_AUDIT_TRAIL_DENIAL = {
	module: "offline-audit-trail",
	entityName: "Offline audit trail",
} as const
