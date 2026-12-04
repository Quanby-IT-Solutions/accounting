import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const accounting = "apps/web/app/(site)/(workspace)/accounting"
const clone = value => JSON.parse(JSON.stringify(value))

// Execute the page's actual save handler with its UI/session dependencies supplied.
// This catches fields omitted from requests without duplicating form serialization.
function handler(path, name, context) {
	const filename = resolve(root, path)
	const source = ts.createSourceFile(
		filename,
		readFileSync(filename, "utf8"),
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TSX
	)
	let found
	function visit(node) {
		if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node
		ts.forEachChild(node, visit)
	}
	visit(source)
	assert.ok(found, `Missing actual page handler ${name}`)
	const compiled = ts.transpileModule(`${found.getText(source)}\n${name}`, {
		compilerOptions: { target: ts.ScriptTarget.ES2022 },
	}).outputText
	return vm.runInNewContext(compiled, { ...context, Error }, { filename })
}

function ui() {
	const changes = []
	return {
		changes,
		setter: key => value => changes.push([key, value]),
		toast: {
			success: message => changes.push(["success", message]),
			error: message => changes.push(["error", message]),
		},
	}
}

const userForm = {
	email: " user@example.test ",
	name: " User ",
	fullname: "   ",
	username: "",
	position: " ",
	role: "super_administrator",
	isActive: false,
	allowedRoutes: ["/dashboard"],
}

function userHandler(mutation, state) {
	return handler(`${accounting}/user-management/page.tsx`, "handleSave", {
		submitting: { current: false },
		canManageUsers: true,
		canCreateUsers: true,
		form: userForm,
		dialogMode: "edit",
		editingUserId: "user-1",
		users: [{ id: "user-1", role: "super_administrator" }],
		editingUser: { id: "user-1", role: "super_administrator" },
		editingEmail: { current: "original@example.test" },
		editingActive: { current: true },
		isSelf: false,
		roleChanged: false,
		routesChanged: false,
		branchChanged: false,
		workspaceReady: true,
		clientAssignmentsChanged: false,
		canAssignClients: false,
		clientAssignmentsKnown: true,
		legacyReadonly: false,
		grantableRoutes: ["/dashboard"],
		ACCOUNTANT_APP_ROUTE_PATHS: ["/dashboard"],
		COMPANY_ADMIN_APP_ROUTE_PATHS: ["/dashboard"],
		normalizeAllowedRoutes: routes => routes,
		DASHBOARD_ROUTE: "/dashboard",
		updateMutation: { mutateAsync: mutation },
		getErrorMessage: (error, fallback) => error.message || fallback,
		setDialogMode: state.setter("dialog"),
		setErrors: state.setter("errors"),
		setIsSubmitting: state.setter("pending"),
		toast: state.toast,
	})
}

test("User Management transmits explicit clears and updated status instead of omitting fields", async () => {
	const state = ui()
	let saved = { fullname: "Original", username: "original", position: "Clerk" }
	await userHandler(async payload => {
		saved = { ...saved, ...clone(payload) }
	}, state)()
	assert.equal(saved.fullname, "")
	assert.equal(saved.username, "")
	assert.equal(saved.position, "")
	assert.equal(saved.name, "User")
	assert.equal(saved.email, "user@example.test")
	assert.equal(saved.isSuspended, true)
	assert.equal(Object.hasOwn(saved, "userType"), false)
	assert.equal(Object.hasOwn(saved, "role"), false, "identity edits preserve an unchanged role")
	assert.ok(state.changes.some(([key, value]) => key === "dialog" && value === null))
})

test("User Management keeps the editor open when persistence fails", async () => {
	const state = ui()
	await userHandler(async () => {
		throw new Error("Database unavailable")
	}, state)()
	assert.ok(
		state.changes.some(([key, value]) => key === "error" && value === "Database unavailable")
	)
	assert.ok(
		state.changes.some(([key, value]) => key === "errors" && value.form === "Database unavailable")
	)
	assert.ok(!state.changes.some(([key, value]) => key === "dialog" && value === null))
	assert.equal(state.changes.at(-1)[0], "pending")
	assert.equal(state.changes.at(-1)[1], false)
})
