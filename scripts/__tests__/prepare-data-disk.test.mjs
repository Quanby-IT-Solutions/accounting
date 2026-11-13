import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
	chmodSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import test from "node:test"

const source = readFileSync(resolve(import.meta.dirname, "../prepare-data-disk.sh"), "utf8")

function fixture() {
	const temporary = mkdtempSync(join(tmpdir(), "accounting-data-disk-"))
	const mount = join(temporary, "data")
	const root = join(mount, "qcas")
	const bin = join(temporary, "bin")
	mkdirSync(mount, { mode: 0o755 })
	mkdirSync(bin)
	const owners = join(temporary, "owners.json")
	const log = join(temporary, "commands.jsonl")
	writeFileSync(owners, "{}")
	const script = join(temporary, "prepare-data-disk.sh")
	// Substitute constants in the test copy only. Production has no path or
	// filesystem-check override, and tests never inspect or mutate real /data.
	assert.match(source, /^data_mount=\/data$/m)
	assert.match(source, /^data_root=\/data\/qcas$/m)
	writeFileSync(
		script,
		source
			.replace("data_mount=/data\n", `data_mount='${mount}'\n`)
			.replace("data_root=/data/qcas\n", `data_root='${root}'\n`)
	)
	const mockSource = `#!${process.execPath}
const fs = require("node:fs")
const path = require("node:path")
const args = process.argv.slice(2)
const command = path.basename(process.argv[1])
fs.appendFileSync(process.env.FIXTURE_LOG, JSON.stringify({command,args})+"\\n")
const owners = JSON.parse(fs.readFileSync(process.env.FIXTURE_OWNERS,"utf8"))
const target = args.at(-1)
if (command === "uname") console.log(process.env.FIXTURE_PLATFORM || "Linux")
else if (command === "id") console.log(process.env.FIXTURE_UID || "0")
else if (command === "mountpoint") process.exit(process.env.FIXTURE_MOUNTED === "false" ? 1 : 0)
else if (command === "chown") {
 owners[target] = args[0]
 fs.writeFileSync(process.env.FIXTURE_OWNERS,JSON.stringify(owners))
} else if (command === "stat") {
 const format=args[1]
 if (format === "%d") console.log(target === process.env.FIXTURE_FOREIGN_DIRECTORY ? "3" : target === "/" || process.env.FIXTURE_SAME_DEVICE === "true" ? "1" : "2")
 else {
  const stat=fs.lstatSync(target)
  const mode=(stat.mode & 0o7777).toString(8)
  const owner=owners[target] || "0:0"
  if (format === "%u:%g:%a") console.log(owner+":"+mode)
  else if (format === "%u") console.log(owner.split(":")[0])
  else if (format === "%a") console.log(mode)
  else process.exit(2)
 }
} else process.exit(2)
`
	for (const command of ["uname", "id", "mountpoint", "stat", "chown"])
		writeFileSync(join(bin, command), mockSource, { mode: 0o755 })
	const environment = {
		PATH: `${bin}:${process.env.PATH}`,
		FIXTURE_OWNERS: owners,
		FIXTURE_LOG: log,
	}
	return {
		temporary,
		mount,
		root,
		run(args = [], overrides = {}) {
			return spawnSync("sh", [script, ...args], {
				env: { ...environment, ...overrides },
				encoding: "utf8",
			})
		},
		owner(path, value) {
			const registry = JSON.parse(readFileSync(owners, "utf8"))
			registry[path] = value
			writeFileSync(owners, JSON.stringify(registry))
		},
		owners: () => JSON.parse(readFileSync(owners, "utf8")),
		commands: () =>
			existsSync(log)
				? readFileSync(log, "utf8")
						.trim()
						.split("\n")
						.map(line => JSON.parse(line))
				: [],
		cleanup: () => rmSync(temporary, { recursive: true, force: true }),
	}
}

function withFixture(run) {
	const f = fixture()
	try {
		run(f)
	} finally {
		f.cleanup()
	}
}

function assertReady(f) {
	for (const [name, owner, mode] of [
		["", "0:0", 0o755],
		["postgres", "0:0", 0o700],
		["uploads", "1001:1001", 0o700],
		["ocr-models", "10001:10001", 0o700],
	]) {
		const directory = join(f.root, name)
		assert.equal(lstatSync(directory).mode & 0o777, mode)
		assert.equal(f.owners()[directory], owner)
	}
}

test("preparation creates only the required fixed directories with private service ownership", () =>
	withFixture(f => {
		const result = f.run()
		assert.equal(result.status, 0, result.stderr)
		assertReady(f)
		assert.equal(f.commands().filter(c => c.command === "chown").length, 4)
		assert.ok(
			f.commands().every(c => !["docker", "mount", "mkfs", "systemctl"].includes(c.command))
		)
	}))

test("read-only check works without root and never changes existing files or directory metadata", () =>
	withFixture(f => {
		assert.equal(f.run().status, 0)
		const file = join(f.root, "uploads", "preserve.qafile")
		writeFileSync(file, "existing-file")
		f.owner(join(f.root, "postgres"), "70:70")
		chmodSync(join(f.root, "postgres"), 0o750)
		const before = f.commands().filter(c => c.command === "chown").length
		const result = f.run(["--check"], { FIXTURE_UID: "1000" })
		assert.equal(result.status, 0, result.stderr)
		assert.equal(readFileSync(file, "utf8"), "existing-file")
		assert.equal(f.owners()[join(f.root, "postgres")], "70:70")
		assert.equal(lstatSync(join(f.root, "postgres")).mode & 0o777, 0o750)
		assert.equal(f.commands().filter(c => c.command === "chown").length, before)
		assert.equal(f.run().status, 0)
		assert.equal(f.commands().filter(c => c.command === "chown").length, before)
	}))

for (const [name, overrides, message] of [
	["a missing mount", { FIXTURE_MOUNTED: "false" }, /not a mount point/],
	["a bind mount on the boot filesystem", { FIXTURE_SAME_DEVICE: "true" }, /boot filesystem/],
	["a non-root preparation", { FIXTURE_UID: "1000" }, /requires root/],
	["an unsupported platform", { FIXTURE_PLATFORM: "Darwin" }, /Ubuntu\/Linux/],
])
	test(`refuses ${name} before creating directories`, () =>
		withFixture(f => {
			const result = f.run([], overrides)
			assert.notEqual(result.status, 0)
			assert.match(result.stderr, message)
			assert.equal(existsSync(f.root), false)
			assert.equal(
				f.commands().some(c => c.command === "chown"),
				false
			)
		}))

test("check reports missing directories without preparing them", () =>
	withFixture(f => {
		const result = f.run(["--check"], { FIXTURE_UID: "1000" })
		assert.notEqual(result.status, 0)
		assert.match(result.stderr, /is missing/)
		assert.equal(existsSync(f.root), false)
	}))

test("cloud copies prepare only private uploads and backups without local database or OCR directories", () =>
	withFixture(f => {
		const result = f.run(["--cloud-copies"])
		assert.equal(result.status, 0, result.stderr)
		for (const name of ["uploads", "backups"]) {
			const directory = join(f.root, name)
			assert.equal(lstatSync(directory).mode & 0o777, 0o700)
			assert.equal(f.owners()[directory], "1001:1001")
		}
		assert.equal(existsSync(join(f.root, "postgres")), false)
		assert.equal(existsSync(join(f.root, "ocr-models")), false)
		assert.equal(f.commands().filter(command => command.command === "chown").length, 3)
		writeFileSync(join(f.root, "backups", "retained.dump"), "existing-backup")
		const before = f.commands().length
		const check = f.run(["--cloud-copies", "--check"], { FIXTURE_UID: "1000" })
		assert.equal(check.status, 0, check.stderr)
		assert.equal(readFileSync(join(f.root, "backups", "retained.dump"), "utf8"), "existing-backup")
		assert.equal(
			f
				.commands()
				.slice(before)
				.some(command => command.command === "chown"),
			false
		)
	}))

test("cloud copies refuse an absent disk or symlinked backup destination without creating directories", () =>
	withFixture(f => {
		let result = f.run(["--cloud-copies"], { FIXTURE_MOUNTED: "false" })
		assert.notEqual(result.status, 0)
		assert.equal(existsSync(f.root), false)
		mkdirSync(f.root, { mode: 0o755 })
		const outside = join(f.temporary, "outside-backups")
		mkdirSync(outside)
		writeFileSync(join(outside, "preserve"), "existing")
		symlinkSync(outside, join(f.root, "backups"))
		result = f.run(["--cloud-copies"])
		assert.notEqual(result.status, 0)
		assert.match(result.stderr, /symlink/)
		assert.equal(readFileSync(join(outside, "preserve"), "utf8"), "existing")
		assert.equal(existsSync(join(f.root, "uploads")), false)
	}))

test("cloud copies preserve invalid existing backup ownership and refuse boot-disk fallback", () =>
	withFixture(f => {
		mkdirSync(f.root, { mode: 0o755 })
		mkdirSync(join(f.root, "backups"), { mode: 0o700 })
		f.owner(join(f.root, "backups"), "0:0")
		writeFileSync(join(f.root, "backups", "preserve"), "existing")
		let result = f.run(["--cloud-copies"])
		assert.notEqual(result.status, 0)
		assert.match(result.stderr, /requires owner 1001:1001 and mode 0700/)
		assert.equal(f.owners()[join(f.root, "backups")], "0:0")
		assert.equal(readFileSync(join(f.root, "backups", "preserve"), "utf8"), "existing")
		assert.equal(existsSync(join(f.root, "uploads")), false)
		result = f.run(["--cloud-copies", "--check"], { FIXTURE_SAME_DEVICE: "true" })
		assert.notEqual(result.status, 0)
		assert.match(result.stderr, /boot filesystem/)
	}))

for (const child of ["", "uploads", "postgres", "ocr-models"])
	test(`rejects a symlink at ${child || "qcas"} without touching its destination`, () =>
		withFixture(f => {
			const outside = join(f.temporary, "outside")
			mkdirSync(outside)
			writeFileSync(join(outside, "preserve"), "do-not-change")
			if (child) mkdirSync(f.root, { mode: 0o755 })
			symlinkSync(outside, join(f.root, child))
			const result = f.run()
			assert.notEqual(result.status, 0)
			assert.match(result.stderr, /symlink/)
			assert.equal(readFileSync(join(outside, "preserve"), "utf8"), "do-not-change")
			assert.equal(
				f.commands().some(c => c.command === "chown"),
				false
			)
		}))

for (const [owner, mode] of [
	["0:0", 0o700],
	["1001:1001", 0o770],
])
	test(`preserves and reports invalid existing upload metadata ${owner}/${mode.toString(8)}`, () =>
		withFixture(f => {
			mkdirSync(join(f.root, "uploads"), { recursive: true, mode: 0o755 })
			chmodSync(join(f.root, "uploads"), mode)
			f.owner(join(f.root, "uploads"), owner)
			writeFileSync(join(f.root, "uploads", "preserve"), "existing")
			const result = f.run()
			assert.notEqual(result.status, 0)
			assert.match(result.stderr, /requires owner 1001:1001 and mode 0700/)
			assert.equal(f.owners()[join(f.root, "uploads")], owner)
			assert.equal(lstatSync(join(f.root, "uploads")).mode & 0o777, mode)
			assert.equal(readFileSync(join(f.root, "uploads", "preserve"), "utf8"), "existing")
			assert.equal(existsSync(join(f.root, "postgres")), false)
			assert.equal(
				f.commands().some(c => c.command === "chown"),
				false
			)
		}))

test("rejects a regular file instead of a directory and refuses a writable data mount", () =>
	withFixture(f => {
		writeFileSync(f.root, "preserve")
		let result = f.run()
		assert.notEqual(result.status, 0)
		assert.match(result.stderr, /not a directory/)
		assert.equal(readFileSync(f.root, "utf8"), "preserve")
		rmSync(f.root)
		chmodSync(f.mount, 0o777)
		result = f.run()
		assert.notEqual(result.status, 0)
		assert.match(result.stderr, /root-owned and not writable/)
		assert.equal(existsSync(f.root), false)
	}))

test("readable uploads use a private browse group without creating legacy uploads", () =>
	withFixture(f => {
		const result = f.run(["--readable-uploads"], { QCAS_BROWSE_GID: "1200" })
		assert.equal(result.status, 0, result.stderr)
		assert.equal(f.owners()[join(f.root, "uploads-browser")], "1001:1200")
		assert.equal(lstatSync(join(f.root, "uploads-browser")).mode & 0o777, 0o750)
		assert.equal(f.owners()[join(f.root, "backups")], "1001:1001")
		assert.equal(existsSync(join(f.root, "uploads")), false)
		assert.equal(
			f.run(["--readable-uploads", "--check"], { QCAS_BROWSE_GID: "1200", FIXTURE_UID: "1000" })
				.status,
			0
		)
	}))

test("readable mode preserves a populated one-time browsing export instead of changing ownership", () =>
	withFixture(f => {
		mkdirSync(join(f.root, "uploads-browser"), { recursive: true, mode: 0o700 })
		f.owner(join(f.root, "uploads-browser"), "1000:1000")
		const original = join(f.root, "uploads-browser", "invoice.pdf")
		writeFileSync(original, "original readable export")
		const result = f.run(["--readable-uploads"])
		assert.notEqual(result.status, 0)
		assert.match(result.stderr, /Existing ownership and permissions were preserved/)
		assert.equal(readFileSync(original, "utf8"), "original readable export")
		assert.equal(
			f.commands().some(c => c.command === "chown"),
			false
		)
	}))

test("backups-only bootstrap does not depend on either uploads folder", () =>
	withFixture(f => {
		const result = f.run(["--backups-only"])
		assert.equal(result.status, 0, result.stderr)
		assert.equal(existsSync(join(f.root, "uploads")), false)
		assert.equal(existsSync(join(f.root, "uploads-browser")), false)
		assert.equal(f.owners()[join(f.root, "backups")], "1001:1001")
	}))

for (const unsafe of ["symlink", "other-filesystem"])
	test(`readable uploads refuse ${unsafe} before preparing any other folder`, () =>
		withFixture(f => {
			mkdirSync(f.root)
			const readable = join(f.root, "uploads-browser")
			if (unsafe === "symlink") {
				const outside = join(f.temporary, "outside")
				mkdirSync(outside)
				symlinkSync(outside, readable)
			} else {
				mkdirSync(readable, { mode: 0o750 })
				f.owner(readable, "1001:1000")
			}
			const result = f.run(["--readable-uploads"], { FIXTURE_FOREIGN_DIRECTORY: readable })
			assert.notEqual(result.status, 0)
			assert.match(result.stderr, /must not be a symlink|mounted \/data filesystem/)
			assert.equal(existsSync(join(f.root, "backups")), false)
		}))

for (const gid of ["0", "00", "-1", "12x", "2147483648", "10000000000000000000"])
	test(`rejects unsafe readable group ${gid} before preparing any directory`, () =>
		withFixture(f => {
			assert.notEqual(f.run(["--readable-uploads"], { QCAS_BROWSE_GID: gid }).status, 0)
			assert.equal(existsSync(f.root), false)
		}))
