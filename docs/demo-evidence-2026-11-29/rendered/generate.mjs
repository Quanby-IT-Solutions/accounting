import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import vm from "node:vm"

const outputDirectory = dirname(fileURLToPath(import.meta.url))
const root = resolve(outputDirectory, "../../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
const sources = new Map()

async function load(path, imports = {}, globals = {}) {
  const source = await readFile(resolve(root, path), "utf8")
  sources.set(path, createHash("sha256").update(source).digest("hex"))
  const module = { exports: {} }
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    ...globals,
    require(name) {
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
      if (Object.hasOwn(imports, name)) return imports[name]
      throw new Error(`Unexpected local-renderer dependency: ${name}`)
    },
  }, { filename: path })
  return module.exports
}

const fixtures = {
  salesReturn: {
    id: 41,
    documentType: "sales_return",
    documentNo: "ADJ-2026-000041",
    originalDocumentNo: "DEMO-SI-000123",
    issuedAt: "2026-11-29T02:00:00.000Z",
    printCount: 0,
    originalSnapshot: {
      originalDocumentType: "sales_invoice",
      originalDocumentNo: "DEMO-SI-000123",
      transactionDate: "2026-11-28T01:00:00.000Z",
      customer: { name: "SYNTHETIC DEMO CUSTOMER - NOT LIVE DATA" },
      terminal: { code: "DEMO-T01", machineIdentificationNo: "DEMO ONLY" },
      branch: { name: "SYNTHETIC DEMO BRANCH" },
      itemLines: [{
        lineNo: 1,
        description: "Synthetic demonstration item - two units originally sold",
        unit: "piece",
        quantity: "2",
        unitPrice: "1120.00",
        grossAmount: "2240.00",
        discountAmount: "0.00",
        outputVatAmount: "240.00",
        netAmount: "2240.00",
      }],
      totals: { grossAmount: "2240.00", discountAmount: "0.00", outputVatAmount: "240.00", netAmount: "2240.00" },
    },
    adjustmentSnapshot: {
      reason: "LOCAL RENDERER DEMO ONLY - one unit returned; no live posting performed",
      journalReference: "DEMO-JE-000041",
      vatReversal: "120.00",
      discountReversal: "0.00",
      refundMethod: "Customer credit (synthetic example)",
      resultingBalance: "1120.00",
      adjustmentAmount: "1120.00",
    },
  },
  xReading: {
    id: 1,
    reportNo: "X-DEMO-20261129-000001",
    shiftId: 1,
    shiftNo: "LOCAL RENDERER DEMO",
    terminalId: 1,
    terminalCode: "DEMO-T01",
    machineIdentificationNo: "DEMO ONLY",
    branchId: 1,
    branchName: "SYNTHETIC DEMO BRANCH",
    cashierId: "synthetic-cashier",
    cashierName: "Synthetic Demo - not live data",
    businessDate: "2026-11-29T00:00:00+08:00",
    periodStart: "2026-11-29T01:00:00.000Z",
    periodEnd: "2026-11-29T09:00:00.000Z",
    generatedById: "synthetic-demo",
    generatedAt: "2026-11-29T09:05:00.000Z",
    fromReceiptNo: "DEMO-SI-000101",
    toReceiptNo: "DEMO-SI-000120",
    transactionCount: 20,
    grossSales: "12200.00",
    discounts: "500.00",
    voids: "1120.00",
    refunds: "560.00",
    returns: "1120.00",
    netSales: "11700.00",
    vatableSales: "10000.00",
    vatExemptSales: "300.00",
    zeroRatedSales: "200.00",
    outputVat: "1200.00",
    tenderBreakdown: [{ method: "cash", amount: "8700.00" }, { method: "bank transfer", amount: "3000.00" }],
    adjustmentDocuments: [],
    openingCash: "1000.00",
    expectedCash: "9700.00",
    declaredCash: "9700.00",
    cashVariance: "0.00",
    cashierAccountability: "9700.00",
    varianceNotes: null,
    annotations: "LOCAL SYNTHETIC DISPLAY FIXTURE ONLY",
    status: "generated",
    reviewedById: null,
    reviewedAt: null,
    printedAt: null,
    exportedAt: null,
  },
}

const receiptTemplate = await load("packages/contracts/src/receipt-template.ts")
const captured = []
const outputAudit = []
const popup = {
  document: { open() {}, write(html) { captured.push(html) }, close() {} },
  focus() {}, print() {}, close() {},
}
// Same public-component/no-op-hook harness used by the repository's adjustment
// output tests. The private printableHtml function is executed unchanged.
const { AdjustmentDocumentActions } = await load(
  "apps/web/features/adjustment-documents/components/adjustment-document-actions.tsx",
  {
    "@repo/contracts/receipt-template": receiptTemplate,
    "@/core/components/ui/button": { Button: "Button" },
    "@/features/adjustment-documents/api/use-adjustment-documents": {
      useAdjustmentDocumentQuery: () => ({ data: fixtures.salesReturn }),
      useRecordAdjustmentDocumentOutputMutation: () => ({
        isPending: false,
        mutateAsync: async value => { outputAudit.push(value) },
      }),
    },
  },
  { window: { open: () => popup } },
)
const component = AdjustmentDocumentActions({ documentId: fixtures.salesReturn.id })
await component.props.children[0].props.onClick()
assert.equal(captured.length, 1)
assert.equal(outputAudit.length, 1)
assert.equal(outputAudit[0].action, "print")
const salesReturnHtml = captured[0]
for (const value of [
  "SALES RETURN / CREDIT MEMO",
  "ADJ-2026-000041",
  "ADJUSTS DEMO-SI-000123",
  "ORIGINAL SALE",
  "LOCAL RENDERER DEMO ONLY",
  `<strong>${receiptTemplate.SUPPLEMENTARY_DOCUMENT_INPUT_TAX_NOTICE}</strong>`,
]) assert.ok(salesReturnHtml.includes(value), `Missing adjustment content: ${value}`)

const { buildXReadingPrintHtml } = await load("apps/web/features/readings/lib/reading-print.ts")
const xReadingHtml = buildXReadingPrintHtml(fixtures.xReading)
const formulaSources = await Promise.all([
  "apps/backend/src/modules/v1/x-readings/x-readings.service.ts",
  "apps/backend/src/modules/v1/z-readings/z-readings.service.ts",
].map(async path => ({ path, sha256: createHash("sha256").update(await readFile(resolve(root, path), "utf8")).digest("hex") })))
for (const value of [
  "X-READING · CASHIER ACCOUNTABILITY",
  "X-DEMO-20261129-000001",
  "LOCAL RENDERER DEMO",
  "Sales and adjustments",
  "Voids",
  "Refunds",
  "Returns",
  "VATable sales",
  "VAT exempt sales",
  "Zero-rated sales",
]) assert.ok(xReadingHtml.includes(value), `Missing X-reading content: ${value}`)

await mkdir(outputDirectory, { recursive: true })
const outputs = [
  ["sales-return-local-synthetic.html", salesReturnHtml],
  ["x-reading-local-synthetic.html", xReadingHtml],
]
for (const [name, html] of outputs) await writeFile(resolve(outputDirectory, name), html, "utf8")
await writeFile(resolve(outputDirectory, "fixtures.json"), JSON.stringify(fixtures, null, 2) + "\n", "utf8")
await writeFile(resolve(outputDirectory, "manifest.json"), JSON.stringify({
  evidenceType: "Local source-renderer samples with synthetic fixtures; NOT staging screenshots",
  createdFor: "2026-11-29 demo document",
  generator: "generate.mjs",
  sources: [...sources].map(([path, sha256]) => ({ path, sha256 })),
  artifacts: outputs.map(([file, html]) => ({ file, sha256: createHash("sha256").update(html).digest("hex"), bytes: Buffer.byteLength(html) })),
  execution: {
    adjustment: "Unchanged private printableHtml reached through the actual AdjustmentDocumentActions public component; hooks, output-audit mutation and popup are local no-op/capture stubs, matching the repository unit-test pattern.",
    xReading: "Actual exported buildXReadingPrintHtml function, unchanged; fixture values supplied directly.",
  },
  xReadingArithmetic: {
    formulaSources,
    sourceBehavior: "Gross sales, discounts and net sales are separate sums of reportable non-voided invoice header values. Voids are summed separately from voided invoice gross amounts. Posted refunds and returns are separate activity totals; this service does not subtract them again from netSales.",
    fixtureChecks: ["12,200 gross - 500 discount = 11,700 invoice-header net", "10,000 VATable + 1,200 output VAT + 300 exempt + 200 zero-rated = 11,700", "1,000 opening cash + 8,700 net cash tender = 9,700 expected cash"],
    caption: "Voids, refunds and returns are separate activity totals. Net sales here is the sum of non-voided invoice-header net amounts, not a recomputation after all adjustments.",
    numericChange: "None. Changing gross to 15,000 to force a subtract-all equation would misrepresent the current service formula.",
  },
  caveats: [
    "No browser, database, API, environment file, live write, transaction posting or saved-report generation was used.",
    "These samples prove only source-renderer output. They do not prove that staging has the required schema, that an adjustment can post, or that the displayed totals were aggregated from live transactions.",
    "The known ADJ-PENDING/immutable-trigger conflict remains unresolved. Staging Sales Return reports missing required application setup; these files are not evidence of that live workflow succeeding.",
    "All identifiers, customers, terminal/MIN fields, amounts, statuses and dates are synthetic. The source renderer's standard stored/posted wording is product layout text, not an assertion that these fixtures are posted records.",
    "Keep a visible caption beside every screenshot: LOCAL SYNTHETIC RENDERER SAMPLE - NOT LIVE STAGING EVIDENCE.",
    "Sales/adjustment rows are supplied display values. The source formula is documented separately above; this rendering fixture is not proof of automatic generation success, live transaction aggregation or comprehensive report completeness.",
  ],
}, null, 2) + "\n", "utf8")
console.log(JSON.stringify({ outputDirectory, artifacts: outputs.map(([file]) => file), noLiveAccess: true }))
