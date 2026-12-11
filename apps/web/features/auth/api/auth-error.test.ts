import { describe, expect, it } from "vitest"

import { getAuthErrorMessage } from "./auth-error"

describe("getAuthErrorMessage", () => {
	it("shows the wait message for a 429 without a server message", () => {
		expect(getAuthErrorMessage({ status: 429 }, "Failed")).toBe(
			"Too many attempts. Please try again later."
		)
	})

	it("prefers the server's own message when the 429 carries one", () => {
		expect(
			getAuthErrorMessage(
				{ status: 429, message: "Too many requests. Try again in 60 seconds." },
				"Failed"
			)
		).toBe("Too many requests. Try again in 60 seconds.")
	})

	it("maps known Better Auth codes, nested or flat", () => {
		expect(getAuthErrorMessage({ error: { code: "INVALID_EMAIL_OR_PASSWORD" } }, "x")).toBe(
			"Invalid username and/or password"
		)
		expect(getAuthErrorMessage({ code: "INVALID_EMAIL" }, "x")).toBe(
			"Please enter a valid email address."
		)
	})

	it("treats 401 as bad credentials and 502/503 as an outage", () => {
		expect(getAuthErrorMessage({ status: 401 }, "x")).toBe("Invalid username and/or password")
		expect(getAuthErrorMessage({ status: 503 }, "x")).toBe(
			"The authentication service is unavailable. Please try again."
		)
	})

	it("falls back when nothing is known", () => {
		expect(getAuthErrorMessage(undefined, "Failed to sign in")).toBe("Failed to sign in")
	})
})
