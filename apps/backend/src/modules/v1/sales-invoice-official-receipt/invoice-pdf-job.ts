export const INVOICE_PDF_TIMEOUT_MS = 30_000
export const INVOICE_PDF_TIMEOUT_MESSAGE =
	"Invoice PDF generation took too long. Please retry. If this continues, check the company's saved logo and file storage connection."

export class InvoicePdfTimeoutError extends Error {
	constructor() {
		super(INVOICE_PDF_TIMEOUT_MESSAGE)
		this.name = "InvoicePdfTimeoutError"
	}
}

/** What stopped a render, when this code knows it. The error itself is passed on unchanged. */
export type InvoicePdfFailureCode =
	"PDF_BROWSER_UNAVAILABLE" | "PDF_LOGO_UNREADABLE" | "PDF_LOGO_BLOCKED"
const failureCodes = new WeakMap<object, InvoicePdfFailureCode>()

export function markInvoicePdfFailure<T>(error: T, code: InvoicePdfFailureCode): T {
	if (error && typeof error === "object") failureCodes.set(error, code)
	return error
}

export function invoicePdfFailureCode(error: unknown) {
	return error && typeof error === "object" ? failureCodes.get(error) : undefined
}

const boundedSignals = new WeakSet<AbortSignal>()

/** One deadline includes all preparation, storage reads, and browser rendering. */
export async function runInvoicePdfJob<T>(
	operation: (signal: AbortSignal) => Promise<T>,
	parentSignal?: AbortSignal
): Promise<T> {
	// A controller-owned job and its renderer share the original overall deadline.
	if (parentSignal && boundedSignals.has(parentSignal)) {
		parentSignal.throwIfAborted()
		return operation(parentSignal)
	}
	const controller = new AbortController()
	boundedSignals.add(controller.signal)
	const forwardAbort = () => controller.abort(parentSignal?.reason)
	const cancelled = new Promise<never>((_resolve, reject) => {
		controller.signal.addEventListener("abort", () => reject(controller.signal.reason), {
			once: true,
		})
	})
	parentSignal?.addEventListener("abort", forwardAbort, { once: true })
	if (parentSignal?.aborted) forwardAbort()
	const timeout = setTimeout(
		() => controller.abort(new InvoicePdfTimeoutError()),
		INVOICE_PDF_TIMEOUT_MS
	)
	try {
		return await Promise.race([
			Promise.resolve().then(() => {
				controller.signal.throwIfAborted()
				return operation(controller.signal)
			}),
			cancelled,
		])
	} finally {
		clearTimeout(timeout)
		boundedSignals.delete(controller.signal)
		parentSignal?.removeEventListener("abort", forwardAbort)
	}
}
