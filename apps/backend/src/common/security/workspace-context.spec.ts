import { EventEmitter } from "node:events"
import type { NextFunction, Request, Response } from "express"

import type { CurrentActor } from "./actor-policy"
import {
	bindWorkspaceActor,
	clearWorkspaceActor,
	getWorkspaceActor,
	runWorkspaceContext,
	WorkspaceContextMiddleware,
} from "./workspace-context"

const home = { id: "staff", companyId: "firm", isAdmin: true } as CurrentActor
describe("verified request workspace context", () => {
	it("isolates concurrent sessions for the same account and never resolves another actor", async () => {
		const results = await Promise.all(
			["client-a", "client-b"].map(companyId =>
				runWorkspaceContext(async () => {
					bindWorkspaceActor(
						{ ...home, companyId, homeCompanyId: "firm", branchId: null },
						home,
						`session-${companyId}`
					)
					await Promise.resolve()
					expect(getWorkspaceActor("different-user")).toBeUndefined()
					return getWorkspaceActor("staff")?.companyId
				})
			)
		)
		expect(results).toEqual(["client-a", "client-b"])
		expect(getWorkspaceActor("staff")).toBeUndefined()
	})
	it("clears the selected actor for a separately authenticated fixed-company integration", () => {
		runWorkspaceContext(() => {
			bindWorkspaceActor({ ...home, companyId: "client" }, home, "session")
			clearWorkspaceActor()
			expect(getWorkspaceActor("staff")).toBeUndefined()
		})
	})
	it("does not retain request authority in detached work after the response closes", async () => {
		const response = new EventEmitter()
		let finish: () => void = () => {}
		let detached: Promise<unknown> = Promise.resolve()
		new WorkspaceContextMiddleware().use(
			{} as Request,
			response as Response,
			(() => {
				bindWorkspaceActor({ ...home, companyId: "client" }, home, "session")
				detached = new Promise<void>(resolve => {
					finish = resolve
				}).then(() => expect(getWorkspaceActor("staff")).toBeUndefined())
			}) as NextFunction
		)
		response.emit("finish")
		finish()
		await detached
	})
})
