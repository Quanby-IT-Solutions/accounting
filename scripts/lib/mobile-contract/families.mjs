/**
 * FND-1. The guide §7 "API family map", as data.
 *
 * Every family in docs/mobile-app-implementation-handoff.md §7 appears here
 * with the operations the mobile app uses. Contract operations name an oRPC
 * procedure (`contract`); their schemas and examples are generated. REST
 * operations (`rest`) have no contract, so their request and response shapes
 * are written here as JSON Schema, read from the controller and service code
 * named in `source`. Keep them in step with that code: CI probes every route
 * on the built backend and reports it as not mounted if it disappears.
 *
 * `webAdapters` lists the Next.js route prefixes that belong to a family.
 * They are discovered from apps/web/app at build time and marked web-only.
 */

// ── Small JSON Schema builders for the REST shapes ─────────────────────

const str = (extra = {}) => ({ type: "string", ...extra })
const int = (extra = {}) => ({ type: "integer", ...extra })
const num = (extra = {}) => ({ type: "number", ...extra })
const bool = () => ({ type: "boolean" })
const nullable = schema => ({ anyOf: [schema, { type: "null" }] })
const oneOf = (...values) => ({ type: "string", enum: values })
const array = items => ({ type: "array", items })
const uuid = () => str({ format: "uuid" })
const dateTime = () => str({ format: "date-time" })
const businessDate = () => str({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" })
const money = () => str({ pattern: "^\\d+\\.\\d{2}$" })
/** `required` lists required keys; every other property is optional. */
const object = (properties, required = Object.keys(properties)) => ({
	type: "object",
	properties,
	required,
})
const integerString = () =>
	str({ pattern: "^[1-9]\\d*$", description: "integer id sent as a string" })
const statusLabel = () => oneOf("Active", "Draft", "For Review", "Archived")
const yesNo = () => oneOf("Yes", "No")

const ok = object({ ok: { const: true } })
export const OFFLINE_REFERENCE_EXAMPLE = "OFF-20261209-093000000-00000000000040008000000000000001"
const adapterError = (status, message, when) => ({
	status,
	code: "ADAPTER_ERROR",
	message,
	when,
	adapterBody: { message },
})

const SETUP_STATE = {
	companyId: nullable(str()),
	isComplete: bool(),
	requirements: object({
		companyProfile: bool(),
		chartOfAccounts: bool(),
		taxConfiguration: bool(),
		documentSeries: bool(),
		openingTrialBalance: bool(),
		productsServices: bool(),
		customers: bool(),
		usersRoles: bool(),
	}),
	onboardingFinished: bool(),
	registeredBirForms: array(str()),
	skippedSteps: array(oneOf("company", "tax", "template")),
	setupSteps: object({
		company: bool(),
		accounts: bool(),
		tax: bool(),
		template: bool(),
		opening: bool(),
	}),
}

const DOCUMENT_METADATA = object(
	{
		id: uuid(),
		kind: oneOf("invoice", "payment-receipt", "refund-receipt"),
		event: str(),
		status: oneOf("pending", "ready"),
		documentNumber: str(),
		invoiceId: int(),
		paymentId: nullable(int()),
		createdAt: dateTime(),
		readyAt: nullable(dateTime()),
		attempts: int(),
		lastErrorCode: nullable(str()),
		retention: object({
			policy: { const: "minimum-5-years-from-capture" },
			minimumYears: { const: 5 },
			capturedAt: dateTime(),
			minimumUntil: str(),
			automaticPurge: { const: false },
			publicLinkExpiryIndependent: { const: true },
			offboardingAccess: { const: "pending_business_policy" },
		}),
	},
	undefined
)

const CUSTOMER = object({
	id: integerString(),
	referenceNo: str(),
	status: statusLabel(),
	customerNo: str(),
	type: oneOf("Walk-in", "Individual", "Company", "Government"),
	name: str(),
	tin: str(),
	email: str(),
	phone: str(),
	address: str(),
	creditLimit: money(),
	arStatus: oneOf("Cash Only", "Good Standing", "Watchlist", "Blocked"),
	isProtected: yesNo(),
	notes: str(),
})

const PRODUCT_SERVICE = object({
	id: integerString(),
	referenceNo: str(),
	status: statusLabel(),
	taxCode: str(),
	sku: str(),
	barcode: str(),
	name: str(),
	description: str(),
	unit: str(),
	type: oneOf("Product", "Service", "Fee"),
	unitPrice: money(),
	cost: money(),
	discountable: yesNo(),
	isFood: yesNo(),
	statutoryDiscountClassification: nullable(
		object(
			{
				categoryCodes: array(str()),
				evidence: str(),
				lpgUnitKg: str(),
				keroseneUnitLitres: str(),
				version: { const: 1 },
				reviewedById: str(),
				reviewedAt: dateTime(),
			},
			["categoryCodes", "evidence", "version", "reviewedById", "reviewedAt"]
		)
	),
	notes: str(),
	salesAccount: str(),
	inventoryAccount: str(),
	cogsAccount: str(),
})

const TERMINAL = object({
	id: integerString(),
	referenceNo: str(),
	status: statusLabel(),
	terminalCode: str(),
	machineIdentificationNo: str(),
	serialNo: str(),
	model: str(),
	permitToUseNo: str(),
	accreditationNo: str(),
	softwareVersion: str(),
	branch: str({ description: "branch NAME, not an id (G07)" }),
	branchStatus: statusLabel(),
	sequencePrefix: str(),
	sequenceStart: str(),
	sequenceEnd: str(),
	sequenceNext: str(),
	invoiceSeries: str(),
	invoiceSeriesExhausted: bool(),
	invoiceSeriesNearlyExhausted: bool(),
	seriesId: nullable(int()),
	seriesDocumentTitle: nullable(str()),
	seriesDocumentType: nullable(str()),
	seriesPrefix: nullable(str()),
	seriesAtpNo: nullable(str()),
	seriesPtuNo: nullable(str()),
	seriesStatus: nullable(str()),
	seriesStartNo: nullable(int()),
	seriesNextNo: nullable(int()),
	seriesEndNo: nullable(int()),
	onlineStatus: oneOf("Online", "Offline"),
	trainingMode: oneOf("Disabled", "Enabled"),
	notes: str(),
})

const BRANCH_RECORD = object({
	id: integerString(),
	referenceNo: str(),
	status: statusLabel(),
	code: str(),
	name: str(),
	branchType: str(),
	isHeadOffice: yesNo(),
	rdoCode: str(),
	permitToUseNo: str(),
	address: str(),
	contactEmail: str(),
	contactPhone: str(),
	notes: str(),
	linkedTerminals: str({ description: "count sent as a string" }),
	seriesCode: str(),
	tinBranchSuffix: str(),
})

const WORKSPACE_DATA_NOTE =
	"Raw REST adapter (G06): no DTO validation; errors are `{ message }` with the status, not the Nest envelope. Body is `{ mode, id?, ...draft }`: mode `edit` updates by id, anything else creates."

// ── Families ────────────────────────────────────────────────────────────

export const FAMILIES = [
	{
		key: "session",
		title: "Session",
		guide: "§7 Session; M01–M03; FND-3",
		note: "Better Auth opaque session cookie `quanby-accounting.session_token`. Generic Better Auth password-reset paths are disabled; use the typed users operations.",
		operations: [
			{
				id: "auth.signInEmail",
				rest: "POST /auth/sign-in/email",
				transport: "better-auth",
				anonymous: true,
				summary: "Sign in with email and password",
				source: "packages/auth/src/config.ts (Better Auth emailAndPassword)",
				request: {
					schema: object({ email: str({ format: "email" }), password: str(), rememberMe: bool() }, [
						"email",
						"password",
					]),
				},
				response: {
					schema: object(
						{
							redirect: bool(),
							token: str(),
							url: nullable(str()),
							user: object({ id: str(), email: str(), name: str() }),
							twoFactorRedirect: bool(),
						},
						[]
					),
				},
				errors: [
					{ status: 401, code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" },
				],
			},
			{
				id: "auth.getSession",
				rest: "GET /auth/get-session",
				transport: "better-auth",
				anonymous: true,
				summary: "Current session, or null when signed out",
				source: "packages/auth/src/config.ts",
				response: {
					schema: nullable(
						object({
							session: object(
								{
									id: str(),
									userId: str(),
									expiresAt: dateTime(),
									activeOrganizationId: nullable(str()),
								},
								["id", "userId", "expiresAt"]
							),
							user: object({ id: str(), email: str(), name: str(), twoFactorEnabled: bool() }, [
								"id",
								"email",
								"name",
							]),
						})
					),
				},
			},
			{
				id: "auth.signOut",
				rest: "POST /auth/sign-out",
				transport: "better-auth",
				summary: "End the backend session",
				source: "packages/auth/src/config.ts",
				response: { schema: object({ success: bool() }) },
			},
			{
				id: "registration.register",
				rest: "POST /registration",
				anonymous: true,
				summary: "Self-registration (PRD D2 decides whether mobile offers it)",
				source:
					"apps/backend/src/modules/v1/users/registration.controller.ts; dto/register-account.dto.ts",
				request: {
					schema: object({
						name: str({ minLength: 1, maxLength: 128 }),
						email: str({ format: "email", maxLength: 254 }),
						password: str({
							minLength: 12,
							maxLength: 128,
							description: "NewPasswordSchema (password-policy.ts)",
						}),
					}),
				},
				response: { status: 201, schema: object({ id: uuid(), email: str({ format: "email" }) }) },
				errors: [
					{
						status: 409,
						code: "CONFLICT",
						message: "An account with this email already exists. Please sign in.",
					},
					{
						status: 429,
						code: "TOO_MANY_REQUESTS",
						message: "Too many sign-up attempts. Please try again later.",
					},
				],
			},
			{ contract: "users.requestForgotPassword", anonymous: true },
			{ contract: "users.completeForgotPassword", anonymous: true },
			{ contract: "mobileApp.info", anonymous: true },
		],
	},
	{
		key: "workspace",
		title: "Workspace",
		guide: "§7 Workspace; M04; P01–P04; F1",
		note: "Requests carry x-workspace-user-id, x-workspace-company-id and x-workspace-branch-id. They bind the request; they never grant access (P02).",
		operations: [
			{
				id: "clientWorkspaces.list",
				rest: "GET /client-workspaces",
				summary: "Companies the user can enter",
				source:
					"apps/backend/src/modules/v1/client-workspaces/client-workspaces.service.ts:287-542",
				response: {
					schema: object({
						homeCompanyId: nullable(str()),
						activeCompanyId: nullable(str()),
						canManage: bool(),
						canCreate: bool(),
						canSelectClients: bool(),
						portfolioInvoiceCount: int(),
						creationScope: oneOf("firm", "standalone"),
						selectorPolicy: object({
							visible: bool(),
							mode: oneOf("hidden", "firm_admin", "accountant"),
							activeClientCount: int(),
						}),
						firm: nullable(object({ id: str(), name: str(), enabled: bool() })),
						workspaces: array(
							object({
								id: str(),
								name: str(),
								tradeName: nullable(str()),
								tin: str(),
								role: nullable(oneOf("administrator", "accountant", "viewer")),
								isHome: bool(),
								isArchived: bool(),
								canManage: bool(),
								canDelete: bool(),
								onboardingFinished: bool(),
								canEnter: bool(),
								invoiceCount: int(),
							})
						),
						staff: array(object({ id: str(), name: str(), email: str() })),
					}),
				},
			},
			{
				id: "clientWorkspaces.switch",
				rest: "POST /client-workspaces/switch",
				summary: "Change the session's selected company",
				source:
					"apps/backend/src/modules/v1/client-workspaces/client-workspaces.controller.ts:17-26,58-66",
				request: {
					schema: object({
						companyId: str({ minLength: 1, maxLength: 200, pattern: "^[a-zA-Z0-9_-]+$" }),
					}),
				},
				response: {
					status: 201,
					schema: object({
						companyId: str(),
						redirectTo: oneOf("/dashboard", "/accounting/company-profile?setup=1"),
					}),
				},
			},
			{
				id: "branchWorkspaces.list",
				rest: "GET /branch-workspaces",
				summary: "Branches the user can work in",
				source:
					"apps/backend/src/modules/v1/einvoice-functional/branch-workspaces.service.ts:11-25",
				response: {
					schema: object({
						companyId: str(),
						isAdmin: bool(),
						assignedBranchId: nullable(int()),
						branches: array(object({ id: int(), name: str(), code: str(), isHeadOffice: bool() })),
					}),
				},
			},
		],
	},
	{
		key: "invoice",
		title: "Invoice",
		guide: "§7 Invoice; M06, M07, M11; F3; P05–P11",
		operations: [
			{ contract: "salesInvoices.list" },
			{ contract: "salesInvoices.get" },
			{ contract: "salesInvoices.create" },
			{ contract: "salesInvoices.update" },
			{ contract: "salesInvoices.post" },
			{ contract: "salesInvoices.preview" },
			{ contract: "salesInvoices.recordPrint" },
		],
	},
	{
		key: "template",
		title: "Template",
		guide: "§7 Template; M17",
		operations: [
			{ contract: "salesInvoices.getTemplate" },
			{ contract: "salesInvoices.updateTemplate" },
		],
	},
	{
		key: "collection",
		title: "Collection",
		guide: "§7 Collection; M12; F4; G03; PRD D1",
		note: "Gated backlog (COL-1). PaymentsModule mounts no controller; the contract is not served. Do not call.",
		operations: [
			{ contract: "payments.list", status: "gated" },
			{ contract: "payments.get", status: "gated" },
			{ contract: "payments.create", status: "gated" },
		],
	},
	{
		key: "credits",
		title: "Credits",
		guide: "§7 Credits; M14, M15; F5",
		operations: [
			{ contract: "invoiceCredits.listCreditMemos" },
			{ contract: "invoiceCredits.requestCreditMemo" },
			{ contract: "invoiceCredits.approveCreditMemo" },
			{ contract: "invoiceCredits.rejectCreditMemo" },
			{ contract: "invoiceCredits.postCreditMemo" },
			{ contract: "invoiceCredits.creditMemoPdf" },
		],
	},
	{
		key: "linked-refunds",
		title: "Linked refunds",
		guide: "§7 Linked refunds; M15; F5",
		operations: [
			{ contract: "invoiceCredits.listRefunds" },
			{ contract: "invoiceCredits.requestRefund" },
			{ contract: "invoiceCredits.approveRefund" },
			{ contract: "invoiceCredits.rejectRefund" },
			{ contract: "invoiceCredits.postRefund" },
		],
	},
	{
		key: "branch-setup",
		title: "Branch setup",
		guide: "§7 Branch setup; M19",
		operations: [
			{ contract: "einvoiceFunctional.branchDirectory" },
			{ contract: "einvoiceFunctional.branchSeries" },
			{ contract: "einvoiceFunctional.saveBranch" },
			{ contract: "einvoiceFunctional.saveBranchSeries" },
		],
	},
	{
		key: "buyer-delivery",
		title: "Buyer delivery",
		guide: "§7 Buyer delivery; M13, M28; F7",
		operations: [
			{ contract: "einvoiceFunctional.createBuyerLink" },
			{ contract: "einvoiceFunctional.sendToBuyer" },
			{ contract: "einvoiceFunctional.buyerDeliveryHistory" },
			{ contract: "einvoiceFunctional.publicInvoice", anonymous: true },
			{ contract: "einvoiceFunctional.publicInvoicePdf", anonymous: true },
		],
	},
	{
		key: "dashboard",
		title: "Dashboard",
		guide: "§7 Dashboard; M05",
		webAdapters: ["/api/accounting/dashboard"],
		operations: [{ contract: "invoiceReports.overview" }, { contract: "invoiceReports.exportCsv" }],
	},
	{
		key: "setup-state",
		title: "Setup state",
		guide: "§7 Setup state; M16–M18; G06, G08",
		note: "No automatic tax preset seed on read. Setup POSTs return 201 (Nest default). Errors use the Nest envelope; 409 from complete carries error.details.missing.",
		webAdapters: ["/api/setup"],
		operations: [
			{
				id: "setup.state",
				rest: "GET /setup/state",
				summary: "Setup completion state for the selected company",
				source: "apps/backend/src/modules/v1/setup/setup.service.ts:583-628",
				response: { schema: object(SETUP_STATE) },
			},
			{
				id: "setup.moduleRecords",
				rest: "GET /setup/module-records",
				summary: "Records for one setup module (company profile, tax, chart of accounts)",
				source: "apps/backend/src/modules/v1/setup/setup.service.ts:656-972",
				note: 'Response shape depends on `module`; the example shows tax-configuration. Tax `rate` is a percentage with 4 decimals ("12.0000"). company-profile `registeredTaxTypes` is a JSON-encoded string.',
				request: {
					query: { module: oneOf("company-profile", "tax-configuration", "chart-of-accounts") },
				},
				response: {
					schema: object({
						records: array(
							object({
								id: str(),
								referenceNo: str(),
								code: str(),
								name: str(),
								taxType: oneOf("VATable", "VAT Exempt", "Zero Rated", "Non-VAT", "Out of Scope"),
								rate: str({ description: "percentage, 4 decimals" }),
								outputVatAccount: str(),
								effectiveFrom: str({ description: "YYYY-MM-DD or empty" }),
								effectiveTo: str({ description: "YYYY-MM-DD or empty" }),
								isDefault: yesNo(),
								isActive: bool(),
								status: statusLabel(),
							})
						),
					}),
				},
				errors: [{ status: 400, code: "BAD_REQUEST", message: "Invalid invoice setup module." }],
			},
			{
				id: "setup.saveStep",
				rest: "POST /setup/save-step",
				summary: "Save the company profile or a tax code",
				source:
					"apps/backend/src/modules/v1/setup/setup.service.ts:335-371; company-profile-validation.ts",
				note: "Example shows step `tax`. `rate` is a percent (12 means 12%).",
				request: {
					schema: object(
						{
							step: oneOf("company", "tax"),
							draft: object(
								{
									code: str(),
									name: str(),
									isDefault: yesNo(),
									effectiveFrom: businessDate(),
									effectiveTo: businessDate(),
									taxType: oneOf("vatable", "vat_exempt", "zero_rated", "non_vat", "out_of_scope"),
									rate: str({ description: "percent as a numeric string" }),
									status: statusLabel(),
									outputVatAccount: nullable(str()),
								},
								["code", "name", "isDefault", "effectiveFrom", "taxType", "rate"]
							),
						},
						["step"]
					),
				},
				response: {
					status: 201,
					schema: object({ ok: { const: true }, companyId: str(), step: oneOf("company", "tax") }),
				},
				errors: [
					{ status: 409, code: "CONFLICT", message: "This code already exists in your company." },
					{ status: 404, code: "NOT_FOUND", message: "Company profile not found." },
				],
			},
			{
				id: "setup.skipStep",
				rest: "POST /setup/skip-step",
				summary: "Skip an optional setup step",
				source: "apps/backend/src/modules/v1/setup/setup.service.ts:630-642",
				request: { schema: object({ step: oneOf("company", "tax", "template") }) },
				response: { status: 201, schema: object({ ok: { const: true }, ...SETUP_STATE }) },
			},
			{
				id: "setup.finishOnboarding",
				rest: "POST /setup/finish-onboarding",
				summary: "Mark onboarding finished",
				source: "apps/backend/src/modules/v1/setup/setup.service.ts:644-654",
				response: {
					status: 201,
					schema: object({
						ok: { const: true },
						redirectTo: { const: "/accounting/sales-invoice" },
						...SETUP_STATE,
					}),
				},
			},
			{
				id: "setup.complete",
				rest: "POST /setup/complete",
				summary: "Complete setup once every requirement is met",
				source: "apps/backend/src/modules/v1/setup/setup.service.ts:551-581",
				response: {
					status: 201,
					schema: object({
						ok: { const: true },
						redirectTo: { const: "/accounting/sales-invoice" },
					}),
				},
				errors: [
					{
						status: 409,
						code: "CONFLICT",
						message: "Finish each required setup step first.",
						details: { missing: ["Customers"] },
					},
				],
			},
		],
	},
	{
		key: "customers-catalog-terminals",
		title: "Customers/catalog/terminals",
		guide: "§7 Customers/catalog/terminals; M20–M22; G06, G07",
		note: WORKSPACE_DATA_NOTE,
		webAdapters: [
			"/api/v1/customers",
			"/api/v1/products-services",
			"/api/v1/pos-terminals",
			"/api/v1/branches",
		],
		operations: [
			{
				id: "workspaceData.customers",
				rest: "GET /workspace-data/customers",
				summary: "Customer directory",
				source: "apps/backend/src/modules/v1/workspace-data/customers.ts:71-144",
				response: { schema: object({ records: array(CUSTOMER) }) },
			},
			{
				id: "workspaceData.saveCustomer",
				rest: "POST /workspace-data/customers",
				summary: "Create (mode create, also invoice quick-create) or edit a customer",
				source:
					"apps/backend/src/modules/v1/workspace-data/customers.ts:146-266; common/security/page-access.ts:34-41",
				note: "mode `create` is allowed with the customers page or either invoice page (quick-create); edit needs the customers page. `isProtected` applies on create only. No id is returned.",
				request: {
					schema: object(
						{
							mode: oneOf("create", "edit"),
							id: integerString(),
							customerNo: str(),
							name: str(),
							type: oneOf("Walk-in", "Individual", "Company", "Government"),
							tin: str(),
							email: str(),
							phone: str(),
							address: str(),
							creditLimit: money(),
							arStatus: oneOf("Cash Only", "Good Standing", "Watchlist", "Blocked"),
							status: statusLabel(),
							isProtected: yesNo(),
							notes: str(),
						},
						["mode"]
					),
				},
				response: { schema: ok },
				errors: [
					adapterError(
						404,
						"Record not found in your company.",
						"edit of a record outside the company"
					),
					adapterError(
						409,
						"Protected customer must remain active.",
						"edit sets a protected customer inactive"
					),
				],
			},
			{
				id: "workspaceData.productsServices",
				rest: "GET /workspace-data/products-services",
				summary: "Catalog with tax options and allowed item types",
				source: "apps/backend/src/modules/v1/workspace-data/products-services.ts:149-284",
				note: 'taxOptions[].rate is the stored fraction ("0.1200"), unlike setup\'s percentage.',
				response: {
					schema: object(
						{
							records: array(PRODUCT_SERVICE),
							taxOptions: array(
								object({
									id: str(),
									code: str(),
									name: str(),
									taxType: str(),
									rate: str({ description: "fraction, 4 decimals" }),
								})
							),
							accounts: array(str()),
							issuingScope: oneOf("goods_only", "services_only", "goods_and_services"),
							allowedItemTypes: array(oneOf("Product", "Service", "Fee")),
							statutoryCategoryCodes: array(str()),
						},
						["records", "accounts", "issuingScope", "allowedItemTypes"]
					),
				},
			},
			{
				id: "workspaceData.saveProductService",
				rest: "POST /workspace-data/products-services",
				summary: "Create, quick-create or edit a catalog item",
				source: "apps/backend/src/modules/v1/workspace-data/products-services.ts:286-592",
				note: "Returns the id as a number, unlike the string ids in the list. quickCreate forces Active and rejects a statutory classification. Tax codes sent are ignored.",
				request: {
					schema: object(
						{
							mode: oneOf("create", "edit"),
							id: integerString(),
							quickCreate: bool(),
							name: str({ minLength: 1 }),
							type: oneOf("Product", "Service", "Fee"),
							sku: str(),
							unitPrice: money(),
							cost: money(),
							unit: str(),
							description: str(),
							status: statusLabel(),
							discountable: yesNo(),
							isFood: yesNo(),
							salesAccount: str(),
							notes: str(),
						},
						["mode", "name"]
					),
				},
				response: { schema: object({ ok: { const: true }, id: int() }) },
				errors: [adapterError(409, "SKU already exists.", "duplicate SKU in the company")],
			},
			{
				id: "workspaceData.posTerminals",
				rest: "GET /workspace-data/pos-terminals",
				summary: "Terminals with their invoice series",
				source: "apps/backend/src/modules/v1/workspace-data/pos-terminals.ts:54-231",
				response: { schema: object({ records: array(TERMINAL) }) },
			},
			{
				id: "workspaceData.savePosTerminal",
				rest: "POST /workspace-data/pos-terminals",
				summary: "Create or edit a terminal",
				source: "apps/backend/src/modules/v1/workspace-data/pos-terminals.ts:233-439",
				note: "G07: `branch` is the branch NAME, matched within the company; there is no branch id field. The four sequence fields go together. No id is returned.",
				request: {
					schema: object(
						{
							mode: oneOf("create", "edit"),
							id: integerString(),
							branch: str({ description: "branch NAME" }),
							terminalCode: str(),
							machineIdentificationNo: str(),
							serialNo: str(),
							model: str(),
							permitToUseNo: str(),
							accreditationNo: str(),
							softwareVersion: str(),
							status: statusLabel(),
							onlineStatus: oneOf("Online", "Offline"),
							trainingMode: oneOf("Disabled", "Enabled"),
							sequencePrefix: str(),
							sequenceStart: int({ minimum: 1 }),
							sequenceEnd: int({ minimum: 1 }),
							sequenceNext: int({ minimum: 1 }),
							notes: str(),
						},
						["mode", "branch"]
					),
				},
				response: { schema: ok },
				errors: [
					adapterError(
						409,
						'Branch "Main" not found. Create the branch first.',
						"no branch with that name in the company"
					),
				],
			},
			{
				id: "workspaceData.branches",
				rest: "GET /workspace-data/branches",
				summary: "Branch directory for setup screens",
				source: "apps/backend/src/modules/v1/workspace-data/branches.ts:47-157",
				response: {
					schema: object(
						{
							records: array(BRANCH_RECORD),
							actorBranchId: nullable(int()),
							branchSeriesReady: bool(),
						},
						["records", "actorBranchId"]
					),
				},
			},
		],
	},
	{
		key: "team-account",
		title: "Team/account",
		guide: "§7 Team/account; M03, M23",
		note: "Avatar and signature uploads use the backend multipart route; the web's /upload/* routes are Next.js adapters.",
		webAdapters: ["/upload"],
		operations: [
			{ contract: "users.list" },
			{ contract: "users.get" },
			{ contract: "users.create" },
			{ contract: "users.update" },
			{ contract: "users.resetPassword" },
			{ contract: "users.getEsign" },
			{ contract: "users.setEsign" },
			{
				id: "upload.single",
				rest: "POST /upload/single",
				summary: "Multipart upload (avatar, signature)",
				source: "apps/backend/src/modules/upload/upload.controller.ts:89-107",
				request: {
					contentType: "multipart/form-data",
					query: { folder: str() },
					example: { file: "<binary>" },
				},
				response: { status: 201, example: { key: "avatars/example.png" } },
			},
			{
				id: "setup.prepareCompanyLogoUpload",
				rest: "POST /setup/prepare-company-logo-upload",
				summary: "Prepare a company-logo upload",
				source: "apps/backend/src/modules/v1/setup/setup.controller.ts:27-32",
				response: { status: 201, schema: object({ ok: { const: true }, companyId: str() }) },
			},
		],
	},
	{
		key: "offline-downtime",
		title: "Offline/downtime",
		guide: "§7 Offline/downtime; M24–M27; F6, F7; G04; P12",
		note: "Only prepared sales drafts sync (P12). /offline/sync replays the stored receipt for the same mutationId. Downtime reads stay gated until OFF-6/OFF-7 add branch predicates (G04).",
		operations: [
			{
				id: "offline.context",
				rest: "GET /offline/context",
				summary: "Offline lease for the current user and workspace",
				source:
					"apps/backend/src/modules/v1/workspace-data/offline.ts:48-137; offline.model.ts:112-123",
				response: {
					schema: object({
						userId: str(),
						companyId: str(),
						branchId: nullable(int()),
						name: str(),
						allowedRoutes: array(str()),
						expiresAt: dateTime(),
						lastInvoiceNumber: int(),
					}),
				},
				errors: [
					{
						status: 409,
						code: "CONFLICT",
						message: "Set up your company before enabling offline work.",
					},
				],
			},
			{
				id: "offline.sync",
				rest: "POST /offline/sync",
				summary: "Sync one prepared sales draft",
				source:
					"apps/backend/src/modules/v1/workspace-data/offline.ts:139-241; offline.model.ts:6-51; @repo/contracts offline-invoice.ts",
				note: "`payload` is CreateSalesInvoiceSchema (see salesInvoices.create in orpc-contract.json). createdAt and offlineReference go together; the reference is OFF-YYYYMMDD-HHmmssSSS-<32 hex>.",
				request: {
					schema: object(
						{
							companyId: str({ minLength: 1, maxLength: 200 }),
							mutationId: uuid(),
							kind: { const: "sales-draft" },
							createdAt: dateTime(),
							offlineReference: str({
								maxLength: 55,
								pattern: "^OFF-\\d{8}-\\d{9}-[0-9A-F]{32}$",
								// formatOfflineInvoiceReference(SAMPLE.dateTime, SAMPLE.uuid): Manila time of createdAt + mutationId hex.
								examples: [OFFLINE_REFERENCE_EXAMPLE],
							}),
							payload: object(
								{
									companyId: str(),
									transactionDate: businessDate(),
									documentType: oneOf("sales_invoice", "service_invoice", "commercial_invoice"),
									salesType: oneOf("cash", "credit"),
									lineItems: array(
										object({ quantity: str(), unitPrice: money(), vatInclusive: bool() })
									),
								},
								["companyId", "transactionDate", "lineItems"]
							),
						},
						["companyId", "mutationId", "kind", "payload"]
					),
				},
				response: {
					schema: object(
						{
							mutationId: uuid(),
							kind: { const: "sales-draft" },
							recordId: integerString(),
							referenceNo: str(),
							syncedAt: dateTime(),
							offlineReference: str(),
							offlineCreatedAt: dateTime(),
						},
						["mutationId", "kind", "recordId", "referenceNo", "syncedAt"]
					),
				},
				errors: [
					{ status: 409, code: "CONFLICT", message: "This offline draft could not be confirmed." },
				],
			},
			{
				contract: "einvoiceFunctional.syncOfflineSerial",
				status: "gated",
				note: "Compatibility path, separate from /offline/sync.",
			},
			{ contract: "einvoiceFunctional.manualInvoices", status: "gated" },
			{
				contract: "einvoiceFunctional.offlineReconciliation",
				status: "gated",
				note: "G04: company-only predicate.",
			},
			{
				contract: "einvoiceFunctional.downtimeInvoices",
				status: "gated",
				note: "G04: company-only predicate.",
			},
		],
	},
	{
		key: "archive",
		title: "Archive",
		guide: "§7 Archive; M11; P13",
		note: "Page grant: /accounting/sales-invoice or /accounting/sales-invoice-official-receipt. A pending PDF is not a failed posting (P13).",
		operations: [
			{
				id: "documents.list",
				rest: "GET /accounting/documents",
				summary: "Saved document versions for an invoice or payment",
				source:
					"apps/backend/src/modules/document-archive/document-archive.controller.ts:34-47; archive-types.ts:82-95",
				request: { query: { invoiceId: integerString(), paymentId: integerString() } },
				response: { schema: object({ documents: array(DOCUMENT_METADATA) }) },
			},
			{
				id: "documents.content",
				rest: "GET /accounting/documents/{id}/content",
				params: { id: uuid() },
				summary: "Stream the saved PDF bytes",
				source: "apps/backend/src/modules/document-archive/document-archive.controller.ts:49-64",
				response: { contentType: "application/pdf", example: "<binary PDF>" },
				errors: [
					{
						status: 503,
						code: "DOCUMENT_PDF_PENDING",
						message: "The document is still being prepared.",
					},
				],
			},
			{
				id: "documents.retry",
				rest: "POST /accounting/documents/{id}/retry",
				params: { id: uuid() },
				summary: "Retry document preparation (never repeats the sale)",
				source: "apps/backend/src/modules/document-archive/document-archive.controller.ts:66-75",
				response: { status: 201, schema: object({ status: oneOf("ready", "pending") }) },
			},
			{
				id: "documents.qrCopy",
				rest: "POST /accounting/documents/{id}/qr-copy",
				params: { id: uuid() },
				summary: "Save a QR copy of an issued invoice",
				source: "apps/backend/src/modules/document-archive/document-archive.service.ts:363-474",
				response: {
					status: 201,
					schema: object({
						id: uuid(),
						invoiceId: int(),
						documentNumber: str(),
						event: { const: "invoice_qr_updated" },
						status: oneOf("pending", "ready"),
						created: bool(),
					}),
				},
				errors: [
					{
						status: 409,
						code: "INVOICE_QR_SOURCE_REVIEW_REQUIRED",
						message: "The invoice source needs review before a QR copy.",
					},
				],
			},
		],
	},
	{
		key: "draft-pdf",
		title: "Draft PDF",
		guide: "§7 Draft PDF; M07",
		note: "Renders bytes only; never issues an invoice. Exception to P05: draft amounts are JSON numbers here, used for layout only, never as authoritative totals.",
		webAdapters: ["/api/accounting/invoice-pdf"],
		operations: [
			{
				id: "invoicePdf.render",
				rest: "POST /accounting/invoice-pdf",
				summary: "Render a draft or saved invoice PDF",
				source:
					"apps/backend/src/modules/v1/sales-invoice-official-receipt/invoice-pdf.controller.ts:29-239",
				note: "Body is `{ id }` for a saved invoice or `{ receipt }` for a draft (example).",
				request: {
					schema: object({
						receipt: object(
							{
								companyId: str({ minLength: 1 }),
								documentNo: str(),
								branchId: str(),
								terminalId: str(),
								customerName: str(),
								transactionDate: str(),
								description: str(),
								salesType: oneOf("cash", "credit"),
								documentLabel: oneOf(
									"Sales Invoice",
									"Service Invoice",
									"Commercial Invoice",
									"Official Receipt"
								),
								quantity: num(),
								unitPrice: num(),
								grossAmount: num(),
								discountAmount: num(),
								vatableSales: num(),
								outputVat: num(),
								netAmount: num(),
								isDraft: bool(),
							},
							[
								"companyId",
								"documentNo",
								"customerName",
								"salesType",
								"documentLabel",
								"grossAmount",
								"netAmount",
							]
						),
					}),
				},
				response: { status: 201, contentType: "application/pdf", example: "<binary PDF>" },
				errors: [
					{ status: 504, code: "GATEWAY_TIMEOUT", message: "The PDF took too long to render." },
				],
			},
		],
	},
]
