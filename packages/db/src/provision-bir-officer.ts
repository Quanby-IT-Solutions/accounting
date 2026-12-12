import { randomUUID } from "node:crypto"
import { pathToFileURL } from "node:url"
import { hashPassword } from "better-auth/crypto"
import { Client } from "pg"

import { getPasswordPolicyErrors } from "@repo/contracts/password-policy"

import { databaseConnectionOptions } from "./connection-options.js"

type Environment = Record<string, string | undefined>
type Connection = Pick<Client, "connect" | "query" | "end">
type OfficerIdentity = { expectedDatabase: string; email: string; name: string }

function failure(code: string) {
	return Object.assign(new Error(code), { code })
}

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/

function validatedIdentity({ expectedDatabase, email, name }: OfficerIdentity): OfficerIdentity {
	email = email.trim().toLowerCase()
	name = name.trim()
	if (!IDENTIFIER.test(expectedDatabase))
		throw failure("BIR_OFFICER_DATABASE_CONFIRMATION_REQUIRED")
	if (
		!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
		email.length > 254 ||
		!name ||
		name.length > 200 ||
		/[\u0000-\u001f\u007f]/.test(name)
	)
		throw failure("BIR_OFFICER_IDENTITY_REQUIRED")
	return { expectedDatabase, email, name }
}

export function parseBirOfficerArguments(args: string[]): OfficerIdentity {
	const values = new Map<string, string>()
	for (let index = 0; index < args.length; index += 2) {
		const flag = args[index]!
		const value = args[index + 1]
		if (!["--expected-database", "--email", "--name"].includes(flag) || values.has(flag) || !value)
			throw failure("BIR_OFFICER_INVALID_ARGUMENTS")
		values.set(flag, value)
	}
	return validatedIdentity({
		expectedDatabase: values.get("--expected-database") ?? "",
		email: values.get("--email") ?? "",
		name: values.get("--name") ?? "",
	})
}

/** This operator command intentionally has no dotenv or application database fallback. */
export function resolveBirOfficerDatabase(environment: Environment, expectedDatabase: string) {
	let url: URL
	try {
		url = new URL(environment.DATABASE_URL ?? "")
	} catch {
		throw failure("BIR_OFFICER_LOCAL_DATABASE_REQUIRED")
	}
	if (
		!IDENTIFIER.test(expectedDatabase) ||
		!["postgres:", "postgresql:"].includes(url.protocol) ||
		!["localhost", "127.0.0.1", "[::1]", "postgres"].includes(url.hostname) ||
		url.pathname !== `/${expectedDatabase}` ||
		!url.username ||
		url.search ||
		url.hash
	)
		throw failure("BIR_OFFICER_LOCAL_DATABASE_REQUIRED")
	return databaseConnectionOptions(url.toString(), environment)
}

export async function readBirOfficerPassword(input: AsyncIterable<Buffer | string>) {
	const chunks: Buffer[] = []
	let length = 0
	for await (const chunk of input) {
		const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
		length += bytes.length
		if (length > 4096) throw failure("BIR_OFFICER_PASSWORD_POLICY")
		chunks.push(bytes)
	}
	const password = Buffer.concat(chunks, length)
		.toString("utf8")
		.replace(/\r?\n$/, "")
	if (/[\u0000-\u001f\u007f]/.test(password) || getPasswordPolicyErrors(password).length > 0)
		throw failure("BIR_OFFICER_PASSWORD_POLICY")
	return password
}

/** Create only an unassigned officer account. Account authority is configured separately. */
export async function provisionBirOfficer(
	client: Connection,
	identity: OfficerIdentity,
	password: string,
	environment: Environment,
	dependencies: { hash?: typeof hashPassword; createId?: typeof randomUUID } = {}
) {
	identity = validatedIdentity(identity)
	resolveBirOfficerDatabase(environment, identity.expectedDatabase)
	if (/[\u0000-\u001f\u007f]/.test(password) || getPasswordPolicyErrors(password).length > 0)
		throw failure("BIR_OFFICER_PASSWORD_POLICY")
	let transaction = false
	try {
		await client.connect()
		const {
			rows: [role],
		} = await client.query(`
			SELECT current_database() AS database_name, rolsuper, rolcreatedb, rolcreaterole
			FROM pg_catalog.pg_roles WHERE rolname=current_user
		`)
		if (
			role?.database_name !== identity.expectedDatabase ||
			role.rolsuper !== false ||
			role.rolcreatedb !== false ||
			role.rolcreaterole !== false
		)
			throw failure("BIR_OFFICER_DATABASE_CONFIRMATION_FAILED")

		const passwordHash = await (dependencies.hash ?? hashPassword)(password)
		const id = (dependencies.createId ?? randomUUID)()
		if ((environment.PLATFORM_ADMIN_USER_IDS ?? "").split(",").some(value => value.trim() === id))
			throw failure("BIR_OFFICER_ID_NOT_AVAILABLE")
		await client.query("BEGIN")
		transaction = true
		await client.query("SET LOCAL lock_timeout = '5s'")
		await client.query("SET LOCAL statement_timeout = '15s'")
		await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
			`bir-officer:${identity.email}`,
		])
		const existing = await client.query(
			"SELECT 1 FROM public.users WHERE lower(email)=$1 LIMIT 1",
			[identity.email]
		)
		if (existing.rows.length) throw failure("BIR_OFFICER_ACCOUNT_EXISTS")
		await client.query(
			`
			INSERT INTO public.users(
				id,email,name,fullname,role,"isAdmin",email_verified,company_id,branch_id,"officeId",
				must_change_password,password_expires_at,is_suspended,failed_login_count,locked_at
			) VALUES($1,$2,$3,$3,'accountant',false,true,NULL,NULL,NULL,true,NULL,false,0,NULL)`,
			[id, identity.email, identity.name]
		)
		await client.query(
			`
			INSERT INTO public.accounts(id,account_id,provider_id,user_id,password)
			VALUES($1,$2,'credential',$2,$3)`,
			[`${id}-credential`, id, passwordHash]
		)
		await client.query("INSERT INTO public.password_history(user_id,password_hash) VALUES($1,$2)", [
			id,
			passwordHash,
		])
		await client.query(
			`
			INSERT INTO public.audit_logs(company_id,action,module,entity_name,entity_id,activity,new_values)
			VALUES(NULL,'create','bir-monitoring','users',$1,'Provisioned dedicated BIR monitoring account',
				jsonb_build_object('operatorDatabaseRole',current_user,'role','accountant',
					'isAdmin',false,'companyAssigned',false,'grantAssigned',false,'mustChangePassword',true))`,
			[id]
		)
		await client.query("COMMIT")
		transaction = false
		return id
	} catch (error) {
		if (transaction) await client.query("ROLLBACK").catch(() => undefined)
		throw error
	} finally {
		await client.end().catch(() => undefined)
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		const identity = parseBirOfficerArguments(process.argv.slice(2))
		const options = resolveBirOfficerDatabase(process.env, identity.expectedDatabase)
		if (process.stdin.isTTY) throw failure("BIR_OFFICER_PASSWORD_STDIN_REQUIRED")
		const password = await readBirOfficerPassword(process.stdin)
		const id = await provisionBirOfficer(new Client(options), identity, password, process.env)
		console.log(id)
	} catch (error) {
		const code = error instanceof Error && "code" in error ? String(error.code) : ""
		console.error(
			`BIR officer provisioning failed (${/^BIR_OFFICER_[A-Z_]+$/.test(code) ? code : "BIR_OFFICER_PROVISION_FAILED"}).`
		)
		process.exitCode = 1
	}
}
