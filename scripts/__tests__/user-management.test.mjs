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

function loadUserHooks(queryClient) {
	const mutation = options => options
	return load("apps/web/features/users/api/users.hooks.ts", {
		"@tanstack/react-query": {
			useMutation: mutation,
			useQuery: options => options,
			useQueryClient: () => queryClient,
		},
		"@/services/orpc/client": {
			orpc: {
				users: {
					key: () => ["users"],
					list: {
						queryOptions: options => ({
							...options,
							queryKey: [["users", "list"], { input: options.input }],
						}),
					},
					create: { mutationOptions: mutation },
					update: { mutationOptions: mutation },
				},
			},
		},
	})
}

function mount({
	actor = user("owner"),
	accounts = [user("staff")],
	create,
	update,
	queryError,
	invalidate,
	workspaceState = {},
} = {}) {
	const contexts = new Map()
	let active, tree
	const messages = [],
		requests = []
	const query = {
		data: [actor, ...accounts],
		isLoading: false,
		isFetching: false,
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
	const userHooks = loadUserHooks({
		setQueryData(key, updater) {
			assert.deepEqual(clone(key), [["users", "list"], { input: {} }])
			const next = updater(query.data)
			if (next !== undefined) query.data = next
		},
		invalidateQueries: options => invalidate?.(options, query),
	})
	function mutation(kind, handler) {
		const options =
			kind === "create" ? userHooks.useCreateUserMutation() : userHooks.useUpdateUserMutation()
		return {
			isPending: false,
			async mutateAsync(input) {
				requests.push({ kind, input: clone(input) })
				this.isPending = true
				try {
					const created = handler
						? await handler(input)
						: user(kind === "create" ? "created-user" : input.id, input)
					await options.onSuccess(created)
					return created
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
			"../components/record-pagination": load(
				"apps/web/app/(site)/(workspace)/accounting/components/record-pagination.tsx",
				{ react: hooks }
			),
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
		filters() {
			return {
				search: nodes(tree).find(node => node.props?.id === "user-search").props.value,
				role: nodes(tree).find(
					node =>
						node.type === "Select" &&
						nodes(node).some(child => child.props?.id === "user-role-filter")
				).props.value,
				status: nodes(tree).find(
					node =>
						node.type === "Select" &&
						nodes(node).some(child => child.props?.id === "user-status-filter")
				).props.value,
			}
		},
		setFilters({ search = "", role = "all", status = "all" }) {
			nodes(tree)
				.find(node => node.props?.id === "user-search")
				.props.onChange({ target: { value: search } })
			for (const [id, value] of [
				["user-role-filter", role],
				["user-status-filter", status],
			])
				nodes(tree)
					.find(node => node.type === "Select" && nodes(node).some(child => child.props?.id === id))
					.props.onValueChange(value)
			render()
			render()
		},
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
		canManage: true,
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
				clientWorkspace("client-company", "Home Firm", { isHome: true, canManage: false }),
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

for (const operation of ["create", "update"]) {
	test(`${operation} offers only managed clients for staff assignment and saves an ordinary assignment payload`, async () => {
		const personal = clientWorkspace("personal-root", "Independently Owned Business", {
			canManage: false,
			canEnter: true,
			role: "administrator",
		})
		const unverified = clientWorkspace("unverified-client", "Unverified Management", {
			canManage: undefined,
		})
		const fixture = mount({
			workspaceState: { directory: firmDirectory([alpha, personal, unverified]) },
		})
		if (operation === "create") {
			fixture.openCreate()
			fixture.fill()
		} else fixture.edit("staff")
		assert.ok(fixture.client(alpha.name), "a valid managed client must remain assignable")
		assert.equal(fixture.client(personal.name), undefined)
		assert.equal(fixture.client(unverified.name), undefined)
		fixture.toggleClient(alpha.name, true)
		await fixture.save()
		fixture.render()
		assert.equal(fixture.requests.length, 1)
		const { kind, input } = fixture.requests[0]
		assert.equal(kind, operation)
		assert.deepEqual(input.clientWorkspaceIds, [alpha.id])
		assert.deepEqual(
			Object.keys(input).sort(),
			(operation === "create"
				? [
						"email",
						"password",
						"name",
						"position",
						"role",
						"isSuspended",
						"allowedRoutes",
						"restrictedRedirectPath",
						"clientWorkspaceIds",
					]
				: [
						"id",
						"name",
						"fullname",
						"username",
						"position",
						"restrictedRedirectPath",
						"clientWorkspaceIds",
					]
			).sort(),
			"staff assignment must not add recovery credentials or tenant overrides"
		)
		assert.equal(fixture.dialog(), undefined, "a valid managed-client assignment must save")
		assert.ok(fixture.messages.some(([kind]) => kind === "success"))
		assert.ok(!fixture.messages.some(([kind]) => kind === "error"))
	})
}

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
	const hooks = loadUserHooks({
		setQueryData: () => {},
		invalidateQueries: options => invalidated.push(options.queryKey),
	})
	for (const makeMutation of [hooks.useCreateUserMutation, hooks.useUpdateUserMutation]) {
		invalidated.length = 0
		await makeMutation().onSuccess(user("created-user"))
		assert.deepEqual(clone(invalidated), [
			["users"],
			["client-workspaces"],
			["client-workspace-members"],
		])
	}
})

test("successful create clears every directory filter and shows the returned account", async () => {
	const fixture = mount()
	fixture.setFilters({ search: "unrelated old search", role: "admin", status: "inactive" })
	assert.match(text(fixture.render()), /0 of 2 accounts match/)
	fixture.openCreate()
	fixture.fill()
	await fixture.save()
	fixture.render()
	assert.deepEqual(fixture.filters(), { search: "", role: "all", status: "all" })
	assert.equal(fixture.dialog(), undefined)
	const rows = nodes(fixture.render(), true).filter(node => node.type === "TableRow" && node.key)
	assert.match(text(rows[0]), /new.user@client.example/)
	assert.match(text(fixture.render()), /3 of 3 accounts match/)
	assert.equal(fixture.query.data[0].id, "created-user")
})

test("successful create returns a paginated directory to its first page", async () => {
	const fixture = mount({
		accounts: Array.from({ length: 15 }, (_, index) => user(`staff-${index}`)),
	})
	fixture.button("Next").props.onClick()
	fixture.render()
	assert.equal(fixture.button("Previous").props.disabled, false)
	fixture.openCreate()
	fixture.fill()
	await fixture.save()
	fixture.render()
	fixture.render()
	assert.equal(fixture.button("Previous").props.disabled, true)
	const rows = nodes(fixture.render(), true).filter(node => node.type === "TableRow" && node.key)
	assert.match(text(rows[0]), /new.user@client.example/)
	assert.equal(rows.length, 10)
})

test("failed create preserves search, role and status filters", async () => {
	const fixture = mount({
		create: async () => {
			throw new Error("Create rejected.")
		},
	})
	const filters = { search: "prior search", role: "admin", status: "inactive" }
	fixture.setFilters(filters)
	fixture.openCreate()
	fixture.fill()
	await fixture.save()
	fixture.render()
	assert.deepEqual(fixture.filters(), filters)
	assert.ok(fixture.dialog())
	assert.equal(fixture.query.data.length, 2)
	assert.ok(!fixture.messages.some(([kind]) => kind === "success"))
})

test("a committed account remains visible with a refresh-error banner rather than a save failure", async () => {
	const fixture = mount({
		invalidate: async (options, query) => {
			if (options.queryKey[0] === "users") {
				query.isError = true
				query.error = new Error("Directory refresh is temporarily unavailable.")
				throw query.error
			}
		},
	})
	fixture.setFilters({ search: "hidden", role: "admin", status: "inactive" })
	fixture.openCreate()
	fixture.fill()
	await fixture.save()
	const tree = fixture.render()
	assert.equal(fixture.dialog(), undefined)
	assert.match(text(tree), /new.user@client.example/)
	assert.ok(
		nodes(tree).some(
			node =>
				node.props?.role === "alert" &&
				text(node).includes("Directory refresh is temporarily unavailable.")
		)
	)
	assert.ok(fixture.button("Try again"))
	assert.ok(fixture.messages.some(([kind]) => kind === "success"))
	assert.ok(!fixture.messages.some(([kind]) => kind === "error"))
	assert.deepEqual(fixture.filters(), { search: "", role: "all", status: "all" })
})

test("directory refresh is explicit and count reflects filters without hiding the total", async () => {
	const fixture = mount()
	let refreshes = 0
	fixture.query.refetch = async () => {
		refreshes++
		return fixture.query
	}
	fixture.setFilters({ search: "staff@client.example" })
	assert.match(text(fixture.render()), /1 of 2 accounts match/)
	fixture.button("Refresh users").props.onClick()
	assert.equal(refreshes, 1)
	assert.equal(fixture.filters().search, "staff@client.example")
	fixture.query.isFetching = true
	fixture.render()
	assert.equal(fixture.button("Refresh users").props.disabled, true)
})

test("users queries refresh on revisit and window focus instead of retaining a fresh minute-old list", () => {
	const hooks = loadUserHooks({})
	for (const role of [undefined, "accountant"]) {
		const query = hooks.useUsersQuery(role)
		assert.deepEqual(clone(query.input), role ? { role } : {})
		assert.equal(query.staleTime, 0)
		assert.equal(query.refetchOnMount, "always")
		assert.equal(query.refetchOnWindowFocus, "always")
	}
})

function cachedUsers(initial) {
	const entries = new Map(initial.map(([key, value]) => [JSON.stringify(key), value]))
	const writes = [],
		invalidated = []
	return {
		entries,
		writes,
		invalidated,
		setQueryData(key, updater) {
			writes.push(clone(key))
			const cacheKey = JSON.stringify(key)
			const next = updater(entries.get(cacheKey))
			if (next !== undefined) entries.set(cacheKey, next)
		},
		invalidateQueries(options) {
			invalidated.push(clone(options.queryKey))
		},
	}
}
const defaultUsersKey = [["users", "list"], { input: {} }]
const accountantUsersKey = [["users", "list"], { input: { role: "accountant" } }]

test("create inserts only the returned server record into the matching default list, newest first and deduplicated", async () => {
	const prior = user("created-user", { name: "Old cached name" })
	const roleCache = [user("staff")]
	const queryClient = cachedUsers([
		[defaultUsersKey, [user("owner"), prior, user("staff")]],
		[accountantUsersKey, roleCache],
	])
	const hooks = loadUserHooks(queryClient)
	const created = user("created-user", {
		name: "Server confirmed name",
		fullname: "Server confirmed full name",
		username: "canonical-user",
		createdAt: "2026-11-09T04:00:00Z",
		clientWorkspaceIds: ["assigned-client"],
	})
	await hooks.useCreateUserMutation().onSuccess(created)
	const cached = queryClient.entries.get(JSON.stringify(defaultUsersKey))
	assert.equal(
		cached[0],
		created,
		"retain the actual returned record without constructing defaults"
	)
	assert.deepEqual(clone(cached.map(row => row.id)), ["created-user", "owner", "staff"])
	assert.equal(queryClient.entries.get(JSON.stringify(accountantUsersKey)), roleCache)
	assert.deepEqual(queryClient.writes, [defaultUsersKey])
	const newer = user("newer")
	await hooks.useCreateUserMutation().onSuccess(newer)
	assert.deepEqual(
		clone(queryClient.entries.get(JSON.stringify(defaultUsersKey)).map(row => row.id)),
		["newer", "created-user", "owner", "staff"]
	)
})

test("a late company-A create cannot enter the current company-B default list or any role cache", async () => {
	const companyB = [
		user("owner-b", { companyId: "company-b" }),
		user("staff-b", { companyId: "company-b" }),
	]
	const companyA = [user("staff-a", { companyId: "company-a" })]
	const queryClient = cachedUsers([
		[defaultUsersKey, companyB],
		[accountantUsersKey, companyA],
	])
	await loadUserHooks(queryClient)
		.useCreateUserMutation()
		.onSuccess(user("late-a", { companyId: "company-a" }))
	assert.equal(queryClient.entries.get(JSON.stringify(defaultUsersKey)), companyB)
	assert.equal(queryClient.entries.get(JSON.stringify(accountantUsersKey)), companyA)
	assert.ok([...queryClient.entries.values()].every(rows => !rows.some(row => row.id === "late-a")))
	assert.deepEqual(queryClient.invalidated, [
		["users"],
		["client-workspaces"],
		["client-workspace-members"],
	])
})

test("create does not seed a missing, empty, unscoped or differently scoped default cache", async () => {
	for (const current of [
		undefined,
		[],
		[user("unscoped", { companyId: null })],
		[user("other", { companyId: "other-company" })],
	]) {
		const queryClient = cachedUsers(current === undefined ? [] : [[defaultUsersKey, current]])
		await loadUserHooks(queryClient).useCreateUserMutation().onSuccess(user("created-user"))
		assert.equal(queryClient.entries.get(JSON.stringify(defaultUsersKey)), current)
		assert.equal(queryClient.invalidated.length, 3)
	}
	const current = [user("owner")]
	const queryClient = cachedUsers([[defaultUsersKey, current]])
	await loadUserHooks(queryClient)
		.useCreateUserMutation()
		.onSuccess(user("unscoped-create", { companyId: null }))
	assert.equal(queryClient.entries.get(JSON.stringify(defaultUsersKey)), current)
})

test("create publishes its scoped result immediately and awaits invalidations without rejecting a committed save", async () => {
	const pending = deferred()
	const queryClient = cachedUsers([[defaultUsersKey, [user("owner")]]])
	queryClient.invalidateQueries = options =>
		options.queryKey[0] === "users"
			? pending.promise
			: Promise.reject(new Error("Related summary refresh failed."))
	const created = user("created-user")
	let finished = false
	const operation = loadUserHooks(queryClient)
		.useCreateUserMutation()
		.onSuccess(created)
		.then(() => {
			finished = true
		})
	await settle()
	assert.equal(queryClient.entries.get(JSON.stringify(defaultUsersKey))[0], created)
	assert.equal(finished, false, "the mutation must await the directory refresh")
	pending.reject(new Error("Directory refresh failed."))
	await operation
	assert.equal(finished, true)
	assert.equal(queryClient.entries.get(JSON.stringify(defaultUsersKey))[0], created)
})
