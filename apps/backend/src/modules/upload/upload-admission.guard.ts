import {
	CanActivate,
	ExecutionContext,
	HttpException,
	Injectable,
	PayloadTooLargeException,
} from "@nestjs/common"

import { requireCompanyActor } from "@/common/security/actor-policy"

import { MAX_UPLOAD_BATCH_BYTES, UploadBudget } from "./upload-policy"

/** Runs before Multer allocates buffers. Ingress must also bound fleet-wide concurrency. */
@Injectable()
export class UploadAdmissionGuard implements CanActivate {
	private active = 0
	private readonly activeByCompany = new Map<string, number>()
	private readonly requests = new UploadBudget()

	async canActivate(context: ExecutionContext) {
		const request = context.switchToHttp().getRequest()
		const response = context.switchToHttp().getResponse()
		const actor = await requireCompanyActor(request.session?.user?.id)
		const length = Number(request.headers["content-length"] ?? 0)
		if (!Number.isFinite(length) || length < 0 || length > MAX_UPLOAD_BATCH_BYTES + 512 * 1024)
			throw new PayloadTooLargeException("The upload request is too large")
		this.requests.consume(actor.companyId, 0)
		const count = this.activeByCompany.get(actor.companyId) ?? 0
		if (this.active >= 4 || count >= 2)
			throw new HttpException("Too many uploads in progress. Try again shortly", 429)
		this.active++
		this.activeByCompany.set(actor.companyId, count + 1)
		let released = false
		let aborting = false
		const timeout = setTimeout(() => {
			// Do not free an admission slot while its request can still feed Multer.
			// finish/close may fire during end(), so hold release until destroy().
			aborting = true
			try {
				if (!response.headersSent) {
					response.statusCode = 408
					response.end("Upload timed out")
				}
				request.destroy()
			} finally {
				aborting = false
				release()
			}
		}, 30_000)
		timeout.unref?.()
		const release = () => {
			if (released || aborting) return
			released = true
			clearTimeout(timeout)
			this.active--
			const current = (this.activeByCompany.get(actor.companyId) ?? 1) - 1
			if (current <= 0) this.activeByCompany.delete(actor.companyId)
			else this.activeByCompany.set(actor.companyId, current)
		}
		response.once("finish", release)
		response.once("close", release)
		return true
	}
}
