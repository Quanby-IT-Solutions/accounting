import {
	BadRequestException,
	ForbiddenException,
	NotFoundException,
	PayloadTooLargeException,
} from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"

import { createDBClient } from "@repo/db/client"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { S3Service } from "@/modules/s3/s3.service"
import { StorageAccessService } from "@/modules/upload/storage-access.service"
import { MAX_UPLOAD_BYTES } from "@/modules/upload/upload-policy"
import { UploadController } from "@/modules/upload/upload.controller"

import {
	CreateSupplierSchema,
	SupplierSchema,
	UpdateSupplierSchema,
} from "../../../../../../packages/contracts/src/modules/v1/suppliers/suppliers.schema"
import { SuppliersService } from "./suppliers.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/actor-policy", () => ({ requireCompanyActor: jest.fn() }))
jest.mock("@/common/security/page-access", () => ({ assertActionPageAccess: jest.fn() }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => {} }))

// Opt in to a private Unix-socket cluster. Never read DATABASE_URL or application records.
const postgresBin = process.env.SUPPLIER_UPLOAD_TEST_POSTGRES_BIN
const integration = postgresBin ? describe : describe.skip
const actorA = "supplier-test-user-a"
const actorB = "supplier-test-user-b"
const pdfBytes = Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n")
function pdfFile(bytes = pdfBytes) {
	return {
		buffer: bytes,
		size: bytes.length,
		mimetype: "application/pdf",
		originalname: "BIR Form 2303.pdf",
	} as Express.Multer.File
}

integration("supplier save and certificate upload with PostgreSQL and local storage", () => {
	let directory: string
	let pool: Pool
	let started = false
	let storage: S3Service
	let service: SuppliersService
	const run = (command: string, args: string[]) => {
		const result = spawnSync(join(postgresBin!, command), args, { encoding: "utf8" })
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
	}
	const newStorage = () =>
		new S3Service(
			new ConfigService({
				DEPLOYMENT_MODE: "onpremise",
				FILE_STORAGE_MODE: "local",
				LOCAL_STORAGE_PATH: join(directory, "files"),
			})
		)

	beforeAll(async () => {
		directory = mkdtempSync(join(realpathSync(tmpdir()), "supplier-upload-"))
		run("initdb", ["-D", join(directory, "data"), "-A", "trust", "--no-locale", "-U", "postgres"])
		run("pg_ctl", [
			"-D",
			join(directory, "data"),
			"-l",
			join(directory, "postgres.log"),
			"-o",
			`-F -k ${directory} -c listen_addresses=''`,
			"-w",
			"start",
		])
		started = true
		pool = new Pool({ host: directory, user: "postgres", database: "postgres" })
		jest.mocked(createDBClient).mockReturnValue(drizzle({ client: pool }) as never)
		jest.mocked(requireCompanyActor).mockImplementation(async id => {
			if (id !== actorA && id !== actorB) throw new ForbiddenException("Company access denied")
			return { id, companyId: id === actorA ? "company-a" : "company-b" } as never
		})
		await pool.query(`CREATE TABLE suppliers (
			id serial PRIMARY KEY, company_id text, supplier_no text NOT NULL UNIQUE,
			name text NOT NULL, tin text, email text, phone text, address text,
			philgeps_no text, contact_person text, category text, notes text, status text,
			is_active boolean NOT NULL DEFAULT true,
			created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now()
		)`)
		// Exercise the same additive migration required for existing deployments.
		await pool.query(
			readFileSync(
				resolve(
					__dirname,
					"../../../../../../packages/db/src/migrations/20261105130000_supplier_tax_documents.sql"
				),
				"utf8"
			)
		)
	}, 30000)

	beforeEach(async () => {
		await pool.query("TRUNCATE suppliers RESTART IDENTITY")
		rmSync(join(directory, "files"), { recursive: true, force: true })
		storage = newStorage()
		service = new SuppliersService(storage)
	})
	afterAll(async () => {
		await pool?.end()
		if (started) run("pg_ctl", ["-D", join(directory, "data"), "-w", "stop"])
		if (directory) rmSync(directory, { recursive: true, force: true })
	}, 30000)

	async function create(actor = actorA) {
		return service.create(CreateSupplierSchema.parse({ name: "Saved supplier" }), actor)
	}

	it("persists every tax field through contract validation and fresh service reload, including explicit clearing", async () => {
		const input = CreateSupplierSchema.parse({
			name: "  Saved supplier  ",
			taxpayerClassification: "  Corporation  ",
			vatRegistration: "  Non-VAT  ",
			atc: ["  WI010  "],
			taxTypeCode: "  PT  ",
		})
		const saved = SupplierSchema.parse(await service.create(input, actorA))
		const fresh = new SuppliersService(newStorage())
		expect(SupplierSchema.parse(await fresh.findOne(saved.id, actorA))).toMatchObject({
			name: "Saved supplier",
			taxpayerClassification: "Corporation",
			vatRegistration: "Non-VAT",
			atc: ["WI010"],
			taxTypeCode: "PT",
			bir2303Key: null,
		})
		await fresh.update(
			saved.id,
			UpdateSupplierSchema.parse({
				id: saved.id,
				taxpayerClassification: null,
				vatRegistration: "",
				atc: null,
				taxTypeCode: "  ",
			}),
			actorA
		)
		expect(await new SuppliersService(newStorage()).findOne(saved.id, actorA)).toMatchObject({
			taxpayerClassification: null,
			vatRegistration: null,
			atc: null,
			taxTypeCode: null,
		})
	})

	it("durably stores a PDF, reloads certificate metadata, and downloads identical authorized bytes", async () => {
		const saved = await create()
		const uploaded = SupplierSchema.parse(await service.uploadBir2303(saved.id, pdfFile(), actorA))
		expect(uploaded.bir2303Key).toMatch(
			/^companies\/company-a\/supplier-documents\/[a-f0-9-]{36}\.pdf$/
		)
		expect(uploaded).toMatchObject({
			bir2303FileName: "BIR Form 2303.pdf",
			bir2303MimeType: "application/pdf",
		})
		expect(uploaded.bir2303Url).toBe(`/upload/file?key=${encodeURIComponent(uploaded.bir2303Key!)}`)
		const freshStorage = newStorage()
		const reloaded = await new SuppliersService(freshStorage).findOne(saved.id, actorA)
		expect(reloaded.bir2303Key).toBe(uploaded.bir2303Key)
		expect((await freshStorage.getFileMetadata(reloaded.bir2303Key!)).size).toBe(pdfBytes.length)
		const downloads = new UploadController(freshStorage, new StorageAccessService())
		const content = await downloads.downloadContent(
			{ user: { id: actorA } } as never,
			reloaded.bir2303Key!
		)
		const chunks: Buffer[] = []
		for await (const chunk of content.getStream()) chunks.push(Buffer.from(chunk))
		expect(Buffer.concat(chunks)).toEqual(pdfBytes)
		expect(content.getHeaders().type).toBe("application/pdf")
		await expect(
			downloads.downloadContent({ user: { id: actorB } } as never, reloaded.bir2303Key!)
		).rejects.toThrow(ForbiddenException)
	})

	it("rejects another company's supplier before any storage write or metadata change", async () => {
		const foreign = await create(actorB)
		const upload = jest.spyOn(storage, "uploadFile")
		await expect(service.uploadBir2303(foreign.id, pdfFile(), actorA)).rejects.toThrow(
			NotFoundException
		)
		expect(upload).not.toHaveBeenCalled()
		expect(await new SuppliersService(newStorage()).findOne(foreign.id, actorB)).toMatchObject({
			bir2303Key: null,
			bir2303FileName: null,
			bir2303MimeType: null,
		})
		expect(await storage.listFiles("companies/company-a/supplier-documents/")).toHaveLength(0)
	})

	it("keeps the saved PDF intact when a replacement is malformed, active, or oversized", async () => {
		const saved = await create()
		const original = await service.uploadBir2303(saved.id, pdfFile(), actorA)
		const upload = jest.spyOn(storage, "uploadFile")
		for (const bytes of [Buffer.from("not a PDF"), Buffer.from("%PDF-1.7\n/OpenAction 1 0 R")]) {
			await expect(service.uploadBir2303(saved.id, pdfFile(bytes), actorA)).rejects.toThrow(
				BadRequestException
			)
		}
		await expect(
			service.uploadBir2303(saved.id, pdfFile(Buffer.alloc(MAX_UPLOAD_BYTES + 1)), actorA)
		).rejects.toThrow(PayloadTooLargeException)
		expect(upload).not.toHaveBeenCalled()
		expect((await new SuppliersService(newStorage()).findOne(saved.id, actorA)).bir2303Key).toBe(
			original.bir2303Key
		)
		expect(await newStorage().getFile(original.bir2303Key!)).toEqual(pdfBytes)
		expect(await storage.listFiles("companies/company-a/supplier-documents/")).toHaveLength(1)
	})

	it("accepts the full 5 MB certificate limit", async () => {
		const saved = await create()
		const bytes = Buffer.alloc(MAX_UPLOAD_BYTES, 0x20)
		pdfBytes.copy(bytes)
		const uploaded = await service.uploadBir2303(saved.id, pdfFile(bytes), actorA)
		expect((await newStorage().getFileMetadata(uploaded.bir2303Key!)).size).toBe(MAX_UPLOAD_BYTES)
	})
})
