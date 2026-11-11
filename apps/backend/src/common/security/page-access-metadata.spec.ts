import * as nest from "@nestjs/common"
import { FileInterceptor } from "@nestjs/platform-express"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { runInNewContext } from "node:vm"
import ts from "typescript"

import * as decorators from "./require-any-page"

/** Evaluate the actual controllers without their database, auth or integration services. */
function controller(path: string, exportName: string) {
	const module = { exports: {} as Record<string, { prototype: Record<string, object> }> }
	const stub = new Proxy(() => undefined, { get: () => stub })
	const noDecorator = () => () => undefined
	runInNewContext(
		ts.transpileModule(readFileSync(resolve(__dirname, "../..", path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				experimentalDecorators: true,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			require(name: string) {
				if (name === "@nestjs/common") return nest
				if (name === "@nestjs/platform-express") return { FileInterceptor }
				if (name === "@/common/security/require-any-page") return decorators
				if (name === "@orpc/nest") return { Implement: noDecorator }
				if (name === "@thallesp/nestjs-better-auth") return { Session: noDecorator }
				if (name === "@/common/qlegal/qlegal-access")
					return { QlegalAccess: noDecorator, QlegalActor: noDecorator }
				if (name === "@/config/api-versions.config") return { v1: stub }
				return stub
			},
		}
	)
	return module.exports[exportName]!.prototype
}

function policy(prototype: Record<string, object>, method: string) {
	expect(prototype[method]).toBeDefined()
	return Reflect.getMetadata(decorators.REQUIRED_PAGE_ACCESS, prototype[method]!)
}

describe("critical accounting mutations declare page authorization", () => {
	it("requires BI page access for every company dashboard endpoint", () => {
		const companyBi = controller(
			"modules/v1/bi-analytics/company-bi.controller.ts",
			"CompanyBiController"
		)
		expect(Reflect.getMetadata(decorators.REQUIRED_PAGE_ACCESS, companyBi.constructor)).toEqual({
			routes: ["/accounting/bi-analytics"],
		})
		for (const method of ["definition", "saveDefinition", "data", "records", "exportDashboard"])
			expect(companyBi[method]).toBeDefined()
	})
	it("allows supplier lookup from purchase pages and limits directory mutations to the supplier page", () => {
		const suppliers = controller(
			"modules/v1/suppliers/suppliers.controller.ts",
			"SuppliersController"
		)
		for (const method of ["list", "get"])
			expect(policy(suppliers, method).routes).toEqual([
				"/shared/suppliers-directory",
				"/accounting/accounts-payable",
				"/accounting/purchase-orders",
			])
		for (const method of ["create", "update", "remove", "uploadBir2303"])
			expect(policy(suppliers, method).routes).toEqual(["/shared/suppliers-directory"])
	})
	it("separates paid purchase capture, unpaid orders and manual supplier payments", () => {
		const ap = controller(
			"modules/v1/accounts-payable-ap/accounts-payable-ap.controller.ts",
			"AccountsPayableApController"
		)
		for (const method of ["createPurchaseOrder", "approvePurchaseOrder"])
			expect(policy(ap, method).routes).toEqual(["/accounting/purchase-orders"])
		for (const method of [
			"createInvoice",
			"approveInvoice",
			"disputeInvoice",
			"postInvoice",
			"cancelInvoice",
		])
			expect(policy(ap, method).routes).toEqual(["/accounting/accounts-payable"])
		for (const method of ["createVoucher", "payVoucher", "reverseVoucher"])
			expect(policy(ap, method).routes).toEqual(["/accounting/payments"])
		for (const method of ["listPurchaseOrders", "getPurchaseOrder"])
			expect(policy(ap, method).routes).toEqual([
				"/accounting/accounts-payable",
				"/accounting/purchase-orders",
				"/accounting/payments",
			])
		for (const method of ["listInvoices", "getInvoice"])
			expect(policy(ap, method).routes).toEqual([
				"/accounting/accounts-payable",
				"/accounting/payments",
			])
		expect(policy(ap, "listVouchers").routes).toEqual(["/accounting/payments"])
	})
	it("protects invoice writes and template changes without restricting shared preview reads", () => {
		const invoices = controller(
			"modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.controller.ts",
			"SalesInvoiceOfficialReceiptController"
		)
		for (const method of [
			"create",
			"update",
			"post",
			"recordQlegalPlatformFee",
			"recordQlegalSalesInvoice",
			"recordQlegalServiceInvoice",
		])
			expect(policy(invoices, method).routes).toContain("/accounting/sales-invoice")
		expect(policy(invoices, "updateTemplate").routes).toEqual(["/accounting/receipt-template"])
		expect(policy(invoices, "recordPayment").routes).toEqual(["/accounting/receipts"])
		expect(policy(invoices, "recordPrint").routes).toEqual([
			"/accounting/sales-invoice",
			"/accounting/sales-invoice-official-receipt",
			"/accounting/receipts",
		])
		for (const method of ["list", "get", "preview", "getTemplate"])
			expect(policy(invoices, method)).toBeUndefined()
	})
	it("requires customer Receipts access for collection mutations while preserving read dependencies", () => {
		const payments = controller("modules/v1/payments/payments.controller.ts", "PaymentsController")
		for (const method of ["create", "reverse", "updateReconciliation", "recordQlegalPayment"])
			expect(policy(payments, method).routes).toEqual(["/accounting/receipts"])
		for (const method of ["list", "get"]) expect(policy(payments, method)).toBeUndefined()
	})
	it("requires the exact setup step or module on every setup-record mutation", () => {
		const setup = controller("modules/v1/setup/setup.controller.ts", "SetupController")
		expect(policy(setup, "saveStep")).toEqual({ setupField: "step", source: "body" })
		expect(policy(setup, "initializeRecords")).toEqual({ setupField: "module", source: "body" })
		for (const method of ["updateRecord", "deleteRecord", "updateRecordStatus"])
			expect(policy(setup, method)).toEqual({ setupField: "module", source: "params" })
		for (const method of ["prepareCompanyLogoUpload", "complete", "skipStep", "finishOnboarding"])
			expect(policy(setup, method).routes).toEqual(["/accounting/company-profile"])
		for (const method of ["moduleRecords", "state"]) expect(policy(setup, method)).toBeUndefined()
		const opening = controller(
			"modules/v1/setup/opening-trial-balance.controller.ts",
			"OpeningTrialBalanceController"
		)
		expect(policy(opening, "saveOpeningBalances").routes).toEqual([
			"/accounting/opening-trial-balance",
		])
		expect(policy(opening, "getOpeningBalances")).toBeUndefined()
	})
	it("protects BIR saves and state changes including prefill that may create a report", () => {
		const bir = controller(
			"modules/v1/bir-compliance/bir-compliance.controller.ts",
			"BirComplianceController"
		)
		for (const method of [
			"generateReport",
			"setReportStatus",
			"reviewReport",
			"finalizeReport",
			"exportReport",
			"recordReportOutput",
		])
			expect(policy(bir, method).routes).toEqual(["/accounting/bir-forms"])
		for (const method of ["saveForm", "prefillForm", "setFormStatus", "exportForm"])
			expect(policy(bir, method).routes).toEqual(["/accounting/bir-forms"])
		for (const method of ["preview2550Q", "listReports", "getReport", "listForms", "getForm"])
			expect(policy(bir, method)).toBeUndefined()
	})
	it("preserves invoice entry's numbering and customer actions without widening setup edits", () => {
		const workspace = controller(
			"modules/v1/workspace-data/workspace-data.controller.ts",
			"WorkspaceDataController"
		)
		for (const method of ["document_series_POST", "document_series_PATCH"])
			expect(policy(workspace, method).routes).toEqual(
				expect.arrayContaining(["/accounting/receipt-template", "/accounting/sales-invoice"])
			)
		expect(policy(workspace, "document_series_DELETE").routes).toEqual([
			"/accounting/receipt-template",
		])
		expect(policy(workspace, "branches_POST").routes).toEqual(["/accounting/company-profile"])
		expect(policy(workspace, "pos_terminals_POST").routes).toEqual(["/accounting/pos-terminals"])
		expect(policy(workspace, "inventory_counts_POST").routes).toEqual([
			"/accounting/inventory-listing",
			"/accounting/products-services",
		])
		expect(policy(workspace, "customers_POST")).toEqual({ customerMutation: true })
		expect(policy(workspace, "products_services_POST").routes).toEqual([
			"/accounting/products-services",
		])
		for (const method of [
			"routeAccess",
			"document_series_GET",
			"resolve_document_series_GET",
			"issuing_scope_GET",
			"branches_GET",
			"pos_terminals_GET",
			"products_services_GET",
			"customers_GET",
		])
			expect(policy(workspace, method)).toBeUndefined()
	})
})
