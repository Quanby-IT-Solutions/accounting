import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import vm from "node:vm"

const ts = createRequire(new URL("../../apps/web/package.json", import.meta.url))("typescript")
const queue = "/accounting/onboarding-applications"
const workspaceRoot = "apps/web/app/(site)/(workspace)"
const reviewPage =
	"apps/web/app/(site)/(onboarding-review)/accounting/onboarding-applications/page.tsx"

function fixture(path, user) {
	const jsx = (type, props) => ({ type, props })
	const platformRoutes = {
		ONBOARDING_APPLICATIONS_ROUTE: queue,
		APPLICANT_ONBOARDING_PATH: "/onboarding",
		RELEASE_LOG_ROUTE: "/accounting/release-log",
	}
	const session = user ? { user: { id: "review-user", ...user }, session: { id: "session" } } : null
	const imports = {
		"react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
		"next/headers": {
			headers: async () => ({ get: key => (key === "x-pathname" ? "/dashboard" : null) }),
		},
		"next/navigation": {
			redirect: href => {
				throw new Error(`redirect:${href}`)
			},
		},
		"@repo/contracts": platformRoutes,
		"@/core/lib/app-access": { extractAppRoleOrDefault: () => "super_administrator" },
		"@/core/lib/route-access": {
			canAccessRouteForUser: (_role, route, allowedRoutes) => allowedRoutes.includes(route),
		},
		"@/core/lib/return-path": {
			loginRedirectPath: path => `/login?redirect=${encodeURIComponent(path)}`,
			passwordChangeRedirectPath: path =>
				`/force-password-change?redirect=${encodeURIComponent(path)}`,
			safeReturnPath: path => path,
		},
		"@/core/lib/security-policy": {
			requiresPasswordChange: user => user.mustChangePassword === true,
		},
		"@/core/lib/setup-completion": {
			getSetupCompletionState: () => assert.fail("Reviewer entered company setup"),
		},
		"@/core/lib/user-route-access": {
			getUserRouteAccess: () => assert.fail("Reviewer loaded company route grants"),
		},
		"@/services/better-auth/auth-server": { getSession: async () => session },
		"./invoice-navigation": {
			INVOICE_NAVIGATION: [{ title: "Dashboard", href: "/dashboard" }],
			INVOICE_SETUP_NAVIGATION: [],
		},
	}
	const module = { exports: {} }
	const sourceUrl = new URL(`../../${path}`, import.meta.url)
	vm.runInNewContext(
		ts.transpileModule(readFileSync(sourceUrl, "utf8"), {
			compilerOptions: {
				esModuleInterop: true,
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			require: name => imports[name] ?? new Proxy({}, { get: (_, property) => String(property) }),
		}
	)
	return module.exports
}

function review(user) {
	return fixture(reviewPage, user).default()
}

function navigationItems(user) {
	const { AppSidebar } = fixture("apps/web/core/components/sidebar/app-sidebar.tsx", user)
	const sidebar = AppSidebar({ session: { user }, allowedRoutes: ["/dashboard", queue] })
	const content = sidebar.props.children.find(child => child.type === "SidebarContent")
	const primaryItems = content.props.children.props.items
	return primaryItems.flatMap(item => item.items ?? [item])
}

test("a dedicated Admin opening a business route redirects before any company lookup", async () => {
	const layout = fixture(`${workspaceRoot}/layout.tsx`, {
		companyId: null,
		isAdmin: false,
		isOnboardingAdmin: true,
		canReviewOnboarding: true,
	}).default
	await assert.rejects(
		layout({ children: "protected workspace" }),
		new RegExp(`redirect:${queue}$`)
	)
})

test("a dedicated Admin with effective review access renders the review queue, with no platform tools", async () => {
	const result = await review({
		isOnboardingAdmin: true,
		canReviewOnboarding: true,
		isAdmin: false,
	})
	assert.equal(result.type, "ApplicantReviewShell")
	assert.equal(result.props.showPlatformTools, false)
	assert.equal(result.props.children.type, "ApplicantReview")
	assert.equal(result.props.children.props.reviewerId, "review-user")
})

test("a legacy platform reviewer sees the queue and a path to their existing platform tools", async () => {
	const result = await review({ isPlatformAdmin: true, canReviewOnboarding: true })
	assert.equal(result.props.showPlatformTools, true)
	assert.equal(result.props.children.type, "ApplicantReview")
})

test("company status and legacy platform flags cannot stand in for effective review access", async () => {
	for (const user of [
		{ isAdmin: true, companyId: "company-a" },
		{ isPlatformAdmin: true },
		{ isPlatformAdmin: true, canReviewOnboarding: "true" },
	]) {
		await assert.rejects(review(user), /redirect:\/dashboard$/u)
	}
})

test("company navigation hides the queue and preserves legacy platform tools", () => {
	const businessOwner = navigationItems({ companyId: "company-a", isAdmin: true })
	assert.ok(businessOwner.some(item => item.url === "/dashboard"))
	assert.ok(!businessOwner.some(item => item.url === queue))

	const legacyPlatform = { isPlatformAdmin: true, canReviewOnboarding: false }
	const nonReviewer = navigationItems(legacyPlatform)
	assert.ok(nonReviewer.some(item => item.url === "/accounting/release-log"))
	assert.ok(!nonReviewer.some(item => item.url === queue))
	assert.ok(
		navigationItems({ ...legacyPlatform, canReviewOnboarding: true }).some(
			item => item.url === queue
		)
	)
})

test("a dedicated Admin with missing effective access sees a denial without mounting the queue", async () => {
	const result = await review({ isOnboardingAdmin: true, isAdmin: false })
	assert.equal(result.type, "ApplicantReviewShell")
	assert.equal(result.props.children.type, "main")
	assert.equal(result.props.children.props.role, "alert")
})

test("review follows sign-in and mandatory password change", async () => {
	const encodedQueue = encodeURIComponent(queue)
	await assert.rejects(review(null), new RegExp(`redirect:/login\\?redirect=${encodedQueue}$`))
	await assert.rejects(
		review({ isOnboardingAdmin: true, canReviewOnboarding: true, mustChangePassword: true }),
		new RegExp(`redirect:/force-password-change\\?redirect=${encodedQueue}$`)
	)
})
