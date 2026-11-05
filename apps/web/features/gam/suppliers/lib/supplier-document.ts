export const MAX_SUPPLIER_DOCUMENT_BYTES = 5 * 1024 * 1024

export function validateSupplierDocument(
	file: Pick<File, "name" | "size" | "type">
): string | null {
	if (
		!/\.(pdf|jpe?g|png)$/i.test(file.name) ||
		!["application/pdf", "image/jpeg", "image/png"].includes(file.type)
	)
		return "Choose a PDF, JPG, or PNG document."
	if (file.size === 0) return "The selected document is empty. Choose another file."
	if (file.size > MAX_SUPPLIER_DOCUMENT_BYTES) return "The document must be 5 MB or smaller."
	return null
}
