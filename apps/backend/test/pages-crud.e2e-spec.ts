import { Module, ValidationPipe, VersioningType, type INestApplication } from "@nestjs/common"
import { Test, type TestingModule } from "@nestjs/testing"
import fs from "node:fs"
import path from "node:path"
import request from "supertest"
import { type App } from "supertest/types"

import { PagesModule } from "@/modules/v1/pages/pages.module"

const API_PREFIX = "api"
const API_VERSION = "1"
const PROBE_COLLECTION_KEY = "__crud_probe__"

function getPageKeys(): string[] {
	const pagesDir = path.resolve(__dirname, "../src/modules/v1/pages")
	return fs
		.readdirSync(pagesDir, { withFileTypes: true })
		.filter(entry => entry.isDirectory())
		.map(entry => entry.name)
		.sort()
}

describe("Pages Endpoints CRUD (e2e)", () => {
	let app: INestApplication<App>
	const pageKeys = getPageKeys()

	beforeAll(async () => {
		@Module({
			imports: [PagesModule],
		})
		class TestApiModule {}

		const moduleFixture: TestingModule = await Test.createTestingModule({
			imports: [TestApiModule],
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
		await app.close()
	})

	it("has generated page endpoint folders", () => {
		expect(pageKeys.length).toBeGreaterThan(0)
	})

	for (const pageKey of pageKeys) {
		it(`${pageKey}: PUT/GET/DELETE CRUD flow`, async () => {
			const server = app.getHttpServer()
			const basePath = `/api/v1/pages/${pageKey}`
			const payload = [
				{
					id: `probe-${pageKey}`,
					title: `Probe ${pageKey}`,
					status: "ok",
					updatedAt: new Date().toISOString(),
				},
			]

			await request(server)
				.put(basePath)
				.send({
					collectionKey: PROBE_COLLECTION_KEY,
					payload,
					action: "crud-probe-upsert",
				})
				.expect(200)

			const getAfterUpsert = await request(server)
				.get(`${basePath}?collection=${encodeURIComponent(PROBE_COLLECTION_KEY)}`)
				.expect(200)

			expect(getAfterUpsert.body).toEqual(
				expect.objectContaining({
					found: true,
				}),
			)
			expect(getAfterUpsert.body.payload).toEqual(payload)

			await request(server)
				.delete(basePath)
				.send({
					collectionKey: PROBE_COLLECTION_KEY,
					action: "crud-probe-delete",
				})
				.expect(200)

			const getAfterDelete = await request(server)
				.get(`${basePath}?collection=${encodeURIComponent(PROBE_COLLECTION_KEY)}`)
				.expect(200)

			expect(getAfterDelete.body).toEqual(
				expect.objectContaining({
					found: false,
				}),
			)
		})
	}
})
