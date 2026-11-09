import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "apps/backend/package.json"))

const {
	buildFinancialStatementCsv,
	buildFinancialStatementPdfBase64,
	buildFinancialStatementXlsxBase64,
	statementDocumentFileName,
	statementDocumentMime,
} = require(
	resolve(root, "apps/backend/dist/modules/v1/financial-statements/financial-statement-document.js")
)

const sample = {
	companyName: "Quanby Systems Inc.",
	tradeName: "Quanby Accounting",
	tin: "123-456-789-000",
	businessAddress: "Makati City, Metro Manila",
	statementTitle: "Income Statement",
	runNo: "FS-IS-2026-12-0005",
	status: "generated",
	periodLabel: "December 2026",
	comparativePeriodLabel: "November 2026",
	isComparative: true,
	generatedAtLabel: "Nov 6, 2026, 11:00 AM",
	currencyCode: "PHP",
	netAmount: "125000.50",
	lines: [
		{
			section: "Revenue",
			label: "Service Income",
			amount: "200000",
			comparativeAmount: "180000",
			variance: "20000",
			isSubtotal: false,
			isTotal: false,
		},
		{
			section: "Revenue",
			label: "Total Revenue",
			amount: "200000",
			comparativeAmount: "180000",
			variance: "20000",
			isSubtotal: true,
			isTotal: false,
		},
		{
			section: "Expenses",
			label: "Operating Expenses",
			amount: "74999.50",
			comparativeAmount: "70000",
			variance: "4999.50",
			isSubtotal: false,
			isTotal: false,
		},
		{
			section: "Net",
			label: "Net Income",
			amount: "125000.50",
			comparativeAmount: "110000",
			variance: "15000.50",
			isSubtotal: false,
			isTotal: true,
		},
	],
}

test("file name and mime helpers use real formats", () => {
	assert.equal(statementDocumentFileName("FS-IS-2026-12-0005", "xlsx"), "FS-IS-2026-12-0005.xlsx")
	assert.equal(statementDocumentFileName("FS/IS 0005", "pdf"), "FS-IS-0005.pdf")
	assert.equal(statementDocumentMime("csv"), "text/csv")
	assert.equal(
		statementDocumentMime("xlsx"),
		"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
	)
	assert.equal(statementDocumentMime("pdf"), "application/pdf")
})

test("csv export includes company, title, comparative headers", () => {
	const csv = buildFinancialStatementCsv(sample)
	assert.match(csv, /Quanby Systems Inc\./)
	assert.match(csv, /Income Statement/)
	assert.match(csv, /Comparative: November 2026/)
	assert.match(csv, /Section,Line,Amount,Comparative,Variance/)
	assert.match(csv, /Net Income/)
})

test("pdf export returns valid PDF magic bytes", async () => {
	const base64 = await buildFinancialStatementPdfBase64(sample)
	const bytes = Buffer.from(base64, "base64")
	assert.equal(bytes.subarray(0, 5).toString("utf8"), "%PDF-")
	assert.ok(bytes.length > 800, `pdf too small: ${bytes.length}`)
})

test("xlsx export returns valid ZIP/OOXML magic bytes", async () => {
	const base64 = await buildFinancialStatementXlsxBase64(sample)
	const bytes = Buffer.from(base64, "base64")
	assert.equal(bytes[0], 0x50)
	assert.equal(bytes[1], 0x4b)
	assert.ok(bytes.length > 1200, `xlsx too small: ${bytes.length}`)
})

const {
	PreviewFinancialStatementDocumentSchema,
	FinancialStatementDocumentArtifactSchema,
} = require(
	resolve(
		root,
		"packages/contracts/dist/modules/v1/financial-statements/financial-statements.schema.js"
	)
)

test("preview document input accepts pdf/xlsx generate selections only", () => {
	assert.equal(
		PreviewFinancialStatementDocumentSchema.safeParse({
			statementType: "income_statement",
			periodId: 12,
			format: "pdf",
		}).success,
		true
	)
	assert.equal(
		PreviewFinancialStatementDocumentSchema.safeParse({
			statementType: "income_statement",
			periodId: 12,
			comparativePeriodId: 11,
			format: "xlsx",
		}).success,
		true
	)
	assert.equal(
		PreviewFinancialStatementDocumentSchema.safeParse({
			statementType: "income_statement",
			periodId: 12,
			format: "csv",
		}).success,
		false
	)
	assert.equal(
		PreviewFinancialStatementDocumentSchema.safeParse({
			statementType: "income_statement",
			periodId: 12,
			comparativePeriodId: 12,
			format: "pdf",
		}).success,
		false
	)
})

test("document artifact schema requires preview metadata", () => {
	const parsed = FinancialStatementDocumentArtifactSchema.safeParse({
		fileName: "PREVIEW-INCOME-STATEMENT.pdf",
		mimeType: "application/pdf",
		encoding: "base64",
		content: "JVBERi0=",
		rowCount: 4,
		generatedAt: new Date().toISOString(),
		format: "pdf",
		statementType: "income_statement",
		periodLabel: "December 2026",
		comparativePeriodLabel: null,
		isComparative: false,
		netAmount: "100.00",
		isTrialBalanceBalanced: true,
		trialBalanceVariance: "0.00",
		sourceEntryCount: 2,
		sourceLineCount: 8,
	})
	assert.equal(parsed.success, true)
})

const ts = createRequire(resolve(root, "package.json"))("typescript")
const previewStateModule = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(
			resolve(root, "apps/web/features/financial-statements/lib/document-preview-state.ts"),
			"utf8"
		),
		{
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
			},
		}
	).outputText,
	{ module: previewStateModule, exports: previewStateModule.exports }
)
const { shouldShowDocumentPreviewLoading } = previewStateModule.exports

test("document preview loading stops once artifact or error exists", () => {
	assert.equal(
		shouldShowDocumentPreviewLoading({ isPending: true, hasArtifact: false, error: null }),
		true
	)
	assert.equal(
		shouldShowDocumentPreviewLoading({ isPending: true, hasArtifact: true, error: null }),
		false
	)
	assert.equal(
		shouldShowDocumentPreviewLoading({
			isPending: true,
			hasArtifact: false,
			error: "Document preview timed out.",
		}),
		false
	)
	assert.equal(
		shouldShowDocumentPreviewLoading({ isPending: false, hasArtifact: false, error: null }),
		false
	)
})
