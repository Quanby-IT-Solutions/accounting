import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { readWelcomeProgress, shouldStartTour, welcomeProgressKey } from "../lib/welcome-progress"
import { PageTourLauncher, tourSteps } from "./page-tour-launcher"

const { push, signOut } = vi.hoisted(() => ({ push: vi.fn(), signOut: vi.fn() }))
vi.mock("next/navigation", () => ({
	usePathname: () => "/accounting/sales-invoice",
	useRouter: () => ({ push }),
}))
vi.mock("@/features/auth/api/session.hooks", () => ({
	useSignOutMutation: () => ({ mutate: signOut, isPending: false }),
}))

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>
let reachEnd: () => void

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
		}
	)
	vi.stubGlobal(
		"IntersectionObserver",
		class {
			constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
				reachEnd = () => callback([{ isIntersecting: true }])
			}
			observe() {}
			disconnect() {}
		}
	)
	localStorage.clear()
	push.mockClear()
	container = document.createElement("div")
	document.body.append(container)
	root = createRoot(container)
})
afterEach(async () => {
	await act(async () => root.unmount())
	container.remove()
	vi.unstubAllGlobals()
})

const render = (accountCreatedAt: string | null, companyId = "company-a") =>
	act(async () =>
		root.render(
			<PageTourLauncher
				userId="user-a"
				companyId={companyId}
				accountCreatedAt={accountCreatedAt}
				allowedRoutes={["/dashboard", "/accounting/sales-invoice"]}
			/>
		)
	)
const button = (label: string) =>
	[...document.querySelectorAll("button")].find(item => item.textContent?.trim() === label)
const click = (label: string) => act(async () => button(label)!.click())
const queue = (companyId: string) =>
	localStorage.setItem(
		welcomeProgressKey("user-a"),
		JSON.stringify({ stage: "congratulations", companyId })
	)

it("congratulates, requires the terms, then opens the dashboard and the tour", async () => {
	queue("company-a")
	await render(null)
	expect(document.body.textContent).toContain("Congratulations, you’re all set!")
	await click("Continue")
	expect(button("I’ve read and agree")!.disabled).toBe(true)
	await act(async () => reachEnd())
	await click("I’ve read and agree")
	expect(push).toHaveBeenCalledWith("/dashboard")
	expect(readWelcomeProgress("user-a").terms).toMatchObject({
		version: "sample-1",
		companyId: "company-a",
	})
	expect(document.body.textContent).toContain("Your dashboard")
	await click("Skip tour")
	expect(readWelcomeProgress("user-a")).toMatchObject({ tourSeen: true })
	expect(readWelcomeProgress("user-a").stage).toBeUndefined()
})

it("returns to the terms after a refresh until they are agreed to", async () => {
	queue("company-a")
	await render(null)
	await click("Continue")
	await act(async () => root.unmount())
	root = createRoot(container)
	await render(null)
	expect(button("I’ve read and agree")).toBeDefined()
	await act(async () =>
		document.activeElement!.dispatchEvent(
			new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
		)
	)
	expect(button("I’ve read and agree")).toBeDefined()
})

it("leaves existing accounts and other companies alone, and opens the tour on request", async () => {
	queue("company-b")
	await render("2020-01-01T00:00:00.000Z")
	expect(document.querySelector('[role="dialog"]')).toBeNull()
	await act(async () => document.querySelector<HTMLButtonElement>("[data-tour-launcher]")!.click())
	expect(document.body.textContent).toContain("1 of 4")
	await click("Next")
	await click("Next")
	await click("Next")
	await click("Finish")
	expect(document.querySelector('[role="dialog"]')).toBeNull()
})

it("starts by itself only once, for a new account on a first page", () => {
	const now = Date.parse("2026-12-16T00:00:00Z")
	const base = { progress: {}, pathname: "/dashboard", accountCreatedAt: "2026-12-10", now }
	expect(shouldStartTour(base)).toBe(true)
	expect(shouldStartTour({ ...base, progress: { tourSeen: true } })).toBe(false)
	expect(shouldStartTour({ ...base, pathname: "/accounting/credit-memo" })).toBe(false)
	expect(shouldStartTour({ ...base, accountCreatedAt: "2026-01-10" })).toBe(false)
	expect(shouldStartTour({ ...base, accountCreatedAt: null })).toBe(false)
})

it("shows only the pages a person can open", () => {
	expect(tourSteps(["/dashboard"]).map(step => step.title)).toEqual([
		"Your dashboard",
		"Choose your branch",
		"Take this tour again",
	])
})
