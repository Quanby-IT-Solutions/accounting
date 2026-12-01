import { create } from "qrcode"

/** Static SVG for the invoice document. Scripts are not allowed in the PDF renderer. */
export function invoiceQrSvg(value: string): string {
	if (!value) return ""
	const code = create(value, { errorCorrectionLevel: "M" })
	const count = code.modules.size
	const margin = 2
	const size = count + margin * 2
	let path = ""
	for (let row = 0; row < count; row++) {
		for (let column = 0; column < count; column++) {
			if (code.modules.get(row, column)) path += `M${column + margin},${row + margin}h1v1h-1z`
		}
	}
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="QR code that opens this invoice"><path fill="currentColor" d="${path}" shape-rendering="crispEdges"/></svg>`
}
