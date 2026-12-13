import { act } from "react"
import { notifyManager, QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { GoogleSignInButton } from "./google-sign-in-button"

const signInSocial = vi.hoisted(() => vi.fn())
vi.mock("@/services/better-auth/auth-client", () => ({
	authClient: { signIn: { social: signInSocial } },
}))

describe("Google sign-in", () => {
	let container: HTMLDivElement
	let root: Root
	let queryClient: QueryClient

	beforeEach(() => {
		vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
		notifyManager.setScheduler(notify => notify())
		signInSocial.mockReset()
		queryClient = new QueryClient()
		container = document.createElement("div")
		document.body.append(container)
		root = createRoot(container)
	})

	afterEach(() => {
		act(() => root.unmount())
		queryClient.clear()
		notifyManager.setScheduler(notify => setTimeout(notify, 0))
		container.remove()
		vi.unstubAllGlobals()
	})

	async function render(google: unknown, returnTo?: string) {
		const request = vi.fn(async () => Response.json({ google }))
		vi.stubGlobal("fetch", request)
		await act(async () => {
			root.render(
				<QueryClientProvider client={queryClient}>
					<GoogleSignInButton returnTo={returnTo} />
				</QueryClientProvider>
			)
		})
		expect(request).toHaveBeenCalledWith("/api/v1/auth/providers", expect.anything())
	}

	it.each([false, "true"])("offers no Google sign-in when availability is %s", async google => {
		await render(google)
		expect(container.querySelector("button")).not.toBeInTheDocument()
		expect(signInSocial).not.toHaveBeenCalled()
	})

	it("starts Google sign-in with same-origin callbacks and sends new users to onboarding", async () => {
		signInSocial.mockResolvedValue({ data: { redirect: true, url: "https://accounts.google.com" } })
		await render(true, "//example.test/")

		await act(async () => {
			container.querySelector("button")?.click()
		})
		const origin = window.location.origin
		expect(signInSocial).toHaveBeenCalledExactlyOnceWith({
			provider: "google",
			callbackURL: `${origin}/dashboard`,
			newUserCallbackURL: `${origin}/onboarding`,
			errorCallbackURL: `${origin}/login?google=failed`,
		})
	})

	it("shows a fixed error when Google sign-in cannot start and permits a retry", async () => {
		signInSocial.mockResolvedValue({ error: { message: "Internal provider information" } })
		await render(true, "/accounting/sales-invoice")

		await act(async () => {
			container.querySelector("button")?.click()
		})

		expect(container.querySelector('[role="alert"]')).toHaveTextContent(
			"Google sign-in couldn’t finish. Try again or use your email."
		)
		expect(container.querySelector("button")).toBeEnabled()
		expect(container).not.toHaveTextContent("Internal provider information")
	})
})
