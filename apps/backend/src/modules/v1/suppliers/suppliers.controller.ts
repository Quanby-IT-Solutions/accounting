import {
	BadRequestException,
	Controller,
	Param,
	ParseIntPipe,
	Post,
	UploadedFile,
	UseGuards,
	UseInterceptors,
	Version,
} from "@nestjs/common"
import { FileInterceptor } from "@nestjs/platform-express"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"
import { UploadAdmissionGuard } from "@/modules/upload/upload-admission.guard"
import { MAX_UPLOAD_BYTES } from "@/modules/upload/upload-policy"

import { SuppliersService } from "./suppliers.service"

const bir2303UploadOptions = {
	limits: {
		fileSize: MAX_UPLOAD_BYTES,
		files: 1,
		fields: 0,
		parts: 1,
		fieldNameSize: 64,
		headerPairs: 32,
	},
	fileFilter: (
		_request: unknown,
		file: Express.Multer.File,
		callback: (error: Error | null, acceptFile: boolean) => void
	) => {
		if (!["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(file.mimetype))
			return callback(new BadRequestException("Unsupported file type"), false)

		callback(null, true)
	},
}

@Controller()
export class SuppliersController {
	constructor(private readonly svc: SuppliersService) {}

	@Post("suppliers/:id/bir2303")
	@Version("1")
	@RequireAnyPage("/shared/suppliers-directory")
	@UseGuards(UploadAdmissionGuard)
	@UseInterceptors(FileInterceptor("file", bir2303UploadOptions))
	async uploadBir2303(
		@Param("id", ParseIntPipe) id: number,
		@UploadedFile() file: Express.Multer.File | undefined,
		@Session() session: UserSession
	) {
		return this.svc.uploadBir2303(id, file, session.user.id)
	}

	@Implement(v1.suppliers.list)
	@RequireAnyPage(
		"/shared/suppliers-directory",
		"/accounting/accounts-payable",
		"/accounting/purchase-orders"
	)
	async list(@Session() session: UserSession) {
		return implement(v1.suppliers.list).handler(async ({ input }) => {
			return this.svc.findAll(
				{
					search: input?.search,
					status: input?.status,
					category: input?.category,
				},
				session.user.id
			)
		})
	}

	@Implement(v1.suppliers.get)
	@RequireAnyPage(
		"/shared/suppliers-directory",
		"/accounting/accounts-payable",
		"/accounting/purchase-orders"
	)
	async get(@Session() session: UserSession) {
		return implement(v1.suppliers.get).handler(async ({ input }) => {
			return this.svc.findOne(input.id, session.user.id)
		})
	}

	@Implement(v1.suppliers.create)
	@RequireAnyPage("/shared/suppliers-directory")
	async create(@Session() session: UserSession) {
		return implement(v1.suppliers.create).handler(async ({ input }) => {
			return this.svc.create(input, session.user.id)
		})
	}

	@Implement(v1.suppliers.update)
	@RequireAnyPage("/shared/suppliers-directory")
	async update(@Session() session: UserSession) {
		return implement(v1.suppliers.update).handler(async ({ input }) => {
			return this.svc.update(input.id, input, session.user.id)
		})
	}

	@Implement(v1.suppliers.delete)
	@RequireAnyPage("/shared/suppliers-directory")
	async remove(@Session() session: UserSession) {
		return implement(v1.suppliers.delete).handler(async ({ input }) => {
			await this.svc.remove(input.id, session.user.id)
		})
	}
}
