import { Injectable, type NestMiddleware } from "@nestjs/common"
import { AsyncLocalStorage } from "node:async_hooks"
import type { NextFunction, Request, Response } from "express"

import type { CurrentActor } from "./actor-policy"

export type WorkspaceActor = CurrentActor & {
	homeCompanyId?: string | null
	branchId?: number | null
	workspaceBranchId?: number | null
	isClientWorkspace?: boolean
	workspaceRole?: "administrator" | "accountant" | "viewer" | null
}
type WorkspaceRequest = { actor?: WorkspaceActor; homeActor?: CurrentActor; sessionId?: string }
const requests = new AsyncLocalStorage<WorkspaceRequest>()

export function runWorkspaceContext<T>(work: () => T) {
	return requests.run({}, work)
}

export function bindWorkspaceActor(
	actor: WorkspaceActor,
	homeActor: CurrentActor,
	sessionId: string
) {
	const request = requests.getStore()
	if (request) Object.assign(request, { actor, homeActor, sessionId })
}

/** Only this request's verified identity is eligible; caller IDs never select another tenant. */
export function getWorkspaceActor(actorId: string | null | undefined): WorkspaceActor | undefined {
	const actor = requests.getStore()?.actor
	return actorId && actor?.id === actorId ? actor : undefined
}

/** Used only after a separately authenticated integration key has selected its fixed company. */
export function clearWorkspaceActor() {
	const request = requests.getStore()
	if (request) request.actor = undefined
}

@Injectable()
export class WorkspaceContextMiddleware implements NestMiddleware {
	use(_request: Request, response: Response, next: NextFunction) {
		runWorkspaceContext(() => {
			const context = requests.getStore()!
			const clear = () => {
				context.actor = undefined
				context.homeActor = undefined
				context.sessionId = undefined
			}
			response.once("finish", clear)
			response.once("close", clear)
			next()
		})
	}
}
