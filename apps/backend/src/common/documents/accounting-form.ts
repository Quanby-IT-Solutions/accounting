import PDFDocument from "pdfkit"

export type AccountingForm = {
	title: string
	organization: string
	address?: string
	registration?: string
	layout?: "portrait" | "landscape"
	status?: string
	fields: Array<[label: string, value: string | null | undefined]>
	columns: Array<{ label: string; width: number; right?: boolean }>
	rows: Array<string[] | { heading: string }>
	closingFields?: AccountingForm["fields"]
	signatures?: Array<{ label: string; name?: string }>
}

export function buildAccountingForm(form: AccountingForm) {
	return new Promise<Buffer>((resolve, reject) => {
		const doc = new PDFDocument({
			size: "A4",
			layout: form.layout ?? "portrait",
			margin: 40,
			info: { Title: form.title },
		})
		const chunks: Buffer[] = []
		doc.on("data", chunk => chunks.push(Buffer.from(chunk)))
		doc.on("end", () => resolve(Buffer.concat(chunks)))
		doc.on("error", reject)
		const margin = 40
		const width = doc.page.width - margin * 2
		const pageBottom = doc.page.height - margin
		const columnLabels = form.columns.map(column => column.label)
		const field = ([label, value]: AccountingForm["fields"][number]) =>
			value && doc.font("Helvetica").fontSize(10).text(`${label}: ${value}`, margin, doc.y)
		const drawRow = (values: string[], heading = false) => {
			doc.font(heading ? "Helvetica-Bold" : "Helvetica").fontSize(9)
			const lineHeight = Math.max(
				...form.columns.map((column, index) =>
					doc.heightOfString(values[index] ?? "", { width: column.width - 10 })
				),
				11
			)
			const rowHeight = Math.min(lineHeight + 12, pageBottom - margin - 26)
			if (doc.y + rowHeight > pageBottom) {
				doc.addPage()
				if (!heading) drawRow(columnLabels, true)
				doc.font(heading ? "Helvetica-Bold" : "Helvetica").fontSize(9)
			}
			const y = doc.y
			if (heading) doc.rect(margin, y, width, rowHeight).fill("#edf1f6")
			doc.fillColor("#172230")
			let x = margin
			for (const [index, column] of form.columns.entries()) {
				doc.text(values[index] ?? "", x + 5, y + 6, {
					width: column.width - 10,
					height: rowHeight - 10,
					ellipsis: true,
					align: column.right ? "right" : "left",
				})
				x += column.width
			}
			doc
				.strokeColor("#d3dbe5")
				.moveTo(margin, y + rowHeight)
				.lineTo(margin + width, y + rowHeight)
				.stroke()
			doc.x = margin
			doc.y = y + rowHeight
		}

		doc
			.fillColor("#172230")
			.font("Helvetica-Bold")
			.fontSize(12)
			.text(form.organization, { align: "center" })
		if (form.address) doc.font("Helvetica").fontSize(9).text(form.address, { align: "center" })
		if (form.registration)
			doc.font("Helvetica").fontSize(9).text(form.registration, { align: "center" })
		doc.moveDown(0.9).font("Helvetica-Bold").fontSize(18).text(form.title, { align: "center" })
		if (form.status) doc.font("Helvetica-Bold").fontSize(11).text(form.status, { align: "center" })
		doc.moveDown()
		form.fields.forEach(field)
		doc.moveDown()
		drawRow(columnLabels, true)
		for (const row of form.rows) {
			if (Array.isArray(row)) {
				drawRow(row)
				continue
			}
			doc.font("Helvetica-Bold").fontSize(10)
			const height = doc.heightOfString(row.heading, { width: width - 10 }) + 12
			if (doc.y + height + 24 > pageBottom) {
				doc.addPage()
				drawRow(columnLabels, true)
			}
			const y = doc.y
			doc.rect(margin, y, width, height).fill("#f5f7fa")
			doc
				.fillColor("#172230")
				.font("Helvetica-Bold")
				.fontSize(10)
				.text(row.heading, margin + 5, y + 6, { width: width - 10 })
			doc.x = margin
			doc.y = y + height
		}
		doc.moveDown()
		form.closingFields?.forEach(field)
		if (form.signatures?.length) {
			const gap = 24
			const slotWidth = (width - gap * (form.signatures.length - 1)) / form.signatures.length
			doc.font("Helvetica").fontSize(10)
			const maxNameHeight = Math.max(
				doc.currentLineHeight(true),
				...form.signatures.map(({ name }) => doc.heightOfString(name ?? "", { width: slotWidth }))
			)
			const top = doc.y
			if (top + maxNameHeight + 52 > pageBottom) doc.addPage()
			const y = doc.y
			for (const [index, { label, name }] of form.signatures.entries()) {
				const x = margin + index * (slotWidth + gap)
				const centered = { width: slotWidth, align: "center" as const }
				doc.font("Helvetica-Bold").text(label, x, y + 4, centered)
				doc
					.strokeColor("#172230")
					.moveTo(x, y + 38)
					.lineTo(x + slotWidth, y + 38)
					.stroke()
				if (name) doc.font("Helvetica").text(name, x, y + 43, centered)
			}
		}
		doc.end()
	})
}
