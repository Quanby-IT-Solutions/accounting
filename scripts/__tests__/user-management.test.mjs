import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const contractsRequire = createRequire(resolve(root, "packages/contracts/package.json"))
const jsx = (type, props, key) => ({ type, props, key })
const names = new Proxy({}, { get: (_, key) => key })
const clone = value => JSON.parse(JSON.stringify(value))
const settle = async () => {
	for (let index = 0; index < 20; index++) await Promise.resolve()
}
const deferred = () => {
	let resolve, reject
	const promise = new Promise((accept, fail) => {
		resolve = accept
		reject = fail
	})
	return { promise, resolve, reject }
}

function load(path, imports = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				esModuleInterop: true,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			Error,
			console,
			AbortController,
			AbortSignal,
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				if (name === "zod") return contractsRequire("zod")
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (name.startsWith("@/core/components/") || name.startsWith("@hugeicons/")) return names
				throw new Error(`Unexpected user-management import: ${name}`)
			},
		}
	)
	return module.exports
}

const roles = load("packages/contracts/src/app-roles.ts")
const routes = load("packages/contracts/src/app-routes.ts")
const contracts = { ...roles, ...routes }
const access = load("apps/web/core/lib/app-access.ts", { "@repo/contracts": contracts })
const passwordPolicy = load("packages/contracts/src/password-policy.ts")
const apiErrors = load("apps/web/core/lib/api-error.ts")

function nodes(value, visible = false) {
	if (Array.isArray(value)) return value.flatMap(child => nodes(child, visible))
	if (!value || typeof value !== "object") return []
	if (visible && ["Dialog", "AlertDialog"].includes(value.type) && !value.props.open) return []
	return [
		value,
		...nodes(value.props?.children, visible),
		...nodes(value.props?.headerChildren, visible),
	]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	return typeof value === "object" ? text(value.props?.children) : String(value)
}
function user(id, overrides = {}) {
	return {
		id,
		companyId: "client-company",
		name: id === "owner" ? "Company Owner" : "Client Accountant",
		fullname: "",
		email: `${id}@client.example`,
		username: "",
		position: id === "owner" ? "Company Administrator" : "Accountant",
		role: id === "owner" ? "super_administrator" : "accountant",
		isAdmin: id === "owner",
		isPlatformAdmin: false,
		isSuspended: false,
		allowedRoutes:
			id === "owner"
				? [...routes.COMPANY_ADMIN_APP_ROUTE_PATHS]
				: [...routes.ACCOUNTANT_APP_ROUTE_PATHS],
		restrictedRedirectPath: routes.DASHBOARD_ROUTE,
		lastLoginAt: null,
		createdAt: "2026-10-28T00:00:00Z",
		updatedAt: "2026-10-28T00:00:00Z",
		clientWorkspaceIds: [],
		clientWorkspaces: [],
		...overrides,
	}
}

function mount({
	actor = user("owner"),
	accounts = [user("staff")],
	create,
	update,
	queryError,
	workspaceState = {},
} = {}) {
	const contexts = new Map()
	let active, tree
	const messages = [],
		requests = []
	const query = {
		data: [actor, ...accounts],
		isLoading: false,
		isError: Boolean(queryError),
		error: queryError,
		refetch: async () => query,
	}
	const workspace = {
		directory: {
			homeCompanyId: "client-company",
			activeCompanyId: "client-company",
			canManage: true,
			workspaces: [],
		},
		isLoading: false,
		error: null,
		reload: async () => {},
		...workspaceState,
	}
	const hooks = {
		useState(initial) {
			const context = active,
				slot = context.index++
			if (!Object.hasOwn(context.states, slot))
				context.states[slot] = typeof initial === "function" ? initial() : initial
			return [
				context.states[slot],
				value => {
					context.states[slot] = typeof value === "function" ? value(context.states[slot]) : value
				},
			]
		},
		useRef(initial) {
			const context = active,
				slot = context.index++
			if (!Object.hasOwn(context.states, slot)) context.states[slot] = { current: initial }
			return context.states[slot]
		},
		useMemo: callback => callback(),
		useCallback: callback => callback,
		useEffect(callback, next) {
			const context = active,
				slot = context.effectIndex++
			if (
				!context.dependencies[slot] ||
				next?.some((value, index) => value !== context.dependencies[slot][index])
			) {
				context.dependencies[slot] = next
				context.effects.push(callback)
			}
		},
	}
	function mutation(kind, handler) {
		return {
			isPending: false,
			async mutateAsync(input) {
				requests.push({ kind, input: clone(input) })
				this.isPending = true
				try {
					return handler
						? await handler(input)
						: user(kind === "create" ? "created-user" : input.id, input)
				} finally {
					this.isPending = false
				}
			},
		}
	}
	const createMutation = mutation("create", create),
		updateMutation = mutation("update", update)
	const passwordInput = load("apps/web/features/auth/components/password-input.tsx", {
		"react": hooks,
		"@/core/lib/utils": { cn: (...parts) => parts.filter(Boolean).join(" ") },
	})
	const { default: Page } = load(
		"apps/web/app/(site)/(workspace)/accounting/user-management/page.tsx",
		{
			"react": hooks,
			"sonner": {
				toast: {
					success: message => messages.push(["success", message]),
					error: message => messages.push(["error", message]),
				},
			},
			"@repo/contracts": contracts,
			"@repo/contracts/password-policy": passwordPolicy,
			"@/core/lib/app-access": access,
			"@/core/lib/api-error": apiErrors,
			"@/features/auth/components/password-input": passwordInput,
			"@/services/better-auth/auth-client": {
				authClient: { useSession: () => ({ data: { user: { id: actor.id } } }) },
			},
			"@/features/users/api/users.hooks": {
				useUsersQuery: () => query,
				useCreateUserMutation: () => createMutation,
				useUpdateUserMutation: () => updateMutation,
			},
			"@/features/client-workspaces/components/client-workspaces-provider": {
				useClientWorkspaces: () => workspace,
			},
			"../components/record-pagination": {
				RecordPagination: "RecordPagination",
				useRecordPagination: records => ({
					pageItems: records,
					totalItems: records.length,
					totalPages: 1,
					page: 1,
					pageSize: 10,
				}),
			},
		}
	)
	function expand(value, path) {
		if (Array.isArray(value)) return value.map((child, index) => expand(child, `${path}.${index}`))
		if (!value || typeof value !== "object") return value
		if (typeof value.type === "function") {
			const key = `${path}:${value.type.name}:${value.key ?? ""}`
			if (!contexts.has(key)) contexts.set(key, { states: [], dependencies: [], effects: [] })
			const context = contexts.get(key)
			context.index = context.effectIndex = 0
			active = context
			return expand(value.type(value.props), `${path}.component`)
		}
		return {
			...value,
			props: {
				...value.props,
				children: expand(value.props?.children, `${path}.children`),
				headerChildren: expand(value.props?.headerChildren, `${path}.headerChildren`),
			},
		}
	}
	function render() {
		tree = expand(jsx(Page, {}), "page")
		for (const context of contexts.values())
			for (const effect of context.effects.splice(0)) effect()
		return tree
	}
	const fixture = {
		render,
		messages,
		requests,
		query,
		workspace,
		dialog: () => nodes(tree).find(node => node.type === "Dialog" && node.props.open),
		confirmation: () => nodes(tree).find(node => node.type === "AlertDialog" && node.props.open),
		button(label, within = tree) {
			const button = nodes(within, true).find(
				node =>
					["Button", "button", "AlertDialogAction"].includes(node.type) &&
					(text(node) === label ||
						node.props["aria-label"] === label ||
						node.props["aria-label"]?.startsWith(`${label} `))
			)
			assert.ok(button, `${label} action must be available`)
			return button
		},
		openCreate() {
			fixture.button("Create Account").props.onClick()
			render()
		},
		row(id) {
			return nodes(tree, true).find(
				node => node.type === "TableRow" && text(node).includes(`${id}@client.example`)
			)
		},
		edit(id) {
			fixture.button("Edit", fixture.row(id)).props.onClick()
			render()
		},
		field(key) {
			const placeholders = {
				email: "Email address",
				name: "Display name",
				fullname: "Full name",
				username: "Username",
				position: "Position",
				password: "Temporary password",
			}
			return nodes(fixture.dialog()).find(
				node =>
					["Input", "input"].includes(node.type) &&
					(node.props.id === `user-${key}` ||
						node.props.name === key ||
						node.props.placeholder === placeholders[key])
			)
		},
		set(key, value) {
			const field = fixture.field(key)
			assert.ok(field, `${key} input must exist`)
			field.props.onChange({ target: { value } })
			render()
		},
		role() {
			return nodes(fixture.dialog()).find(
				node =>
					["Select", "select"].includes(node.type) &&
					nodes(node).some(
						child =>
							["SelectItem", "option"].includes(child.type) && child.props.value === "accountant"
					)
			)
		},
		setRole(value) {
			assert.ok(fixture.role())
			const control = fixture.role()
			if (control.props.onValueChange) control.props.onValueChange(value)
			else control.props.onChange({ target: { value } })
			render()
		},
		active() {
			return nodes(fixture.dialog()).find(node => node.type === "Switch")
		},
		setActive(value) {
			assert.ok(fixture.active())
			fixture.active().props.onCheckedChange(value)
			render()
		},
		route(path) {
			const route = routes.VISITABLE_APP_ROUTES.find(route => route.path === path)
			const label = nodes(fixture.dialog()).find(
				node =>
					node.type === "label" &&
					(text(node).includes(path) || nodes(node).some(child => text(child) === route?.label)) &&
					nodes(node).some(child => child.type === "Checkbox")
			)
			return nodes(label).find(node => node.type === "Checkbox")
		},
		toggleRoute(path, enabled) {
			const control = fixture.route(path)
			assert.ok(control, `${path} access must be configurable`)
			control.props.onCheckedChange(enabled)
			render()
		},
		client(name) {
			return nodes(fixture.dialog()).find(
				node => node.type === "Checkbox" && node.props["aria-label"] === `Assign ${name}`
			)
		},
		toggleClient(name, checked) {
			const checkbox = fixture.client(name)
			assert.ok(checkbox, `${name} must be available for assignment`)
			checkbox.props.onCheckedChange(checked)
			render()
		},
		fill() {
			fixture.set("email", "  new.user@client.example  ")
			fixture.set("name", "  New Accountant  ")
			fixture.set("password", "Ledger!Swift9274")
		},
		submitHandler() {
			const form = nodes(fixture.dialog()).find(node => node.type === "form" && node.props.onSubmit)
			if (form) return () => form.props.onSubmit({ preventDefault() {} })
			const button = nodes(fixture.dialog()).find(
				node =>
					["Button", "button"].includes(node.type) &&
					["Save Account", "Save Changes", "Create Account"].includes(text(node))
			)
			assert.ok(button?.props.onClick, "the account form must have a submit action")
			return button.props.onClick
		},
		async save() {
			await fixture.submitHandler()()
			await settle()
		},
	}
	render()
	return fixture
}

test("new Accountant accounts send normalized identity, role routes, active status and no tenant override", async () => {
	const fixture = mount()
	fixture.openCreate()
	fixture.fill()
	fixture.set("fullname", "  New Full Name  ")
	fixture.toggleRoute("/accounting/sales-invoice", false)
	await fixture.save()
	fixture.render()
	assert.equal(fixture.requests.length, 1)
	const { kind, input } = fixture.requests[0]
	assert.equal(kind, "create")
	assert.equal(input.email, "new.user@client.example")
	assert.equal(input.name, "New Accountant")
	assert.equal(input.fullname, "New Full Name")
	assert.equal(input.role, "accountant")
	assert.equal(Object.hasOwn(input, "userType"), false)
	assert.equal(input.isSuspended, false)
	assert.equal(input.companyId, undefined)
	assert.ok(input.allowedRoutes.includes(routes.DASHBOARD_ROUTE))
	assert.ok(!input.allowedRoutes.includes("/accounting/sales-invoice"))
	assert.ok(input.allowedRoutes.every(path => routes.ACCOUNTANT_APP_ROUTE_PATHS.includes(path)))
	assert.equal(fixture.dialog(), undefined)
})

test("creating an inactive account preserves the selected status in the create request", async () => {
	const fixture = mount()
	fixture.openCreate()
	fixture.fill()
	fixture.setActive(false)
	await fixture.save()
	assert.equal(fixture.requests.length, 1)
	assert.equal(fixture.requests[0].input.isSuspended, true)
})

test("choosing Admin loads full company permissions without platform grants", async () => {
	const fixture = mount()
	fixture.openCreate()
	fixture.fill()
	fixture.setRole("super_administrator")
	assert.ok(fixture.route(routes.USER_MANAGEMENT_ROUTE)?.props.checked)
	assert.equal(fixture.route(routes.USER_MANAGEMENT_ROUTE).props.disabled, true)
	assert.equal(fixture.route("/accounting/company-profile").props.disabled, true)
	await fixture.save()
	const input = fixture.requests[0].input
	assert.equal(input.role, "super_administrator")
	assert.equal(Object.hasOwn(input, "userType"), false)
	assert.deepEqual(
		[...input.allowedRoutes].sort(),
		[...routes.COMPANY_ADMIN_APP_ROUTE_PATHS].sort()
	)
	assert.ok(!input.allowedRoutes.some(path => path.startsWith("/superadmin/")))
	assert.equal(input.companyId, undefined)
	assert.equal(
		input.isAdmin,
		undefined,
		"company authority must be derived from the assigned role server-side"
	)
})

test("switching back to Accountant loads Accountant defaults and removes administration grants", async () => {
	const fixture = mount()
	fixture.openCreate()
	fixture.fill()
	fixture.toggleRoute("/accounting/sales-invoice", false)
	fixture.setRole("super_administrator")
	fixture.setRole("accountant")
	assert.equal(fixture.route(routes.USER_MANAGEMENT_ROUTE), undefined)
	assert.equal(fixture.route("/accounting/sales-invoice").props.checked, true)
	await fixture.save()
	assert.equal(fixture.requests[0].input.role, "accountant")
	assert.deepEqual(
		[...fixture.requests[0].input.allowedRoutes].sort(),
		[...routes.ACCOUNTANT_APP_ROUTE_PATHS].sort()
	)
})

test("Accountant page selection cannot grant company administration or platform pages", async () => {
	const fixture = mount()
	fixture.openCreate()
	fixture.fill()
	assert.equal(fixture.route(routes.USER_MANAGEMENT_ROUTE), undefined)
	assert.equal(fixture.route("/accounting/company-profile"), undefined)
	assert.ok(fixture.route(routes.DASHBOARD_ROUTE).props.disabled)
	fixture.route(routes.DASHBOARD_ROUTE).props.onCheckedChange(false)
	fixture.render()
	await fixture.save()
	assert.ok(fixture.requests[0].input.allowedRoutes.includes(routes.DASHBOARD_ROUTE))
	assert.ok(!fixture.requests[0].input.allowedRoutes.some(path => path.startsWith("/superadmin/")))
})

test("an unsuccessful create keeps identity, role, access choices, and status available for correction", async () => {
	const fixture = mount({
		create: async () => {
			throw new Error("An account already uses this email.")
		},
	})
	fixture.openCreate()
	fixture.fill()
	fixture.toggleRoute("/accounting/sales-invoice", false)
	fixture.setActive(false)
	await fixture.save()
	fixture.render()
	assert.ok(fixture.dialog())
	assert.equal(fixture.field("name").props.value, "  New Accountant  ")
	assert.equal(fixture.active().props.checked, false)
	assert.equal(fixture.route("/accounting/sales-invoice").props.checked, false)
	assert.ok(
		fixture.messages.some(
			([kind, message]) => kind === "error" && message.includes("already uses this email")
		)
	)
	assert.ok(
		nodes(fixture.dialog()).some(
			node => node.props?.role === "alert" && text(node).includes("already uses this email")
		),
		"the dialog must retain the actionable server error"
	)
	assert.ok(!fixture.messages.some(([kind]) => kind === "success"))
})

test("pending create blocks duplicate submission and accidental dismissal until the request finishes", async () => {
	const pending = deferred()
	const fixture = mount({ create: () => pending.promise })
	fixture.openCreate()
	fixture.fill()
	const save = fixture.submitHandler()
	const first = save(),
		second = save()
	fixture.render()
	assert.equal(fixture.requests.length, 1)
	const dialog = fixture.dialog()
	assert.ok(dialog)
	dialog.props.onOpenChange(false)
	fixture.render()
	assert.ok(fixture.dialog(), "a request in progress cannot discard its form")
	assert.equal(fixture.button("Cancel", fixture.dialog()).props.disabled, true)
	for (const key of ["email", "name", "password"])
		assert.equal(fixture.field(key).props.disabled, true, `${key} cannot change during submission`)
	assert.equal(fixture.role().props.disabled, true)
	assert.equal(fixture.active().props.disabled, true)
	pending.resolve(user("created-user"))
	await Promise.all([first, second])
	await settle()
	fixture.render()
	assert.equal(Boolean(fixture.dialog()), false)
})

test("editing an account sends only an update and preserves a deliberate role/status/access choice", async () => {
	const fixture = mount()
	fixture.edit("staff")
	fixture.set("name", "Updated Accountant")
	fixture.setActive(false)
	fixture.toggleRoute("/accounting/sales-invoice", false)
	await fixture.save()
	assert.equal(fixture.requests.length, 1)
	assert.equal(fixture.requests[0].kind, "update")
	assert.equal(fixture.requests[0].input.id, "staff")
	assert.equal(fixture.requests[0].input.name, "Updated Accountant")
	assert.equal(Object.hasOwn(fixture.requests[0].input, "userType"), false)
	assert.equal(fixture.requests[0].input.isSuspended, true)
	assert.ok(!fixture.requests[0].input.allowedRoutes.includes("/accounting/sales-invoice"))
	assert.equal(fixture.requests[0].input.password, undefined)
})

test("editing an existing Accountant identity does not expand its custom page access", async () => {
	const allowedRoutes = [routes.DASHBOARD_ROUTE, "/accounting/sales-invoice"]
	const fixture = mount({ accounts: [user("staff", { allowedRoutes })] })
	fixture.edit("staff")
	assert.equal(fixture.route("/accounting/sales-invoice").props.checked, true)
	assert.equal(fixture.route("/accounting/tax-configuration").props.checked, false)
	fixture.set("name", "Renamed Limited Accountant")
	await fixture.save()
	for (const key of ["role", "isSuspended", "allowedRoutes"])
		assert.equal(fixture.requests[0].input[key], undefined, `${key} was not explicitly changed`)
	assert.deepEqual(
		[...fixture.query.data.find(account => account.id === "staff").allowedRoutes].sort(),
		[...allowedRoutes].sort()
	)
})

test("renaming your own account omits its unchanged normalized email", async () => {
	const fixture = mount()
	fixture.edit("owner")
	fixture.set("name", "Renamed Company Owner")
	fixture.set("email", "  OWNER@CLIENT.EXAMPLE  ")
	await fixture.save()
	assert.equal(fixture.requests.length, 1)
	const { input } = fixture.requests[0]
	assert.equal(input.id, "owner")
	assert.equal(input.name, "Renamed Company Owner")
	assert.equal(Object.hasOwn(input, "email"), false)
})

test("explicitly changing an account email sends the new normalized address", async () => {
	const fixture = mount()
	fixture.edit("staff")
	fixture.set("email", "  NEW.ADDRESS@CLIENT.EXAMPLE  ")
	await fixture.save()
	assert.equal(fixture.requests.length, 1)
	assert.equal(fixture.requests[0].input.email, "new.address@client.example")
})

test("identity edits do not overwrite another administrator's concurrent email change", async () => {
	const fixture = mount()
	fixture.edit("staff")
	const updated = user("staff", { email: "updated.staff@client.example" })
	fixture.query.data = fixture.query.data.map(account =>
		account.id === "staff" ? updated : account
	)
	fixture.render()
	fixture.set("name", "Renamed Accountant With Current Email Preserved")
	await fixture.save()
	assert.equal(fixture.requests.length, 1)
	const { input } = fixture.requests[0]
	assert.equal(input.name, "Renamed Accountant With Current Email Preserved")
	assert.equal(Object.hasOwn(input, "email"), false)
	assert.equal(
		fixture.query.data.find(account => account.id === "staff"),
		updated
	)
	assert.equal(updated.email, "updated.staff@client.example")
})

test("identity edits do not overwrite another administrator's concurrent role, status or page-grant changes", async () => {
	const fixture = mount()
	fixture.edit("staff")
	const updated = user("staff", {
		role: "super_administrator",
		isAdmin: true,
		isSuspended: true,
		allowedRoutes: [...routes.COMPANY_ADMIN_APP_ROUTE_PATHS],
	})
	fixture.query.data = fixture.query.data.map(account =>
		account.id === "staff" ? updated : account
	)
	fixture.render()
	fixture.set("name", "New identity with concurrent access preserved")
	await fixture.save()
	assert.equal(fixture.requests.length, 1)
	const input = fixture.requests[0].input
	assert.equal(input.name, "New identity with concurrent access preserved")
	for (const key of ["role", "isSuspended", "allowedRoutes"])
		assert.equal(input[key], undefined, `the stale ${key} cannot be sent by an identity-only edit`)
	assert.equal(
		fixture.query.data.find(account => account.id === "staff"),
		updated
	)
})

for (const [action, expected] of [
	["Clear", [routes.DASHBOARD_ROUTE]],
	["Select all", routes.ACCOUNTANT_APP_ROUTE_PATHS],
]) {
	test(`the Accountant ${action} page action persists only the explicitly changed access`, async () => {
		const fixture = mount({
			accounts: [
				user("staff", { allowedRoutes: [routes.DASHBOARD_ROUTE, "/accounting/sales-invoice"] }),
			],
		})
		fixture.edit("staff")
		fixture.button(action, fixture.dialog()).props.onClick()
		fixture.render()
		await fixture.save()
		assert.equal(fixture.requests.length, 1)
		const input = fixture.requests[0].input
		assert.deepEqual([...input.allowedRoutes].sort(), [...expected].sort())
		assert.equal(input.role, undefined)
		assert.equal(input.isSuspended, undefined)
	})
}

test("editing your own profile protects its role, active status and management access", async () => {
	const fixture = mount()
	assert.equal(fixture.button("Deactivate", fixture.row("owner")).props.disabled, true)
	fixture.edit("owner")
	assert.equal(fixture.role().props.disabled, true)
	assert.equal(fixture.active().props.disabled, true)
	assert.equal(fixture.route(routes.USER_MANAGEMENT_ROUTE).props.disabled, true)
	assert.equal(fixture.route(routes.USER_MANAGEMENT_ROUTE).props.checked, true)
	fixture.set("name", "Updated Owner Name")
	await fixture.save()
	assert.equal(fixture.requests.length, 1)
	const input = fixture.requests[0].input
	assert.equal(input.id, "owner")
	assert.equal(input.name, "Updated Owner Name")
	assert.equal(input.role, undefined)
	assert.equal(input.isSuspended, undefined)
	assert.equal(input.allowedRoutes, undefined)
	assert.ok(fixture.query.data[0].allowedRoutes.includes(routes.USER_MANAGEMENT_ROUTE))
})

test("a platform administrator editing itself retains platform routes as read-only permissions", async () => {
	const actor = user("platform", {
		isAdmin: true,
		isPlatformAdmin: true,
		companyId: null,
		role: "super_administrator",
		allowedRoutes: [...routes.APP_ROUTE_PATHS],
	})
	const fixture = mount({ actor })
	fixture.edit("platform")
	const platformRoute = routes.APP_ROUTE_PATHS.find(path => path.startsWith("/superadmin/"))
	assert.ok(platformRoute)
	assert.equal(fixture.route(platformRoute)?.props.checked, true)
	assert.equal(fixture.route(platformRoute)?.props.disabled, true)
	fixture.set("name", "Updated Platform Operator")
	await fixture.save()
	assert.equal(
		fixture.requests[0].input.allowedRoutes,
		undefined,
		"readonly platform grants must not be rewritten"
	)
	assert.deepEqual(
		[...fixture.query.data[0].allowedRoutes].sort(),
		[...routes.APP_ROUTE_PATHS].sort()
	)
})

test("editing a legacy read-only identity preserves its authority unless Admin is explicitly assigned", async () => {
	const legacy = user("legacy", {
		role: "super_administrator",
		isAdmin: false,
		allowedRoutes: [routes.DASHBOARD_ROUTE, "/accounting/sales-invoice"],
	})
	const untouched = mount({ accounts: [legacy] })
	untouched.edit("legacy")
	assert.match(text(untouched.dialog()), /legacy.*read.only/i)
	assert.equal(
		untouched.role().props.value,
		"legacy_readonly",
		"explicit Admin selection must differ from the legacy Select value"
	)
	untouched.set("name", "Updated Legacy Name")
	await untouched.save()
	assert.equal(untouched.requests[0].input.role, undefined)
	assert.equal(untouched.requests[0].input.isAdmin, undefined)
	assert.equal(untouched.requests[0].input.isSuspended, undefined)
	assert.equal(untouched.requests[0].input.allowedRoutes, undefined)
	const assigned = mount({ accounts: [legacy] })
	assigned.edit("legacy")
	assigned.setRole("super_administrator")
	await assigned.save()
	assert.equal(assigned.requests[0].input.role, "super_administrator")
	assert.deepEqual(
		[...assigned.requests[0].input.allowedRoutes].sort(),
		[...routes.COMPANY_ADMIN_APP_ROUTE_PATHS].sort()
	)
})

test("deactivation failure leaves its confirmation open and preserves all account records", async () => {
	const pending = deferred()
	const fixture = mount({ update: () => pending.promise })
	fixture.button("Deactivate", fixture.row("staff")).props.onClick()
	fixture.render()
	const confirm = fixture.button("Deactivate", fixture.confirmation())
	let prevented = false
	const saving = confirm.props.onClick({
		preventDefault() {
			prevented = true
		},
	})
	confirm.props.onClick({ preventDefault() {} })
	fixture.render()
	assert.equal(prevented, true, "the destructive dialog action must await the request")
	assert.ok(fixture.confirmation())
	fixture.confirmation().props.onOpenChange(false)
	fixture.render()
	assert.ok(fixture.confirmation(), "pending deactivation must not discard its confirmation")
	const cancel = nodes(fixture.confirmation()).find(node => node.type === "AlertDialogCancel")
	assert.equal(cancel?.props.disabled, true)
	assert.deepEqual(fixture.requests, [
		{ kind: "update", input: { id: "staff", isSuspended: true } },
	])
	pending.reject(new Error("The account could not be deactivated."))
	await saving
	await settle()
	fixture.render()
	assert.ok(fixture.confirmation())
	assert.equal(fixture.query.data.find(account => account.id === "staff").isSuspended, false)
	assert.ok(
		fixture.messages.some(
			([kind, message]) => kind === "error" && message.includes("could not be deactivated")
		)
	)
})

test("successful deactivation closes confirmation and uses a suspension update rather than deleting records", async () => {
	const fixture = mount()
	fixture.button("Deactivate", fixture.row("staff")).props.onClick()
	fixture.render()
	const confirmation = fixture.confirmation()
	assert.ok(confirmation)
	await fixture.button("Deactivate", confirmation).props.onClick({ preventDefault() {} })
	await settle()
	fixture.render()
	assert.equal(fixture.confirmation(), undefined)
	assert.deepEqual(fixture.requests, [
		{ kind: "update", input: { id: "staff", isSuspended: true } },
	])
	assert.deepEqual(
		fixture.query.data.map(account => account.id),
		["owner", "staff"]
	)
	assert.ok(fixture.messages.some(([kind]) => kind === "success"))
})

test("an Accountant cannot open create, edit or deactivation controls", () => {
	const fixture = mount({ actor: user("accountant"), accounts: [user("staff")] })
	assert.equal(fixture.button("Create Account").props.disabled, true)
	assert.equal(fixture.button("Edit", fixture.row("staff")).props.disabled, true)
	assert.equal(fixture.button("Deactivate", fixture.row("staff")).props.disabled, true)
	assert.equal(fixture.requests.length, 0)
})

test("company administrators cannot edit or deactivate a protected platform account", () => {
	const fixture = mount({
		accounts: [
			user("platform", { isPlatformAdmin: true, isAdmin: true, role: "super_administrator" }),
		],
	})
	assert.equal(fixture.button("Edit", fixture.row("platform")).props.disabled, true)
	assert.equal(fixture.button("Deactivate", fixture.row("platform")).props.disabled, true)
	assert.equal(fixture.requests.length, 0)
})

test("an invalid temporary password never creates an account or discards the entered identity", async () => {
	const fixture = mount()
	fixture.openCreate()
	fixture.fill()
	fixture.set("password", "short")
	await fixture.save()
	fixture.render()
	assert.equal(fixture.requests.length, 0)
	assert.ok(fixture.dialog())
	assert.equal(fixture.field("email").props.value, "  new.user@client.example  ")
	assert.equal(fixture.field("password").props.value, "short")
	const field = fixture.field("password")
	assert.equal(field.props["aria-invalid"], true)
	const explanation = nodes(fixture.dialog()).find(node => node.props?.id === "user-password-error")
	assert.ok(explanation)
	assert.ok(String(field.props["aria-describedby"]).split(/\s+/).includes(explanation.props.id))
	assert.match(text(explanation), /password/i)
})

function clientWorkspace(id, name, overrides = {}) {
	return {
		id,
		name,
		tradeName: null,
		tin: "123-456-789",
		isHome: false,
		isArchived: false,
		canEnter: false,
		onboardingFinished: true,
		role: null,
		...overrides,
	}
}
function firmDirectory(workspaces, overrides = {}) {
	return {
		homeCompanyId: "client-company",
		activeCompanyId: "client-company",
		canManage: true,
		workspaces,
		...overrides,
	}
}
const alpha = clientWorkspace("client-a", "Alpha Manufacturing")
const beta = clientWorkspace("client-b", "Beta Services", { tradeName: "Beta Shop" })

test("create starts unassigned and saves only explicitly chosen active client workspaces", async () => {
	const fixture = mount({
		workspaceState: {
			directory: firmDirectory([
				alpha,
				beta,
				clientWorkspace("client-company", "Home Firm", { isHome: true }),
				clientWorkspace("archived", "Archived Client", { isArchived: true }),
			]),
		},
	})
	fixture.openCreate()
	fixture.fill()
	assert.equal(fixture.client(alpha.name).props.checked, false)
	assert.equal(fixture.client(beta.name).props.checked, false)
	assert.equal(fixture.client("Home Firm"), undefined)
	assert.equal(fixture.client("Archived Client"), undefined)
	fixture.toggleClient(alpha.name, true)
	fixture.toggleClient(beta.name, true)
	assert.match(text(fixture.dialog()), /2 assigned/)
	await fixture.save()
	assert.deepEqual(fixture.requests[0].input.clientWorkspaceIds, [alpha.id, beta.id])
})

for (const unavailable of [{}, { isLoading: true }, { error: "Client directory unavailable." }]) {
	test(`an account can be created without clients while the directory is ${unavailable.isLoading ? "loading" : unavailable.error ? "unavailable" : "ready"}`, async () => {
		const fixture = mount({ workspaceState: { directory: firmDirectory([alpha]), ...unavailable } })
		fixture.openCreate()
		fixture.fill()
		assert.match(text(fixture.dialog()), /Client workspaces\s+Optional/)
		assert.match(text(fixture.dialog()), /can have no assigned clients/)
		await fixture.save()
		assert.equal(fixture.requests.length, 1)
		assert.equal(fixture.requests[0].kind, "create")
		assert.equal(Object.hasOwn(fixture.requests[0].input, "clientWorkspaceIds"), false)
	})
}

test("deselecting all clients permits account creation even if the client directory then fails", async () => {
	const fixture = mount({ workspaceState: { directory: firmDirectory([alpha]) } })
	fixture.openCreate()
	fixture.fill()
	fixture.toggleClient(alpha.name, true)
	fixture.toggleClient(alpha.name, false)
	fixture.workspace.error = "Unable to refresh clients."
	fixture.render()
	await fixture.save()
	assert.equal(fixture.requests.length, 1)
	assert.equal(Object.hasOwn(fixture.requests[0].input, "clientWorkspaceIds"), false)
})

test("client search matches legal names, trade names and TIN without changing selections", () => {
	const fixture = mount({ workspaceState: { directory: firmDirectory([alpha, beta]) } })
	fixture.openCreate()
	fixture.toggleClient(alpha.name, true)
	const search = () =>
		nodes(fixture.dialog()).find(node => node.props["aria-label"] === "Find a client to assign")
	search().props.onChange({ target: { value: "Beta Shop" } })
	fixture.render()
	assert.equal(fixture.client(alpha.name), undefined)
	assert.ok(fixture.client(beta.name))
	assert.match(text(fixture.dialog()), /1 assigned/)
	search().props.onChange({ target: { value: "123-456" } })
	fixture.render()
	assert.equal(fixture.client(alpha.name).props.checked, true)
	assert.ok(fixture.client(beta.name))
})

test("opening a different account resets client search so saved assignments stay visible", () => {
	const fixture = mount({
		accounts: [user("staff", { clientWorkspaceIds: [alpha.id] })],
		workspaceState: { directory: firmDirectory([alpha, beta]) },
	})
	fixture.openCreate()
	const search = nodes(fixture.dialog()).find(
		node => node.props["aria-label"] === "Find a client to assign"
	)
	search.props.onChange({ target: { value: "Beta Shop" } })
	fixture.render()
	assert.equal(fixture.client(alpha.name), undefined)
	fixture.dialog().props.onOpenChange(false)
	fixture.render()
	fixture.edit("staff")
	assert.equal(fixture.client(alpha.name).props.checked, true)
})

test("edit populates assigned clients but identity-only saves omit assignments", async () => {
	const fixture = mount({
		accounts: [
			user("staff", {
				clientWorkspaceIds: [alpha.id],
				clientWorkspaces: [{ ...alpha, role: "accountant" }],
			}),
		],
		workspaceState: { directory: firmDirectory([alpha, beta]) },
	})
	assert.match(text(fixture.row("staff")), /1 assigned client workspace/)
	fixture.edit("staff")
	assert.equal(fixture.client(alpha.name).props.checked, true)
	fixture.query.data.find(account => account.id === "staff").clientWorkspaceIds = [
		alpha.id,
		beta.id,
	]
	fixture.render()
	fixture.set("name", "Updated identity")
	await fixture.save()
	assert.equal(Object.hasOwn(fixture.requests[0].input, "clientWorkspaceIds"), false)
})

test("explicitly clearing all clients sends an empty replacement list", async () => {
	const fixture = mount({
		accounts: [user("staff", { clientWorkspaceIds: [alpha.id] })],
		workspaceState: { directory: firmDirectory([alpha]) },
	})
	fixture.edit("staff")
	fixture.toggleClient(alpha.name, false)
	await fixture.save()
	assert.deepEqual(fixture.requests[0].input.clientWorkspaceIds, [])
})

for (const unavailable of [{ isLoading: true }, { error: "Client directory is offline." }]) {
	test(`directory ${unavailable.isLoading ? "loading" : "failure"} preserves existing assignments on identity save`, async () => {
		const fixture = mount({
			accounts: [user("staff", { clientWorkspaceIds: [alpha.id] })],
			workspaceState: { directory: undefined, ...unavailable },
		})
		fixture.edit("staff")
		assert.match(text(fixture.dialog()), /1 assigned/)
		fixture.set("name", "Still assigned")
		await fixture.save()
		assert.equal(Object.hasOwn(fixture.requests[0].input, "clientWorkspaceIds"), false)
	})
}

test("a failed directory refresh blocks edited assignments and retains selections for retry", async () => {
	const fixture = mount({
		accounts: [user("staff", { clientWorkspaceIds: [alpha.id] })],
		workspaceState: { directory: firmDirectory([alpha, beta]) },
	})
	fixture.edit("staff")
	fixture.toggleClient(beta.name, true)
	fixture.workspace.error = "Unable to refresh clients."
	fixture.render()
	await fixture.save()
	fixture.render()
	assert.equal(fixture.requests.length, 0)
	assert.match(text(fixture.dialog()), /2 assigned/)
	assert.match(text(fixture.dialog()), /Reload client workspaces before saving assignment changes/)
	fixture.workspace.error = null
	fixture.render()
	assert.equal(fixture.client(beta.name).props.checked, true)
	await fixture.save()
	assert.deepEqual(fixture.requests[0].input.clientWorkspaceIds, [alpha.id, beta.id])
})

test("asynchronously loading a sole client never grants it or resets entered account details", async () => {
	const fixture = mount({ workspaceState: { directory: undefined, isLoading: true } })
	fixture.openCreate()
	fixture.fill()
	fixture.workspace.directory = firmDirectory([alpha])
	fixture.workspace.isLoading = false
	fixture.render()
	assert.equal(fixture.client(alpha.name).props.checked, false)
	assert.equal(fixture.field("name").props.value, "  New Accountant  ")
	await fixture.save()
	assert.equal(Object.hasOwn(fixture.requests[0].input, "clientWorkspaceIds"), false)
})

test("client-context administration cannot assign the firm's clients", async () => {
	const fixture = mount({
		workspaceState: { directory: firmDirectory([alpha], { activeCompanyId: alpha.id }) },
	})
	fixture.openCreate()
	fixture.fill()
	assert.equal(fixture.client(alpha.name), undefined)
	assert.match(text(fixture.dialog()), /switch to your home company using the client picker/)
	await fixture.save()
	assert.equal(Object.hasOwn(fixture.requests[0].input, "clientWorkspaceIds"), false)
})

for (const change of ["admin", "inactive"]) {
	test(`changing a pending Accountant to ${change} cannot grant selected client access`, async () => {
		const fixture = mount({ workspaceState: { directory: firmDirectory([alpha]) } })
		fixture.openCreate()
		fixture.fill()
		fixture.toggleClient(alpha.name, true)
		if (change === "admin") fixture.setRole("super_administrator")
		else fixture.setActive(false)
		await fixture.save()
		assert.equal(Object.hasOwn(fixture.requests[0].input, "clientWorkspaceIds"), false)
	})
}

test("unavailable saved client memberships are not silently dropped from assignment edits", async () => {
	const archived = clientWorkspace("archived", "Archived Client", { isArchived: true })
	const fixture = mount({
		accounts: [
			user("staff", {
				clientWorkspaceIds: [archived.id],
				clientWorkspaces: [{ ...archived, role: "accountant" }],
			}),
		],
		workspaceState: { directory: firmDirectory([alpha, archived]) },
	})
	fixture.edit("staff")
	assert.match(text(fixture.dialog()), /Archived Client/)
	fixture.toggleClient(alpha.name, true)
	await fixture.save()
	fixture.render()
	assert.equal(fixture.requests.length, 0)
	assert.match(text(fixture.dialog()), /Remove unavailable client workspaces/)
	fixture.button("Remove unavailable client Archived Client", fixture.dialog()).props.onClick()
	fixture.render()
	await fixture.save()
	assert.deepEqual(fixture.requests[0].input.clientWorkspaceIds, [alpha.id])
})

test("unverified saved assignments remain read-only and are omitted from identity updates", async () => {
	const fixture = mount({
		accounts: [user("staff", { clientWorkspaceIds: undefined })],
		workspaceState: { directory: firmDirectory([alpha]) },
	})
	fixture.edit("staff")
	assert.equal(fixture.client(alpha.name), undefined)
	assert.match(text(fixture.dialog()), /saved assignments could not be verified/)
	fixture.set("name", "Keep prior memberships")
	await fixture.save()
	assert.equal(Object.hasOwn(fixture.requests[0].input, "clientWorkspaceIds"), false)
})

test("successful create/update invalidate client directory and member summaries", async () => {
	const invalidated = []
	const mutation = options => options
	const hooks = load("apps/web/features/users/api/users.hooks.ts", {
		"@tanstack/react-query": {
			useMutation: mutation,
			useQuery: options => options,
			useQueryClient: () => ({ invalidateQueries: options => invalidated.push(options.queryKey) }),
		},
		"@/services/orpc/client": {
			orpc: {
				users: {
					key: () => ["users"],
					create: { mutationOptions: mutation },
					update: { mutationOptions: mutation },
				},
			},
		},
	})
	for (const makeMutation of [hooks.useCreateUserMutation, hooks.useUpdateUserMutation]) {
		invalidated.length = 0
		await makeMutation().onSuccess()
		assert.deepEqual(clone(invalidated), [
			["users"],
			["client-workspaces"],
			["client-workspace-members"],
		])
	}
})
