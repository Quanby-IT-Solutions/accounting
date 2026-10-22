/**
 * Additive, review-only import of the supplied 4M client workbook.
 * Default mode is a READ ONLY production preflight. --apply is explicit.
 * No setup, seed, schema, posting, email, audit-notification, or upsert paths run.
 */
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import { gzipSync, gunzipSync } from "node:zlib"
import assert from "node:assert/strict"

const ROOT = path.resolve(import.meta.dirname, "..")
const requireDb = createRequire(path.join(ROOT, "packages/db/package.json"))
const { Client } = requireDb("pg")
const dotenv = requireDb("dotenv")
const { hashPassword, verifyPassword } = await import(requireDb.resolve("better-auth/crypto"))
const APPLY = process.argv.includes("--apply")
const INPUT = "/private/tmp/4m-review"
const SOURCE = "/Users/tonzxzzz/Downloads/Copy of 4M BOOKS 2025.xlsx"
const EXPECTED_SHA = "e871ccba777658b3ba2338689e4078eb13f553f2ac1ce62c99b7cc06e09fceaf"
const EXPECTED_DB_FINGERPRINT = "cadc3f8d5c60a1c3"
const LOGIN_EMAIL = "4mjar@clients.quanby.invalid"
const COMPANY_TIN = "006794244-0002"
const COMPANY_NAME = "4M-JAR TRUCKING SERVICES COMPANY"
const IMPORT_ID = `4m-books-2025:${EXPECTED_SHA}`
const RESULT = path.join(INPUT, "production-import-result.json")
const CREDENTIALS = path.join(INPUT, "client-login.private.json")
const sha = bytes => createHash("sha256").update(bytes).digest("hex")
const load = name => JSON.parse(fs.readFileSync(path.join(INPUT, name), "utf8"))
const snapshot = load("4m-source-snapshot.json")
const normalized = load("4m-normalized-import-plan.json")
const coverage = load("4m-import-plan-counts.json")
const draft = load("draft-journals.json")
const sourceBytes = fs.readFileSync(SOURCE)
assert.equal(sha(sourceBytes), EXPECTED_SHA, "Source workbook changed; redo review")
assert.equal(snapshot.sha256, EXPECTED_SHA)
assert.equal(normalized.source.sha256, EXPECTED_SHA)
assert.equal(snapshot.sheets.length, 14)
assert.equal(coverage.allRecordsUnposted, true)
assert.equal(coverage.allPopulatedRowsClassified, true)
assert.equal(coverage.APUniqueMatches, 28)
assert.equal(normalized.records.length, 3789)
assert.equal(coverage.sheetCoverage.reduce((n, s) => n + s.preservedPopulatedRows, 0), 4974)
assert.equal(coverage.sheetCoverage.reduce((n, s) => n + s.preservedDataCells, 0), 56294)
assert.equal(snapshot.sheets.reduce((n, s) => n + s.rows.length, 0), 4974)
assert.deepEqual(snapshot.sheets.map(s => [s.index, s.name]), coverage.sheetCoverage.map(s => [s.index, s.name]))

const accountKeys = new Set(draft.accounts.map(a => a.key))
assert.equal(accountKeys.size, draft.accounts.length)
const sourceIds = new Set()
for (const journal of draft.journals) {
 assert.equal(journal.status, "Draft")
 assert.equal(journal.posted, false)
 assert.equal(journal.fiscalYear, "2025")
 assert.match(journal.entryDate, /^2025-\d{2}-\d{2}$/)
 assert.equal(new Date(`${journal.entryDate}T00:00:00Z`).toISOString().slice(0, 10), journal.entryDate)
 assert.equal(Number(journal.entryDate.slice(5, 7)), journal.periodMonth)
 assert(!sourceIds.has(journal.source.sourceId), "Duplicate proposed source journal")
 sourceIds.add(journal.source.sourceId)
 assert(journal.lines.length >= 2)
 let debit = 0, credit = 0
 for (const line of journal.lines) {
  assert(accountKeys.has(line.accountKey))
  assert(Number.isSafeInteger(line.debitCents) && Number.isSafeInteger(line.creditCents))
  assert(line.debitCents >= 0 && line.creditCents >= 0)
  assert((line.debitCents > 0) !== (line.creditCents > 0))
  assert.equal((line.debitCents / 100).toFixed(2), line.debitAmount)
  assert.equal((line.creditCents / 100).toFixed(2), line.creditAmount)
  debit += line.debitCents; credit += line.creditCents
 }
 assert.equal(debit, credit, `Unbalanced source ${journal.source.sourceId}`)
 assert.equal(debit, journal.totalDebitCents)
}

function compressed(value) {
 const raw = Buffer.from(JSON.stringify(value))
 const gz = gzipSync(raw)
 assert.deepEqual(gunzipSync(gz), raw)
 return { encoding: "gzip+base64", uncompressedBytes: raw.length, sha256: sha(raw), content: gz.toString("base64") }
}

const rawUrl = dotenv.parse(fs.readFileSync(path.join(ROOT, "apps/backend/.env"))).DATABASE_URL
assert(rawUrl, "Missing configured database connection")
const url = new URL(rawUrl.replace(/:@([^@/]+)@/, (_m, p) => `:%40${p}@`))
const fingerprint = sha(`${url.hostname}:${url.port}${url.pathname}|${url.username}`).slice(0, 16)
assert.equal(fingerprint, EXPECTED_DB_FINGERPRINT, "Configured database target changed")
const db = new Client({ connectionString: url.toString(), connectionTimeoutMillis: 10000, application_name: "4m-additive-review-import" })

// Only these existing application tables may receive INSERTs.
const WRITABLE = new Set(["users", "companies", "accounts", "password_history", "setup_checklist", "customers", "chart_of_accounts", "finance_chart_accounts", "gl_periods", "gl_journal_entries", "gl_journal_entry_lines", "accounting_migration_exceptions", "security_events", "user_page_access"])
const inserted = Object.fromEntries([...WRITABLE].map(table => [table, []]))
async function insert(table, rows) {
 assert(APPLY, "Writes are unavailable in read-only mode")
 assert(WRITABLE.has(table), `Table not allowed: ${table}`)
 if (!rows.length) return []
 const cols = Object.keys(rows[0])
 assert(cols.every(c => /^[A-Za-z_][A-Za-z0-9_]*$/.test(c)))
 assert(rows.every(row => JSON.stringify(Object.keys(row)) === JSON.stringify(cols)))
 const output = []
 for (let start = 0; start < rows.length; start += 200) {
  const chunk = rows.slice(start, start + 200), params = []
  const values = chunk.map(row => `(${cols.map(c => { params.push(row[c]); return `$${params.length}` }).join(",")})`).join(",")
  const r = await db.query(`INSERT INTO "${table}" (${cols.map(c => `"${c}"`).join(",")}) VALUES ${values} RETURNING *`, params)
  output.push(...r.rows)
 }
 inserted[table].push(...output.map(r => r.id ?? `${r.provider_id}:${r.account_id}`))
 return output
}

async function preserve(table, exclusions) {
 const where = exclusions ? `WHERE (${exclusions.sql}) IS NOT TRUE` : ""
 const r = await db.query(`SELECT count(*)::int AS count, COALESCE(md5(string_agg(md5(to_jsonb(t)::text), '' ORDER BY md5(to_jsonb(t)::text))), md5('')) AS hash FROM "${table}" t ${where}`, exclusions?.params ?? [])
 return r.rows[0]
}

const plan = {
 importId: IMPORT_ID, sourceSha256: EXPECTED_SHA, loginEmail: LOGIN_EMAIL,
 companyName: COMPANY_NAME, companyTinAsSupplied: COMPANY_TIN,
 sheetCount: 14, populatedRows: 4974, sourceCells: 56294,
 stagedRecords: normalized.records.length, draftJournals: draft.journals.length,
 draftLines: draft.journals.reduce((n, j) => n + j.lines.length, 0),
 proposedAccounts: draft.accounts.length, excludedCandidateRows: draft.exclusions.length,
 postedJournals: 0, existingRowsToChange: 0,
 accountAccess: "Internal administrator, explicitly authorized by user",
 companySetup: "Draft; missing registration details and opening trial balance remain unresolved",
 archiveStorage: "company-owned accounting_migration_exceptions; not operational AR/AP/payroll",
 avoidedTables: ["suppliers", "ar_invoices", "ap_supplier_invoices", "sales_invoices", "sales_payments", "gam_page_collections", "audit_logs"],
 avoidedSideEffects: "No setup/posting engines, email, schema changes, resets, or notification-pruning triggers",
}
fs.writeFileSync(path.join(INPUT, "production-import-plan.json"), JSON.stringify(plan, null, 2), { mode: 0o600 })
console.log(JSON.stringify({ mode: APPLY ? "apply" : "read-only", plan }))

let committed = false
try {
 await db.connect()
 await db.query(APPLY ? "BEGIN ISOLATION LEVEL REPEATABLE READ" : "BEGIN READ ONLY")
 await db.query("SET LOCAL statement_timeout = '30s'")
 await db.query("SET LOCAL lock_timeout = '5s'")
 if (APPLY) await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [IMPORT_ID])
 const exists = await db.query("SELECT id FROM companies WHERE regexp_replace(tin,'[^0-9]','','g')=$1 OR lower(legal_name)=lower($2)", [COMPANY_TIN.replace(/\D/g, ""), COMPANY_NAME])
 assert.equal(exists.rowCount, 0, "Client company already exists; no existing identity will be changed")
 const email = await db.query("SELECT id FROM users WHERE lower(email)=lower($1)", [LOGIN_EMAIL])
 assert.equal(email.rowCount, 0, "Login already exists; no existing account will be changed")
 const prior = await db.query("SELECT id FROM accounting_migration_exceptions WHERE payload->>'importId'=$1 LIMIT 1", [IMPORT_ID])
 assert.equal(prior.rowCount, 0, "This workbook import was already recorded")
 const php = await db.query("SELECT currency_code FROM gl_currencies WHERE currency_code='PHP' AND is_active=true AND exchange_rate_to_php=1")
 assert.equal(php.rowCount, 1, "Existing active PHP currency required")
 const enums = await db.query("SELECT t.typname,e.enumlabel FROM pg_enum e JOIN pg_type t ON e.enumtypid=t.oid WHERE t.typname=ANY($1)", [["user_role", "customer_type", "company_status", "business_tax_regime", "issuing_scope", "invoice_strategy", "account_type", "account_normal_balance"]])
 for (const [type, value] of [["user_role","super_administrator"],["customer_type","company"],["company_status","draft"],["business_tax_regime","unconfigured"],["issuing_scope","services_only"],["invoice_strategy","single_mixed"],...draft.accounts.flatMap(a => [["account_type",a.accountType],["account_normal_balance",a.normalBalance]])]) assert(enums.rows.some(r => r.typname === type && r.enumlabel === value), `Required enum unavailable: ${type}/${value}`)
 const triggers = await db.query("SELECT c.relname,t.tgname FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND NOT t.tgisinternal AND c.relname=ANY($1)", [[...WRITABLE]])
 assert.equal(triggers.rowCount, 0, "Import target acquired an application trigger; review side effects")
 const reservedCodes = draft.accounts.map(a => `4MJ25-${a.key.replace('book', '')}`)
 const collisions = await db.query("SELECT account_code FROM finance_chart_accounts WHERE account_code=ANY($1)", [reservedCodes])
 assert.equal(collisions.rowCount, 0, "Proposed account codes already exist")
 if (!APPLY) {
  await db.query("ROLLBACK")
  console.log(JSON.stringify({ preflight: "passed", mutationCount: 0, localPlan: path.join(INPUT, "production-import-plan.json") }))
 } else {
  const companyId = randomUUID(), userId = randomUUID(), now = new Date()
  const accountPrefix = "4MJ25-"
  const filters = {
   users: { sql: "id=$1", params: [userId] }, companies: { sql: "id=$1", params: [companyId] },
   accounts: { sql: "user_id=$1", params: [userId] }, password_history: { sql: "user_id=$1", params: [userId] },
   setup_checklist: { sql: "company_id=$1", params: [companyId] }, customers: { sql: "company_id=$1", params: [companyId] },
   chart_of_accounts: { sql: "company_id=$1", params: [companyId] }, finance_chart_accounts: { sql: "account_code LIKE $1", params: [`${accountPrefix}%`] },
   gl_periods: { sql: "company_id=$1", params: [companyId] }, gl_journal_entries: { sql: "company_id=$1", params: [companyId] },
   gl_journal_entry_lines: { sql: "entry_id IN (SELECT id FROM gl_journal_entries WHERE company_id=$1)", params: [companyId] },
   accounting_migration_exceptions: { sql: "company_id=$1", params: [companyId] }, security_events: { sql: "user_id=$1", params: [userId] },
   user_page_access: { sql: "user_id=$1", params: [userId] },
  }
  const before = {}
  for (const table of [...WRITABLE, "gam_page_collections", "audit_logs", "suppliers"]) before[table] = await preserve(table)
  const password = `4MJ!${randomBytes(18).toString("base64url")}a7`
  const passwordHash = await hashPassword(password)
  assert(await verifyPassword({ hash: passwordHash, password }), "Credential hash verification failed")
  fs.writeFileSync(CREDENTIALS, JSON.stringify({ email: LOGIN_EMAIL, password, companyId, userId, status: "pending-transaction" }, null, 2), { mode: 0o600 })
  await insert("users", [{ id: userId, name: "4M-JAR Internal Administrator", fullname: "4M-JAR Internal Administrator", username: "4mjar", email: LOGIN_EMAIL, role: "super_administrator", isAdmin: true, company_id: companyId, is_suspended: false, email_verified: false, must_change_password: true, restricted_redirect_path: "/dashboard", created_at: now, updated_at: now }])
  await insert("companies", [{ id: companyId, legal_name: COMPANY_NAME, trade_name: COMPANY_NAME, tin: COMPANY_TIN, branch_code: "0002", rdo_code: "", bir_certificate_of_registration_no: "", business_address: "", registered_email: "", registered_phone: "", business_style: "Trucking services", status: "draft", business_tax_regime: "unconfigured", issuing_scope: "services_only", invoice_strategy: "single_mixed", created_by_id: userId, accounts_initialized_at: null, tax_codes_initialized_at: null, compliance_notes: `Historical source import ${IMPORT_ID}. Company name/TIN transcribed from source workbook, not independently verified. RDO, COR, registered address/email/phone, invoice authority and complete opening trial balance were not supplied. All journal proposals are Draft and unposted. Internal administrator access was explicitly authorized; not a restricted external client login.`, created_at: now, updated_at: now }])
  await insert("accounts", [{ id: randomUUID(), account_id: userId, provider_id: "credential", user_id: userId, password: passwordHash, created_at: now, updated_at: now }])
  await insert("password_history", [{ user_id: userId, password_hash: passwordHash, created_at: now }])
  await insert("setup_checklist", [{ company_id: companyId, company_profile_completed: false, chart_of_accounts_completed: true, users_roles_completed: true, status: "pending", created_at: now, updated_at: now }])
  const payors = [...new Set(load("sheet_02.json").rows.filter(r => r.row > 9 && r.row < 254).map(r => r.cells.find(c => c.cell === `C${r.row}`)).filter(Boolean).map(c => c.cached ?? c.value).filter(v => typeof v === "string" && !v.startsWith("=") && v.trim()))]
  await insert("customers", payors.map((name, i) => ({ company_id: companyId, customer_no: `4MJAR-C${String(i + 1).padStart(3, "0")}`, type: "company", name, tin: "", email: "", phone: "", address: "", notes: `Source payor: CASH RECEIPTS 2025. Missing contact/TIN details remain blank. ${IMPORT_ID}`, created_at: now, updated_at: now })))
  const classification = { asset: "Asset", liability: "Liability", equity: "Equity", income: "Revenue", expense: "Expense", contra_income: "Revenue" }
  const catalogue = draft.accounts.map(a => ({ ...a, code: `4MJ25-${a.key.replace('book', '')}`, title: `4M-JAR ${a.source.sheetIndex === 2 ? 'Receipts' : a.source.sheetIndex === 3 ? 'CV' : a.source.sheetIndex === 4 ? 'Office' : a.source.sheetIndex === 5 ? 'Pier' : 'JV'}: ${a.accountName}` }))
  await insert("chart_of_accounts", catalogue.map(a => ({ company_id: companyId, account_code: a.code, account_name: a.title, account_type: a.accountType, normal_balance: a.normalBalance, is_posting_account: true, is_system_required: false, is_active: true, account_notes: `Proposed source-column account only; review before posting. ${a.source.sheet}!${a.source.column}. ${IMPORT_ID}`, created_at: now, updated_at: now })))
  const finance = await insert("finance_chart_accounts", catalogue.map(a => ({ account_code: a.code, title: a.title, classification: classification[a.accountType], normal_balance: a.normalBalance, is_active: true, created_at: now, updated_at: now })))
  const financeByCode = new Map(finance.map(a => [a.account_code, a.id]))
  const financeByKey = new Map(catalogue.map(a => [a.key, financeByCode.get(a.code)]))
  const periods = await insert("gl_periods", Array.from({ length: 12 }, (_, i) => ({ company_id: companyId, fiscal_year: "2025", period_no: i + 1, label: `4M-JAR ${new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2025, i, 1)))} 2025`, status: "Open", created_at: now, updated_at: now })))
  const periodsByMonth = new Map(periods.map(p => [p.period_no, p.label]))
  const headers = await insert("gl_journal_entries", draft.journals.map(j => ({ company_id: companyId, entry_date: `${j.entryDate}T00:00:00+08:00`, description: j.description, reference_no: j.referenceKey, period: periodsByMonth.get(j.periodMonth), currency_code: "PHP", exchange_rate: "1.000000", status: "Draft", fiscal_year: "2025", notes: `${j.notes}\nSource workbook SHA256 ${EXPECTED_SHA}; ${j.source.sheet}!row ${j.source.row}. Original reference ${j.originalDocumentReference ?? '(blank)'}. Import ${IMPORT_ID}.`, source_module: "client-workbook-import", source_document_type: j.bookKind, source_document_id: `${EXPECTED_SHA}:${j.source.sourceId}`, source_reference: `${j.source.sheet}!row ${j.source.row}; original ${j.originalDocumentReference ?? '(blank)'}`, is_manual: true, preparer_id: userId, created_by_id: userId, created_at: now, updated_at: now })))
  const headerByReference = new Map(headers.map(j => [j.reference_no, j.id]))
  await insert("gl_journal_entry_lines", draft.journals.flatMap(j => j.lines.map((line, k) => ({ entry_id: headerByReference.get(j.referenceKey), line_no: k + 1, account_id: financeByKey.get(line.accountKey), debit_amount: line.debitAmount, credit_amount: line.creditAmount, currency_amount: line.debitCents > 0 ? line.debitAmount : line.creditAmount, remarks: `${j.source.sheet}!${line.sourceCell}; proposed from signed source split; review required`, created_at: now, updated_at: now }))))
  const archiveRows = []
  function archive(kind, reason, data, metadata = {}) {
   const encoded = compressed(data)
   archiveRows.push({ company_id: companyId, legacy_journal_entry_id: null, exception_type: kind, reason, payload: JSON.stringify({ importId: IMPORT_ID, sourceSha256: EXPECTED_SHA, status: "unposted-review", ...metadata, archive: encoded }), resolved_at: null, created_at: now })
  }
  for (const sheet of snapshot.sheets) archive("client_workbook_source_sheet", "Complete source sheet preserved without changing values or posting balances.", sheet, { sheetIndex: sheet.index, sheetName: sheet.name })
  archive("client_workbook_original_file", "Original client workbook preserved byte-for-byte.", { fileName: path.basename(SOURCE), encoding: "base64", bytes: sourceBytes.toString("base64"), byteLength: sourceBytes.length })
  archive("client_workbook_supporting_xml", "Original workbook metadata, styles and comment/task parts preserved.", { ancillaryXml: snapshot.ancillaryXml, archiveManifest: snapshot.archiveManifest, sourcePolicy: snapshot.sourcePolicy })
  archive("client_workbook_normalized_review", "All normalized source/support records, master candidates and review issues; not operational invoices, payroll or posted books.", normalized)
  archive("client_workbook_draft_mapping", "Exact proposed journal/account mappings and excluded rows; all require review.", draft)
  archive("client_workbook_import_manifest", "Additive import manifest. No source amounts approved or posted; registration and opening data incomplete.", { plan, companyId, userId, coverage, insertedCountsBeforeArchive: Object.fromEntries(Object.entries(inserted).map(([k, v]) => [k, v.length])), journalReferences: headers.map(j => j.reference_no) })
  const archives = await insert("accounting_migration_exceptions", archiveRows)
  await insert("security_events", [{ user_id: userId, event_type: "account_change", details: JSON.stringify({ action: "created_internal_admin_with_review_import", companyId, importId: IMPORT_ID, sourceSha256: EXPECTED_SHA, counts: plan, archiveIds: archives.map(a => a.id), existingRowsChanged: 0, authorization: "Human explicitly requested new client account/data and enabled internal administrator access" }), occurred_at: now }])
  const totals = await db.query("SELECT count(*)::int AS journals, count(*) FILTER (WHERE status='Posted')::int AS posted FROM gl_journal_entries WHERE company_id=$1", [companyId])
  assert.equal(totals.rows[0].journals, draft.journals.length)
  assert.equal(totals.rows[0].posted, 0)
  const unbalanced = await db.query("SELECT je.id FROM gl_journal_entries je JOIN gl_journal_entry_lines l ON l.entry_id=je.id WHERE je.company_id=$1 GROUP BY je.id HAVING sum(l.debit_amount)<>sum(l.credit_amount)", [companyId])
  assert.equal(unbalanced.rowCount, 0)
  const archiveCheck = await db.query("SELECT id,payload FROM accounting_migration_exceptions WHERE company_id=$1 ORDER BY id", [companyId])
  assert.equal(archiveCheck.rowCount, 19)
  for (const r of archiveCheck.rows) {
   const encoded = r.payload.archive, raw = gunzipSync(Buffer.from(encoded.content, "base64"))
   assert.equal(raw.length, encoded.uncompressedBytes)
   assert.equal(sha(raw), encoded.sha256)
   if (r.payload.sheetIndex) assert.equal(JSON.parse(raw).index, r.payload.sheetIndex)
   if (r.payload.sourceSha256) assert.equal(r.payload.sourceSha256, EXPECTED_SHA)
  }
  const fileArchive = archiveCheck.rows.find(r => r.payload.archive && !r.payload.sheetIndex && JSON.parse(gunzipSync(Buffer.from(r.payload.archive.content,"base64"))).fileName)
  const restoredFile = JSON.parse(gunzipSync(Buffer.from(fileArchive.payload.archive.content,"base64")))
  assert.equal(sha(Buffer.from(restoredFile.bytes, "base64")), EXPECTED_SHA)
  const unchanged = {}
  for (const table of Object.keys(before)) {
   const after = await preserve(table, filters[table])
   assert.deepEqual(after, before[table], `Pre-existing rows changed in ${table}; aborting whole transaction`)
   unchanged[table] = { rows: before[table].count, fingerprint: before[table].hash, unchanged: true }
  }
  const result = { ...plan, companyId, userId, archiveIds: archives.map(a => a.id), insertedCounts: Object.fromEntries(Object.entries(inserted).map(([k, v]) => [k, v.length])), existingDataVerification: unchanged, credentialsVerified: true, loginEnabled: true, requiresPasswordChange: true, onboardingComplete: false, committedAt: new Date().toISOString() }
  await db.query("COMMIT")
  committed = true
  fs.writeFileSync(RESULT, JSON.stringify(result, null, 2), { mode: 0o600 })
  fs.writeFileSync(CREDENTIALS, JSON.stringify({ email: LOGIN_EMAIL, password, companyId, userId, status: "created-active-internal-administrator", requiresPasswordChange: true }, null, 2), { mode: 0o600 })
  console.log(JSON.stringify({ status: "committed", companyId, userId, insertedCounts: result.insertedCounts, existingRowsUnchanged: true, loginEnabled: true, resultFile: RESULT, credentialsFile: CREDENTIALS }))
 }
} catch (error) {
 if (!committed) {
  try { await db.query("ROLLBACK") } catch {}
  if (fs.existsSync(CREDENTIALS)) {
   const current = JSON.parse(fs.readFileSync(CREDENTIALS))
   if (current.status === "pending-transaction") fs.writeFileSync(CREDENTIALS, JSON.stringify({ ...current, status: "rolled-back-not-created" }, null, 2), { mode: 0o600 })
  }
 }
 console.error(JSON.stringify({ status: committed ? "committed-local-receipt-error" : "rolled-back", code: error.code ?? error.name, message: error.message }))
 process.exitCode = 1
} finally { await db.end() }
