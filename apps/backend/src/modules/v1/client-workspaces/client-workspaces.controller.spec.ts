import type { UserSession } from "@thallesp/nestjs-better-auth"

import { ClientWorkspacesController } from "./client-workspaces.controller"
import type { ClientWorkspacesService } from "./client-workspaces.service"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
describe("client workspace request identity", () => {
	const switchWorkspace = jest.fn()
	const removeWorkspace = jest.fn()
	const controller = new ClientWorkspacesController({
		switch: switchWorkspace,
		remove: removeWorkspace,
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
	it("deletes using only the authenticated caller and session after strict confirmation parsing", async () => {
		removeWorkspace.mockResolvedValue({ ok: true })
		await expect(
			controller.remove(session, "client-a", { confirmationName: " Client A " })
		).resolves.toEqual({ ok: true })
		expect(removeWorkspace).toHaveBeenCalledWith(
			"staff",
			"verified-session",
			"client-a",
			"Client A"
		)
		for (const body of [
			{},
			{ confirmationName: " " },
			{ confirmationName: "Client A", sessionId: "victim" },
			{ confirmationName: "Client A", userId: "victim" },
		])
			expect(() => controller.remove(session, "client-a", body)).toThrow("check the client")
		expect(() =>
			controller.remove(null as unknown as UserSession, "client-a", {
				confirmationName: "Client A",
			})
		).toThrow("authenticated session")
		expect(() => controller.remove(session, "client/a", { confirmationName: "Client A" })).toThrow(
			"check the client"
		)
	})
})
