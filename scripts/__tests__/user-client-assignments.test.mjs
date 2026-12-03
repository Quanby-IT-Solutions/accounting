import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import { runInNewContext } from "node:vm"

test(
	"legacy platform client assignments are explicit, home-firm authorized, transactional and preserve other access roles",
	{ skip: !process.env.WORKSPACE_TEST_PGLITE_MODULE },
	async t => {
		const { PGlite } = await import(pathToFileURL(process.env.WORKSPACE_TEST_PGLITE_MODULE).href)
		const engine = new PGlite()
		t.after(() => engine.close())
		const require = createRequire(new URL("../../apps/backend/package.json", import.meta.url))
		const { drizzle } = require("drizzle-orm/pg-proxy"),
			{ getTableConfig } = require("drizzle-orm/pg-core")
		const schema = await import("../../packages/db/dist/schema.js")
		const roles = await import("../../packages/contracts/dist/app-roles.js"),
			routes = await import("../../packages/contracts/dist/app-routes.js")
		const quote = value => `"${value.replaceAll('"', '""')}"`
		for (const table of [
			schema.users,
			schema.companies,
			schema.branches,
			schema.accounts,
			schema.passwordHistory,
			schema.userPageAccess,
			schema.securityEvents,
			schema.sessions,
			schema.companyWorkspaceMemberships,
		]) {
			const config = getTableConfig(table)
			const columns = config.columns.map(
				column =>
					`${quote(column.name)} ${column.enumValues ? "text" : column.getSQLType()}${column.hasDefault && column.getSQLType().startsWith("timestamp") ? " DEFAULT now()" : ""}`
			)
			await engine.exec(`CREATE TABLE ${quote(config.name)} (${columns.join(",")})`)
		}
		let connection = engine
		const db = drizzle(async (sql, params) => {
			const result = await connection.query(sql, params, {
				parsers: { 1114: value => value, 1184: value => value },
			})
			return {
				rows: result.rows.map(row =>
					result.fields.map(field =>
						row[field.name] instanceof Date
							? row[field.name].toISOString().replace("T", " ").replace("Z", "")
							: row[field.name]
					)
				),
			}
		})
		db.transaction = async work =>
			engine.transaction(async tx => {
				connection = tx
				try {
					return await work(db)
				} finally {
					connection = engine
				}
			})
		const homeActor = {
			id: "firm-admin",
			companyId: "firm-a",
			role: "super_administrator",
			isAdmin: true,
			isSuspended: false,
			lockedAt: null,
			mustChangePassword: false,
			name: "Firm Admin",
		}
		let liveHomeActor = homeActor
		const effectiveActor = {
			...homeActor,
			homeCompanyId: "firm-a",
			companyId: "client-a",
			workspaceRole: "administrator",
			isClientWorkspace: true,
		}
		await db
			.insert(schema.users)
			.values({ ...homeActor, email: "admin@example.invalid", updatedAt: new Date() })
		await db.insert(schema.companies).values([
			{
				id: "ordinary-business",
				legalName: "Ordinary Business",
				workspaceType: "business",
				workspaceStatus: "active",
			},
			{
				id: "firm-a",
				legalName: "Firm A",
				workspaceType: "accounting_firm",
				workspaceStatus: "active",
			},
			{
				id: "firm-b",
				legalName: "Firm B",
				workspaceType: "accounting_firm",
				workspaceStatus: "active",
			},
			...[
				["client-a", "firm-a", "active"],
				["client-b", "firm-a", "active"],
				["client-old", "firm-a", "archived"],
				["foreign", "firm-b", "active"],
			].map(([id, parent, status]) => ({
				id,
				legalName: id,
				tradeName: id,
				managingFirmCompanyId: parent,
				workspaceType: "business",
				workspaceStatus: status,
			})),
		])
		await db.insert(schema.branches).values([
			{
				id: 11,
				companyId: "firm-a",
				code: "001",
				name: "Firm branch",
				isActive: true,
				status: "active",
			},
			{
				id: 22,
				companyId: "ordinary-business",
				code: "001",
				name: "Client branch",
				isActive: true,
				status: "active",
			},
		])
		const ts = require("typescript"),
			module = { exports: {} }
		const path = new URL(
			"../../apps/backend/src/modules/v1/users/users.service.ts",
			import.meta.url
		)
		const code = ts.transpileModule(readFileSync(path, "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				experimentalDecorators: true,
			},
		}).outputText
		runInNewContext(
			code,
			{
				module,
				exports: module.exports,
				Buffer,
				Date,
				require: name => {
					if (name === "@repo/db/client") return { createDBClient: () => db }
					if (name === "@repo/db/schema") return schema
					if (name === "@repo/contracts") return { ...roles, ...routes }
					if (name === "@repo/auth") return {}
					if (name === "@/common/security/actor-policy")
						return {
							requireHomeActor: async () => liveHomeActor,
							requireCurrentActor: async () => effectiveActor,
							isPlatformAdministrator: id => id === homeActor.id,
							isCompanyAdministrator: actor => Boolean(actor.companyId && actor.isAdmin),
							assertManagedCompanyUser: (actor, target) => {
								if (!actor.isAdmin || actor.companyId !== target.companyId)
									throw new Error("Company access denied")
							},
						}
					if (name === "@/common/security/password-breach-check") return {}
					if (name === "@/common/security/password-reset-rate-limit.exception") return {}
					if (name === "../../upload/upload-policy") return {}
					if (name === "../security-events/security-events.service")
						return { SecurityEventsService: class {} }
					if (name === "./email.service") return { EmailService: class {} }
					if (name === "./dto/register-account.dto") return {}
					return require(name)
				},
			},
			{ filename: fileURLToPath(path) }
		)
		const service = new module.exports.UsersService({}, { log: async () => {} })
		service.hashPassword = async () => "SYNTHETIC-HASH"
		service.assertPasswordPolicy = async () => {}
		let emails = 0
		service.issuePasswordResetLink = async () => {
			emails++
		} // No actual email provider is invoked.
		const input = {
			email: "accountant@example.invalid",
			name: "Accountant",
			role: "accountant",
			branchId: 11,
			password: "Synthetic-password-only",
			allowedRoutes: ["/dashboard"],
			restrictedRedirectPath: "/dashboard",
		}
		const created = await service.create(
			{ ...input, clientWorkspaceIds: ["client-a"] },
			homeActor.id
		)
		assert.equal(created.companyId, "firm-a")
		assert.deepEqual(JSON.parse(JSON.stringify(created.clientWorkspaceIds)), ["client-a"])
		assert.equal(created.clientWorkspaces[0].role, "accountant")
		assert.equal(created.clientWorkspaces[0].workspaceStatus, "active")
		const members = async userId =>
			(
				await engine.query(
					"SELECT company_id,role FROM company_workspace_memberships WHERE user_id=$1 ORDER BY company_id",
					[userId]
				)
			).rows
		await db.insert(schema.companyWorkspaceMemberships).values([
			{ companyId: "client-b", userId: created.id, role: "viewer", grantedByUserId: homeActor.id },
			{
				companyId: "foreign",
				userId: created.id,
				role: "accountant",
				grantedByUserId: homeActor.id,
			},
			{
				companyId: "client-a",
				userId: "other-user",
				role: "accountant",
				grantedByUserId: homeActor.id,
			},
		])
		await service.update(
			created.id,
			{ name: "Explicit clearing", clientWorkspaceIds: [] },
			homeActor.id
		)
		assert.deepEqual(await members(created.id), [
			{ company_id: "client-b", role: "viewer" },
			{ company_id: "foreign", role: "accountant" },
		])
		assert.deepEqual(await members("other-user"), [{ company_id: "client-a", role: "accountant" }])
		await service.update(created.id, { clientWorkspaceIds: ["client-a"] }, homeActor.id)
		await assert.rejects(
			service.update(
				created.id,
				{ name: "Must roll back", clientWorkspaceIds: ["client-b"] },
				homeActor.id
			),
			/different access role/
		)
		assert.equal((await service.findOne(created.id)).name, "Explicit clearing")
		assert.deepEqual(await members(created.id), [
			{ company_id: "client-a", role: "accountant" },
			{ company_id: "client-b", role: "viewer" },
			{ company_id: "foreign", role: "accountant" },
		])
		for (const clientWorkspaceIds of [
			["foreign"],
			["firm-a"],
			["client-old"],
			["client-a", "client-a"],
		])
			await assert.rejects(service.update(created.id, { clientWorkspaceIds }, homeActor.id))
		liveHomeActor = { ...homeActor, isAdmin: false }
		await assert.rejects(
			service.update(created.id, { clientWorkspaceIds: ["client-a"] }, homeActor.id)
		)
		liveHomeActor = homeActor
		await db.insert(schema.companyWorkspaceMemberships).values({
			companyId: "client-old",
			userId: created.id,
			role: "accountant",
			grantedByUserId: homeActor.id,
		})
		const reopened = await service.findOne(created.id)
		assert.deepEqual(JSON.parse(JSON.stringify(reopened.clientWorkspaceIds)).sort(), [
			"client-a",
			"client-old",
		])
		assert.equal(
			reopened.clientWorkspaces.find(client => client.id === "client-old").workspaceStatus,
			"archived"
		)
		assert.ok(!reopened.clientWorkspaceIds.includes("foreign"))
		const before = JSON.stringify(await members(created.id))
		// Omitted assignments retain all existing memberships, including archived/other-role grants.
		const savedEffective = effectiveActor.companyId
		effectiveActor.companyId = "firm-a"
		await service.update(created.id, { name: "Ordinary rename" }, homeActor.id)
		assert.equal(JSON.stringify(await members(created.id)), before)
		await assert.rejects(
			service.update(
				created.id,
				{ isSuspended: true, clientWorkspaceIds: ["client-a"] },
				homeActor.id
			),
			/active Accountant/
		)
		assert.equal((await service.findOne(created.id)).isSuspended, false)
		effectiveActor.companyId = savedEffective
		const beforeUsers = (await engine.query("SELECT count(*)::int n FROM users")).rows[0].n
		await assert.rejects(
			service.create(
				{ ...input, email: "bad@example.invalid", clientWorkspaceIds: ["foreign"] },
				homeActor.id
			)
		)
		assert.equal((await engine.query("SELECT count(*)::int n FROM users")).rows[0].n, beforeUsers)
		assert.equal(emails, 0)
		effectiveActor.companyId = "ordinary-business"
		liveHomeActor = { ...homeActor, companyId: "ordinary-business" }
		for (const [index, optionalAssignments] of [{}, { clientWorkspaceIds: [] }].entries()) {
			const unassigned = await service.create(
				{
					...input,
					branchId: 22,
					email: `unassigned-${index}@example.invalid`,
					...optionalAssignments,
				},
				homeActor.id
			)
			assert.equal(unassigned.companyId, "ordinary-business")
			assert.deepEqual(JSON.parse(JSON.stringify(unassigned.clientWorkspaceIds)), [])
			assert.deepEqual(await members(unassigned.id), [])
		}
		assert.ok(
			(
				await engine.query(
					"SELECT details FROM security_events WHERE details->>'action'='client_workspaces_updated'"
				)
			).rows.length >= 3
		)
	}
)
