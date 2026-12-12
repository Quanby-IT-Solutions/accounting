import PDFDocument from "pdfkit"

export type AccountingForm = {
	title: string
	organization: string
	address?: string
	status?: string
	fields: Array<[label: string, value: string | null | undefined]>
	columns: Array<{ label: string; width: number; right?: boolean }>
	rows: string[][]
	closingFields?: AccountingForm["fields"]
}

export function buildAccountingForm(form: AccountingForm) {
	return new Promise<Buffer>((resolve, reject) => {
		const doc = new PDFDocument({ size: "A4", margin: 40, info: { Title: form.title } })
		const chunks: Buffer[] = []
		doc.on("data", chunk => chunks.push(Buffer.from(chunk)))
		doc.on("end", () => resolve(Buffer.concat(chunks)))
		doc.on("error", reject)
		const margin = 40
		const width = doc.page.width - margin * 2
		const pageBottom = doc.page.height - margin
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
				if (!heading)
					drawRow(
						form.columns.map(column => column.label),
						true
					)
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
		doc.moveDown(0.9).font("Helvetica-Bold").fontSize(18).text(form.title, { align: "center" })
		if (form.status) doc.font("Helvetica-Bold").fontSize(11).text(form.status, { align: "center" })
		doc.moveDown()
		form.fields.forEach(field)
		doc.moveDown()
		drawRow(
			form.columns.map(column => column.label),
			true
		)
		for (const row of form.rows) drawRow(row)
		doc.moveDown()
		form.closingFields?.forEach(field)
		doc.end()
	})
}
