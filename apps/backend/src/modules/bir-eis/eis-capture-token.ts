/** Keep financial posting independent of the HTTP client and reporting controller. */
export const BIR_EIS_CAPTURE = Symbol("BIR_EIS_CAPTURE")
export interface EisInvoiceCapture {
	capture(
		tx: { execute(query: any): Promise<any> },
		invoiceId: number,
		archiveDocumentId: string | null
	): Promise<string | null>
}
