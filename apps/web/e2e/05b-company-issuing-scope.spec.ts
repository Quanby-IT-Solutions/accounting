import { expect, test, type Page } from "@playwright/test"

// Module 05b – Company Issuing Scope
// Route: /accounting/company-profile
// Stories: QBY-SETUP-SCOPE-001, QBY-SETUP-SCOPE-002, QBY-SETUP-SCOPE-003
// Regulatory: BIR RMC 77-2024, BIR Form 1906 Oct-2025, DTI BNRS
//
// NOTE: The company-profile page renders in ONBOARDING mode because the seed
// database does not include account codes 2000 and 3100, which are required
// by setup-completion.ts for chartOfAccounts = true. In onboarding mode the
// form fields are rendered directly (no table, no dialog, no row-actions dropdown).

const ROUTE = "/accounting/company-profile"

async function loginAsSuperAdministrator(page: Page) {
	let lastError: unknown
	for (let attempt = 0; attempt < 4; attempt++) {
		try {
			await page.goto("/login")
			await page.getByRole("button", { name: /Super Administrator/ }).click()
			await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
			await page.waitForLoadState("networkidle").catch(() => undefined)
			return
		} catch (error) {
			lastError = error
			await page.waitForTimeout(1_000)
		}
	}
	throw lastError
}

async function gotoCompanyProfile(page: Page) {
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			await page.goto(ROUTE, { waitUntil: "domcontentloaded" })
			return
		} catch (error) {
			if (attempt === 2) throw error
			await page.waitForTimeout(500)
		}
	}
}

async function waitForPageReady(page: Page) {
	// Wait for the heading then for any known form label to confirm hydration
	await expect(page.getByRole("heading", { name: /Company Profile/i })).toBeVisible({
		timeout: 20_000,
	})
	// "Registered Name" appears in the profile layout and edit form.
	await expect(page.getByText("Registered Name").first()).toBeVisible({ timeout: 15_000 })
}

async function openCompanyProfileForm(page: Page) {
	const editProfile = page.getByRole("button", { name: "Edit Profile" })
	if ((await editProfile.count()) > 0) {
		await editProfile.click()
		await expect(page.getByRole("dialog")).toBeVisible({ timeout: 10_000 })
	}
}

async function expectNoRuntimeFailure(page: Page) {
	await expect(page.getByText("Panic in async function", { exact: false })).toHaveCount(0)
	await expect(page.getByText("You do not have access", { exact: false })).toHaveCount(0)
}

async function getJson<T>(page: Page, path: string): Promise<T> {
	const response = await page.request.get(path)
	return response.json() as Promise<T>
}

// ── Page rendering tests (full page load per test) ────────────────────────────
// These 13 tests each load the company-profile page in onboarding mode.
// Kept in a separate describe so the API group can use a lighter beforeEach.

test.describe("company profile page — onboarding mode", () => {
	test.describe.configure({ retries: 2 })

	test.beforeEach(async ({ page }) => {
		await loginAsSuperAdministrator(page)
		await gotoCompanyProfile(page)
		await waitForPageReady(page)
	})

	// ── BIR configuration panel ───────────────────────────────────────────────

	test("page shows BIR configuration section", async ({ page }) => {
		await expect(page.getByText("BIR Configuration").first()).toBeVisible({
			timeout: 15_000,
		})
		await expectNoRuntimeFailure(page)
	})

	test("page does not show removed setup completion container", async ({ page }) => {
		await expect(page.getByText("Setup Completion")).toHaveCount(0)
		await expectNoRuntimeFailure(page)
	})

	// ── Form field labels ─────────────────────────────────────────────────────

	test("page shows Issuing Scope field label", async ({ page }) => {
		await expect(page.getByText("Issuing Scope").first()).toBeVisible({ timeout: 10_000 })
		await expectNoRuntimeFailure(page)
	})

	test("page does not show manual Invoice Strategy field", async ({ page }) => {
		await expect(page.getByText("Invoice Strategy")).toHaveCount(0)
		await expectNoRuntimeFailure(page)
	})

	test("page shows DTI/PSIC Business Descriptor field label", async ({ page }) => {
		await expect(page.getByText(/DTI\/PSIC/i).first()).toBeVisible({ timeout: 10_000 })
		await expectNoRuntimeFailure(page)
	})

	test("page shows Default Goods Invoice Title field label", async ({ page }) => {
		await expect(page.getByText(/Default Goods Invoice Title/i).first()).toBeVisible({
			timeout: 10_000,
		})
		await expectNoRuntimeFailure(page)
	})

	test("page shows Default Services Invoice Title field label", async ({ page }) => {
		await expect(page.getByText(/Default Services Invoice Title/i).first()).toBeVisible({
			timeout: 10_000,
		})
		await expectNoRuntimeFailure(page)
	})

	// ── Form field pre-filled values ──────────────────────────────────────────

	test("Issuing Scope select pre-filled with Goods and Services", async ({ page }) => {
		await openCompanyProfileForm(page)
		const select = page.getByLabel(/^Issuing Scope/i).first()
		await expect(select).toHaveValue("Goods and Services", { timeout: 10_000 })
		await expectNoRuntimeFailure(page)
	})

	test("Issuing Scope dropdown shows readable BIR options", async ({ page }) => {
		await openCompanyProfileForm(page)
		const select = page.getByLabel(/^Issuing Scope/i).first()
		const options = await select.evaluate((element: HTMLSelectElement) =>
			Array.from(element.options).map(option => option.textContent?.trim())
		)
		expect(options).toEqual(expect.arrayContaining(["Goods", "Service", "Goods and Services"]))
		expect(options).not.toContain("goods_only")
		expect(options).not.toContain("services_only")
		expect(options).not.toContain("goods_and_services")
		await expectNoRuntimeFailure(page)
	})

	test("DTI/PSIC descriptor input pre-filled with PSIC 4741 text", async ({ page }) => {
		await openCompanyProfileForm(page)
		const input = page.getByLabel(/DTI\/PSIC/i).first()
		await expect(input).toHaveValue(/PSIC 4741/, { timeout: 10_000 })
		await expectNoRuntimeFailure(page)
	})

	test("Default Goods Invoice Title input pre-filled with Invoice", async ({ page }) => {
		await openCompanyProfileForm(page)
		const input = page.getByLabel(/Default Goods Invoice Title/i).first()
		await expect(input).toHaveValue("Invoice", { timeout: 10_000 })
		await expectNoRuntimeFailure(page)
	})

	test("Default Services Invoice Title input pre-filled with Invoice", async ({ page }) => {
		await openCompanyProfileForm(page)
		const input = page.getByLabel(/Default Services Invoice Title/i).first()
		await expect(input).toHaveValue("Invoice", { timeout: 10_000 })
		await expectNoRuntimeFailure(page)
	})

	test("Goods issuing scope automatically uses Sales Invoice", async ({ page }) => {
		await openCompanyProfileForm(page)
		await page
			.getByLabel(/^Issuing Scope/i)
			.first()
			.selectOption("Goods")
		await expect(page.getByLabel(/Default Goods Invoice Title/i).first()).toHaveValue(
			"Sales Invoice",
			{ timeout: 10_000 }
		)
		await expect(page.getByLabel(/Default Services Invoice Title/i).first()).toHaveValue(
			"Sales Invoice",
			{ timeout: 10_000 }
		)
		await expectNoRuntimeFailure(page)
	})

	test("Service issuing scope automatically uses Service Invoice", async ({ page }) => {
		await openCompanyProfileForm(page)
		await page
			.getByLabel(/^Issuing Scope/i)
			.first()
			.selectOption("Service")
		await expect(page.getByLabel(/Default Goods Invoice Title/i).first()).toHaveValue(
			"Service Invoice",
			{ timeout: 10_000 }
		)
		await expect(page.getByLabel(/Default Services Invoice Title/i).first()).toHaveValue(
			"Service Invoice",
			{ timeout: 10_000 }
		)
		await expectNoRuntimeFailure(page)
	})

	// ── No runtime error messages on load ────────────────────────────────────

	test("page loads without runtime errors or access-denied messages", async ({ page }) => {
		await expectNoRuntimeFailure(page)
		// Form is pre-filled via onboardingDefaultDraft; no field-level validation
		// errors should appear before the user attempts to submit.
		// Scope to [data-slot] to exclude the Next.js App Router route announcer,
		// which sets role="alert" for accessibility but is not an application error.
		await expect(page.locator('[data-slot="alert"], [data-slot="field-error"]')).toHaveCount(0)
	})
})

// ── API tests (login only — no company-profile page load) ─────────────────────
// page.request carries auth cookies from loginAsSuperAdministrator; no heavy
// page navigation needed so the dev server is not stressed by these tests.

test.describe("company profile API", () => {
	test.describe.configure({ retries: 2 })

	test.beforeEach(async ({ page }) => {
		await loginAsSuperAdministrator(page)
	})

	test("setup checklist API returns valid response shape", async ({ page }) => {
		type ChecklistResponse = { steps: unknown[]; isAllComplete: boolean; requiredComplete: boolean }
		const body = await getJson<ChecklistResponse>(page, "/api/setup/checklist")

		expect(Array.isArray(body.steps)).toBe(true)
		expect(typeof body.isAllComplete).toBe("boolean")
		expect(typeof body.requiredComplete).toBe("boolean")
	})

	test("setup checklist API has company-profile step with boolean complete", async ({ page }) => {
		type ChecklistStep = { id: string; complete: boolean }
		type ChecklistResponse = { steps: ChecklistStep[] }

		const body = await getJson<ChecklistResponse>(page, "/api/setup/checklist")
		const companyStep = body.steps.find((s: ChecklistStep) => s.id === "company-profile")

		expect(companyStep).toBeDefined()
		expect(typeof companyStep?.complete).toBe("boolean")
	})

	test("save-step API returns ok for company step", async ({ page }) => {
		type SaveStepResponse = { ok: boolean; state: { requirements: Record<string, boolean> } }

		const response = await page.request.post("/api/setup/save-step", {
			data: { step: "company" },
		})
		const body = (await response.json()) as SaveStepResponse

		expect(body.ok).toBe(true)
		expect(body.state).toBeDefined()
		expect(typeof body.state.requirements.companyProfile).toBe("boolean")
	})
})
