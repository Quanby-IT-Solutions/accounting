import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import { test } from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const compile = file =>
	ts.transpileModule(readFileSync(resolve(root, file), "utf8"), {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			experimentalDecorators: true,
		},
	}).outputText
const load = (
	file,
	require = () => {
		throw Error("Unexpected import")
	}
) => {
	const module = { exports: {} }
	vm.runInNewContext(compile(file), { module, exports: module.exports, require })
	return module.exports
}
const base = load("packages/contracts/src/bir-filing.ts")
const rules = load("packages/contracts/src/bir-deadline-adjustments.ts", name => {
	assert.equal(name, "./bir-filing.js")
	return base
})
const rows = base.BIR_FORM_CODES.map(formType => ({ formType, filingStartDate: "2024-01-01" }))
const run = (formType, periodStart, periodEnd, extra = {}, company = { rdoCode: "080" }) =>
	rules.calculateAdjustedBirDeadline(
		{ formType, periodStart, periodEnd, filingChannel: "non_efps", ...extra },
		rows,
		company
	)
test("Saturday/Sunday deadlines advance to Monday with an auditable trace", () => {
	const r = run("2550Q", "2026-01-01", "2026-03-31")
	assert.equal(r.baseDueDate, "2026-04-25")
	assert.equal(r.adjustedDueDate, "2026-04-27")
	assert.equal(r.status, "adjusted_calculated")
	assert.equal(r.adjustments.length, 2)
	assert.ok(r.adjustments.every(s => s.kind === "weekend" && s.appliesTo === "filing"))
	assert.equal(r.finalDueDate, null)
})
test("consecutive holidays and weekends roll forward without treating working holidays as days off", () => {
	for (const [from, to] of [
		["2026-04-02", "2026-04-06"],
		["2026-08-21", "2026-08-24"],
		["2026-10-31", "2026-11-03"],
		["2026-12-24", "2026-12-28"],
		["2026-02-25", "2026-02-25"],
		["2026-03-20", "2026-03-23"],
		["2026-05-27", "2026-05-28"],
	])
		assert.equal(rules.nextNationalBusinessDay(from, "filing", []), to)
})
test("every loaded national holiday has a source and is moved off", () => {
	for (const [day, , source] of rules.NATIONAL_HOLIDAYS_2026) {
		assert.ok(source.startsWith("https://"))
		const adjusted = rules.nextNationalBusinessDay(day, "filing", [])
		assert.ok(adjusted === null || adjusted > day)
	}
})
test("unverified years and year crossings never invent an adjusted date", () => {
	assert.equal(rules.nextNationalBusinessDay("2026-12-31", "filing", []), "2027-01-04")
	assert.equal(rules.nextNationalBusinessDay("2028-01-01", "filing", []), null)
	const r = run("1601-C", "2026-12-01", "2026-12-31")
	assert.equal(r.status, "needs_review")
	assert.equal(r.adjustedDueDate, "2027-01-15")
	assert.ok(r.warnings.some(w => w.includes("Eidul")))
	assert.equal(r.baseDueDate, "2027-01-15")
	assert.throws(() => rules.nextNationalBusinessDay("2026-02-30", "filing", []))
})
for (const [group, day, adjusted] of [
	["A", "15", "15"],
	["B", "14", "14"],
	["C", "13", "13"],
	["D", "12", "13"],
	["E", "11", "13"],
])
	test(`eFPS ${group} uses its filing day independently of payment`, () => {
		const r = run("1601-C", "2026-03-01", "2026-03-31", { filingChannel: "efps", efpsGroup: group })
		assert.equal(r.scheduledDueDate, `2026-04-${day}`)
		assert.equal(r.adjustedDueDate, `2026-04-${adjusted}`)
		assert.equal(r.paymentDueDate, "2026-04-15")
	})
test("eFPS schedules require the verified group; invalid values are rejected", () => {
	const r = run("1601-C", "2026-01-01", "2026-01-31", { filingChannel: "efps" })
	assert.equal(r.status, "needs_review")
	assert.equal(r.adjustedDueDate, null)
	assert.throws(
		() => run("1601-C", "2026-01-01", "2026-01-31", { filingChannel: "efps", efpsGroup: "Z" }),
		/group/
	)
	assert.throws(
		() => run("1601-C", "2026-01-01", "2026-01-31", { ebirFormsOutageAffected: true }),
		/outage/
	)
})
test("December eFPS withholding filing stays Jan 11-15 but payment is Jan 20", () => {
	const r = run("1601-C", "2025-12-01", "2025-12-31", { filingChannel: "efps", efpsGroup: "E" })
	assert.equal(r.scheduledDueDate, "2026-01-11")
	assert.equal(r.adjustedDueDate, "2026-01-12")
	assert.equal(r.paymentDueDate, "2026-01-20")
})
test("registration and first-period checks cannot be bypassed through adjusted calculation", () => {
	assert.throws(
		() =>
			rules.calculateAdjustedBirDeadline(
				{
					formType: "2550Q",
					periodStart: "2026-01-01",
					periodEnd: "2026-03-31",
					filingChannel: "efps",
				},
				[{ formType: "2551Q" }]
			),
		/not registered/
	)
	const r = rules.calculateAdjustedBirDeadline(
		{
			formType: "2550Q",
			periodStart: "2026-01-01",
			periodEnd: "2026-03-31",
			filingChannel: "non_efps",
		},
		[{ formType: "2550Q", filingStartDate: "2026-02-01" }]
	)
	assert.equal(r.status, "needs_review")
	assert.equal(r.adjustedDueDate, null)
	assert.throws(
		() => run("0619-E", "2026-03-01", "2026-03-31", { filingChannel: "efps", efpsGroup: "A" }),
		/third month/
	)
})
test("RMC 30 annual extension is exact to CY2025 and does not affect Q1 2026 or fiscal years", () => {
	for (const form of ["1700", "1701", "1701A", "1701-MS", "1702-RT", "1702-EX", "1702-MX"])
		assert.equal(run(form, "2025-01-01", "2025-12-31").adjustedDueDate, "2026-05-15")
	const q = run("1701Q", "2026-01-01", "2026-03-31")
	assert.equal(q.adjustedDueDate, "2026-05-15")
	assert.ok(!q.adjustments.some(a => a.kind === "extension"))
	assert.equal(
		run("1702-RT", "2025-02-01", "2026-01-31", { fiscalYearEndMonth: 1 }).adjustedDueDate,
		"2026-05-15"
	)
})
test("RMC12 applies only to RDO101 and the listed periods/forms", () => {
	assert.equal(
		run("0619-E", "2026-01-01", "2026-01-31", {}, { rdoCode: "101" }).adjustedDueDate,
		"2026-02-27"
	)
	assert.equal(
		run("2000-DST", "2026-01-01", "2026-01-31", {}, { rdoCode: "101" }).adjustedDueDate,
		"2026-02-27"
	)
	assert.equal(
		run("1702-RT", "2024-11-01", "2025-10-31", { fiscalYearEndMonth: 10 }, { rdoCode: "101" })
			.adjustedDueDate,
		"2026-02-27"
	)
	assert.equal(
		run("2550Q", "2025-11-01", "2026-01-31", { fiscalYearEndMonth: 1 }, { rdoCode: "101" })
			.adjustedDueDate,
		"2026-02-27"
	)
	assert.equal(run("0619-E", "2026-01-01", "2026-01-31").adjustedDueDate, "2026-02-10")
	assert.equal(run("0619-E", "2026-01-01", "2026-01-31", {}, {}).status, "needs_review")
	assert.equal(
		run("0619-E", "2026-02-01", "2026-02-28", {}, { rdoCode: "101" }).adjustedDueDate,
		"2026-03-10"
	)
})
test("RMC95 supersedes RMC89 without stacking or applying relief to every RDO", () => {
	const r = run("0619-E", "2026-07-01", "2026-07-31", {}, { rdoCode: "025B" })
	assert.equal(r.adjustedDueDate, "2026-08-18")
	assert.equal(r.companyRdo, "25B")
	assert.equal(r.adjustments.filter(a => a.kind === "extension").length, 2)
	assert.equal(
		run("0619-E", "2026-07-01", "2026-07-31", { ebirFormsOutageAffected: "no" }).adjustedDueDate,
		"2026-08-10"
	)
	assert.equal(run("0619-E", "2026-07-01", "2026-07-31").status, "needs_review")
	assert.equal(
		run("0619-E", "2026-07-01", "2026-07-31", { ebirFormsOutageAffected: "yes" }).adjustedDueDate,
		"2026-08-18"
	)
})
test("eFPS outside RMC89 cannot claim eBIRForms-outage relief", () => {
	const r = run("0619-F", "2026-07-01", "2026-07-31", {
		filingChannel: "efps",
		efpsGroup: "E",
		ebirFormsOutageAffected: "yes",
	})
	assert.equal(r.adjustedDueDate, "2026-08-11")
	assert.equal(r.paymentDueDate, "2026-08-17")
	const covered = run(
		"0619-F",
		"2026-07-01",
		"2026-07-31",
		{ filingChannel: "efps", efpsGroup: "E" },
		{ rdoCode: "053B" }
	)
	assert.equal(covered.adjustedDueDate, "2026-08-18")
	assert.equal(covered.paymentDueDate, "2026-08-18")
	assert.equal(
		run("1701Q", "2026-04-01", "2026-06-30", { filingChannel: "efps" }, { rdoCode: "053B" })
			.adjustedDueDate,
		"2026-08-18"
	)
})
test("October eFPS relief matches weekend-adjusted due date and does not leak to non-eFPS", () => {
	for (const form of ["2550Q", "2551Q"]) {
		const r = run(form, "2026-07-01", "2026-09-30", { filingChannel: "efps" })
		assert.equal(r.adjustedDueDate, "2026-10-29")
		assert.equal(r.adjustments.at(-1).from, "2026-10-26")
		assert.equal(run(form, "2026-07-01", "2026-09-30").adjustedDueDate, "2026-10-26")
	}
})
test("malformed RDO, split RDO and future coverage remain explicit", () => {
	for (const rdo of [null, "RDO 25B - City", "25", "999", ""])
		assert.equal(rules.normalizeRdo(rdo), null)
	const r = run("1701Q", "2026-07-01", "2026-09-30")
	assert.equal(r.adjustedDueDate, "2026-11-16")
	assert.ok(r.warnings.some(w => w.includes("Future deadline")))
	assert.equal(r.checkedThrough, "2026-11-06")
})
test("deadline controller validates selectors and never forwards client-supplied company/RDO overrides", async () => {
	const noop = () => () => {}
	class HttpError extends Error {}
	const common = {
		Controller: noop,
		Get: noop,
		Header: noop,
		Query: noop,
		BadRequestException: HttpError,
		UnauthorizedException: HttpError,
	}
	const { BirFilingController } = load(
		"apps/backend/src/modules/v1/bir-compliance/bir-filing.controller.ts",
		name => {
			if (name === "@nestjs/common") return common
			if (name === "@thallesp/nestjs-better-auth") return { Session: noop }
			if (name === "@repo/contracts/bir-deadline-adjustments") return rules
			if (name.includes("require-any-page")) return { RequireAnyPage: noop }
			return { BirComplianceService: class {} }
		}
	)
	let captured
	const controller = new BirFilingController({
		filingDeadline: async (input, actor) => {
			captured = { input, actor }
			return {}
		},
	})
	const query = {
		formType: "1601-C",
		periodStart: "2026-07-01",
		periodEnd: "2026-07-31",
		filingChannel: "efps",
		efpsGroup: "E",
		rdoCode: "025B",
		companyId: "another-company",
	}
	await controller.deadline(query, { user: { id: "actor" } })
	assert.equal(captured.actor, "actor")
	assert.equal(captured.input.efpsGroup, "E")
	assert.equal(captured.input.rdoCode, undefined)
	assert.equal(captured.input.companyId, undefined)
	for (const extra of [
		{ efpsGroup: ["A"] },
		{ locality: ["cebu-city"] },
		{ locality: "unverified-location" },
		{ efpsGroup: "X" },
		{ ebirFormsOutageAffected: ["yes"] },
		{ filingChannel: ["efps"] },
	])
		await assert.rejects(controller.deadline({ ...query, ...extra }, { user: { id: "actor" } }))
	await assert.rejects(controller.deadline(query, null), /Authentication/)
})

test("2027 proclaimed dates roll correctly and working February 25 stays open", () => {
	for (const [from, to] of [
		["2027-03-25", "2027-03-29"],
		["2027-10-31", "2027-11-03"],
		["2027-02-25", "2027-02-25"],
		["2027-08-28", "2027-08-31"],
		["2027-12-24", "2027-12-27"],
	])
		assert.equal(rules.nextNationalBusinessDay(from, "filing", []), to)
	assert.equal(rules.nextNationalBusinessDay("2027-12-31", "filing", []), null)
	assert.equal(rules.NATIONAL_HOLIDAYS_2027.length, 18)
})
test("local holidays are exact scoped and do not become nationwide closures", () => {
	for (const scope of ["quezon-city", "quezon-province", "aurora-province"])
		assert.equal(rules.nextNationalBusinessDay("2027-08-19", "filing", [], scope), "2027-08-20")
	assert.equal(rules.nextNationalBusinessDay("2027-08-19", "filing", []), "2027-08-19")
	assert.equal(rules.nextNationalBusinessDay("2027-08-19", "filing", [], "cebu-city"), "2027-08-19")
	const steps = []
	assert.equal(
		rules.nextNationalBusinessDay("2027-02-24", "payment", steps, "cebu-city"),
		"2027-02-25"
	)
	assert.match(steps[0].reason, /Cebu City/)
	assert.equal(steps[0].appliesTo, "payment")
	assert.ok(steps[0].source.includes("7287"))
	assert.equal(
		rules.nextNationalBusinessDay("2026-06-24", "filing", [], "manila-city"),
		"2026-06-25"
	)
	assert.equal(
		rules.nextNationalBusinessDay("2027-06-24", "filing", [], "manila-city"),
		"2027-06-24"
	)
	assert.throws(
		() => rules.nextNationalBusinessDay("2027-02-24", "filing", [], "cebu-province"),
		/scope/
	)
})
test("1701Q Q3 2026 rolls past the NCR summit holidays for both filing channels", () => {
	for (const filingChannel of ["non_efps", "efps"]) {
		for (const locality of ["ncr", "quezon-city", "manila-city"]) {
			const result = run("1701Q", "2026-07-01", "2026-09-30", { filingChannel, locality })
			assert.equal(result.baseDueDate, "2026-11-15")
			assert.equal(result.adjustedDueDate, "2026-11-19")
			const holidays = result.adjustments.filter(step => step.kind === "holiday")
			assert.deepEqual(
				Array.from(
					holidays.filter(step => step.appliesTo === "filing"),
					step => step.from
				),
				["2026-11-16", "2026-11-17", "2026-11-18"]
			)
			assert.ok(holidays.every(step => step.source.endsWith("/102893")))
		}
		for (const locality of [undefined, "cebu-city", "quezon-province", "aurora-province"])
			assert.equal(
				run("1701Q", "2026-07-01", "2026-09-30", { filingChannel, locality }).adjustedDueDate,
				"2026-11-16"
			)
	}
})
test("the NCR summit closure is limited to the three proclaimed 2026 dates", () => {
	for (const locality of ["ncr", "quezon-city", "manila-city"]) {
		for (const day of ["2026-11-16", "2026-11-17", "2026-11-18"])
			assert.equal(rules.nextNationalBusinessDay(day, "filing", [], locality), "2026-11-19")
		for (const day of ["2026-11-19", "2027-11-16", "2027-11-17", "2027-11-18"])
			assert.equal(rules.nextNationalBusinessDay(day, "filing", [], locality), day)
	}
	// Selecting the region does not assert a city-specific holiday.
	assert.equal(rules.nextNationalBusinessDay("2026-06-24", "filing", [], "ncr"), "2026-06-24")
})
test("local preview never changes RDO relief or bypasses registration", () => {
	const r = run("0619-E", "2026-07-01", "2026-07-31", {
		locality: "quezon-city",
		ebirFormsOutageAffected: "no",
	})
	assert.equal(r.adjustedDueDate, "2026-08-10")
	assert.equal(r.companyRdo, "80")
	assert.equal(r.localityLabel, "Quezon City, NCR")
	assert.ok(r.warnings.some(w => w.includes("RA 6741")))
	assert.throws(() => run("2550Q", "2026-01-01", "2026-03-31", { locality: "unknown" }), /scope/)
	assert.throws(
		() =>
			rules.calculateAdjustedBirDeadline(
				{
					formType: "2550Q",
					periodStart: "2026-01-01",
					periodEnd: "2026-03-31",
					filingChannel: "non_efps",
					locality: "cebu-city",
				},
				[]
			),
		/not registered/
	)
})
test("2027 eFPS dates and pending holidays remain separate and provisional", () => {
	const r = run("1601-C", "2026-12-01", "2026-12-31", {
		filingChannel: "efps",
		efpsGroup: "A",
		locality: "cebu-city",
	})
	assert.equal(r.adjustedDueDate, "2027-01-15")
	assert.equal(r.paymentDueDate, "2027-01-20")
	assert.equal(r.status, "needs_review")
	assert.equal(r.finalDueDate, null)
	assert.deepEqual(Array.from(r.calendarYears), [2025, 2026, 2027])
	assert.ok(r.warnings.some(w => w.includes("Eidul")))
})
