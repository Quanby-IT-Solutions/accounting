import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { OfflineNumberReservationPanel } from "./offline-number-reservation-panel"

const fixture = vi.hoisted(() => ({
	allowed: true,
	branchId: 7 as number | null,
	online: true,
	rows: [
		{
			id: 11,
			branchId: 7,
			branchCode: "00007",
			documentType: "sales_invoice",
			startNo: 121,
			endNo: 140,
			size: 20,
			unused: 16,
			numbers: [{ invoiceNo: "BR07-00121" }, { invoiceNo: "BR07-00140" }],
		},
	],
}))

vi.mock("@tanstack/react-query", () => ({
	onlineManager: { subscribe: () => () => undefined, isOnline: () => fixture.online },
	useQuery: ({ deviceId }: { deviceId: string }) => ({
		isSuccess: fixture.allowed,
		isError: !fixture.allowed,
		isFetching: false,
		data: deviceId === "reservation-availability" ? [] : fixture.rows,
	}),
	useMutation: () => ({ isPending: false }),
	useQueryClient: () => ({}),
}))

vi.mock("@/services/orpc/client", () => ({
	orpc: {
		einvoiceFunctional: {
			offlineNumberReservations: {
				queryOptions: ({ input }: { input: { deviceId: string } }) => input,
			},
		},
	},
}))

vi.mock("@/services/better-auth/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "manager" } } }) },
}))

vi.mock("@/features/branch-workspaces/components/branch-workspaces-provider", () => ({
	useOptionalBranchWorkspaces: () => ({
		branchId: fixture.branchId,
		branches: [{ id: 7, name: "Cebu branch" }],
		isAdmin: true,
		identity: { userId: "manager" },
	}),
}))

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
	fixture.allowed = true
	fixture.online = true
	fixture.branchId = 7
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

it("keeps the reservation form hidden until the server permits reservations", () => {
	fixture.allowed = false
	act(() => root.render(<OfflineNumberReservationPanel />))
	expect(container.querySelector("form")).toBeNull()
})

it("shows the branch, official printed range and remaining count for a loaded device", () => {
	act(() => root.render(<OfflineNumberReservationPanel />))
	expect(container.textContent).toContain("Cebu branch")

	const form = container.querySelector("form")!
	const deviceField = form.querySelector("input")!
	const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
	act(() => {
		setValue.call(deviceField, "desk-07")
		deviceField.dispatchEvent(new Event("input", { bubbles: true }))
	})
	act(() => form.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true })))

	expect(container.textContent).toContain("BR07-00121")
	expect(container.textContent).toContain("BR07-00140")
	expect(container.textContent).toContain("16 of 20 unused")
	const reserve = [...container.querySelectorAll("button")].find(button =>
		button.textContent?.includes("Reserve 20 numbers")
	)
	expect(reserve?.disabled).toBe(true)
})

it("explains that all branches may review pools and requires a single branch to reserve", () => {
	fixture.branchId = null
	act(() => root.render(<OfflineNumberReservationPanel />))
	expect(container.textContent).toContain("All branches")
	expect(container.textContent).toContain("Select a branch workspace to reserve numbers.")
	expect(container.textContent).not.toContain("Reserve 20 numbers")
})

it("shows a reconnect state with disabled controls when the connection drops", () => {
	act(() => root.render(<OfflineNumberReservationPanel />))
	fixture.online = false
	act(() => root.render(<OfflineNumberReservationPanel />))

	expect(container.textContent).toContain("Connect to the internet to review or reserve numbers.")
	expect(container.querySelector("input")?.disabled).toBe(true)
	expect(container.querySelector<HTMLButtonElement>("button[type=submit]")?.disabled).toBe(true)
})
