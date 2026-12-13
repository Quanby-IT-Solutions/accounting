import type { NextFunction, Request, Response } from "express"

import { mobileVersionHandler, MobileVersionMiddleware } from "./mobile-version.middleware"

jest.mock("@/config/env.config", () => ({ env: { NODE_ENV: "test" } }))

function run(
	minimums: { android: string | null; ios: string | null },
	method: string,
	headers: Record<string, string> = {}
) {
	const request = { method, headers } as unknown as Request
	const json = jest.fn()
	const status = jest.fn(() => ({ json }))
	const response = { status } as unknown as Response
	const next = jest.fn() as unknown as NextFunction
	mobileVersionHandler(minimums)(request, response, next)
	return { next: next as unknown as jest.Mock, status, json }
}

const oldAndroid = { "x-app-platform": "android", "x-app-version": "1.0.0" }
const minimums = { android: "1.0.1", ios: null }

describe("MobileVersionMiddleware (REL-8)", () => {
	it.each(["POST", "PUT", "PATCH", "DELETE"])(
		"answers 426 to %s from an old Android build",
		method => {
			const { next, status, json } = run(minimums, method, oldAndroid)
			expect(next).not.toHaveBeenCalled()
			expect(status).toHaveBeenCalledWith(426)
			expect(json).toHaveBeenCalledWith({
				success: false,
				error: {
					code: "APP_UPDATE_REQUIRED",
					message: "This version of the app is no longer supported. Update to 1.0.1 or later.",
					details: { platform: "android", minimumVersion: "1.0.1" },
				},
				timestamp: expect.any(String),
			})
		}
	)

	it.each(["GET", "HEAD", "OPTIONS"])("lets %s through from an old build", method => {
		const { next, status } = run(minimums, method, oldAndroid)
		expect(next).toHaveBeenCalledTimes(1)
		expect(status).not.toHaveBeenCalled()
	})

	it("lets a current build write", () => {
		const { next, status } = run(minimums, "POST", {
			"x-app-platform": "android",
			"x-app-version": "1.0.1",
		})
		expect(next).toHaveBeenCalledTimes(1)
		expect(status).not.toHaveBeenCalled()
	})

	it("never checks the web app (no X-App-Platform)", () => {
		const { next, status } = run(minimums, "POST")
		expect(next).toHaveBeenCalledTimes(1)
		expect(status).not.toHaveBeenCalled()
	})

	it("lets iOS write when no iOS minimum is set", () => {
		const { next, status } = run(minimums, "POST", {
			"x-app-platform": "ios",
			"x-app-version": "0.0.1",
		})
		expect(next).toHaveBeenCalledTimes(1)
		expect(status).not.toHaveBeenCalled()
	})

	it("is a no-op with no minimums (today)", () => {
		const middleware = new MobileVersionMiddleware()
		const next = jest.fn()
		const status = jest.fn()
		middleware.use(
			{ method: "POST", headers: oldAndroid } as unknown as Request,
			{ status } as unknown as Response,
			next
		)
		expect(next).toHaveBeenCalledTimes(1)
		expect(status).not.toHaveBeenCalled()
	})
})
