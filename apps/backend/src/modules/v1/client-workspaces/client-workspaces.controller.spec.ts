import type { UserSession } from "@thallesp/nestjs-better-auth"

import { ClientWorkspacesController } from "./client-workspaces.controller"
import type { ClientWorkspacesService } from "./client-workspaces.service"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
describe("client workspace request identity", () => {
	const switchWorkspace = jest.fn()
	const controller = new ClientWorkspacesController({
		switch: switchWorkspace,
	} as unknown as ClientWorkspacesService)
	const session = { user: { id: "staff" }, session: { id: "verified-session" } } as UserSession
	it("uses only the authenticated session and rejects caller-supplied identity overrides", async () => {
		switchWorkspace.mockResolvedValue({ companyId: "client-a" })
		await expect(controller.switch(session, { companyId: "client-a" })).resolves.toEqual({
			companyId: "client-a",
		})
		expect(switchWorkspace).toHaveBeenCalledWith("staff", "verified-session", "client-a")
		expect(() =>
			controller.switch(session, { companyId: "client-a", sessionId: "victim" })
		).toThrow("check the client")
		expect(() =>
			controller.switch(null as unknown as UserSession, { companyId: "client-a" })
		).toThrow("authenticated session")
	})
})
