import { describe, expect, it } from "vitest"

import { RegisterSchema } from "./register.schema"

const validRegistration = {
	name: "Example Owner",
	email: "owner@example.test",
	password: "Test-Applicant-123!",
}

describe("registration password confirmation", () => {
	it("requires a confirmation", () => {
		expect(RegisterSchema.safeParse(validRegistration).success).toBe(false)
	})

	it("reports nonmatching passwords on the confirmation field", () => {
		const result = RegisterSchema.safeParse({
			...validRegistration,
			confirmPassword: "Other-Applicant-123!",
		})

		expect(result.success).toBe(false)
		if (!result.success) {
			expect(result.error.issues[0]).toMatchObject({
				path: ["confirmPassword"],
				message: "Passwords must match.",
			})
		}
	})

	it("accepts matching passwords", () => {
		expect(
			RegisterSchema.safeParse({
				...validRegistration,
				confirmPassword: validRegistration.password,
			}).success
		).toBe(true)
	})
})
