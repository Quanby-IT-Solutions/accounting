import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import type { ApplicantApplication } from "@repo/contracts"

import { ApplicantReview } from "@/features/applicant-onboarding/components/applicant-review"

import { MarketingOnboarding } from "./marketing-onboarding"

const { save, refetch } = vi.hoisted(() => ({ save: vi.fn(), refetch: vi.fn() }))

vi.mock("@tanstack/react-query", () => ({
	useMutation: () => ({}),
	useQuery: () => ({ data: shownApplication, refetch }),
	useQueryClient: () => ({ setQueryData: vi.fn() }),
}))
vi.mock("@/services/orpc/client", () => ({
	orpc: {
		applicantOnboarding: {
			current: { queryOptions: () => ({ queryKey: ["application"] }) },
			getReview: { queryOptions: () => ({}) },
			decide: { mutationOptions: () => ({}) },
			save: { call: save },
		},
	},
}))
vi.mock("@/features/auth/components/session-activity", () => ({ SessionActivity: () => null }))
vi.mock("@/features/auth/components/auth-theme-controls", () => ({ AuthThemeControls: () => null }))
vi.mock("@/features/applicant-onboarding/components/applicant-account-menu", () => ({
	ApplicantAccountMenu: () => null,
}))
vi.mock("@/features/applicant-onboarding/components/application-queue", () => ({
	ApplicationQueue: ({ onSelect }: { onSelect: (id: string) => void }) => (
		<button type="button" onClick={() => onSelect(shownApplication.userId)}>
			Open application
		</button>
	),
}))

const application: ApplicantApplication = {
	userId: "cbbcaeb8-feba-4b55-be1e-2e21adeb86a1",
	version: 1,
	name: "Alex Santos",
	email: "alex@example.com",
	status: "draft",
	details: {},
	documents: [],
	reviewNote: null,
	submittedAt: null,
	updatedAt: "2026-12-20T00:00:00.000Z",
	companyId: null,
}

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>
let shownApplication = application

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
	vi.stubGlobal("matchMedia", () => ({ matches: true }))
	vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(() => {})
	vi.stubGlobal("scrollTo", vi.fn())
	Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
		configurable: true,
		value: vi.fn(),
	})
	save.mockReset()
	shownApplication = application
	container = document.createElement("div")
	document.body.append(container)
	root = createRoot(container)
})

afterEach(() => {
	act(() => root.unmount())
	container.remove()
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

function renderForm() {
	act(() => root.render(<MarketingOnboarding userId={application.userId} account={account} />))
}

const account = {
	name: application.name,
	email: application.email,
}

function checkbox(id: string) {
	return container.querySelector<HTMLInputElement>(`#onboarding-${id}`)!
}

it("defaults the current application to a physical store and saves an optional online-only selection", async () => {
	save.mockResolvedValue(application)
	renderForm()
	const physical = checkbox("physicalStore")
	const online = checkbox("onlineStore")
	expect(physical).toBeChecked()
	expect(online).not.toBeChecked()
	expect(container).not.toHaveTextContent("The same business documents cover your online store.")

	act(() => online.click())
	expect(online).toHaveAccessibleDescription("The same business documents cover your online store.")
	act(() => physical.click())
	const saveDraft = [...container.querySelectorAll("button")].find(
		button => button.textContent === "Save draft"
	)!
	await act(async () => saveDraft.click())
	expect(save).toHaveBeenCalledWith({
		version: 1,
		details: { contactName: application.name, physicalStore: false, onlineStore: true },
	})
})

it("asks the applicant to choose a store type before continuing", async () => {
	renderForm()
	act(() => checkbox("physicalStore").click())
	await act(async () => {
		container
			.querySelector("form")
			?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
	})
	expect(container.querySelector('[role="alert"]')).toHaveTextContent(
		"Select at least one store type."
	)
	expect(save).not.toHaveBeenCalled()
})

it("shows the selected channels and the shared business document to the reviewer", () => {
	shownApplication = {
		...application,
		status: "submitted",
		details: { physicalStore: false, onlineStore: true },
		documents: [
			{
				id: "6308dd78-fde6-4991-ae5e-456a57ec09df",
				kind: "bir-registration",
				name: "Business registration.pdf",
				size: 2000,
				mimeType: "application/pdf",
			},
		],
	}
	act(() => root.render(<ApplicantReview reviewerId="reviewer" />))
	const open = [...container.querySelectorAll("button")].find(
		button => button.textContent === "Open application"
	)!
	act(() => open.click())
	const detailValue = (label: string) =>
		[...container.querySelectorAll("dt")].find(term => term.textContent === label)
			?.nextElementSibling
	expect(detailValue("Physical store")).toHaveTextContent("No")
	expect(detailValue("Online store")).toHaveTextContent("Yes")
	expect(container).toHaveTextContent("Business registration.pdf")
})
