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

function supplierHandler(mutation, state, name = "Updated Supplier") {
	return handler(
		"apps/web/app/(site)/(workspace)/shared/suppliers-directory/page.tsx",
		"handleSubmit",
		{
			form: {
				name,
				tin: "",
				philgepsNo: " ",
				address: "",
				contactPerson: "",
				contactNo: "",
				email: "",
				category: "",
				status: "Blacklisted",
				notes: "",
				taxpayerClassification: "",
				vatRegistration: "",
				atc: "",
				taxTypeCode: "",
			},
			editingId: 7,
			savedSupplierId: { current: 7 },
			savePendingRef: { current: false },
			pendingDocument: null,
			setSavePending() {},
			refetch: async () => {},
			getApiErrorMessage: (error, fallback) => error.message || fallback,
			updateMutation: { mutateAsync: mutation },
			setFormError: state.setter("error"),
			setFormOpen: state.setter("dialog"),
		}
	)
}

test("Supplier edit sends cleared directory fields and Blacklisted status to the server", async () => {
	const state = ui()
	let sent
	await supplierHandler(async payload => {
		sent = clone(payload)
	}, state)()
	assert.equal(sent.id, 7)
	assert.equal(sent.name, "Updated Supplier")
	assert.equal(sent.status, "Blacklisted")
	for (const key of [
		"tin",
		"philgepsNo",
		"address",
		"contactPerson",
		"contactNo",
		"email",
		"category",
		"notes",
		"taxpayerClassification",
		"vatRegistration",
		"atc",
		"taxTypeCode",
	])
		assert.equal(sent[key], "", `The clear for ${key} must survive JSON serialization`)
	assert.ok(state.changes.some(([key, value]) => key === "dialog" && value === false))
})

test("Supplier failure displays the server error and preserves the open draft", async () => {
	const state = ui()
	await supplierHandler(async () => {
		throw new Error("Supplier update failed")
	}, state)()
	assert.deepEqual(state.changes, [
		["error", ""],
		["error", "Supplier update failed"],
	])
})

test("Supplier required-name validation prevents a mutation", async () => {
	const state = ui()
	await supplierHandler(async () => assert.fail("Must not save blank name"), state, " ")()
	assert.deepEqual(state.changes, [["error", "Supplier name is required."]])
})

test("Task edit explicitly clears optional names, dates, details, and notes", async () => {
	const state = ui()
	let sent
	await handler(`${accounting}/task-manager/page.tsx`, "handleEdit", {
		editDraft: {
			title: " Updated task ",
			category: "Other",
			assignedTo: "",
			assignedBy: " ",
			priority: "Low",
			deadline: "",
			startDate: "",
			description: "",
			relatedModule: "",
			notes: "",
		},
		editingTaskId: 9,
		updateTaskMutation: {
			mutateAsync: async payload => {
				sent = clone(payload)
			},
		},
		setFormError: state.setter("error"),
		setIsEditOpen: state.setter("dialog"),
		setEditingTaskId: state.setter("id"),
		toast: state.toast,
	})()
	assert.equal(sent.title, "Updated task")
	for (const key of [
		"assigneeName",
		"assignedByName",
		"dueDate",
		"startDate",
		"description",
		"sourceModule",
		"notes",
	])
		assert.equal(sent[key], "", `The clear for ${key} must survive JSON serialization`)
	assert.ok(state.changes.some(([key, value]) => key === "dialog" && value === false))
})

test("Task template edit clears description while retaining the optional generated code", async () => {
	const state = ui()
	let sent
	await handler(`${accounting}/task-manager/page.tsx`, "handleEditTemplate", {
		editTemplateDraft: {
			templateCode: "",
			templateName: " Template ",
			category: "Other",
			defaultPriority: "Low",
			estimatedDays: "3",
			description: "",
			status: "Inactive",
		},
		editingTemplateId: 3,
		updateTemplateMutation: {
			mutateAsync: async payload => {
				sent = clone(payload)
			},
		},
		setTemplateFormError: state.setter("error"),
		setIsEditTemplateOpen: state.setter("dialog"),
		setEditingTemplateId: state.setter("id"),
		toast: state.toast,
	})()
	assert.equal(sent.description, "")
	assert.equal(sent.status, "Inactive")
	assert.equal(sent.templateName, "Template")
	assert.equal(Object.hasOwn(sent, "templateCode"), false)
})

test("Supplier mutations await invalidation of the actual ORPC list/detail query keys", async () => {
	const source = readFileSync(
		resolve(root, "apps/web/features/gam/suppliers/api/use-suppliers.ts"),
		"utf8"
	)
	const queries = []
	const invalidations = []
	let release
	const pending = new Promise(resolve => {
		release = resolve
	})
	const operation = name => ({
		key: () => [["suppliers", name]],
		queryOptions: ({ input }) => ({ queryKey: [["suppliers", name], { input }] }),
		mutationOptions: () => ({}),
	})
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(source, {
			compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
		}).outputText,
		{
			module,
			exports: module.exports,
			require(name) {
				if (name === "@/core/lib/api-error") return { getApiErrorMessage: error => error.message }
				if (name === "@tanstack/react-query")
					return {
						useQuery: options => {
							queries.push(options)
							return options
						},
						useMutation: options => options,
						useQueryClient: () => ({
							invalidateQueries: input => {
								invalidations.push(input)
								return pending
							},
						}),
					}
				if (name === "@/services/orpc/client")
					return {
						orpc: {
							suppliers: Object.fromEntries(
								["list", "get", "create", "update", "delete"].map(name => [name, operation(name)])
							),
						},
					}
				throw new Error(`Unexpected import ${name}`)
			},
		}
	)
	const api = module.exports
	api.useSuppliersQuery({ status: "Blacklisted" })
	api.useSupplierQuery(7)
	let settled = false
	const result = api
		.useUpdateSupplierMutation()
		.onSuccess()
		.then(() => {
			settled = true
		})
	await Promise.resolve()
	assert.equal(settled, false)
	assert.deepEqual(clone(invalidations), [
		{ queryKey: clone(queries[0].queryKey.slice(0, 1)) },
		{ queryKey: clone(queries[1].queryKey.slice(0, 1)) },
	])
	release()
	await result
	assert.equal(settled, true)
})

function discountHandler(mutation, state, patch = {}) {
	const path = `${accounting}/discounts/page.tsx`
	return handler(path, "handleSubmit", {
		formState: {
			salesInvoiceId: "10",
			discountType: "senior_citizen",
			rate: "0.2",
			amount: "200",
			beneficiaryName: "",
			beneficiaryIdNo: "OSCA-123",
			referenceNo: "",
			beneficiaryEvidence: "",
			discountBasis: "",
			notes: "",
			...patch,
		},
		editingId: 9,
		parseNumeric: handler(path, "parseNumeric", {}),
		qualifiedIdRequiredDiscountTypes: [
			"senior_citizen",
			"pwd",
			"national_athlete_coach",
			"solo_parent",
		],
		updateMutation: { mutateAsync: mutation },
		setFormError: state.setter("error"),
		setIsModalOpen: state.setter("dialog"),
		setEditingId: state.setter("id"),
		setFormState: state.setter("form"),
		EMPTY_FORM: {},
	})
}

test("Discount edit sends explicit clears for notes, optional references, and benefit details", async () => {
	const state = ui()
	let sent
	await discountHandler(async payload => {
		sent = clone(payload)
	}, state)()
	for (const key of [
		"beneficiaryName",
		"referenceNo",
		"beneficiaryEvidence",
		"discountBasis",
		"notes",
	])
		assert.equal(sent[key], "", `The clear for ${key} must survive JSON serialization`)
	assert.equal(sent.beneficiaryIdNo, "OSCA-123")
	assert.ok(state.changes.some(([key, value]) => key === "dialog" && value === false))
})

test("Discount edit hydrates saved notes and separate ID/reference values", () => {
	const state = ui()
	handler(`${accounting}/discounts/page.tsx`, "openEditModal", {
		discounts: [
			{
				id: 9,
				salesInvoiceId: 10,
				discountType: "senior_citizen",
				rate: "0.2",
				amount: "200",
				beneficiaryIdNo: "OSCA-123",
				referenceNo: "APPROVAL-456",
				notes: "Saved notes",
			},
		],
		normalizeDiscountType: value => value,
		setFormError: state.setter("error"),
		setEditingId: state.setter("id"),
		setFormState: state.setter("form"),
		setIsModalOpen: state.setter("dialog"),
	})(9)
	const form = state.changes.find(([key]) => key === "form")[1]
	assert.equal(form.notes, "Saved notes")
	assert.equal(form.beneficiaryIdNo, "OSCA-123")
	assert.equal(form.referenceNo, "APPROVAL-456")
})

test("Discount validation still requires a statutory ID even when optional approval is provided", async () => {
	const state = ui()
	await discountHandler(async () => assert.fail("Must not save without statutory ID"), state, {
		beneficiaryIdNo: "",
		referenceNo: "APPROVAL-456",
	})()
	assert.deepEqual(state.changes, [
		["error", null],
		["error", "Qualified discounts require an ID/reference number."],
	])
})

test("Discount failed saves preserve the editor and report the failure", async () => {
	const state = ui()
	await discountHandler(async () => {
		throw new Error("Discount update failed")
	}, state)()
	assert.deepEqual(state.changes, [
		["error", null],
		["error", "Discount update failed"],
	])
})
