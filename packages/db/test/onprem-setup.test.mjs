import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

test("local setup preserves existing env files and preflights offline images before any container run", () => {
	const directory = mkdtempSync(join(tmpdir(), "onprem-setup-test-"))
	try {
		for (const path of ["scripts", "bin", "apps/backend", "apps/web"])
			mkdirSync(join(directory, path), { recursive: true })
		const script = join(directory, "scripts/setup-onprem.sh")
		copyFileSync(
			fileURLToPath(new URL("../../../scripts/setup-onprem.sh", import.meta.url)),
			script
		)
		const envFile = join(directory, "test.env")
		writeFileSync(envFile, "# synthetic values; fake Docker does not resolve them\n")
		writeFileSync(join(directory, "apps/backend/.env"), "KEEP_EXISTING_CONTENT=true\n")
		const log = join(directory, "docker.log")
		const mock = join(directory, "bin/docker")
		writeFileSync(
			mock,
			'#!/bin/sh\nprintf "%s\\n" "$*" >> "$MOCK_DOCKER_LOG"\ncase "$*" in\n *"config --images") printf "%s\\n" qaccounting-onprem-backend qaccounting-onprem-web qaccounting-onprem-ocr-worker nginx:stable-alpine postgres:16-alpine ;;\n "image inspect qaccounting-onprem-web") test "${MOCK_MISSING_IMAGE:-false}" != true ;;\n *"--check-models") test "${MOCK_MISSING_MODELS:-false}" != true ;;\nesac\n',
			{ mode: 0o755 }
		)
		const environment = {
			PATH: `${join(directory, "bin")}:${process.env.PATH}`,
			MOCK_DOCKER_LOG: log,
		}
		const offline = spawnSync("sh", [script, "--no-build", "--env-file", envFile], {
			cwd: directory,
			env: environment,
			encoding: "utf8",
		})
		assert.equal(offline.status, 0)
		assert.equal(
			readFileSync(join(directory, "apps/backend/.env"), "utf8"),
			"KEEP_EXISTING_CONTENT=true\n"
		)
		assert.ok(existsSync(join(directory, "apps/web/.env")))
		assert.equal(readFileSync(join(directory, "apps/web/.env"), "utf8"), "")
		const calls = readFileSync(log, "utf8").trim().split("\n")
		const composeCalls = calls.filter(call => call.startsWith("compose "))
		assert.equal(composeCalls.length, 6)
		assert.ok(
			composeCalls.every(call => call.startsWith("compose --project-name qaccounting-onprem "))
		)
		assert.ok(
			composeCalls.every(call =>
				call.includes("-f docker-compose.yml -f docker-compose.onprem.yml")
			)
		)
		assert.match(composeCalls[0], /config --quiet$/)
		assert.match(composeCalls[1], /config --images$/)
		assert.equal(calls.filter(call => call.startsWith("image inspect ")).length, 5)
		assert.match(
			composeCalls[2],
			/run --rm --no-deps --pull never -T ocr-worker python -m worker --check-models$/
		)
		assert.match(
			composeCalls[3],
			/up -d --wait --wait-timeout 120 --no-build --pull never postgres$/
		)
		assert.match(
			composeCalls[4],
			/run --rm --no-deps --pull never -T backend pnpm --dir packages\/db bootstrap:onprem$/
		)
		assert.match(composeCalls[5], /up -d --no-build --pull never$/)
		assert.doesNotMatch(calls.join("\n"), /(?:^| )build |--ensure-models/)

		writeFileSync(log, "")
		const missing = spawnSync("sh", [script, "--no-build", "--env-file", envFile], {
			cwd: directory,
			env: { ...environment, MOCK_MISSING_IMAGE: "true" },
			encoding: "utf8",
		})
		assert.equal(missing.status, 1)
		assert.match(missing.stderr, /Required preloaded image is missing: qaccounting-onprem-web/)
		assert.doesNotMatch(readFileSync(log, "utf8"), /\b(?:run|up|build)\b/)

		writeFileSync(log, "")
		const missingModels = spawnSync("sh", [script, "--no-build", "--env-file", envFile], {
			cwd: directory,
			env: { ...environment, MOCK_MISSING_MODELS: "true" },
			encoding: "utf8",
		})
		assert.equal(missingModels.status, 1)
		assert.match(readFileSync(log, "utf8"), /--check-models/)
		assert.doesNotMatch(readFileSync(log, "utf8"), /\b(?:up|build)\b|bootstrap:onprem/)

		writeFileSync(log, "")
		const connected = spawnSync("sh", [script, "--env-file", envFile], {
			cwd: directory,
			env: environment,
			encoding: "utf8",
		})
		assert.equal(connected.status, 0)
		const buildCalls = readFileSync(log, "utf8").trim().split("\n")
		assert.equal(buildCalls.length, 8)
		assert.match(buildCalls[1], /build ocr-worker$/)
		assert.match(buildCalls[2], /run --rm --no-deps ocr-worker python -m worker --ensure-models$/)
		assert.match(buildCalls[3], /build backend$/)
		assert.match(buildCalls[4], /build web$/)
		assert.match(buildCalls[5], /postgres$/)
		assert.match(buildCalls[6], /bootstrap:onprem$/)

		// The dedicated disk must pass its host check before even Compose config.
		writeFileSync(
			join(directory, "scripts/prepare-data-disk.sh"),
			'#!/bin/sh\nprintf "prepare-disk %s\\n" "$*" >> "$MOCK_DOCKER_LOG"\ntest "$*" = --check && test "${MOCK_BAD_DISK:-false}" != true\n'
		)
		writeFileSync(log, "")
		const disk = spawnSync("sh", [script, "--data-disk", "--no-build", "--env-file", envFile], {
			cwd: directory,
			env: environment,
			encoding: "utf8",
		})
		assert.equal(disk.status, 0, disk.stderr)
		const diskCalls = readFileSync(log, "utf8").trim().split("\n")
		assert.equal(diskCalls[0], "prepare-disk --check")
		assert.ok(
			diskCalls
				.filter(call => call.startsWith("compose "))
				.every(call =>
					call.includes("-f docker-compose.onprem.yml -f docker-compose.data-disk.yml")
				)
		)
		writeFileSync(log, "")
		const badDisk = spawnSync("sh", [script, "--data-disk", "--no-build", "--env-file", envFile], {
			cwd: directory,
			env: { ...environment, MOCK_BAD_DISK: "true" },
			encoding: "utf8",
		})
		assert.equal(badDisk.status, 1)
		assert.equal(readFileSync(log, "utf8"), "prepare-disk --check\n")
	} finally {
		rmSync(directory, { recursive: true })
	}
})
