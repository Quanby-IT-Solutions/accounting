import { act, createElement } from "react"
import type { UseMutationOptions } from "@tanstack/react-query"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { useRegisterMutation } from "./register.hooks"
import type { Register } from "./register.schema"

const { signIn, navigate } = vi.hoisted(() => ({
	signIn: vi.fn(),
	navigate: vi.fn(),
}))

vi.mock("@tanstack/react-query", () => ({
	useMutation: (options: unknown) => options,
	useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}))
vi.mock("@/services/better-auth/auth-client", () => ({
	authClient: { signIn: { email: signIn } },
}))
vi.mock("@/features/auth/api/session.hooks", () => ({ sessionKeys: { all: ["session"] } }))

type RegistrationMutation = Pick<
	UseMutationOptions<{ signedIn: boolean }, Error, Register>,
	"mutationFn" | "onSuccess"
>

const input = {
	name: "Example Applicant",
	email: "Owner@Example.test ",
	password: "Test-Applicant-123!",
	confirmPassword: "Test-Applicant-123!",
}

let mutation: RegistrationMutation

function RegistrationHarness() {
	mutation = useRegisterMutation() as unknown as RegistrationMutation
	return null
}

beforeEach(async () => {
	vi.clearAllMocks()
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
	const root = createRoot(document.createElement("div"))
	await act(async () => root.render(createElement(RegistrationHarness)))
	await act(async () => root.unmount())
	vi.stubGlobal("window", { location: { assign: navigate } })
})
afterEach(() => vi.unstubAllGlobals())

async function register() {
	const context = { client: {} } as Parameters<NonNullable<RegistrationMutation["mutationFn"]>>[1]
	const result = await mutation.mutationFn?.(input, context)
	expect(result).toBeDefined()
	await mutation.onSuccess?.(result!, input, undefined, context)
}

it("signs in after creating the account and opens onboarding", async () => {
	const fetchRegistration = vi.fn(() => Promise.resolve(Response.json({ id: "applicant" })))
	vi.stubGlobal("fetch", fetchRegistration)
	signIn.mockResolvedValue({ data: { user: { id: "applicant" } } })

	await register()
	expect(fetchRegistration).toHaveBeenCalledWith(
		"/api/v1/registration",
		expect.objectContaining({
			body: JSON.stringify({
				name: input.name,
				email: "owner@example.test",
				password: input.password,
			}),
		})
	)
	expect(signIn).toHaveBeenCalledWith({
		email: "owner@example.test",
		password: input.password,
		rememberMe: true,
	})
	expect(navigate).toHaveBeenCalledWith("/onboarding")
})

it("offers sign-in instead of registering again if the session cannot be created", async () => {
	vi.stubGlobal(
		"fetch",
		vi.fn(() => Promise.resolve(Response.json({ id: "applicant" })))
	)
	signIn.mockRejectedValue(new Error("Sign-in unavailable"))

	await register()
	expect(navigate).toHaveBeenCalledWith("/login?registered=1&redirect=%2Fonboarding")
})
