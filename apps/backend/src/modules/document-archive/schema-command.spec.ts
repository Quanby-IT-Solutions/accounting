import { readFileSync } from "node:fs"
import path from "node:path"

import {
	DOCUMENT_SCHEMA_COLUMNS,
	inspectDocumentArchiveSchema,
	parseDocumentSchemaArguments,
} from "./schema-command"

jest.mock("@repo/db/client", () => ({ databaseConnectionOptions: jest.fn() }))

describe("document archive schema inspection", () => {
	it("permits configured database inference only for read-only inspection", () => {
		expect(
			parseDocumentSchemaArguments(
				["--inspect-configured"],
				"postgres://app:private@db.test/accounting_pos"
			)
		).toEqual({ apply: false, expected: "accounting_pos" })
		for (const args of [
			["--inspect-configured", "--apply"],
			["--inspect-configured", "--expected-database", "other"],
			["--apply"],
		])
			expect(() =>
				parseDocumentSchemaArguments(args, "postgres://db.test/accounting_pos")
			).toThrow()
		expect(
			parseDocumentSchemaArguments(
				["--expected-database", "accounting_pos", "--apply"],
				"postgres://db.test/accounting_pos"
			).apply
		).toBe(true)
	})
	it("detects a same-column-count incompatible type before accessing function data", async () => {
		const query = jest.fn(async () => ({
			rows: Object.entries(DOCUMENT_SCHEMA_COLUMNS).map(([column_name, [udt_name, nullable]]) => ({
				column_name,
				udt_name: column_name === "snapshot" ? "text" : udt_name,
				is_nullable: nullable ? "YES" : "NO",
			})),
		}))
		await expect(inspectDocumentArchiveSchema({ query } as any)).resolves.toMatchObject({
			status: "incompatible",
			validColumns: false,
		})
		expect(query).toHaveBeenCalledTimes(1)
	})
	it.each(["LF", "CRLF", "changed body"])(
		"checks the exact guard body with %s, valid indexes and required constraints",
		async variant => {
			const source = readFileSync(
				path.resolve(
					__dirname,
					"../../../../../packages/db/src/migrations/20261103130000_transaction_document_archive.sql"
				),
				"utf8"
			)
			const body = source.match(
				/CREATE OR REPLACE FUNCTION public\.protect_transaction_document_snapshot\(\)[\s\S]*?AS \$guard\$([\s\S]*?)\$guard\$/
			)![1]!
			const responses = [
				{
					rows: Object.entries(DOCUMENT_SCHEMA_COLUMNS).map(
						([column_name, [udt_name, nullable]]) => ({
							column_name,
							udt_name,
							is_nullable: nullable ? "YES" : "NO",
						})
					),
				},
				{
					rows: [
						"pkey",
						"storage_key_key",
						"kind_check",
						"status_check",
						"identity_check",
						"attempts_check",
						"pdf_check",
						"ready_check",
					].map(suffix => ({ conname: `transaction_documents_${suffix}` })),
				},
				{
					rows: ["invoice_idx", "payment_kind_idx", "pending_idx"].map(suffix => ({
						relname: `transaction_documents_${suffix}`,
						indisvalid: true,
						indisunique: suffix === "payment_kind_idx",
					})),
				},
				{
					rows: [
						{
							prosrc:
								variant === "CRLF"
									? body.replace(/\r?\n/g, "\r\n")
									: variant === "changed body"
										? body.replace("NEW.snapshot", "NEW.document_number")
										: body,
						},
					],
				},
			]
			const query = jest.fn(async () => responses.shift()!)
			await expect(inspectDocumentArchiveSchema({ query } as any)).resolves.toMatchObject({
				status: variant === "changed body" ? "incompatible" : "compatible",
				validColumns: true,
			})
		}
	)
})
