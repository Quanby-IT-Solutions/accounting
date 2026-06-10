import { Module, ValidationPipe, VersioningType, type INestApplication } from "@nestjs/common"
import { Test, type TestingModule } from "@nestjs/testing"
import { config as loadEnv } from "dotenv"
import fs from "node:fs"
import path from "node:path"
import request from "supertest"
import { type App } from "supertest/types"

import { PagesModule } from "@/modules/v1/pages/pages.module"

loadEnv({ path: path.resolve(__dirname, "../.env") })

jest.mock("@orpc/nest", () => ({
	Implement: () => () => undefined,
}))

jest.mock("@orpc/server", () => ({
	implement: () => ({
		handler: (handler: unknown) => handler,
	}),
}))

jest.mock("@/config/api-versions.config", () => ({
	v1: {
		financeFms: {
			list: {},
			get: {},
			create: {},
			update: {},
			setStatus: {},
			delete: {},
		},
	},
}))

const API_PREFIX = "api"
const API_VERSION = "1"
const COLLECTION_KEY_PREFIX = "__all_pages_create_e2e__"

type PageResult = {
	page: string
	status: "success" | "failed"
	step: string
	error?: string
}

function getPageKeys(): string[] {
	const pagesDir = path.resolve(__dirname, "../src/modules/v1/pages")

	return fs
		.readdirSync(pagesDir, { withFileTypes: true })
		.filter(entry => entry.isDirectory())
		.map(entry => {
			const controllerPath = path.join(pagesDir, entry.name, `${entry.name}.controller.ts`)
			if (!fs.existsSync(controllerPath)) return null

			const controllerSource = fs.readFileSync(controllerPath, "utf8")
			const controllerPathMatch = controllerSource.match(/@Controller\(\{\s*path:\s*"pages\/([^"]+)"/)
			return controllerPathMatch?.[1] ?? null
		})
		.filter((pageKey): pageKey is string => Boolean(pageKey))
		.sort()
}

describe("All Pages Create Functions (e2e)", () => {
	let app: INestApplication<App>
	const pageKeys = getPageKeys()
	const results: PageResult[] = []

	beforeAll(async () => {
		@Module({
			imports: [PagesModule],
		})
		class TestPagesModule {}

		const moduleFixture: TestingModule = await Test.createTestingModule({
			imports: [TestPagesModule],
		}).compile()

		app = moduleFixture.createNestApplication()
		app.setGlobalPrefix(API_PREFIX)
		app.enableVersioning({
			type: VersioningType.URI,
			defaultVersion: API_VERSION,
		})
		app.useGlobalPipes(
			new ValidationPipe({
				whitelist: true,
				forbidNonWhitelisted: true,
				transform: true,
			}),
		)
		await app.init()
	})

	afterAll(async () => {
		if (app) await app.close()

		const passed = results.filter(result => result.status === "success").length
		const failed = results.filter(result => result.status === "failed").length

		console.log(`\nAll pages create e2e summary: ${passed} success, ${failed} failed`)
		console.table(results)
	})

	it("discovers generated page endpoint folders", () => {
		expect(pageKeys.length).toBeGreaterThan(0)
	})

	for (const pageKey of pageKeys) {
		it(`${pageKey}: create, read, list collections, update, and delete`, async () => {
			const server = app.getHttpServer()
			const basePath = `/api/v1/pages/${pageKey}`
			const collectionKey = `${COLLECTION_KEY_PREFIX}${pageKey}`
			const createdPayload = [
				{
					id: `create-e2e-${pageKey}`,
					title: `Create E2E ${pageKey}`,
					status: "created",
					source: "all-pages-create.e2e-spec.ts",
					createdAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
				},
			]
			const updatedPayload = [
				...createdPayload,
				{
					id: `create-e2e-${pageKey}-updated`,
					title: `Updated E2E ${pageKey}`,
					status: "updated",
					source: "all-pages-create.e2e-spec.ts",
					createdAt: new Date("2026-01-02T00:00:00.000Z").toISOString(),
				},
			]

			let step = "cleanup before create"

			try {
				await request(server)
					.delete(basePath)
					.send({
						collectionKey,
						action: "all-pages-create-e2e-cleanup-before",
						description: "Remove any stale test collection before the create flow runs.",
					})
					.expect(200)

				step = "read empty collection"
				const emptyRead = await request(server)
					.get(`${basePath}?collection=${encodeURIComponent(collectionKey)}`)
					.expect(200)
				expect(emptyRead.body).toEqual(expect.objectContaining({ found: false, payload: null }))

				step = "create collection"
				await request(server)
					.put(basePath)
					.send({
						collectionKey,
						payload: createdPayload,
						action: "all-pages-create-e2e-create",
						description: `Create flow probe for ${pageKey}.`,
					})
					.expect(200)
					.expect(({ body }) => {
						expect(body).toEqual(expect.objectContaining({ ok: true }))
					})

				step = "read created collection"
				const createdRead = await request(server)
					.get(`${basePath}?collection=${encodeURIComponent(collectionKey)}`)
					.expect(200)
				expect(createdRead.body).toEqual(
					expect.objectContaining({
						found: true,
						payload: createdPayload,
					}),
				)

				step = "list collections"
				const collectionsRead = await request(server).get(`${basePath}/collections`).expect(200)
				expect(collectionsRead.body).toEqual(
					expect.arrayContaining([expect.objectContaining({ collectionKey })]),
				)

				step = "update collection"
				await request(server)
					.put(basePath)
					.send({
						collectionKey,
						payload: updatedPayload,
						action: "all-pages-create-e2e-update",
						description: `Update flow probe for ${pageKey}.`,
					})
					.expect(200)
					.expect(({ body }) => {
						expect(body).toEqual(expect.objectContaining({ ok: true }))
					})

				step = "read updated collection"
				const updatedRead = await request(server)
					.get(`${basePath}?collection=${encodeURIComponent(collectionKey)}`)
					.expect(200)
				expect(updatedRead.body).toEqual(
					expect.objectContaining({
						found: true,
						payload: updatedPayload,
					}),
				)

				step = "delete collection"
				await request(server)
					.delete(basePath)
					.send({
						collectionKey,
						action: "all-pages-create-e2e-cleanup-after",
						description: "Remove the test collection after the create flow passes.",
					})
					.expect(200)
					.expect(({ body }) => {
						expect(body).toEqual(expect.objectContaining({ ok: true }))
					})

				step = "read deleted collection"
				const deletedRead = await request(server)
					.get(`${basePath}?collection=${encodeURIComponent(collectionKey)}`)
					.expect(200)
				expect(deletedRead.body).toEqual(expect.objectContaining({ found: false, payload: null }))

				results.push({ page: pageKey, status: "success", step: "complete" })
			} catch (error) {
				results.push({
					page: pageKey,
					status: "failed",
					step,
					error: error instanceof Error ? error.message : String(error),
				})
				throw error
			}
		})
	}
})
