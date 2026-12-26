import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { BranchWorkspacesProvider, BranchWorkspaceSwitcher } from "./branch-workspaces-provider"

const identity = { userId: "store-staff", sessionId: "store-session", companyId: "store-company" }
let container: HTMLDivElement
let root: ReturnType<typeof createRoot>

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

it.each([
	["sidebar", { physicalStore: true, onlineStore: true }, ["Physical Store", "Online Store"]],
	["sidebar", { physicalStore: true, onlineStore: false }, ["Physical Store"]],
	["sidebar", { physicalStore: false, onlineStore: true }, ["Online Store"]],
	["sidebar", { physicalStore: false, onlineStore: false }, []],
	["sidebar", undefined, ["Physical Store"]],
	["onboarding", { physicalStore: true, onlineStore: true }, ["Physical Store", "Online Store"]],
] as const)(
	"shows the configured store channels in the signed-in %s (%j)",
	async (placement, storeChannels, labels) => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () =>
				Response.json({
					companyId: identity.companyId,
					isAdmin: false,
					assignedBranchId: 7,
					branches: [{ id: 7, name: "Head Office", code: "00000", isHeadOffice: true }],
					storeChannels,
				})
			)
		)
		await act(async () => {
			root.render(
				<BranchWorkspacesProvider identity={identity}>
					<BranchWorkspaceSwitcher placement={placement} />
				</BranchWorkspacesProvider>
			)
		})
		expect(container.textContent).toContain("Head Office")
		expect(
			Array.from(container.querySelectorAll('[aria-label="Store channels"] li'), item =>
				item.textContent?.trim()
			)
		).toEqual(labels)
	}
)
