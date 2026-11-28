/** Embedded with the cached shell so help remains available without React chunks or a connection. */
export function installOfflineTour() {
	const trigger = document.getElementById("take-offline-tour") as HTMLButtonElement | null
	if (!trigger) return
	const steps = [
		{
			title: "Work from this device's saved workspace",
			content:
				"This workspace opens when you lose the connection or choose offline mode. It shows copies saved for the signed-in company and user on this browser. The owner and saved time identify which workspace you are viewing; a saved copy can be older than the server records.",
			selector: ".intro",
		},
		{
			title: "Choose and search a saved module",
			content:
				"Select a saved dataset, then use Search records to narrow the displayed rows. Expand a row's details to inspect its saved values. Only modules prepared while online appear here. Download saved copy exports the selected snapshot; it does not refresh or change the accounting records.",
			selector: "#dataset",
		},
		{
			title: "Read snapshot dates before using figures",
			content:
				"The saved time belongs to the selected dataset. Refresh saved copies requires a connection and current access to the company. Reconnect to review current balances, source documents and BIR returns. Offline copies do not become new posted books or filed tax returns.",
			selector: "#snapshot-time",
		},
		{
			title: "Prepare the supported local draft types",
			content:
				"Choose Sales invoice draft, Accounting schedule or Backup plan under Draft type. The choices depend on your access. Sales drafts need saved active customers and catalog items; their prices are VAT-inclusive. Saving a new sales draft creates a provisional OFF- reference from its device capture time and unique identifier. It does not post a transaction or issue an official invoice. A schedule starts as Draft. A backup plan records planned work, not an executed backup.",
			selector: "#draft-kind",
		},
		{
			title: "Understand the draft queue",
			content:
				"Pending drafts are waiting on this device. Each new sales draft keeps its provisional local reference and original device capture time across retries. After acceptance, the queue also shows the separate server invoice number. Device time is not proof of official issuance order. A failed draft keeps its error for review and can be retried after the issue is corrected. Closing the browser does not turn a pending draft into a server record.",
			selector: "#queue-heading",
		},
		{
			title: "Reconnect, sync and check the result",
			content:
				"When connected, Sync now rechecks your login, permissions, customer, catalog and tax setup against the server. The same draft identifier prevents retries from creating duplicates. A server-accepted sales draft still needs the normal online review and posting steps. Payments, official issuance, BIR generation and inventory reconciliation require online modules.",
			selector: "#sync-now",
		},
		{
			title: "Keep a copy of unsynced work",
			content:
				"Download unsynced drafts saves a JSON copy of local pending or failed work for safekeeping; it does not submit that work. Clear this device removes saved snapshots and local drafts after confirmation. Download needed drafts before clearing browser data or signing out. Use Back to live app after reconnecting to continue normal accounting work.",
			selector: "#export-drafts",
		},
	]
	const dialog = document.createElement("dialog")
	dialog.className = "offline-tour"
	dialog.setAttribute("aria-labelledby", "offline-tour-title")
	dialog.setAttribute("aria-describedby", "offline-tour-description")
	dialog.innerHTML =
		'<div class="offline-tour-top"><span>Saved workspace tour</span><button type="button" class="button subtle" aria-label="Close tour">Close</button></div><div class="offline-tour-body"><p id="offline-tour-step" class="caption" aria-live="polite"></p><h2 id="offline-tour-title" tabindex="-1"></h2><p id="offline-tour-description"></p></div><div class="offline-tour-actions"><button type="button" class="button" data-guide-back>Back</button><button type="button" class="button subtle" data-guide-restart>Restart</button><button type="button" class="button primary" data-guide-next>Next</button></div>'
	document.body.appendChild(dialog)
	const heading = dialog.querySelector<HTMLHeadingElement>("h2")!
	const description = dialog.querySelector<HTMLParagraphElement>("#offline-tour-description")!
	const status = dialog.querySelector<HTMLParagraphElement>("#offline-tour-step")!
	const back = dialog.querySelector<HTMLButtonElement>("[data-guide-back]")!
	const restart = dialog.querySelector<HTMLButtonElement>("[data-guide-restart]")!
	const next = dialog.querySelector<HTMLButtonElement>("[data-guide-next]")!
	let index = 0
	let highlighted: Element | null = null
	let originalScroll = 0
	const render = () => {
		const step = steps[index]!
		heading.textContent = step.title
		description.textContent = step.content
		status.textContent = `Step ${index + 1} of ${steps.length}`
		back.disabled = index === 0
		restart.disabled = index === 0
		next.textContent = index === steps.length - 1 ? "Finish tour" : "Next"
		highlighted?.classList.remove("offline-tour-highlight")
		highlighted = document.querySelector(step.selector)
		highlighted?.classList.add("offline-tour-highlight")
		heading.focus({ preventScroll: true })
	}
	trigger.addEventListener("click", () => {
		index = 0
		originalScroll = window.scrollY
		dialog.showModal()
		render()
	})
	dialog.querySelector('[aria-label="Close tour"]')!.addEventListener("click", () => dialog.close())
	back.addEventListener("click", () => {
		index = Math.max(0, index - 1)
		render()
	})
	restart.addEventListener("click", () => {
		index = 0
		render()
	})
	next.addEventListener("click", () => {
		if (index === steps.length - 1) dialog.close()
		else {
			index++
			render()
		}
	})
	dialog.addEventListener("keydown", event => {
		if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
		event.preventDefault()
		index = Math.max(0, Math.min(steps.length - 1, index + (event.key === "ArrowRight" ? 1 : -1)))
		render()
	})
	dialog.addEventListener("close", () => {
		highlighted?.classList.remove("offline-tour-highlight")
		window.scrollTo({ top: originalScroll, behavior: "instant" })
		trigger.focus({ preventScroll: true })
	})
}
