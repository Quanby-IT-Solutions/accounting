import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import { runInNewContext } from "node:vm"

test("all financial statement controller actions require the Financial Statements page grant", () => {
	const backendRequire = createRequire(new URL("../../apps/backend/package.json", import.meta.url))
	const ts = backendRequire("typescript")
	const load = (url, require) => {
		const module = { exports: {} }
		const code = ts.transpileModule(readFileSync(url, "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				experimentalDecorators: true,
			},
		}).outputText
		runInNewContext(
			code,
			{ module, exports: module.exports, require },
			{ filename: fileURLToPath(url) }
		)
		return module.exports
	}
	const permission = load(
		new URL("../../apps/backend/src/common/security/require-any-page.ts", import.meta.url),
		backendRequire
	)
	const { FinancialStatementsController } = load(
		new URL(
			"../../apps/backend/src/modules/v1/financial-statements/financial-statements.controller.ts",
			import.meta.url
		),
		name => {
			if (name === "@orpc/nest") return { Implement: () => () => {} }
			if (name === "@orpc/server") return {}
			if (name === "@thallesp/nestjs-better-auth") return { Session: () => () => {} }
			if (name === "@/common/security/require-any-page") return permission
			if (name === "@/common/security/orpc-http-error") return {}
			if (name === "@/config/api-versions.config") return { v1: { financialStatements: {} } }
			if (name === "./financial-statements.service") return {}
			return backendRequire(name)
		}
	)
	const required = Reflect.getMetadata(
		permission.REQUIRED_PAGE_ACCESS,
		FinancialStatementsController
	)
	assert.deepEqual(JSON.parse(JSON.stringify(required)), {
		routes: ["/accounting/financial-statements"],
	})
	for (const action of [
		"list",
		"get",
		"generate",
		"preview",
		"previewDocument",
		"review",
		"approve",
		"reopen",
		"archive",
		"annotate",
		"export",
		"previewExport",
	])
		assert.equal(typeof FinancialStatementsController.prototype[action], "function")
})

test(
	"financial previews isolate company ledger balances even when the selected/comparative periods are legacy global labels",
	{
		skip: !process.env.WORKSPACE_TEST_PGLITE_MODULE,
	},
	async t => {
		const { PGlite } = await import(pathToFileURL(process.env.WORKSPACE_TEST_PGLITE_MODULE).href)
		const engine = new PGlite()
		t.after(() => engine.close())
		await engine.exec(`
	 CREATE TABLE gl_periods(id int PRIMARY KEY,company_id text,fiscal_year text,period_no int,label text,status text,closed_at timestamp,closed_by_id text,created_at timestamp,updated_at timestamp);
	 CREATE TABLE gl_journal_entries(id int PRIMARY KEY,company_id text,period text,fiscal_year text,status text);
	 CREATE TABLE gl_journal_entry_lines(id int PRIMARY KEY,entry_id int,line_no int,account_id int,debit_amount numeric,credit_amount numeric);
	 CREATE TABLE finance_chart_accounts(id int PRIMARY KEY,account_code text,title text,classification text,normal_balance text);
	 CREATE TABLE companies(id text PRIMARY KEY,legal_name text,trade_name text,tin text,business_address text);
	 INSERT INTO gl_periods(id,company_id,fiscal_year,period_no,label,status) VALUES
	  (1,NULL,'2026',1,'January 2026','Open'),(2,NULL,'2026',2,'February 2026','Open'),
	  (3,'company-a','2026',3,'March 2026','Open'),(4,'company-b','2026',1,'Foreign period label','Open');
	 INSERT INTO finance_chart_accounts VALUES(1,'1000','Cash','asset','debit'),(2,'4000','Service Income','income','credit');
	 INSERT INTO companies VALUES('company-a','Company A','A','123456789','City A'),('company-b','Company B','B','987654321','City B');
	`)
		const entries = [
			[1, "company-a", "January 2026", "Posted", 100],
			[2, "company-a", "February 2026", "Posted", 50],
			[3, "company-b", "February 2026", "Posted", 9000],
			[4, null, "February 2026", "Posted", 7000],
			[5, "company-a", "February 2026", "Draft", 200],
			[6, "company-a", "March 2026", "Posted", 500],
			[7, "company-a", "Foreign period label", "Posted", 600],
		]
		for (const [id, company, period, status, amount] of entries) {
			await engine.query("INSERT INTO gl_journal_entries VALUES($1,$2,$3,'2026',$4)", [
				id,
				company,
				period,
				status,
			])
			await engine.query(
				"INSERT INTO gl_journal_entry_lines VALUES($1,$2,1,1,$3,0),($4,$2,2,2,0,$3)",
				[id * 2, id, amount, id * 2 + 1]
			)
		}
		const backendRequire = createRequire(
			new URL("../../apps/backend/package.json", import.meta.url)
		)
		const { drizzle } = backendRequire("drizzle-orm/pg-proxy")
		const statements = []
		const db = drizzle(async (sql, params) => {
			statements.push({ sql, params })
			const result = await engine.query(sql, params)
			return { rows: result.rows.map(row => result.fields.map(field => row[field.name])) }
		})
		const schema = await import("../../packages/db/dist/schema.js")
		const ts = backendRequire("typescript")
		const module = { exports: {} }
		const servicePath = new URL(
			"../../apps/backend/src/modules/v1/financial-statements/financial-statements.service.ts",
			import.meta.url
		)
		const code = ts.transpileModule(readFileSync(servicePath, "utf8"), {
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
					if (name === "@/common/security/workspace-context")
						return {
							getWorkspaceActor: id => (id === "actor-a" ? { companyId: "company-a" } : undefined),
						}
					if (name === "./financial-statement-document")
						return {
							buildFinancialStatementPdfBase64: async model =>
								Buffer.from(JSON.stringify(model)).toString("base64"),
							statementDocumentFileName: () => "preview.pdf",
							statementDocumentMime: () => "application/pdf",
						}
					return backendRequire(name)
				},
			},
			{ filename: fileURLToPath(servicePath) }
		)
		const service = new module.exports.FinancialStatementsService()
		const input = { statementType: "income_statement", periodId: 2, comparativePeriodId: 1 }
		const preview = await service.preview(input, "actor-a")
		assert.equal(preview.netAmount, "150.00")
		assert.equal(preview.comparativeNetAmount, "100.00")
		assert.equal(preview.sourceEntryCount, 1)
		assert.equal(preview.sourceLineCount, 2)
		assert.equal(preview.isTrialBalanceBalanced, true)
		const artifact = await service.previewDocument({ ...input, format: "pdf" }, "actor-a")
		const printed = JSON.parse(Buffer.from(artifact.content, "base64").toString())
		assert.equal(artifact.netAmount, "150.00")
		assert.equal(printed.companyName, "Company A")
		assert.equal(printed.netAmount, "150.00")
		assert.equal(
			printed.lines.find(line => line.label.includes("Service Income")).comparativeAmount,
			"100.00"
		)
		const ownPeriodPreview = await service.preview(
			{ statementType: "income_statement", periodId: 3 },
			"actor-a"
		)
		assert.equal(ownPeriodPreview.netAmount, "650.00")
		await assert.rejects(
			service.preview({ ...input, periodId: 4 }, "actor-a"),
			/selected period is outside/
		)
		await assert.rejects(
			service.preview({ ...input, comparativePeriodId: 4 }, "actor-a"),
			/comparative period is outside/
		)
		await assert.rejects(
			service.preview({ ...input, companyId: "company-b" }, "actor-a"),
			/requested company is outside/
		)
		assert.ok(statements.every(statement => /^select /i.test(statement.sql)))
		for (const query of statements.filter(statement =>
			statement.sql.includes('from "gl_journal_entry_lines"')
		)) {
			assert.ok(query.sql.includes('"gl_journal_entries"."company_id" ='))
			assert.ok(query.params.includes("company-a"))
		}
	}
)
