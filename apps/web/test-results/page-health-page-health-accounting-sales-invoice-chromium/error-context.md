# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: page-health.spec.ts >> page health /accounting/sales-invoice
- Location: e2e/page-health.spec.ts:24:2

# Error details

```
Error: expect(received).toBeGreaterThan(expected)

Expected: > 30
Received:   2
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - generic [ref=e3]: xl
  - generic [ref=e4]:
    - generic [ref=e7]:
      - generic [ref=e8]:
        - list [ref=e9]:
          - listitem [ref=e10]:
            - link "QAS accounting logo QAcctg POS + Accounting" [ref=e11] [cursor=pointer]:
              - /url: /dashboard
              - img "QAS accounting logo" [ref=e13]
              - generic [ref=e14]:
                - generic [ref=e15]: QAcctg
                - generic [ref=e16]: POS + Accounting
        - list [ref=e17]:
          - listitem [ref=e18]:
            - button "Add source document" [ref=e19]:
              - img [ref=e20]
              - generic [ref=e22]: Add Source Document
      - generic [ref=e24]:
        - generic [ref=e25]: Workspace
        - list [ref=e27]:
          - listitem [ref=e28]:
            - link "Open Dashboard" [ref=e30] [cursor=pointer]:
              - /url: /dashboard
              - img [ref=e31]
              - generic [ref=e36]: Dashboard
          - listitem [ref=e37]:
            - generic [ref=e38]:
              - button "Open Setup modules" [ref=e39]:
                - img [ref=e40]
                - generic [ref=e43]: Setup
              - button "Collapse Setup" [expanded] [ref=e44]:
                - img [ref=e45]
            - list [ref=e47]:
              - listitem [ref=e48]:
                - link "Company Profile CP" [ref=e49] [cursor=pointer]:
                  - /url: /accounting/company-profile
                  - generic [ref=e50]: Company Profile
                  - generic [ref=e51]: CP
              - listitem [ref=e52]:
                - link "Chart of Accounts COA" [ref=e53] [cursor=pointer]:
                  - /url: /accounting/chart-of-accounts
                  - generic [ref=e54]: Chart of Accounts
                  - generic [ref=e55]: COA
              - listitem [ref=e56]:
                - link "Tax Configuration TAX" [ref=e57] [cursor=pointer]:
                  - /url: /accounting/tax-configuration
                  - generic [ref=e58]: Tax Configuration
                  - generic [ref=e59]: TAX
              - listitem [ref=e60]:
                - link "Invoice Template RT" [ref=e61] [cursor=pointer]:
                  - /url: /accounting/receipt-template
                  - generic [ref=e62]: Invoice Template
                  - generic [ref=e63]: RT
              - listitem [ref=e64]:
                - link "Suppliers" [ref=e65] [cursor=pointer]:
                  - /url: /shared/suppliers-directory
                  - generic [ref=e66]: Suppliers
              - listitem [ref=e67]:
                - link "Opening Trial Balance OTB" [ref=e68] [cursor=pointer]:
                  - /url: /accounting/opening-trial-balance
                  - generic [ref=e69]: Opening Trial Balance
                  - generic [ref=e70]: OTB
              - listitem [ref=e71]:
                - link "User Management USR" [ref=e72] [cursor=pointer]:
                  - /url: /accounting/user-management
                  - generic [ref=e73]: User Management
                  - generic [ref=e74]: USR
          - listitem [ref=e75]:
            - generic [ref=e76]:
              - button "Toggle SOURCE DOCUMENTS modules" [ref=e77]:
                - img [ref=e78]
                - generic [ref=e81]: SOURCE DOCUMENTS
              - button "Collapse SOURCE DOCUMENTS" [expanded] [ref=e82]:
                - img [ref=e83]
            - list [ref=e85]:
              - listitem [ref=e86]:
                - link "Invoice SI" [ref=e87] [cursor=pointer]:
                  - /url: /accounting/sales-invoice
                  - generic [ref=e88]: Invoice
                  - generic [ref=e89]: SI
              - listitem [ref=e90]:
                - link "Purchase Invoice" [ref=e91] [cursor=pointer]:
                  - /url: /accounting/accounts-payable
                  - generic [ref=e92]: Purchase Invoice
          - listitem [ref=e93]:
            - generic [ref=e94]:
              - button "Toggle Payments modules" [ref=e95]:
                - img [ref=e96]
                - generic [ref=e99]: Payments
              - button "Collapse Payments" [expanded] [ref=e100]:
                - img [ref=e101]
            - list [ref=e103]:
              - listitem [ref=e104]:
                - link "Payments PAY" [ref=e105] [cursor=pointer]:
                  - /url: /accounting/payments
                  - generic [ref=e106]: Payments
                  - generic [ref=e107]: PAY
              - listitem [ref=e108]:
                - link "Receipts" [ref=e109] [cursor=pointer]:
                  - /url: /accounting/receipts
                  - generic [ref=e110]: Receipts
          - listitem [ref=e111]:
            - generic [ref=e112]:
              - button "Toggle Books modules" [ref=e113]:
                - img [ref=e114]
                - generic [ref=e117]: Books
              - button "Collapse Books" [expanded] [ref=e118]:
                - img [ref=e119]
            - list [ref=e121]:
              - listitem [ref=e122]:
                - link "Sales Book Journal" [ref=e123] [cursor=pointer]:
                  - /url: /accounting/sales-book-journal
                  - generic [ref=e124]: Sales Book Journal
              - listitem [ref=e125]:
                - link "Cash Receipts Journal" [ref=e126] [cursor=pointer]:
                  - /url: /accounting/cash-receipts-journal
                  - generic [ref=e127]: Cash Receipts Journal
              - listitem [ref=e128]:
                - link "Purchases Book Journal" [ref=e129] [cursor=pointer]:
                  - /url: /accounting/purchases-book-journal
                  - generic [ref=e130]: Purchases Book Journal
              - listitem [ref=e131]:
                - link "Cash Disbursements Journal" [ref=e132] [cursor=pointer]:
                  - /url: /accounting/cash-disbursements-journal
                  - generic [ref=e133]: Cash Disbursements Journal
              - listitem [ref=e134]:
                - link "General Journal GJ" [ref=e135] [cursor=pointer]:
                  - /url: /accounting/general-journal
                  - generic [ref=e136]: General Journal
                  - generic [ref=e137]: GJ
              - listitem [ref=e138]:
                - link "General Ledger GL" [ref=e139] [cursor=pointer]:
                  - /url: /accounting/general-ledger
                  - generic [ref=e140]: General Ledger
                  - generic [ref=e141]: GL
          - listitem [ref=e142]:
            - generic [ref=e143]:
              - button "Toggle Financial Reports modules" [ref=e144]:
                - img [ref=e145]
                - generic [ref=e148]: Financial Reports
              - button "Collapse Financial Reports" [expanded] [ref=e149]:
                - img [ref=e150]
            - list [ref=e152]:
              - listitem [ref=e153]:
                - link "Trial Balance TB" [ref=e154] [cursor=pointer]:
                  - /url: /accounting/trial-balance
                  - generic [ref=e155]: Trial Balance
                  - generic [ref=e156]: TB
              - listitem [ref=e157]:
                - link "Financial Statements FS" [ref=e158] [cursor=pointer]:
                  - /url: /accounting/financial-statements
                  - generic [ref=e159]: Financial Statements
                  - generic [ref=e160]: FS
              - listitem [ref=e161]:
                - link "Tax Returns BIR" [ref=e162] [cursor=pointer]:
                  - /url: /accounting/bir-reports
                  - generic [ref=e163]: Tax Returns
                  - generic [ref=e164]: BIR
              - listitem [ref=e165]:
                - link "Schedules" [ref=e166] [cursor=pointer]:
                  - /url: /accounting/schedules
                  - generic [ref=e167]: Schedules
          - listitem [ref=e168]:
            - generic [ref=e169]:
              - button "Toggle BIR Compliance modules" [ref=e170]:
                - img [ref=e171]
                - generic [ref=e175]: BIR Compliance
              - button "Collapse BIR Compliance" [expanded] [ref=e176]:
                - img [ref=e177]
            - list [ref=e179]:
              - listitem [ref=e180]:
                - link "Company CP" [ref=e181] [cursor=pointer]:
                  - /url: /accounting/company-profile
                  - generic [ref=e182]: Company
                  - generic [ref=e183]: CP
              - listitem [ref=e184]:
                - link "Products and Services PS" [ref=e185] [cursor=pointer]:
                  - /url: /accounting/products-services
                  - generic [ref=e186]: Products and Services
                  - generic [ref=e187]: PS
              - listitem [ref=e188]:
                - link "Customers CUS" [ref=e189] [cursor=pointer]:
                  - /url: /accounting/customers
                  - generic [ref=e190]: Customers
                  - generic [ref=e191]: CUS
              - listitem [ref=e192]:
                - link "Discounts DISC" [ref=e193] [cursor=pointer]:
                  - /url: /accounting/discounts
                  - generic [ref=e194]: Discounts
                  - generic [ref=e195]: DISC
              - listitem [ref=e196]:
                - link "Void Transactions VOID" [ref=e197] [cursor=pointer]:
                  - /url: /accounting/void-transactions
                  - generic [ref=e198]: Void Transactions
                  - generic [ref=e199]: VOID
              - listitem [ref=e200]:
                - link "Refund Transactions REF" [ref=e201] [cursor=pointer]:
                  - /url: /accounting/refund-transactions
                  - generic [ref=e202]: Refund Transactions
                  - generic [ref=e203]: REF
              - listitem [ref=e204]:
                - link "Sales Return RET" [ref=e205] [cursor=pointer]:
                  - /url: /accounting/sales-return
                  - generic [ref=e206]: Sales Return
                  - generic [ref=e207]: RET
              - listitem [ref=e208]:
                - link "X Reading X" [ref=e209] [cursor=pointer]:
                  - /url: /accounting/x-reading
                  - generic [ref=e210]: X Reading
                  - generic [ref=e211]: X
              - listitem [ref=e212]:
                - link "Z Reading Z" [ref=e213] [cursor=pointer]:
                  - /url: /accounting/z-reading
                  - generic [ref=e214]: Z Reading
                  - generic [ref=e215]: Z
              - listitem [ref=e216]:
                - link "Task Manager TSK" [ref=e217] [cursor=pointer]:
                  - /url: /accounting/task-manager
                  - generic [ref=e218]: Task Manager
                  - generic [ref=e219]: TSK
              - listitem [ref=e220]:
                - link "Audit Trail AUD" [ref=e221] [cursor=pointer]:
                  - /url: /accounting/audit-trail
                  - generic [ref=e222]: Audit Trail
                  - generic [ref=e223]: AUD
              - listitem [ref=e224]:
                - link "Backup and Disaster Recovery BDR" [ref=e225] [cursor=pointer]:
                  - /url: /accounting/backup-disaster-recovery
                  - generic [ref=e226]: Backup and Disaster Recovery
                  - generic [ref=e227]: BDR
              - listitem [ref=e228]:
                - link "BI Analytics BI" [ref=e229] [cursor=pointer]:
                  - /url: /accounting/bi-analytics
                  - generic [ref=e230]: BI Analytics
                  - generic [ref=e231]: BI
          - listitem [ref=e232]:
            - generic [ref=e233]:
              - button "Toggle BIR Forms modules" [ref=e234]:
                - img [ref=e235]
                - generic [ref=e238]: BIR Forms
              - button "Collapse BIR Forms" [expanded] [ref=e239]:
                - img [ref=e240]
            - list [ref=e242]:
              - listitem [ref=e243]:
                - link "BIR Form No. 0605" [ref=e244] [cursor=pointer]:
                  - /url: /accounting/bir-forms/0605
                  - generic [ref=e245]: BIR Form No. 0605
              - listitem [ref=e246]:
                - link "BIR Form No. 2550Q" [ref=e247] [cursor=pointer]:
                  - /url: /accounting/bir-forms/2550q
                  - generic [ref=e248]: BIR Form No. 2550Q
              - listitem [ref=e249]:
                - link "BIR Form No. 2551Q" [ref=e250] [cursor=pointer]:
                  - /url: /accounting/bir-forms/2551q
                  - generic [ref=e251]: BIR Form No. 2551Q
      - list [ref=e253]:
        - listitem [ref=e254]:
          - button "QA Quanby Admin admin@quanby.com" [ref=e255]:
            - generic [ref=e257]: QA
            - generic [ref=e258]:
              - generic [ref=e259]: Quanby Admin
              - generic [ref=e260]: admin@quanby.com
            - img [ref=e261]
      - button "Toggle Sidebar" [ref=e264]
    - main [ref=e265]:
      - generic [ref=e267]:
        - generic [ref=e268]:
          - button "Toggle Sidebar" [ref=e269]:
            - img
            - generic [ref=e270]: Toggle Sidebar
          - separator [ref=e271]
          - navigation "breadcrumb" [ref=e272]:
            - list [ref=e273]:
              - listitem [ref=e274]:
                - link "Home" [ref=e275] [cursor=pointer]:
                  - /url: /
              - listitem [ref=e276]:
                - img [ref=e277]
              - listitem [ref=e279]:
                - link "Accounting" [ref=e280] [cursor=pointer]:
                  - /url: /accounting
              - listitem [ref=e281]:
                - img [ref=e282]
              - listitem [ref=e284]:
                - link "Sales Invoice" [disabled] [ref=e285]
        - button "Search pages and data... ⌘K" [ref=e287]:
          - img [ref=e289]
          - generic [ref=e292]: Search pages and data...
          - generic [ref=e293]: ⌘K
        - generic [ref=e294]:
          - heading "Workspace Search" [level=2] [ref=e295]
          - paragraph [ref=e296]: Search sidebar pages and accounting data.
        - button [ref=e298]:
          - img [ref=e299]
      - generic [ref=e302]:
        - generic [ref=e306]:
          - generic [ref=e308]:
            - generic [ref=e309]:
              - navigation "breadcrumb" [ref=e310]:
                - list [ref=e311]:
                  - listitem [ref=e312]:
                    - link "Dashboard" [ref=e313] [cursor=pointer]:
                      - /url: /dashboard
                  - listitem [ref=e314]:
                    - img [ref=e315]
                  - listitem [ref=e317]:
                    - link "Quanby POS + Accounting" [ref=e318] [cursor=pointer]:
                      - /url: /accounting
                  - listitem [ref=e319]:
                    - img [ref=e320]
                  - listitem [ref=e322]:
                    - link "Sales" [ref=e323] [cursor=pointer]:
                      - /url: /accounting?category=sales
                  - listitem [ref=e324]:
                    - img [ref=e325]
                  - listitem [ref=e327]:
                    - link "Invoice" [disabled] [ref=e328]
              - heading "Invoice" [level=1] [ref=e329]
              - paragraph [ref=e330]: Create primary sales invoice drafts, post one compliant invoice number, and review invoice-first transaction details.
            - generic [ref=e332]:
              - generic [ref=e333]: Primary Invoice
              - generic [ref=e334]: 0 records
              - button "Create Invoice" [ref=e335]
          - generic [ref=e337]:
            - generic [ref=e338]:
              - generic [ref=e340]: Total Invoiced
              - generic [ref=e343]: Outstanding
              - generic [ref=e346]: Submitted
              - generic [ref=e349]: Drafts
            - generic [ref=e351]:
              - generic [ref=e352]:
                - generic [ref=e354]:
                  - generic [ref=e355]: Invoice Records
                  - generic [ref=e356]: Search by invoice, transaction, customer, status, or date range.
                - generic [ref=e357]:
                  - generic [ref=e358]:
                    - generic [ref=e359]: Search
                    - textbox "Search" [ref=e360]:
                      - /placeholder: Search invoice no., transaction no., customer
                  - generic [ref=e361]:
                    - generic [ref=e362]: Status
                    - combobox "Status" [ref=e363]:
                      - generic [ref=e364]: all
                      - img
                    - textbox [ref=e365]: all
                  - generic [ref=e366]:
                    - generic [ref=e367]: Date From
                    - textbox "Date From" [ref=e368]
                  - generic [ref=e369]:
                    - generic [ref=e370]: Date To
                    - textbox "Date To" [ref=e371]
              - table [ref=e373]:
                - rowgroup [ref=e374]:
                  - row "Invoice No. Invoice Date Type Customer Net Balance Status Actions" [ref=e375]:
                    - columnheader "Invoice No." [ref=e376]
                    - columnheader "Invoice Date" [ref=e377]
                    - columnheader "Type" [ref=e378]
                    - columnheader "Customer" [ref=e379]
                    - columnheader "Net" [ref=e380]
                    - columnheader "Balance" [ref=e381]
                    - columnheader "Status" [ref=e382]
                    - columnheader "Actions" [ref=e383]
                - rowgroup [ref=e384]:
                  - row [ref=e385]:
                    - cell [ref=e386]
                    - cell [ref=e389]
                    - cell [ref=e391]
                    - cell [ref=e393]
                    - cell [ref=e395]
                    - cell [ref=e397]
                    - cell [ref=e399]
                    - cell [ref=e401]
                  - row [ref=e403]:
                    - cell [ref=e404]
                    - cell [ref=e407]
                    - cell [ref=e409]
                    - cell [ref=e411]
                    - cell [ref=e413]
                    - cell [ref=e415]
                    - cell [ref=e417]
                    - cell [ref=e419]
                  - row [ref=e421]:
                    - cell [ref=e422]
                    - cell [ref=e425]
                    - cell [ref=e427]
                    - cell [ref=e429]
                    - cell [ref=e431]
                    - cell [ref=e433]
                    - cell [ref=e435]
                    - cell [ref=e437]
                  - row [ref=e439]:
                    - cell [ref=e440]
                    - cell [ref=e443]
                    - cell [ref=e445]
                    - cell [ref=e447]
                    - cell [ref=e449]
                    - cell [ref=e451]
                    - cell [ref=e453]
                    - cell [ref=e455]
                  - row [ref=e457]:
                    - cell [ref=e458]
                    - cell [ref=e461]
                    - cell [ref=e463]
                    - cell [ref=e465]
                    - cell [ref=e467]
                    - cell [ref=e469]
                    - cell [ref=e471]
                    - cell [ref=e473]
                  - row [ref=e475]:
                    - cell [ref=e476]
                    - cell [ref=e479]
                    - cell [ref=e481]
                    - cell [ref=e483]
                    - cell [ref=e485]
                    - cell [ref=e487]
                    - cell [ref=e489]
                    - cell [ref=e491]
                  - row [ref=e493]:
                    - cell [ref=e494]
                    - cell [ref=e497]
                    - cell [ref=e499]
                    - cell [ref=e501]
                    - cell [ref=e503]
                    - cell [ref=e505]
                    - cell [ref=e507]
                    - cell [ref=e509]
                  - row [ref=e511]:
                    - cell [ref=e512]
                    - cell [ref=e515]
                    - cell [ref=e517]
                    - cell [ref=e519]
                    - cell [ref=e521]
                    - cell [ref=e523]
                    - cell [ref=e525]
                    - cell [ref=e527]
                  - row [ref=e529]:
                    - cell [ref=e530]
                    - cell [ref=e533]
                    - cell [ref=e535]
                    - cell [ref=e537]
                    - cell [ref=e539]
                    - cell [ref=e541]
                    - cell [ref=e543]
                    - cell [ref=e545]
                  - row [ref=e547]:
                    - cell [ref=e548]
                    - cell [ref=e551]
                    - cell [ref=e553]
                    - cell [ref=e555]
                    - cell [ref=e557]
                    - cell [ref=e559]
                    - cell [ref=e561]
                    - cell [ref=e563]
              - generic "Table pagination" [ref=e565]:
                - generic [ref=e566]:
                  - generic [ref=e567]: Showing 0-0 of 0 invoice
                  - generic [ref=e568]:
                    - generic [ref=e569]: Rows per page
                    - combobox "Rows per page" [ref=e570]:
                      - option "10" [selected]
                      - option "20"
                      - option "50"
                      - option "100"
                - generic [ref=e571]:
                  - button "Previous" [disabled]
                  - button "1" [ref=e572]
                  - button "Next" [disabled]
        - button "Flow" [ref=e573]:
          - img
          - generic [ref=e574]: Flow
  - region "Notifications alt+T"
  - alert [ref=e575]
```

# Test source

```ts
  1  | /* eslint-disable no-restricted-properties */
  2  | import { readdirSync } from "node:fs"
  3  | import { join } from "node:path"
  4  | import { expect, test } from "@playwright/test"
  5  | 
  6  | import { BIR_FORM_CATALOG, birFormPath } from "../features/accounting-fmis/bir-form-catalog"
  7  | 
  8  | const root = join(process.cwd(), "app/(site)/(workspace)")
  9  | function routes(dir: string): string[] {
  10 | 	return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  11 | 		if (entry.isDirectory() && !entry.name.startsWith("[")) return routes(join(dir, entry.name))
  12 | 		return entry.name === "page.tsx" ? [dir.slice(root.length) || "/"] : []
  13 | 	})
  14 | }
  15 | const paths = [...routes(root), ...BIR_FORM_CATALOG.map(form => birFormPath(form.slug))]
  16 | test.skip(!process.env.PLAYWRIGHT_BASE_URL, "Use the isolated QA server")
  17 | test.beforeEach(async ({ page }) => {
  18 | 	const base = new URL(test.info().project.use.baseURL!).origin
  19 | 	const result = await page.request.post("/api/v1/auth/sign-in/email", {
  20 | 		headers: { Origin: base },
  21 | 		data: { email: "admin@quanby.com", password: "password123" },
  22 | 	})
  23 | 	expect(result.status()).toBe(200)
  24 | })
  25 | for (const path of paths) {
  26 | 	test(`page health ${path}`, async ({ page }) => {
  27 | 		test.setTimeout(60000)
  28 | 		const errors: string[] = []
  29 | 		page.on("pageerror", error => errors.push(error.message))
  30 | 		page.on("response", response => {
  31 | 			if (
  32 | 				response.status() >= 500 &&
  33 | 				new URL(response.url()).origin === new URL(test.info().project.use.baseURL!).origin
  34 | 			)
  35 | 				errors.push(`${response.status()} ${new URL(response.url()).pathname}`)
> 36 | 		})
     |                              ^ Error: expect(received).toBeGreaterThan(expected)
  37 | 		const response = await page.goto(path, { waitUntil: "domcontentloaded" })
  38 | 		expect(response?.status()).toBeLessThan(400)
  39 | 		await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => undefined)
  40 | 		const body = await page.locator("body").innerText()
  41 | 		expect(body.trim().length).toBeGreaterThan(30)
  42 | 		expect(body).not.toMatch(
  43 | 			/Application error:|Internal Server Error|This page could not be found/
  44 | 		)
  45 | 		expect(new URL(page.url()).pathname).not.toBe("/login")
  46 | 		expect(errors).toEqual([])
  47 | 	})
  48 | }
  49 | 
```