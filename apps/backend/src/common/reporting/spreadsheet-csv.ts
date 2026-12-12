export function spreadsheetCsv(
	rows: readonly (readonly (string | number | null)[])[],
	lineEnding = "\r\n"
) {
	return rows
		.map(row =>
			row
				.map(value => {
					let cell = value === null ? "" : String(value)
					if (/^[\t\r\n]|^\s*[=+\-@]/u.test(cell) && !/^-?\d+(?:\.\d+)?$/.test(cell)) {
						cell = `'${cell}`
					}
					return /[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell
				})
				.join(",")
		)
		.join(lineEnding)
}

export function reportCsv<Column extends string>(
	labels: Record<Column, string>,
	rows: readonly Record<Column, string | number | null>[],
	layout?: { title?: string; columns: readonly Column[] },
	lineEnding?: string
) {
	const columns = layout?.columns ?? (Object.keys(labels) as Column[])
	return spreadsheetCsv(
		[
			...(layout?.title ? [columns.map((_, index) => (index === 0 ? layout.title! : ""))] : []),
			columns.map(column => labels[column]),
			...rows.map(row => columns.map(column => row[column])),
		],
		lineEnding
	)
}
