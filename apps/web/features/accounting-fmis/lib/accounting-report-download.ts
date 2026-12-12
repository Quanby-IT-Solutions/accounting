import { downloadCsv } from "@/core/lib/download-csv"

type ReportCell = string | number | null | undefined
type ReportRows = Array<Array<ReportCell>>

export function downloadAccountingCsv(fileName: string, columns: string[], rows: ReportRows) {
	const escape = (value: ReportCell) => {
		const text = String(value ?? "")
		const safe = typeof value === "string" && /^[\s\uFEFF]*[=+@-]/.test(text) ? `'${text}` : text
		return `"${safe.replaceAll('"', '""')}"`
	}
	const content = [columns, ...rows].map(row => row.map(escape).join(",")).join("\r\n")
	downloadCsv(`${fileName}.csv`, content)
}

export async function downloadAccountingPdf(input: {
	fileName: string
	title: string
	subtitle?: string
	columns: string[]
	rows: ReportRows
}) {
	const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")])
	const pdf = new jsPDF({
		orientation: input.columns.length > 5 ? "landscape" : "portrait",
		format: "a4",
	})
	pdf.setFontSize(16)
	pdf.text(input.title, 14, 16)
	let startY = 23
	if (input.subtitle) {
		pdf.setFontSize(9)
		const lines = pdf.splitTextToSize(
			input.subtitle,
			pdf.internal.pageSize.getWidth() - 28
		) as string[]
		pdf.text(lines, 14, startY)
		startY += lines.length * 4 + 3
	}
	autoTable(pdf, {
		startY,
		head: [input.columns],
		body: input.rows.map(row => row.map(value => String(value ?? ""))),
		styles: { fontSize: input.columns.length > 5 ? 8 : 10 },
		headStyles: { fillColor: [32, 52, 76] },
		rowPageBreak: "avoid",
		didDrawPage: data => {
			pdf.setFontSize(8)
			pdf.text(`Page ${data.pageNumber}`, 14, pdf.internal.pageSize.getHeight() - 7)
		},
	})
	pdf.save(`${input.fileName}.pdf`)
}
