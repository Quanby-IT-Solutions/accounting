import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { ThemeProvider } from "@/core/context/theme-provider"

import { MarketingNavigation } from "./marketing-navigation"

const { usePathname } = vi.hoisted(() => ({ usePathname: vi.fn(() => "/") }))
vi.mock("next/navigation", () => ({ usePathname }))

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
	vi.stubGlobal("matchMedia", () => ({
		matches: false,
		addListener: vi.fn(),
		removeListener: vi.fn(),
	}))
	localStorage.clear()
	usePathname.mockReturnValue("/")
	container = document.createElement("div")
	document.body.append(container)
	root = createRoot(container)
})

afterEach(() => {
	act(() => root.unmount())
	container.remove()
	vi.unstubAllGlobals()
	document.documentElement.classList.remove("light", "dark")
	localStorage.clear()
})

function renderNavigation() {
	act(() => {
		root.render(
			<ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
				<MarketingNavigation />
			</ThemeProvider>
		)
	})
}

it("sets the shared site theme from the homepage and preserves the existing navigation", () => {
	renderNavigation()

	const dark = container.querySelector<HTMLButtonElement>('button[aria-label="Use dark theme"]')
	const light = container.querySelector<HTMLButtonElement>('button[aria-label="Use light theme"]')
	expect(dark?.disabled).toBe(false)
	expect(light?.getAttribute("aria-pressed")).toBe("true")
	act(() => dark?.click())
	expect(document.documentElement.classList.contains("dark")).toBe(true)
	expect(localStorage.getItem("theme")).toBe("dark")
	expect(dark?.getAttribute("aria-pressed")).toBe("true")
	act(() => light?.click())
	expect(document.documentElement.classList.contains("light")).toBe(true)
	expect(container.querySelector('nav[aria-label="Main navigation"]')?.textContent).toBe(
		"How it worksPricingRequirementsFAQContactResource GuideHelp Center"
	)
})

it("keeps the marketing theme control on the homepage", () => {
	usePathname.mockReturnValue("/privacy-policy")
	renderNavigation()

	expect(container.querySelector('button[aria-label="Use dark theme"]')).toBeNull()
})

it("omits account links from the header and its mobile menu", () => {
	renderNavigation()

	expect(container.querySelector('a[href="/login"], a[href="/register"]')).toBeNull()
})
