import { sql } from "drizzle-orm"

import { MAX_INVOICE_SERIAL, normalizeInvoiceNumberDigits } from "@repo/contracts/receipt-template"
import { posTerminalSaveIssue, PosTerminalSaveSchema } from "@repo/contracts/src/pos-terminal-dto"
import { createDBClient, type DBClient } from "@repo/db/client"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { getWorkspaceActor } from "@/common/security/workspace-context"

import type { DataSession } from "./types"

type QueryRow = Record<string, unknown>

function rows<T extends QueryRow>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result)
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	return []
}

async function getCompanyId(db: DBClient, userId: string) {
	const scoped = getWorkspaceActor(userId)
	if (scoped) return scoped.companyId
	return (
		rows<{ id: string }>(
			await db.execute(sql`SELECT company_id AS id FROM users WHERE id = ${userId} LIMIT 1`)
		)[0]?.id ?? null
	)
}

const STATUS_FROM_DB: Record<string, string> = {
	active: "Active",
	draft: "Draft",
	for_review: "For Review",
	archived: "Archived",
}

const STATUS_TO_DB: Record<string, string> = {
	"Active": "active",
	"Draft": "draft",
	"For Review": "for_review",
	"Archived": "archived",
}

function onlineStatusFromDB(isOnline: boolean): string {
	if (isOnline) return "Online"
	return "Offline"
}

function invoiceSerial(value: number | string | null, maximum = MAX_INVOICE_SERIAL): number | null {
	if (value === null || value === undefined) return null
	const serial = Number(value)
	return Number.isSafeInteger(serial) && serial >= 1 && serial <= maximum ? serial : null
}

export async function GET(session: DataSession): Promise<Response> {
	if (!session) return Response.json({ message: "Authentication required." }, { status: 401 })

	try {
		const db = createDBClient()
		const companyId = await getCompanyId(db, session.user.id)
		if (!companyId) return Response.json({ records: [] })

		const dbRows = rows<{
			id: number
			terminalCode: string
			machineIdentificationNo: string
			serialNo: string
			model: string
			permitToUseNo: string
			accreditationNo: string
			softwareVersion: string
			sequencePrefix: string | null
			sequenceStart: number | null
			sequenceEnd: number | null
			sequenceNext: number | null
			isOnline: boolean
			isTrainingModeDisabled: boolean
			status: string
			notes: string | null
			branchId: number
			branchName: string
			branchStatus: string
			invoiceNumberDigits: number | null
			// Document series (primary active series from document_series table)
			seriesId: number | null
			seriesDocumentTitle: string | null
			seriesDocumentType: string | null
			seriesPrefix: string | null
			seriesStartNo: number | string | null
			seriesNextNo: number | string | null
			seriesEndNo: number | string | null
			seriesAtpNo: string | null
			seriesPtuNo: string | null
			seriesStatus: string | null
		}>(
			await db.execute(sql`
				SELECT
					t.id,
					t.terminal_code              AS "terminalCode",
					t.machine_identification_no  AS "machineIdentificationNo",
					t.serial_no                  AS "serialNo",
					t.model,
					t.permit_to_use_no           AS "permitToUseNo",
					t.accreditation_no           AS "accreditationNo",
					t.software_version           AS "softwareVersion",
					t.sequence_prefix            AS "sequencePrefix",
					t.sequence_start             AS "sequenceStart",
					t.sequence_end               AS "sequenceEnd",
					t.sequence_next              AS "sequenceNext",
					t.is_online                  AS "isOnline",
					t.is_training_mode_disabled  AS "isTrainingModeDisabled",
					t.status::text,
					t.notes,
					b.id                         AS "branchId",
					b.name                       AS "branchName",
					b.status::text               AS "branchStatus",
					c.invoice_number_digits      AS "invoiceNumberDigits",
					ds."seriesId",
					ds."seriesDocumentTitle",
					ds."seriesDocumentType",
					ds."seriesPrefix",
					ds."seriesStartNo",
					ds."seriesNextNo",
					ds."seriesEndNo",
					ds."seriesAtpNo",
					ds."seriesPtuNo",
					ds."seriesStatus"
				FROM pos_terminals t
				JOIN branches b ON b.id = t.branch_id
				JOIN companies c ON c.id = b.company_id
				LEFT JOIN LATERAL (
					SELECT
						d.id                AS "seriesId",
						d.document_title    AS "seriesDocumentTitle",
						d.document_type     AS "seriesDocumentType",
						d.prefix            AS "seriesPrefix",
						d.start_no          AS "seriesStartNo",
						d.next_no           AS "seriesNextNo",
						d.end_no            AS "seriesEndNo",
						d.atp_no            AS "seriesAtpNo",
						d.ptu_no            AS "seriesPtuNo",
						d.status::text      AS "seriesStatus"
					FROM document_series d
					WHERE d.terminal_id = t.id
					  AND d.is_active = true
					  AND d.is_primary = true
					ORDER BY d.created_at ASC
					LIMIT 1
				) ds ON true
				WHERE b.company_id = ${companyId}
				ORDER BY t.created_at ASC
			`)
		)

		const isDefined = <T>(value: T | null | undefined): value is T =>
			value !== null && value !== undefined

		const records = dbRows.map((row, index) => {
			// Prefer document_series as source of truth; fall back to legacy pos_terminals fields.
			const pfx = row.seriesPrefix ?? row.sequencePrefix
			// Raw PostgreSQL bigint columns arrive as strings. Compare numbers so a
			// cursor such as "999" does not appear exhausted against an end of "1000".
			const seriesStartNo = invoiceSerial(row.seriesStartNo)
			const seriesNextNo = invoiceSerial(row.seriesNextNo, MAX_INVOICE_SERIAL + 1)
			const seriesEndNo = invoiceSerial(row.seriesEndNo)
			const sStart = seriesStartNo ?? invoiceSerial(row.sequenceStart)
			const sEnd = seriesEndNo ?? invoiceSerial(row.sequenceEnd)
			const sNext = seriesNextNo ?? invoiceSerial(row.sequenceNext, MAX_INVOICE_SERIAL + 1)
			const digits = normalizeInvoiceNumberDigits(row.invoiceNumberDigits)
			const pad = (n: number) => String(n).padStart(digits, "0")
			const exhausted = isDefined(sNext) && isDefined(sEnd) && sNext > sEnd
			const nearlyExhausted =
				!exhausted &&
				isDefined(sNext) &&
				isDefined(sEnd) &&
				isDefined(sStart) &&
				sEnd - sNext < Math.max(1, Math.round((sEnd - sStart) * 0.1))

			return {
				id: String(row.id),
				referenceNo: `POS-2026-${String(index + 1).padStart(4, "0")}`,
				status: STATUS_FROM_DB[row.status] ?? "Draft",
				terminalCode: row.terminalCode,
				machineIdentificationNo: row.machineIdentificationNo,
				serialNo: row.serialNo,
				model: row.model,
				branch: row.branchName,
				// SET-6: the stable reference; a branch can be renamed.
				branchId: String(row.branchId),
				branchStatus: STATUS_FROM_DB[row.branchStatus] ?? "Draft",
				permitToUseNo: row.permitToUseNo,
				accreditationNo: row.accreditationNo,
				softwareVersion: row.softwareVersion,
				// Legacy fields (kept for backward compatibility with POST body round-trip)
				sequencePrefix: row.sequencePrefix ?? "",
				sequenceStart: isDefined(row.sequenceStart) ? String(row.sequenceStart) : "",
				sequenceEnd: isDefined(row.sequenceEnd) ? String(row.sequenceEnd) : "",
				sequenceNext: isDefined(row.sequenceNext) ? String(row.sequenceNext) : "",
				// Invoice series display (precomputed for the table column)
				invoiceSeries:
					isDefined(pfx) && isDefined(sStart) && isDefined(sEnd) && isDefined(sNext)
						? `${pfx} ${pad(sStart)}-${pad(sEnd)}, next ${pad(sNext)}`
						: "-",
				invoiceSeriesExhausted: exhausted,
				invoiceSeriesNearlyExhausted: nearlyExhausted,
				// Document series detail fields
				seriesId: row.seriesId,
				seriesDocumentTitle: row.seriesDocumentTitle,
				seriesDocumentType: row.seriesDocumentType,
				seriesPrefix: row.seriesPrefix,
				seriesStartNo,
				seriesNextNo,
				seriesEndNo,
				seriesAtpNo: row.seriesAtpNo,
				seriesPtuNo: row.seriesPtuNo,
				seriesStatus: row.seriesStatus,
				onlineStatus: onlineStatusFromDB(row.isOnline),
				trainingMode: row.isTrainingModeDisabled ? "Disabled" : "Enabled",
				notes: row.notes ?? "",
			}
		})

		return Response.json({ records })
	} catch (error) {
		console.error("[pos-terminals GET]", error)
		return Response.json(
			{
				records: [],
				message: "POS terminals could not be loaded from the database.",
			},
			{ status: 500 }
		)
	}
}

export async function POST(session: DataSession, request: Request): Promise<Response> {
	if (!session) return Response.json({ message: "Authentication required." }, { status: 401 })

	try {
		const database = createDBClient()
		return await database.transaction(async db => {
			const companyId = await getCompanyId(db, session.user.id)
			if (!companyId)
				return Response.json({ message: "No company found for user." }, { status: 409 })

			// SET-6: the published DTO (`@repo/contracts` pos-terminal-dto). Today's
			// web bodies still parse; a refusal writes nothing.
			const raw = (await request.json().catch(() => null)) as unknown
			const parsed = PosTerminalSaveSchema.safeParse(raw)
			if (!parsed.success) return Response.json(posTerminalSaveIssue(parsed.error), { status: 400 })
			const draft = parsed.data
			// The legacy series keys are read as sent: a key left out keeps the saved value.
			const body = raw as Record<string, unknown>
			const id = draft.id === null || draft.id === undefined ? undefined : String(draft.id)
			const mode = draft.mode
			if (mode === "edit" && (!id || !Number.isSafeInteger(Number(id)) || Number(id) <= 0)) {
				return Response.json(
					{ message: "A valid record ID is required for editing." },
					{ status: 400 }
				)
			}
			const now = new Date()
			const status = STATUS_TO_DB[draft.status]!
			const isOnline = draft.onlineStatus === "Online"
			const isTrainingModeDisabled = draft.trainingMode === "Disabled"
			const softwareVersion = String(draft.softwareVersion ?? "1.0.0")

			let branchId: number
			if (draft.branchId !== undefined) {
				const registered = rows<{ id: number; name: string; isActive: boolean }>(
					await db.execute(sql`
					SELECT b.id, b.name, (b.is_active AND b.status = 'active') AS "isActive"
					FROM branches b
					WHERE b.company_id = ${companyId} AND b.id = ${draft.branchId}
					LIMIT 1
				`)
				)[0]
				if (!registered) {
					return Response.json(
						{ message: "Select a branch from your company registry.", field: "branchId" },
						{ status: 400 }
					)
				}
				if (draft.branch && draft.branch !== registered.name) {
					return Response.json(
						{
							message:
								"The branch name and branch ID are different branches. Reload and choose the branch again.",
							field: "branch",
						},
						{ status: 400 }
					)
				}
				if (!registered.isActive) {
					// A terminal already on this branch can still be edited or archived;
					// nothing new moves to an inactive branch.
					const current =
						mode === "edit"
							? rows<{ branchId: number }>(
									await db.execute(sql`
									SELECT t.branch_id AS "branchId"
									FROM pos_terminals t
									JOIN branches b ON b.id = t.branch_id
									WHERE t.id = ${Number(id)} AND b.company_id = ${companyId}
									LIMIT 1
								`)
								)[0]
							: undefined
					if (current?.branchId !== registered.id) {
						return Response.json(
							{ message: "Select an active branch.", field: "branchId" },
							{ status: 400 }
						)
					}
				}
				branchId = registered.id
			} else {
				const branchName = draft.branch
				const branch = rows<{ id: number }>(
					await db.execute(sql`
					SELECT b.id
					FROM branches b
					WHERE b.company_id = ${companyId} AND b.name = ${branchName}
					LIMIT 1
				`)
				)[0]

				if (!branch?.id) {
					return Response.json(
						{ message: `Branch "${branchName}" not found. Create the branch first.` },
						{ status: 409 }
					)
				}
				branchId = branch.id
			}

			const seqPrefix = body.sequencePrefix ? String(body.sequencePrefix) : null
			const seqStart = body.sequenceStart ? Number(body.sequenceStart) : null
			const seqEnd = body.sequenceEnd ? Number(body.sequenceEnd) : null
			const seqNext = body.sequenceNext ? Number(body.sequenceNext) : null
			const seriesFieldsProvided = [
				"sequencePrefix",
				"sequenceStart",
				"sequenceEnd",
				"sequenceNext",
			].some(key => Object.hasOwn(body, key))
			const hasSeries = [
				body.sequencePrefix,
				body.sequenceStart,
				body.sequenceEnd,
				body.sequenceNext,
			].some(value => value !== undefined && value !== null && value !== "")
			if (
				hasSeries &&
				[seqStart, seqEnd, seqNext].some(value => value !== null && value > 2_147_483_647)
			) {
				return Response.json(
					{
						message:
							"Configure invoice numbers above 2,147,483,647 through invoice numbering setup.",
					},
					{ status: 400 }
				)
			}
			if (
				hasSeries &&
				(!seqPrefix?.trim() ||
					![seqStart, seqEnd, seqNext].every(
						value => typeof value === "number" && Number.isSafeInteger(value) && value > 0
					) ||
					seqStart! > seqNext! ||
					seqStart! > seqEnd! ||
					seqNext! > seqEnd! + 1)
			) {
				return Response.json(
					{
						message: "Provide a series prefix and positive start, next, and end numbers in order.",
					},
					{ status: 400 }
				)
			}
			const seriesAtpNo = body.seriesAtpNo ? String(body.seriesAtpNo) : null
			const seriesPtuNo = body.seriesPtuNo ? String(body.seriesPtuNo) : null

			const terminalFields = sql`id, branch_id AS "branchId", terminal_code AS "terminalCode",
				machine_identification_no AS "machineIdentificationNo", serial_no AS "serialNo",
				permit_to_use_no AS "permitToUseNo", accreditation_no AS "accreditationNo", software_version AS "softwareVersion",
				is_online AS "isOnline", is_training_mode_disabled AS "isTrainingModeDisabled", status::text AS status,
				sequence_prefix AS "sequencePrefix", sequence_start AS "sequenceStart", sequence_next AS "sequenceNext", sequence_end AS "sequenceEnd"`
			const [before] =
				mode === "edit" && id
					? rows<{ id: number }>(
							await db.execute(sql`
					SELECT ${terminalFields} FROM pos_terminals WHERE id = ${Number(id)}
					AND branch_id IN (SELECT id FROM branches WHERE company_id = ${companyId}) FOR UPDATE
				`)
						)
					: []
			if (mode === "edit" && !before)
				return Response.json({ message: "Record not found in your company." }, { status: 404 })
			const [saved] = rows<{ id: number }>(
				await db.execute(
					before
						? sql`
				UPDATE pos_terminals
				SET
					branch_id                  = ${branchId},
					terminal_code              = ${draft.terminalCode},
					machine_identification_no  = ${draft.machineIdentificationNo},
					serial_no                  = ${draft.serialNo},
					model                      = ${draft.model},
					permit_to_use_no           = ${draft.permitToUseNo},
					accreditation_no           = ${draft.accreditationNo},
					software_version           = ${softwareVersion},
					sequence_prefix            = ${seriesFieldsProvided ? sql`${seqPrefix}` : sql`sequence_prefix`},
					sequence_start             = ${seriesFieldsProvided ? sql`${seqStart}` : sql`sequence_start`},
					sequence_end               = ${seriesFieldsProvided ? sql`${seqEnd}` : sql`sequence_end`},
					sequence_next              = ${seriesFieldsProvided ? sql`${seqNext}` : sql`sequence_next`},
					is_online                  = ${isOnline},
					is_training_mode_disabled  = ${isTrainingModeDisabled},
					is_active                  = ${status === "active"},
					status                     = ${status}::pos_terminal_status,
					notes                      = ${draft.notes || null},
					updated_at                 = ${now}
				WHERE id = ${before.id}
				  AND branch_id IN (SELECT id FROM branches WHERE company_id = ${companyId})
				RETURNING ${terminalFields}
			`
						: sql`
				INSERT INTO pos_terminals (
					branch_id, terminal_code, machine_identification_no,
					serial_no, model, permit_to_use_no, accreditation_no,
					software_version, sequence_prefix, sequence_start,
					sequence_end, sequence_next, is_online, is_training_mode_disabled,
					is_active, status, notes, created_at, updated_at
				)
				VALUES (
					${branchId},
					${draft.terminalCode},
					${draft.machineIdentificationNo},
					${draft.serialNo},
					${draft.model},
					${draft.permitToUseNo},
					${draft.accreditationNo},
					${softwareVersion},
					${seqPrefix},
					${seqStart},
					${seqEnd},
					${seqNext},
					${isOnline},
					${isTrainingModeDisabled},
					${status === "active"},
					${status}::pos_terminal_status,
					${draft.notes || null},
					${now},
					${now}
				)
				RETURNING ${terminalFields}
			`
				)
			)
			if (!saved) throw new Error("The terminal was not saved.")
			const terminalId = saved.id
			let oldSeries: QueryRow[] | undefined
			let newSeries: QueryRow[] | undefined

			// The canonical series has a company-level primary index, not a
			// (terminal_id, document_type) unique index. Serialize company series
			// changes and upsert this terminal's series without replacing its primary.
			if (seqPrefix && seqStart && seqEnd && seqNext) {
				await db.execute(sql`SELECT id FROM companies WHERE id = ${companyId} FOR UPDATE`)
				const seriesFields = sql`id, prefix, start_no AS "startNo", next_no AS "nextNo", end_no AS "endNo",
					atp_no AS "atpNo", ptu_no AS "ptuNo", is_primary AS "isPrimary"`
				oldSeries = rows<QueryRow>(
					await db.execute(sql`
					SELECT ${seriesFields} FROM document_series WHERE company_id = ${companyId} AND terminal_id = ${terminalId}
					AND document_type = 'sales_invoice' AND is_active = true ORDER BY id FOR UPDATE
				`)
				)
				newSeries = rows<QueryRow>(
					await db.execute(sql`
					WITH updated AS (
						UPDATE document_series SET
							prefix = ${seqPrefix}, start_no = ${seqStart},
							next_no = GREATEST(next_no, ${seqNext}), end_no = ${seqEnd},
							atp_no = COALESCE(${seriesAtpNo}, atp_no),
							ptu_no = COALESCE(${seriesPtuNo}, ptu_no), updated_at = ${now}
						WHERE company_id = ${companyId} AND terminal_id = ${terminalId}
							AND document_type = 'sales_invoice' AND is_active = true
						RETURNING ${seriesFields}
					), inserted AS (
					INSERT INTO document_series (
						company_id, branch_id, terminal_id, document_type, document_title,
						prefix, start_no, next_no, end_no, atp_no, ptu_no,
						is_vat, is_primary, status, is_active, created_at, updated_at
					)
					SELECT ${companyId}, ${branchId}, ${terminalId}, 'sales_invoice', 'Sales Invoice',
						${seqPrefix}, ${seqStart}, ${seqNext}, ${seqEnd}, ${seriesAtpNo}, ${seriesPtuNo},
						true, NOT EXISTS (
							SELECT 1 FROM document_series WHERE company_id = ${companyId}
							AND document_type = 'sales_invoice' AND is_primary = true AND is_active = true
						), 'active', true, ${now}, ${now}
					WHERE NOT EXISTS (SELECT 1 FROM updated)
					RETURNING ${seriesFields}
					)
					SELECT * FROM updated UNION ALL SELECT * FROM inserted ORDER BY id
				`)
				)
			}
			await recordWorkspaceAudit(db, {
				companyId,
				branchId,
				terminalId,
				userId: session.user.id,
				action: before ? "update" : "create",
				module: "invoice-series",
				entityName: "pos_terminals",
				entityId: String(terminalId),
				activity: `${before ? "Updated" : "Created"} invoicing terminal ${terminalId}`,
				oldValues: before ? { ...before, salesInvoiceSeries: oldSeries } : null,
				newValues: { ...saved, salesInvoiceSeries: newSeries },
			})

			return Response.json({ ok: true })
		})
	} catch (error) {
		// Drizzle wraps the driver's error: the constraint is named by the cause.
		const cause = (error as { cause?: unknown }).cause
		const causeMsg = cause instanceof Error ? cause.message : ""
		const msg = causeMsg || (error instanceof Error ? error.message : "")
		if (msg.includes("duplicate key") || msg.includes("unique constraint")) {
			return Response.json(
				{ message: "Terminal code, MIN, and serial number must each be unique." },
				{ status: 409 }
			)
		}
		return Response.json({ message: msg || "Unable to save terminal." }, { status: 500 })
	}
}
