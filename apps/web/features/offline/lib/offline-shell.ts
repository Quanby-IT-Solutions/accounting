import { offlineRuntimeSource } from "./offline-runtime"
import { installOfflineTour } from "./offline-tour"
import type { OfflineMutation, OfflineSnapshot, OfflineState } from "./types"

/** Runs without React or Next chunks after a disconnected navigation or reload. */
export async function offlineShellBrowser() {
	type Row = Record<string, unknown>
	const runtime = window.qacctgOffline
	const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
	const currentUrl = new URL(window.location.href)
	const fallbackVisit =
		currentUrl.pathname !== "/offline" || currentUrl.searchParams.get("reason") === "connection"
	let returnPath = "/dashboard"
	try {
		const returnUrl = new URL(
			currentUrl.pathname !== "/offline"
				? `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`
				: (currentUrl.searchParams.get("returnTo") ?? "/dashboard"),
			currentUrl.origin
		)
		if (
			returnUrl.origin === currentUrl.origin &&
			(returnUrl.pathname === "/dashboard" ||
				returnUrl.pathname === "/accounting" ||
				returnUrl.pathname.startsWith("/accounting/"))
		)
			returnPath = `${returnUrl.pathname}${returnUrl.search}${returnUrl.hash}`
	} catch {
		/* An invalid return path falls back to the dashboard. */
	}
	byId<HTMLAnchorElement>("back-to-app").href = returnPath
	if (currentUrl.pathname !== "/offline") {
		// Older workers may serve this shell under a live page's URL.
		const savedUrl = new URL("/offline", currentUrl.origin)
		savedUrl.searchParams.set("returnTo", returnPath)
		savedUrl.searchParams.set("reason", "connection")
		window.history.replaceState(null, "", `${savedUrl.pathname}${savedUrl.search}`)
	}
	if ("serviceWorker" in navigator && navigator.onLine) {
		void navigator.serviceWorker
			.getRegistration()
			.then(registration => {
				const script = registration?.active?.scriptURL
				if (script && new URL(script).pathname === "/offline-worker.js")
					return registration?.update()
			})
			.catch(() => {
				/* Saved records remain usable if the update cannot reach the server. */
			})
	}
	const element = <T extends keyof HTMLElementTagNameMap>(
		tag: T,
		content?: string,
		className?: string
	) => {
		const node = document.createElement(tag)
		if (content !== undefined) node.textContent = content
		if (className) node.className = className
		return node
	}
	try {
		const theme = localStorage.getItem("theme")
		if (theme === "dark" || theme === "light") document.documentElement.dataset.theme = theme
	} catch {
		/* System preference remains available when storage is restricted. */
	}
	if (!runtime) {
		byId("workspace-message").textContent =
			"Offline storage could not start. Reconnect and open the app to try again."
		return
	}
	let state: OfflineState
	let snapshots: OfflineSnapshot[] = []
	let mutations: OfflineMutation[] = []
	let selectedUrl = ""
	let renderRevision = 0
	let saving = false
	const form = byId<HTMLFormElement>("draft-form")
	const kindInput = byId<HTMLSelectElement>("draft-kind")
	const search = byId<HTMLInputElement>("record-search")
	const dataset = byId<HTMLSelectElement>("dataset")
	const dateText = (value: string) => {
		const date = new Date(value)
		return Number.isFinite(date.getTime())
			? new Intl.DateTimeFormat("en-PH", {
					dateStyle: "medium",
					timeStyle: "short",
					timeZone: "Asia/Manila",
				}).format(date)
			: value
	}
	const object = (value: unknown): Row | null =>
		value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Row) : null
	const records = (data: unknown): Row[] => {
		if (Array.isArray(data)) return data.map(object).filter((row): row is Row => row !== null)
		const record = object(data)
		if (!record) return []
		for (const key of ["records", "items", "results", "data", "json"]) {
			const nested = record[key]
			if (Array.isArray(nested)) return records(nested)
			if (nested && typeof nested === "object" && nested !== data) {
				const found = records(nested)
				if (found.length) return found
			}
		}
		return [record]
	}
	const valueText = (value: unknown) =>
		value === null || value === undefined
			? "—"
			: typeof value === "object"
				? JSON.stringify(value)
				: String(value)
	const labelText = (value: string) =>
		value
			.replace(/([a-z])([A-Z])/g, "$1 $2")
			.replace(/[_-]/g, " ")
			.replace(/^./, letter => letter.toUpperCase())
	const notice = (message: string, failure = false) => {
		const node = byId("draft-notice")
		node.textContent = message
		node.className = failure ? "notice error" : "notice success"
		node.hidden = !message
	}
	const download = (filename: string, payload: unknown) => {
		const url = URL.createObjectURL(
			new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" })
		)
		const link = element("a")
		link.href = url
		link.download = filename
		link.click()
		setTimeout(() => URL.revokeObjectURL(url), 1000)
	}
	const hasPermission = (path: string) => Boolean(state.context?.allowedRoutes.includes(path))
	const customers = () =>
		snapshots
			.filter(snapshot => /\/customers(?:\?|$)/.test(snapshot.url))
			.flatMap(snapshot => records(snapshot.data))
			.filter(
				row =>
					String(row.status ?? "Active").toLowerCase() === "active" &&
					String(row.arStatus ?? "").toLowerCase() !== "blocked"
			)
	const catalogSnapshot = () =>
		snapshots.find(snapshot => /\/products-services(?:\?|$)/.test(snapshot.url))
	const products = () =>
		records(catalogSnapshot()?.data).filter(
			row =>
				String(row.status ?? "Active").toLowerCase() === "active" &&
				Number.isSafeInteger(Number(row.id)) &&
				Number(row.id) > 0
		)
	const setOptions = (
		select: HTMLSelectElement,
		choices: Array<{ value: string; label: string }>,
		placeholder: string
	) => {
		const previous = select.value
		select.replaceChildren(
			new Option(placeholder, ""),
			...choices.map(choice => new Option(choice.label, choice.value))
		)
		if (choices.some(choice => choice.value === previous)) select.value = previous
	}
	const updateLineProduct = (row: HTMLElement) => {
		const id = row.querySelector<HTMLSelectElement>("select")!.value
		const product = products().find(item => String(item.id) === id)
		const price = row.querySelector<HTMLInputElement>('[name="line-price"]')!
		price.value = product ? String(product.unitPrice ?? "0") : ""
	}
	const addLine = () => {
		const row = element("div", undefined, "sale-line")
		const productLabel = element("label", "Item")
		const select = element("select")
		select.name = "line-product"
		select.required = true
		setOptions(
			select,
			products().map(product => ({
				value: String(product.id),
				label: `${product.sku ? `${product.sku} · ` : ""}${String(product.name ?? "Item")}`,
			})),
			"Choose an item"
		)
		select.addEventListener("change", () => updateLineProduct(row))
		productLabel.append(select)
		row.append(productLabel)
		for (const field of [
			{ label: "Quantity", name: "line-quantity", min: "0.0001", value: "1" },
			{ label: "Unit price", name: "line-price", min: "0", value: "" },
		]) {
			const label = element("label", field.label)
			const input = element("input")
			input.type = "number"
			input.name = field.name
			input.min = field.min
			input.step = "0.0001"
			input.required = true
			input.value = field.value
			label.append(input)
			row.append(label)
		}
		const remove = element("button", "Remove", "button subtle line-remove")
		remove.type = "button"
		remove.setAttribute("aria-label", "Remove item")
		remove.addEventListener("click", () => {
			if (byId("sale-lines").children.length > 1) row.remove()
			else notice("A sales draft needs at least one item.", true)
		})
		row.append(remove)
		byId("sale-lines").append(row)
	}
	const updateForms = () => {
		const allowed = [
			{
				value: "sales-draft",
				label: "Sales invoice draft",
				allowed:
					hasPermission("/accounting/sales-invoice") ||
					hasPermission("/accounting/sales-invoice-official-receipt"),
			},
			{
				value: "schedule",
				label: "Accounting schedule",
				allowed: hasPermission("/accounting/schedules"),
			},
			{
				value: "backup-plan",
				label: "Backup plan",
				allowed: hasPermission("/accounting/backup-disaster-recovery"),
			},
		].filter(choice => choice.allowed)
		setOptions(kindInput, allowed, "Choose a draft type")
		if (!kindInput.value && allowed[0]) kindInput.value = allowed[0].value
		byId("new-draft-section").hidden = !state.context || !allowed.length
		for (const kind of ["sales-draft", "schedule", "backup-plan"]) {
			const section = byId<HTMLFieldSetElement>(`${kind}-fields`)
			section.hidden = kind !== kindInput.value
			section.disabled = kind !== kindInput.value
		}
		setOptions(
			byId<HTMLSelectElement>("sale-customer"),
			customers()
				.filter(customer => Number.isSafeInteger(Number(customer.id)) && Number(customer.id) > 0)
				.map(customer => ({
					value: String(customer.id),
					label: `${String(customer.name ?? "Customer")}${customer.customerNo ? ` · ${customer.customerNo}` : ""}`,
				})),
			"Choose a customer"
		)
		for (const row of byId("sale-lines").children) {
			setOptions(
				row.querySelector("select")!,
				products().map(product => ({
					value: String(product.id),
					label: `${product.sku ? `${product.sku} · ` : ""}${String(product.name ?? "Item")}`,
				})),
				"Choose an item"
			)
		}
		byId("sales-cache-warning").hidden = Boolean(customers().length && products().length)
		byId<HTMLButtonElement>("save-draft").disabled =
			!state.ready ||
			!state.context ||
			saving ||
			(kindInput.value === "sales-draft" && (!customers().length || !products().length))
	}
	const renderRecords = () => {
		const selected = snapshots.find(snapshot => snapshot.url === selectedUrl)
		const container = byId("record-content")
		container.replaceChildren()
		byId("snapshot-time").textContent = selected
			? `Saved ${dateText(selected.savedAt)} · Read-only copy`
			: "Open pages while online to save a local copy."
		byId<HTMLButtonElement>("download-snapshot").disabled = !selected
		search.disabled = !selected
		if (!selected) {
			container.append(element("p", "No saved records on this device yet.", "empty"))
			return
		}
		const query = search.value.trim().toLowerCase()
		const allRows = records(selected.data)
		const filtered = query
			? allRows.filter(row => JSON.stringify(row).toLowerCase().includes(query))
			: allRows
		const tableRows = filtered.slice(0, 200)
		if (allRows.length) {
			const preferred = [
				"referenceNo",
				"formNumber",
				"name",
				"description",
				"status",
				"transactionDate",
				"period",
				"totalAmountDue",
				"balanceDue",
			]
			const keys = Array.from(new Set(allRows.flatMap(row => Object.keys(row))))
			const scalarKeys = keys.filter(key =>
				allRows.some(row => row[key] !== null && typeof row[key] !== "object")
			)
			const columns = [
				...preferred.filter(key => scalarKeys.includes(key)),
				...scalarKeys.filter(key => !preferred.includes(key)),
			].slice(0, 7)
			if (columns.length) {
				const table = element("table")
				const head = element("thead")
				const header = element("tr")
				for (const column of columns) header.append(element("th", labelText(column)))
				header.append(element("th", "Details"))
				head.append(header)
				table.append(head)
				const body = element("tbody")
				for (const item of tableRows) {
					const row = element("tr")
					for (const column of columns) {
						const value = valueText(item[column])
						const cell = element("td", value.length > 120 ? `${value.slice(0, 117)}…` : value)
						cell.title = value
						if (value.length > 60) cell.style.minWidth = "220px"
						row.append(cell)
					}
					const detailsCell = element("td")
					const details = element("details")
					details.append(element("summary", "View"), element("pre", JSON.stringify(item, null, 2)))
					detailsCell.append(details)
					row.append(detailsCell)
					body.append(row)
				}
				table.append(body)
				const scroll = element("div", undefined, "table-scroll")
				scroll.tabIndex = 0
				scroll.setAttribute("aria-label", "Saved records table")
				scroll.append(table)
				container.append(scroll)
				container.append(
					element(
						"p",
						`${filtered.length} record${filtered.length === 1 ? "" : "s"}${filtered.length > 200 ? " · Showing the first 200; use search or download the full copy." : ""}`,
						"caption"
					)
				)
				return
			}
		}
		container.append(element("pre", JSON.stringify(selected.data, null, 2), "data-preview"))
	}
	const renderQueue = () => {
		const container = byId("queue-content")
		container.replaceChildren()
		byId("queue-summary").textContent =
			`${state.pending} pending${state.failed ? ` · ${state.failed} need attention` : ""}`
		byId<HTMLButtonElement>("export-drafts").disabled = !mutations.some(
			mutation => mutation.status !== "synced"
		)
		if (!mutations.length) {
			container.append(
				element(
					"p",
					"Drafts saved on this device appear here. They sync when the connection returns.",
					"empty"
				)
			)
			return
		}
		for (const mutation of [...mutations].sort(
			(a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)
		)) {
			const item = element("article", undefined, "queue-item")
			const header = element("div", undefined, "queue-heading")
			header.append(element("strong", mutation.title))
			const actions = element("div", undefined, "actions")
			actions.append(
				element(
					"span",
					mutation.status === "synced"
						? "Synced"
						: mutation.status === "failed"
							? "Needs attention"
							: "Saved on this device",
					`status ${mutation.status}`
				)
			)
			if (mutation.status !== "synced") {
				const remove = element("button", "Remove", "button subtle")
				remove.type = "button"
				remove.disabled = state.syncing
				remove.setAttribute("aria-label", `Remove ${mutation.title}`)
				remove.addEventListener("click", () => {
					if (
						window.confirm(
							"Remove this unsynced draft from this device? Download unsynced drafts first if you need to keep a copy."
						)
					)
						void run(() => runtime.discard(mutation.id))
				})
				actions.append(remove)
			}
			header.append(actions)
			item.append(
				header,
				element(
					"p",
					`Captured on this device (PHT): ${dateText(mutation.createdAt)} · UTC: ${mutation.createdAt}`,
					"caption"
				)
			)
			if (mutation.kind === "sales-draft")
				item.append(
					element(
						"p",
						`Local reference (provisional): ${mutation.offlineReference || "Not recorded for this older draft"}`,
						"caption"
					)
				)
			if (mutation.error) item.append(element("p", mutation.error, "error-text"))
			if (mutation.result) {
				const invoiceNo = mutation.result.referenceNo || mutation.result.recordId
				item.append(
					element(
						"p",
						`${mutation.kind === "sales-draft" ? "Server invoice number" : "Server record"}: ${invoiceNo}`,
						"caption"
					)
				)
				if (mutation.kind === "sales-draft") {
					item.append(element("p", "Offline sync adjustment", "caption"))
					item.append(element("p", `Reference Invoice No. ${invoiceNo}`, "notice"))
					item.append(element("p", `Invoice Date ${dateText(mutation.createdAt)}`, "notice"))
				}
			}
			const details = element("details")
			details.append(
				element("summary", "Draft details"),
				element("pre", JSON.stringify(mutation.payload, null, 2))
			)
			item.append(details)
			container.append(item)
		}
	}
	const render = async (nextState?: OfflineState) => {
		const revision = ++renderRevision
		const [next, nextSnapshots, nextMutations] = await Promise.all([
			nextState ? Promise.resolve(nextState) : runtime.getState(),
			runtime.listSnapshots(),
			runtime.listMutations(),
		])
		if (revision !== renderRevision) return
		state = next
		snapshots = nextSnapshots
		mutations = nextMutations
		const status = byId("connection-status")
		status.textContent = state.syncing
			? "Syncing drafts"
			: state.online
				? "Network available"
				: "No network connection"
		status.className = `connection ${state.online ? "online" : "offline"}`
		byId("saved-mode-notice").textContent = state.online
			? fallbackVisit
				? "The live page could not be reached. Your network is available, but this view uses copies saved on this device. Choose Back to live app to try again."
				: "You are viewing copies saved on this device. Choose Back to live app for current records."
			: "Your device has no network connection. You can browse saved copies and prepare local drafts here."
		byId("workspace-owner").textContent = state.context
			? `Saved workspace for ${state.context.name}`
			: "No saved workspace"
		byId("workspace-message").textContent = state.context
			? "Browse saved records and capture new drafts. The server validates drafts again before saving them."
			: "Connect and sign in to prepare this device for offline work."
		const banner = byId("workspace-error")
		banner.textContent = state.error || ""
		banner.hidden = !state.error
		byId<HTMLButtonElement>("sync-now").disabled = !state.context || !state.online || state.syncing
		byId<HTMLButtonElement>("refresh-copies").disabled =
			!state.context || !state.online || state.syncing
		byId<HTMLButtonElement>("clear-device").disabled = !state.context
		const previousUrl = selectedUrl
		setOptions(
			dataset,
			snapshots.map(snapshot => ({ value: snapshot.url, label: snapshot.label })),
			"Choose saved records"
		)
		if (!snapshots.some(snapshot => snapshot.url === selectedUrl))
			selectedUrl = snapshots[0]?.url || ""
		dataset.value = selectedUrl
		if (previousUrl !== selectedUrl) search.value = ""
		byId("snapshot-count").textContent =
			`${snapshots.length} saved ${snapshots.length === 1 ? "view" : "views"}`
		renderRecords()
		renderQueue()
		updateForms()
	}
	const run = async (action: () => Promise<void>) => {
		try {
			await action()
			await render()
		} catch (error) {
			notice(
				error instanceof Error
					? error.message
					: "The action could not complete. Your saved drafts are still on this device.",
				true
			)
		}
	}
	dataset.addEventListener("change", () => {
		selectedUrl = dataset.value
		search.value = ""
		renderRecords()
	})
	search.addEventListener("input", renderRecords)
	kindInput.addEventListener("change", () => {
		updateForms()
		notice("")
	})
	byId("add-line").addEventListener("click", addLine)
	byId("sync-now").addEventListener("click", () => {
		void run(() => runtime.sync(true))
	})
	byId("refresh-copies").addEventListener("click", () => {
		void run(() => runtime.refresh())
	})
	byId("export-drafts").addEventListener("click", () =>
		download("quanby-unsynced-drafts.json", {
			exportedAt: new Date().toISOString(),
			companyId: state.context?.companyId,
			drafts: mutations.filter(mutation => mutation.status !== "synced"),
		})
	)
	byId("download-snapshot").addEventListener("click", () => {
		const snapshot = snapshots.find(item => item.url === selectedUrl)
		if (snapshot)
			download(
				`quanby-${snapshot.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-saved.json`,
				snapshot
			)
	})
	byId("clear-device").addEventListener("click", () => {
		if (
			window.confirm(
				"Remove this device’s saved workspace and all local drafts? Download unsynced drafts first if you need to keep them."
			)
		)
			void run(() => runtime.clear())
	})
	form.addEventListener("submit", event => {
		event.preventDefault()
		if (saving || !state.context || !form.reportValidity()) return
		saving = true
		updateForms()
		void (async () => {
			try {
				const data = new FormData(form)
				const field = (key: string) => String(data.get(key) ?? "").trim()
				const kind = kindInput.value as "sales-draft" | "schedule" | "backup-plan"
				let payload: Row
				let title: string
				if (kind === "sales-draft") {
					const customerId = Number(field("customerId"))
					const customer = customers().find(item => Number(item.id) === customerId)
					if (!customer) throw new Error("Choose a saved active customer.")
					const catalog = object(catalogSnapshot()?.data)
					const taxes = Array.isArray(catalog?.taxOptions)
						? catalog.taxOptions.map(object).filter((item): item is Row => item !== null)
						: []
					const lineItems = Array.from(byId("sale-lines").children).map(row => {
						const product = products().find(
							item => String(item.id) === row.querySelector<HTMLSelectElement>("select")!.value
						)
						if (!product) throw new Error("Choose a saved active item for every line.")
						const quantity = row.querySelector<HTMLInputElement>('[name="line-quantity"]')!.value
						const unitPrice = row.querySelector<HTMLInputElement>('[name="line-price"]')!.value
						if (
							!Number.isFinite(Number(quantity)) ||
							Number(quantity) <= 0 ||
							!Number.isFinite(Number(unitPrice)) ||
							Number(unitPrice) < 0
						)
							throw new Error("Enter a positive quantity and a unit price of zero or more.")
						const taxCode = String(product.taxCode ?? "")
							.split(" - ")[0]
							?.trim()
						const tax = taxes.find(item => String(item.code) === taxCode)
						return {
							productServiceId: Number(product.id),
							description: String(product.name ?? ""),
							unit: String(product.unit ?? ""),
							quantity,
							unitPrice,
							discountAmount: "0",
							vatInclusive: true,
							...(tax && Number(tax.id) > 0 ? { taxConfigId: Number(tax.id) } : {}),
						}
					})
					payload = {
						companyId: state.context!.companyId,
						customerId,
						transactionDate: field("transactionDate"),
						documentType: field("documentType"),
						salesType: field("salesType"),
						notes: field("saleNotes"),
						lineItems,
						...(field("dueDate") ? { dueDate: field("dueDate") } : {}),
					}
					title = `Sales draft · ${String(customer.name)}`
				} else if (kind === "schedule") {
					payload = {
						scheduleType: field("scheduleType"),
						period: field("period"),
						dueDate: field("scheduleDueDate"),
						owner: field("owner"),
						notes: field("scheduleNotes"),
						status: "Draft",
					}
					title = `Schedule · ${String(payload.scheduleType)}`
				} else if (kind === "backup-plan") {
					payload = {
						jobNo: field("jobNo"),
						backupType: field("backupType"),
						storageTarget: field("storageTarget"),
						rpoRto: field("rpoRto"),
						notes: field("backupNotes"),
						status: "Scheduled",
						started: "",
						completed: "",
						restoreResult: "",
					}
					title = `Backup plan · ${String(payload.jobNo)}`
				} else throw new Error("Choose a supported draft type.")
				const saved = await runtime.enqueue({ kind, payload, title })
				notice(
					saved.offlineReference
						? `Saved on this device. Local reference (provisional): ${saved.offlineReference}. Check the draft queue for the server invoice number after synchronization.`
						: "Saved on this device. Check the draft queue for synchronization status."
				)
				form.reset()
				byId("sale-lines").replaceChildren()
				addLine()
				byId<HTMLInputElement>("sale-date").value = new Intl.DateTimeFormat("en-CA", {
					timeZone: "Asia/Manila",
					year: "numeric",
					month: "2-digit",
					day: "2-digit",
				}).format(new Date())
			} catch (error) {
				notice(
					error instanceof Error ? error.message : "The draft could not be saved on this device.",
					true
				)
			} finally {
				saving = false
				await render()
			}
		})()
	})
	// A connected visit must verify the current account before exposing saved copies.
	// A disconnected visit reads only the last verified, scoped local workspace.
	if (navigator.onLine) {
		try {
			await runtime.sync()
		} catch {
			/* Runtime exposes verification errors in its state. */
		}
	}
	runtime.onChange(next => {
		void render(next)
	})
	addLine()
	byId<HTMLInputElement>("sale-date").value = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date())
	await render()
}

export function offlineShellHtml() {
	const script =
		`${offlineRuntimeSource()}\n;(${installOfflineTour.toString()})();\n;(${offlineShellBrowser.toString()})().catch(function(){document.getElementById("workspace-message").textContent="Offline storage is unavailable. Reconnect and open the app to try again.";});`.replace(
			/<\/script/gi,
			"<\\/script"
		)
	return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#214984"><title>Saved workspace · Quanby Computerized Accounting System</title>
<style>
:root{color-scheme:light dark;--bg:#fff;--surface:#f7f8fa;--text:#1d2433;--muted:#687084;--border:#dce0e8;--brand:#214984;--brandtext:#fff;--error:#b42335;--success:#18754a;font:14px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text)}[hidden]{display:none!important}button,input,select,textarea{font:inherit}button,a,input,select,textarea{outline-offset:3px}a{color:inherit}.header{position:sticky;top:0;z-index:2;border-bottom:1px solid var(--border);background:var(--bg);padding:12px 24px;display:flex;align-items:center;justify-content:space-between;gap:16px}.brand{display:inline-flex;min-width:0;align-items:center;gap:10px;text-decoration:none}.brand>span{min-width:0}.brand img{flex-shrink:0;width:40px;height:40px;object-fit:contain;background:#fff;padding:4px;border:1px solid var(--border);border-radius:9px}.brand strong{display:block;font-weight:700;letter-spacing:-.025em;font-size:18px;line-height:1.3}.brand small{display:block;font-size:10px;color:var(--muted);line-height:1.4}.header-actions{flex-shrink:0}.header-actions,.actions,.toolbar,.queue-heading{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.connection{font-size:12px;white-space:nowrap;display:flex;align-items:center;gap:7px}.connection:before{content:"";width:8px;height:8px;border-radius:50%;background:var(--muted)}.connection.online:before{background:var(--success)}.connection.offline:before{background:var(--error)}.button{display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:7px 12px;border:1px solid var(--border);border-radius:6px;background:var(--bg);color:var(--text);text-decoration:none;cursor:pointer;white-space:nowrap;font-size:13px;font-weight:500}.button:hover{background:var(--surface)}.button.primary{background:var(--brand);border-color:var(--brand);color:var(--brandtext)}.button.subtle{border-color:transparent;background:transparent}.button:disabled{cursor:not-allowed;opacity:.45}main{max-width:1200px;margin:auto;padding:32px 24px 48px}.intro{margin-bottom:28px}h1{font-size:26px;line-height:1.25;letter-spacing:-.035em;font-weight:650;margin:0 0 8px}h2{font-size:17px;letter-spacing:-.015em;margin:0;font-weight:650}p{margin:0 0 8px}.muted,.caption{color:var(--muted)}.caption{font-size:12px;margin:7px 0 0;overflow-wrap:anywhere}.intro .caption{margin-top:12px}.section{padding:24px 0;border-top:1px solid var(--border);min-width:0}.section-heading{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;margin-bottom:18px}.toolbar{justify-content:space-between;margin-bottom:14px}.toolbar-left{display:flex;gap:10px;flex-wrap:wrap;flex:1;min-width:0}input,select,textarea{width:100%;min-height:38px;padding:8px 10px;border:1px solid var(--border);border-radius:6px;background:var(--bg);color:var(--text)}input::placeholder,textarea::placeholder{color:var(--muted)}select{max-width:100%}.toolbar select{width:280px}.toolbar input{width:250px}.table-scroll{height:626px;min-height:626px;max-height:626px;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable;width:100%;max-width:100%;border:1px solid var(--border);border-radius:6px}.table-scroll>table>thead{position:sticky;top:0;z-index:1;background:var(--surface);box-shadow:0 1px 0 var(--border)}.table-scroll>table>thead>tr{height:48px}.table-scroll>table>tbody>tr{height:56px}@media print{.table-scroll{height:auto;min-height:0;max-height:none;overflow:visible;scrollbar-gutter:auto}.table-scroll>table>thead{position:static}.table-scroll>table>thead>tr,.table-scroll>table>tbody>tr{height:auto}}table{border-collapse:collapse;width:100%;font-size:13px;text-align:left}th{background:var(--surface);font-weight:550;color:var(--muted);white-space:nowrap}th,td{padding:11px 12px;border-bottom:1px solid var(--border);vertical-align:top}td{min-width:105px;max-width:320px;overflow-wrap:anywhere}tbody tr:last-child td{border-bottom:0}summary{cursor:pointer;color:var(--muted);font-size:12px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.6 ui-monospace,SFMono-Regular,monospace;background:var(--surface);padding:12px;border-radius:5px;max-width:700px;max-height:420px;overflow:auto}.empty{padding:24px 0;color:var(--muted)}.notice{padding:12px 14px;border:1px solid var(--border);border-radius:6px;margin:14px 0}.notice.error,.error-text{color:var(--error)}.notice.success{color:var(--success)}.notice:empty{display:none}.queue-item{padding:14px 0;border-bottom:1px solid var(--border)}.queue-item:last-child{border-bottom:0}.queue-heading{justify-content:space-between}.queue-heading strong{font-size:13px;font-weight:550;overflow-wrap:anywhere}.status{font-size:12px;color:var(--muted)}.status.synced{color:var(--success)}.status.failed{color:var(--error)}.queue-item details{margin-top:7px}.queue-item .error-text{font-size:13px;margin-top:8px}.form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;max-width:800px}label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:500}.wide{grid-column:1/-1}fieldset{padding:0;margin:20px 0 0;border:0;min-width:0}legend{font-size:14px;font-weight:600;margin-bottom:12px}.draft-type{max-width:380px}.sale-lines{display:grid;gap:12px}.sale-line{display:grid;grid-template-columns:minmax(150px,1fr) 105px 130px auto;gap:12px;align-items:end;max-width:900px}.line-remove{margin-bottom:1px}.form-footer{margin-top:20px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}.support-note{max-width:770px;margin-top:18px}.device-actions{padding-top:22px;border-top:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}.device-actions p{font-size:12px;color:var(--muted);margin:0;max-width:720px}
@media(prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#12151d;--surface:#1b202b;--text:#e9edf5;--muted:#a0aabc;--border:#343c4c;--brand:#93b9eb;--brandtext:#102744;--error:#ff9aa8;--success:#6cdda6}}:root[data-theme="dark"]{--bg:#12151d;--surface:#1b202b;--text:#e9edf5;--muted:#a0aabc;--border:#343c4c;--brand:#93b9eb;--brandtext:#102744;--error:#ff9aa8;--success:#6cdda6}
@media(max-width:640px){.header{padding:12px 16px;flex-wrap:wrap}.brand{width:100%}.brand strong{font-size:16px}.brand small{font-size:9px}.brand img{width:34px;height:34px}.header-actions{gap:6px}main{padding:24px 16px 32px}h1{font-size:23px}.section-heading{flex-direction:column;gap:10px}.toolbar-left{flex-direction:column}.toolbar input,.toolbar select{width:100%}.toolbar{align-items:stretch}.form-grid{grid-template-columns:1fr}.sale-line{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.sale-line label:first-child{grid-column:1/-1}.line-remove{justify-self:start;grid-column:1/-1}.form-footer{align-items:flex-start}.header .button{font-size:12px;padding:6px 8px}.queue-heading{align-items:flex-start}.queue-heading strong{max-width:70%}}
.offline-tour{width:min(440px,calc(100vw - 24px));max-height:calc(100dvh - 24px);padding:0;border:1px solid var(--border);border-radius:12px;background:var(--bg);color:var(--text);overflow:auto;box-shadow:0 20px 60px #00102040}.offline-tour::backdrop{background:#07142680}.offline-tour-top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 18px;border-bottom:1px solid var(--border);font-size:12px;color:var(--muted)}.offline-tour-body{padding:18px}.offline-tour-body h2{margin:8px 0 12px;font-size:21px;line-height:1.3}.offline-tour-body p:last-child{color:var(--muted);line-height:1.7}.offline-tour-actions{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-top:1px solid var(--border)}.offline-tour-highlight{outline:2px solid var(--brand);outline-offset:4px}@media print{.offline-tour{display:none}}
</style></head><body>
<header class="header"><a class="brand" href="/dashboard" aria-label="Quanby Computerized Accounting System dashboard"><img src="/QAS.jpeg" alt="" width="40" height="40"><span><strong>Quanby Computerized Accounting System</strong><small>powered by Quanby Solutions Inc</small></span></a><div class="header-actions"><span id="connection-status" class="connection" role="status" aria-live="polite">Checking</span><button id="take-offline-tour" class="button subtle" type="button">Take a tour</button><a id="back-to-app" class="button primary" href="/dashboard">Back to live app</a></div></header>
<main><div class="intro"><h1>Saved workspace</h1><p id="saved-mode-notice" class="notice" role="status">This view uses copies saved on this device. Open the live app for current records.</p><p id="workspace-message" class="muted">Opening your saved workspace…</p><p id="workspace-owner" class="caption"></p><div id="workspace-error" class="notice error" role="alert" hidden></div></div>
<section class="section" aria-labelledby="saved-heading"><div class="section-heading"><div><h2 id="saved-heading">Saved records</h2><p id="snapshot-count" class="caption"></p></div><button id="refresh-copies" class="button" type="button" disabled>Refresh saved copies</button></div><div class="toolbar"><div class="toolbar-left"><select id="dataset" aria-label="Saved records view"><option value="">Choose saved records</option></select><input id="record-search" type="search" placeholder="Search saved records" aria-label="Search saved records" disabled></div><button id="download-snapshot" class="button subtle" type="button" disabled>Download copy</button></div><p id="snapshot-time" class="caption" style="margin-bottom:12px"></p><div id="record-content"></div></section>
<section class="section" aria-labelledby="queue-heading"><div class="section-heading"><div><h2 id="queue-heading">Draft queue</h2><p id="queue-summary" class="caption"></p></div><div class="actions"><button id="export-drafts" class="button subtle" type="button" disabled>Download unsynced drafts</button><button id="sync-now" class="button" type="button" disabled>Sync now</button></div></div><div id="queue-content"></div></section>
<section id="new-draft-section" class="section" aria-labelledby="new-draft-heading" hidden><div class="section-heading"><div><h2 id="new-draft-heading">New draft</h2><p class="caption">Saved on this device first, then validated and saved to your company when online.</p></div></div><form id="draft-form"><label class="draft-type">Draft type<select id="draft-kind" required></select></label>
<fieldset id="sales-draft-fields" disabled hidden><legend>Sales invoice draft</legend><p id="sales-cache-warning" class="notice">Open Customers and Products &amp; Services online first to save the choices needed for a sales draft.</p><div class="form-grid"><label class="wide">Customer<select id="sale-customer" name="customerId" required></select></label><label>Transaction date<input id="sale-date" name="transactionDate" type="date" required></label><label>Due date<input name="dueDate" type="date"></label><label>Document type<select name="documentType"><option value="sales_invoice">Sales invoice</option><option value="service_invoice">Service invoice</option><option value="commercial_invoice">Commercial invoice</option></select></label><label>Sales type<select name="salesType"><option value="credit">Credit</option><option value="cash">Cash</option></select></label></div><div id="sale-lines" class="sale-lines" style="margin-top:18px"></div><button id="add-line" class="button subtle" type="button" style="margin-top:10px">+ Add item</button><label class="wide" style="max-width:800px;margin-top:16px">Notes<textarea name="saleNotes" maxlength="8000" rows="2"></textarea></label><p class="caption support-note">Prices are VAT-inclusive. The server checks the current item, tax setup, and totals during sync. A server invoice number is assigned after synchronization. This draft does not post a sale or record a payment.</p></fieldset>
<fieldset id="schedule-fields" disabled hidden><legend>Accounting schedule</legend><div class="form-grid"><label>Schedule type<input name="scheduleType" maxlength="500" placeholder="e.g. Accounts receivable aging" required></label><label>Period<input name="period" maxlength="500" placeholder="e.g. October 2026" required></label><label>Owner<input name="owner" maxlength="500" required></label><label>Due date<input name="scheduleDueDate" type="date"></label><label class="wide">Notes<textarea name="scheduleNotes" maxlength="8000" rows="3"></textarea></label></div><p class="caption support-note">Creates a Draft schedule for review.</p></fieldset>
<fieldset id="backup-plan-fields" disabled hidden><legend>Backup plan</legend><div class="form-grid"><label>Job number<input name="jobNo" maxlength="500" required></label><label>Backup type<input name="backupType" maxlength="500" placeholder="e.g. Full backup"></label><label>Storage target<input name="storageTarget" maxlength="500"></label><label>Recovery objectives<input name="rpoRto" maxlength="500" placeholder="RPO / RTO"></label><label class="wide">Notes<textarea name="backupNotes" maxlength="8000" rows="3"></textarea></label></div><p class="caption support-note">Creates a Scheduled plan. Execution and restore evidence must be recorded online after the work is performed.</p></fieldset>
<div class="form-footer"><button id="save-draft" class="button primary" type="submit" disabled>Save on this device</button></div><p id="draft-notice" class="notice" role="status" aria-live="polite" hidden></p></form><p class="caption support-note">Payments, posting, BIR generation or filing, official document issuance, and inventory reconciliation require an online connection.</p></section>
<footer class="device-actions"><p>Saved copies may be out of date. Local drafts belong to this browser and device. Download unsynced drafts before clearing browser data or signing out.</p><button id="clear-device" class="button subtle" type="button" disabled>Clear this device</button></footer></main>
<noscript><p style="padding:24px">Enable JavaScript to use saved records and local drafts.</p></noscript><script>${script}</script></body></html>`
}
