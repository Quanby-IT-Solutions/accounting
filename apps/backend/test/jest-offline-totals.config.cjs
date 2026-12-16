// RON-341: runs the offline-totals parity generator, which is not a test. It
// reuses the unit-test transform and module mapping and needs no database:
//
//   pnpm --filter @repo/backend exec jest --config test/jest-offline-totals.config.cjs
const path = require("node:path")

const base = require("../package.json").jest

module.exports = {
	...base,
	rootDir: path.resolve(__dirname, "../src"),
	roots: ["<rootDir>", __dirname],
	moduleNameMapper: {
		...base.moduleNameMapper,
		"^\\./receipt-template\\.js$": "<rootDir>/../../../packages/contracts/src/receipt-template.ts",
	},
	testRegex: "offline-totals-fixtures\\.gen\\.ts$",
	collectCoverageFrom: undefined,
	coverageThreshold: undefined,
}
