import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { expect, test } from "@playwright/test"
import { PDFDocument } from "pdf-lib"

import { createBlankBir1701Form } from "../app/(site)/(workspace)/accounting/bir-forms/1701-model"
import {
	BIR_1701_TEMPLATE_URL,
	buildFilledBir1701,
} from "../app/(site)/(workspace)/accounting/bir-forms/1701-pdf"
import { createBlankBir1701AForm } from "../app/(site)/(workspace)/accounting/bir-forms/1701a-model"
import {
	BIR_1701A_TEMPLATE_URL,
	buildFilledBir1701A,
} from "../app/(site)/(workspace)/accounting/bir-forms/1701a-pdf"

for (const variant of ["1701", "1701A"] as const) {
	test(`${variant} PDF accepts an unused blank spouse ATC without inventing a selection`, async () => {
		const data = variant === "1701" ? createBlankBir1701Form() : createBlankBir1701AForm()
		data.taxpayerAtc = "II012"
		data.taxpayerTin = "00000000000000"
		data.taxpayerName = "DEMO INDIVIDUAL"
		expect(data.spouseAtc).toBe("")
		const template = await readFile(
			resolve(
				"public",
				(variant === "1701" ? BIR_1701_TEMPLATE_URL : BIR_1701A_TEMPLATE_URL).slice(1)
			)
		)
		const bytes =
			variant === "1701"
				? await buildFilledBir1701(
						data as ReturnType<typeof createBlankBir1701Form>,
						template.buffer.slice(
							template.byteOffset,
							template.byteOffset + template.byteLength
						) as ArrayBuffer
					)
				: await buildFilledBir1701A(
						data as ReturnType<typeof createBlankBir1701AForm>,
						template.buffer.slice(
							template.byteOffset,
							template.byteOffset + template.byteLength
						) as ArrayBuffer
					)
		const pdf = await PDFDocument.load(bytes)
		expect(pdf.getPageCount()).toBe(variant === "1701" ? 4 : 2)
	})

	test(`${variant} PDF rejects an unsupported populated ATC with a clear error`, async () => {
		const data = variant === "1701" ? createBlankBir1701Form() : createBlankBir1701AForm()
		data.taxpayerAtc = "II012"
		data.spouseAtc = "INVALID"
		const template = await readFile(
			resolve(
				"public",
				(variant === "1701" ? BIR_1701_TEMPLATE_URL : BIR_1701A_TEMPLATE_URL).slice(1)
			)
		)
		const templateBytes = template.buffer.slice(
			template.byteOffset,
			template.byteOffset + template.byteLength
		) as ArrayBuffer
		await expect(
			variant === "1701"
				? buildFilledBir1701(data as ReturnType<typeof createBlankBir1701Form>, templateBytes)
				: buildFilledBir1701A(data as ReturnType<typeof createBlankBir1701AForm>, templateBytes)
		).rejects.toThrow("Select a supported spouse ATC")
	})
}
