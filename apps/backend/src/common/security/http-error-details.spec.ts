import { BadRequestException, ServiceUnavailableException } from "@nestjs/common"

import { publicHttpErrorDetails } from "./http-error-details"

describe("public HTTP error details", () => {
	it("retains useful validation issues while removing nested diagnostics and credentials", () => {
		const exception = new BadRequestException({
			message: "Correct the listed records.",
			issues: [
				{
					sourceId: 9,
					field: "date",
					message: "Enter the original date.",
					accessToken: "private",
					input: "private input value",
					output: { source: "private output value" },
				},
			],
			missing: ["company-profile"],
			request: { headers: { authorization: "private" } },
			debug: "private SQL",
			query: "select private data",
			extra: { safe: true, connection: { password: "private", databaseUrl: "private" } },
		})
		const details = publicHttpErrorDetails(exception)
		expect(details).toMatchObject({
			issues: [{ sourceId: 9, field: "date", message: "Enter the original date." }],
			missing: ["company-profile"],
			extra: { safe: true },
		})
		expect(JSON.stringify(details)).not.toMatch(
			/private|accessToken|authorization|password|query|input|output|debug/
		)
	})

	it("handles cycles without dropping repeated valid issue objects", () => {
		const issue: Record<string, unknown> = {
			field: "quantity",
			message: "Enter a positive quantity.",
		}
		issue.self = issue
		const details = publicHttpErrorDetails(
			new BadRequestException({ message: "Review lines.", issues: [issue, issue] })
		)
		expect(JSON.parse(JSON.stringify(details))).toEqual({
			issues: [
				{ field: "quantity", message: "Enter a positive quantity." },
				{ field: "quantity", message: "Enter a positive quantity." },
			],
		})
	})

	it("does not expose non-public fields from deliberate server failures", () => {
		const details = publicHttpErrorDetails(
			new ServiceUnavailableException({
				message: "Retry the PDF.",
				code: "DOCUMENT_PDF_PENDING",
				invoiceId: -1,
				privateValue: "secret",
			})
		)
		expect(details).toEqual({ code: "DOCUMENT_PDF_PENDING" })
	})

	it.each([
		new Error("private diagnostic"),
		new BadRequestException("Check the source document."),
		new BadRequestException({
			message: "Check the source document.",
			statusCode: 400,
			error: "Bad Request",
		}),
		new ServiceUnavailableException({
			message: "Try again.",
			code: "unsafe private value",
			query: "private",
		}),
	])("omits empty or untrusted metadata", error => {
		expect(publicHttpErrorDetails(error)).toBeUndefined()
	})
})
