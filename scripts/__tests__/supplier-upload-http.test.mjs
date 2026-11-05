import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import { pathToFileURL } from "node:url"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "apps/backend/package.json"))
const ts = require("typescript")
const nest = require("@nestjs/common")
const { Test } = require("@nestjs/testing")
const { FileInterceptor } = require("@nestjs/platform-express")
const request = require("supertest")
const orpcNest = await import(pathToFileURL(require.resolve("@orpc/nest")))
const orpcServer = await import(pathToFileURL(require.resolve("@orpc/server")))
const contracts = await import(pathToFileURL(require.resolve("@repo/contracts")))

function load(relativePath, imports) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, relativePath), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				experimentalDecorators: true,
				emitDecoratorMetadata: true,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			Reflect,
			Buffer,
			require(name) {
				assert.ok(Object.hasOwn(imports, name), `Unexpected supplier HTTP import: ${name}`)
				return imports[name]
			},
		}
	)
	return module.exports
}

// Only session admission is synthetic; the actual controller route and Multer
// configuration parse the browser's multipart request over a private HTTP server.
const Session = nest.createParamDecorator(
	(_data, context) => context.switchToHttp().getRequest().session
)
class SuppliersService {}
class UploadAdmissionGuard {
	canActivate() {
		return true
	}
}
const policy = load("apps/backend/src/modules/upload/upload-policy.ts", { "@nestjs/common": nest })
const { SuppliersController } = load(
	"apps/backend/src/modules/v1/suppliers/suppliers.controller.ts",
	{
		"@nestjs/common": nest,
		"@nestjs/platform-express": { FileInterceptor },
		"@orpc/nest": orpcNest,
		"@orpc/server": orpcServer,
		"@thallesp/nestjs-better-auth": { Session },
		"@/common/security/require-any-page": { RequireAnyPage: () => () => {} },
		"@/config/api-versions.config": { v1: contracts.v1Contract },
		"@/modules/upload/upload-admission.guard": { UploadAdmissionGuard },
		"@/modules/upload/upload-policy": policy,
		"./suppliers.service": { SuppliersService },
	}
)

test(
	"the versioned supplier endpoint accepts browser multipart PDF uploads and enforces file limits",
	{
		skip: process.env.SUPPLIER_UPLOAD_HTTP_TEST !== "true",
	},
	async () => {
		const calls = []
		const fixture = await Test.createTestingModule({
			imports: [orpcNest.ORPCModule.forRoot({})],
			controllers: [SuppliersController],
			providers: [
				UploadAdmissionGuard,
				{
					provide: SuppliersService,
					useValue: {
						async uploadBir2303(id, file, actorId) {
							calls.push({ id, file, actorId })
							return { id, bir2303FileName: file.originalname }
						},
					},
				},
			],
		}).compile()
		const app = fixture.createNestApplication({ logger: false })
		app.setGlobalPrefix("api")
		app.enableVersioning({ type: nest.VersioningType.URI })
		app.use((req, _res, next) => {
			req.session = { user: { id: "synthetic-supplier-owner" } }
			next()
		})
		await app.init()
		try {
			const pdf = Buffer.from("%PDF-1.7\nSynthetic BIR registration\n%%EOF")
			const accepted = await request(app.getHttpServer())
				.post("/api/v1/suppliers/42/bir2303")
				.attach("file", pdf, { filename: "BIR Form 2303.pdf", contentType: "application/pdf" })
			assert.equal(accepted.status, 201)
			assert.deepEqual(accepted.body, { id: 42, bir2303FileName: "BIR Form 2303.pdf" })
			assert.equal(calls.length, 1)
			assert.equal(calls[0].id, 42)
			assert.equal(calls[0].actorId, "synthetic-supplier-owner")
			assert.deepEqual(calls[0].file.buffer, pdf)
			const unsupported = await request(app.getHttpServer())
				.post("/api/v1/suppliers/42/bir2303")
				.attach("file", Buffer.from("<html>unsupported</html>"), {
					filename: "bad.html",
					contentType: "text/html",
				})
			assert.equal(unsupported.status, 400)
			const oversized = await request(app.getHttpServer())
				.post("/api/v1/suppliers/42/bir2303")
				.attach("file", Buffer.alloc(policy.MAX_UPLOAD_BYTES + 1), {
					filename: "large.pdf",
					contentType: "application/pdf",
				})
			assert.equal(oversized.status, 413)
			assert.equal(calls.length, 1, "Rejected files must not reach the supplier storage service")
		} finally {
			await app.close()
		}
	}
)
