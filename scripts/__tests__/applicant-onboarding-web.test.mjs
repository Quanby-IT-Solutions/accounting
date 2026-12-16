import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import vm from "node:vm"

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8")
const requireWeb = createRequire(new URL("../../apps/web/package.json", import.meta.url))
const ts = requireWeb("typescript")

test("the applicant route requires sign-in, opens the application and sends reviewers to their queue", async () => {
	let session = null
	const module = { exports: {} }
	const component = () => null
	const imports = {
		"react/jsx-runtime": {
			jsx: (type, props) => ({ type, props }),
			jsxs: (type, props) => ({ type, props }),
		},
		"next/link": () => null,
		"next/navigation": {
			redirect: destination => {
				throw new Error(destination)
			},
		},
		"@repo/contracts": {
			APPLICANT_ONBOARDING_PATH: "/onboarding",
			ONBOARDING_APPLICATIONS_ROUTE: "/accounting/onboarding-applications",
		},
		"@/core/lib/return-path": {
			loginRedirectPath: path => `/login?redirect=${encodeURIComponent(path)}`,
		},
		"@/services/better-auth/auth-server": { getSession: async () => session },
		"@/features/auth/components/session-recovery": {},
		"@/features/landing/components/marketing-onboarding": { MarketingOnboarding: component },
		"@/features/landing/lib/marketing-metadata": { marketingMetadata: () => ({}) },
	}
	vm.runInNewContext(
		ts.transpileModule(read("apps/web/app/(site)/(public)/(marketing)/onboarding/page.tsx"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText,
		{
			exports: module.exports,
			require: name => {
				if (!(name in imports)) throw new Error(`Unexpected import ${name}`)
				return imports[name]
			},
		}
	)
	const onboardingPage = module.exports.default
	await assert.rejects(onboardingPage(), /\/login\?redirect=%2Fonboarding/u)
	// Applicants continue straight to the application; there is no email verification stop.
	session = { user: { id: "applicant", emailVerified: false, onboardingRequired: true } }
	const page = await onboardingPage()
	assert.equal(page.type, component)
	assert.equal(page.props.userId, "applicant")
	session = { user: { id: "reviewer", isOnboardingAdmin: true } }
	await assert.rejects(onboardingPage(), /^Error: \/accounting\/onboarding-applications$/u)
})

test("new applicant registration signs in once and opens the application", async () => {
	const module = { exports: {} }
	const signIns = []
	const navigations = []
	const imports = {
		"@tanstack/react-query": {
			useMutation: options => options,
			useQueryClient: () => ({ invalidateQueries() {} }),
		},
		"@/services/better-auth/auth-client": {
			authClient: {
				signIn: {
					email: async input => {
						signIns.push(input)
						return { data: { user: { id: "applicant" } } }
					},
				},
			},
		},
		"@/features/auth/api/auth-error": { getAuthErrorMessage: (_error, fallback) => fallback },
		"@/features/auth/api/session.hooks": { sessionKeys: { all: ["session"] } },
	}
	vm.runInNewContext(
		ts.transpileModule(read("apps/web/features/auth/register/api/register.hooks.ts"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{
			exports: module.exports,
			require: name => {
				if (!(name in imports)) throw new Error(`Unexpected import ${name}`)
				return imports[name]
			},
			fetch: async () => Response.json({ id: "applicant", email: "owner@example.test" }),
			window: { location: { assign: path => navigations.push(path) } },
		}
	)
	const registration = module.exports.useRegisterMutation()
	const result = await registration.mutationFn({
		name: "Example Owner",
		email: "owner@example.test",
		password: "Test-Password-123",
	})
	registration.onSuccess(result)
	assert.deepEqual(
		signIns.map(({ email }) => email),
		["owner@example.test"]
	)
	assert.deepEqual(navigations, ["/onboarding"])
})
