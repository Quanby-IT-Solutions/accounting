import { assertPlatformAdministrator } from "./actor-policy"
import { PlatformAdministrationGuard } from "./platform-administration"

jest.mock("@/common/security/actor-policy", () => ({ assertPlatformAdministrator: jest.fn() }))

describe("unowned legacy data boundary", () => {
	const context = (id: string) =>
		({
			switchToHttp: () => ({
				getRequest: () => ({
					session: { user: { id, role: "super_administrator", isAdmin: true } },
				}),
			}),
		}) as any
	it("does not treat company administrator or legacy super role as platform authority", async () => {
		jest.mocked(assertPlatformAdministrator).mockRejectedValueOnce(new Error("Forbidden"))
		await expect(
			new PlatformAdministrationGuard().canActivate(context("company-admin"))
		).rejects.toThrow("Forbidden")
		expect(assertPlatformAdministrator).toHaveBeenCalledWith("company-admin")
	})
	it("permits an independently authorized platform operator", async () => {
		jest.mocked(assertPlatformAdministrator).mockResolvedValueOnce({ id: "approved" } as any)
		await expect(new PlatformAdministrationGuard().canActivate(context("approved"))).resolves.toBe(
			true
		)
	})
})
