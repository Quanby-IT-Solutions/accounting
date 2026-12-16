/**
 * RON-366: a refused branch request names its form field in
 * `error.details.field`. The messages the web shows are unchanged.
 */
import type { HttpException } from "@nestjs/common"

import { publicHttpErrorDetails } from "@/common/security/http-error-details"

import { branchCodeTaken, parseBranchRequest } from "./branch-request-refusal"

const details = {
	code: "002",
	tinBranchSuffix: "00002",
	name: "Davao",
	address: "2 Example Street",
	rdo: "RDO 113A",
}
const refusal = (request: unknown) => {
	try {
		parseBranchRequest({ request: JSON.stringify(request) })
	} catch (error) {
		return error as HttpException
	}
	throw new Error("not refused")
}

describe("branch request refusals", () => {
	it("accepts a request the contract accepts", () => {
		expect(parseBranchRequest({ request: JSON.stringify({ details }) })).toMatchObject({ details })
	})

	it.each([
		["code", "2", "Use a three-digit branch code."],
		["code", "000", "000 is the head office. Use 001, 002, and so on."],
		["tinBranchSuffix", "2", "The TIN branch suffix has five digits, for example 00001."],
		["name", " ", "Enter the branch name."],
		["address", "", "Enter the registered address."],
		["rdo", "", "Enter the branch's RDO."],
	])("names %s for %p and keeps the message", (field, value, message) => {
		const error = refusal({ details: { ...details, [field]: value } })
		expect(error.getStatus()).toBe(400)
		expect(error.message).toBe(message)
		expect(publicHttpErrorDetails(error)).toEqual({ field })
	})

	it("names no field when the request itself is wrong", () => {
		const error = refusal({ details, version: "x" })
		expect(error.getStatus()).toBe(400)
		expect(publicHttpErrorDetails(error)).toBeUndefined()
		expect(() => parseBranchRequest({})).toThrow("The branch details are missing.")
	})

	it("names the code when it is taken", () => {
		const error = branchCodeTaken("That branch code is already used in this company.")
		expect(error.getStatus()).toBe(409)
		expect(error.message).toBe("That branch code is already used in this company.")
		expect(publicHttpErrorDetails(error)).toEqual({ field: "code" })
	})
})
