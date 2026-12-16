/** The invoice template's A4 printable area (190 x 277 mm) at 96 dpi, and its paper margin. */
export const INVOICE_PAGE = { width: 718, height: 1047, margin: 24 } as const

/** Scale one whole invoice page into the space available, without enlarging it. */
export function fitInvoicePage(space: { width: number; height: number }, contentHeight: number) {
	// A longer invoice keeps a readable page and scrolls inside its own frame.
	const singlePage = contentHeight <= INVOICE_PAGE.height * 1.1
	const pageHeight = singlePage ? Math.max(contentHeight, INVOICE_PAGE.height) : INVOICE_PAGE.height
	const width = INVOICE_PAGE.width + INVOICE_PAGE.margin * 2
	const height = pageHeight + INVOICE_PAGE.margin * 2
	const scale = Math.min(space.width / width, space.height / height, 1)
	return { scale: scale > 0 ? scale : 0, singlePage }
}
