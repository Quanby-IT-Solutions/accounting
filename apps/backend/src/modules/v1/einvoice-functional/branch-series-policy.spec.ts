import {
	assertNoPrintedSeriesCollision,
	assertValidPrintedSeriesNamespace,
	printedSeriesNamespacesCollide,
	type PrintedSeriesNamespace,
} from "./branch-series-policy"

const range = (prefix: string, startNo = 1, endNo = 100, digits = 6): PrintedSeriesNamespace => ({
	prefix,
	startNo,
	endNo,
	digits,
})

describe("printed invoice series namespaces", () => {
	it.each([
		[range("B"), range("b", 100, 200), true],
		[range("B"), range("B", 101, 200), false],
		[range("B"), range("BR"), false],
		[range("B"), range("B1"), false],
		[range("B", 1, 100, 7), range("B0"), true],
		[range("B", 1_000_001, 1_000_100, 7), range("B1"), true],
		[range("B", 2_000_001, 2_000_100, 7), range("B1"), false],
		[range("B", 1, 100, 7), range("B-"), false],
		[range(""), range("0"), true],
		[range("", 1_000_001, 1_000_100, 7), range("1"), true],
		[range("", 1, 100, 7), range("1"), false],
		[range("001"), range("1"), true],
		[range("  Branch-  "), range("branch-", 50, 150), true],
	])("compares actual numbers for %j and %j", (left, right, expected) => {
		expect(printedSeriesNamespacesCollide(left, right)).toBe(expected)
		expect(printedSeriesNamespacesCollide(right, left)).toBe(expected)
	})

	it("matches explicit printed-number intersections across prefix and padding combinations", () => {
		const namespaces = ["", "0", "00", "A", "a0", "A-", "A1"].flatMap(prefix =>
			[6, 7].map(digits => range(prefix, 1, 12, digits))
		)
		const keys = (series: PrintedSeriesNamespace) =>
			new Set(
				Array.from({ length: series.endNo - series.startNo + 1 }, (_, i) => {
					const printed = `${series.prefix.trim()}${String(series.startNo + i).padStart(series.digits, "0")}`
					return /^\d+$/.test(printed) ? String(BigInt(printed)) : printed.toLowerCase()
				})
			)
		for (const left of namespaces)
			for (const right of namespaces) {
				const leftKeys = keys(left)
				const intersects = [...keys(right)].some(key => leftKeys.has(key))
				expect(printedSeriesNamespacesCollide(left, right)).toBe(intersects)
			}
	})

	it.each([
		range("A", 0),
		range("A", 2, 1),
		range("A", 1.1),
		range("A", 1, Infinity),
		range("A", 1, 1_000_000),
		range("A", 1, 100, 5),
		range("A", 1, 100, 13),
		range("A", 1, 1_000_000_000_000, 12),
	])("rejects an unprintable or unsafe range %j", series => {
		expect(() => assertValidPrintedSeriesNamespace(series)).toThrow()
	})

	it("supports the maximum serial without floating point prefix arithmetic", () => {
		const largest = range("999999999999", 999_999_999_999, 999_999_999_999, 12)
		expect(() => assertValidPrintedSeriesNamespace(largest)).not.toThrow()
		expect(printedSeriesNamespacesCollide(largest, { ...largest })).toBe(true)
		expect(printedSeriesNamespacesCollide(largest, { ...largest, prefix: "999999999998" })).toBe(
			false
		)
	})

	it("admits a disjoint prefix and refuses a conflicting configured range", () => {
		expect(() =>
			assertNoPrintedSeriesCollision(range("NEW-"), [range(""), range("OLD-")])
		).not.toThrow()
		expect(() => assertNoPrintedSeriesCollision(range("0"), [range("")])).toThrow("overlap")
	})
})
