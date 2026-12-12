import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { findActiveBuyerShare } from "../lib/invoice-qr-link"
import { InvoiceBuyerShareHistory } from "./invoice-qr"

describe("invoice share history", () => {
	let container: HTMLDivElement
	let root: Root

	beforeEach(() => {
		vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
		container = document.createElement("div")
		document.body.append(container)
		root = createRoot(container)
	})

	afterEach(() => {
		act(() => root.unmount())
		container.remove()
		vi.unstubAllGlobals()
	})

	it.each(["link", "qr"] as const)("shows the existing %s without creating a share", async mode => {
		const share = {
			buyerUrl: "https://billing.example.test/buyer-invoice/syntheticLinkForExampleInvoice42",
			buyerQrUrl: "https://billing.example.test/buyer-invoice/syntheticQrForExampleInvoice42",
			expiresAt: new Date(Date.now() + 60_000).toISOString(),
			invoiceNo: "EXAMPLE-42",
		}
		const route = {
			status: "created",
			canReveal: true,
			expiresAt: share.expiresAt,
			occurredAt: new Date().toISOString(),
			recipient: null,
			messageId: null,
			attemptId: null,
			errorCategory: null,
		} as const
		const read = vi.fn(async (id: number) => (id === 1 ? share : null))
		const create = vi.fn(async () => share)

		await act(async () => {
			root.render(
				<InvoiceBuyerShareHistory
					mode={mode}
					onReveal={() =>
						findActiveBuyerShare(
							[
								{ ...route, channel: mode === "qr" ? "link" : "qr", id: 3 },
								{ ...route, channel: mode, id: 2 },
								{ ...route, channel: mode, id: 1 },
							],
							mode,
							read
						)
					}
					onCreate={create}
				/>
			)
		})

		expect(read.mock.calls).toEqual([[2], [1]])
		expect(create).not.toHaveBeenCalled()
		if (mode === "link") {
			expect(container.querySelector('[aria-label="Buyer link URL"]')).toHaveValue(share.buyerUrl)
		} else {
			expect(
				container.querySelector('[aria-label="Buyer QR code for invoice EXAMPLE-42"]')
			).toBeInTheDocument()
		}
	})

	it("offers explicit creation when no active link exists", async () => {
		const read = vi.fn(async () => null)
		const create = vi.fn(async () => {
			throw new Error("Opening history must not create a share")
		})

		await act(async () => {
			root.render(<InvoiceBuyerShareHistory mode="link" onReveal={read} onCreate={create} />)
		})

		expect(read).toHaveBeenCalledOnce()
		expect(create).not.toHaveBeenCalled()
		expect(container.querySelector("button")).toHaveTextContent("Create new buyer link")
	})
})
