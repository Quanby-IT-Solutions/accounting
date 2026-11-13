import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import test from "node:test"

function fixture() {
	const directory = mkdtempSync(join(tmpdir(), "qcas-readable-migrate-"))
	const root = join(directory, "data/qcas")
	for (const folder of [
		root,
		join(root, "uploads"),
		join(directory, "scripts"),
		join(directory, "bin"),
	])
		mkdirSync(folder, { recursive: true })
	const source = readFileSync(
		resolve(import.meta.dirname, "../migrate-readable-uploads.sh"),
		"utf8"
	)
	writeFileSync(
		join(directory, "scripts/migrate-readable-uploads.sh"),
		source.replaceAll("/data/qcas", root)
	)
	const log = join(directory, "calls")
	writeFileSync(log, "")
	writeFileSync(
		join(directory, "scripts/prepare-data-disk.sh"),
		'#!/bin/sh\nprintf "disk %s\\n" "$*" >> "$CALL_LOG"\ntest "${FAIL_DISK:-false}" != true\n'
	)
	const mock = `#!${process.execPath}
const fs=require('node:fs'), path=require('node:path'); const a=process.argv.slice(2), c=path.basename(process.argv[1]);
fs.appendFileSync(process.env.CALL_LOG,JSON.stringify({command:c,args:a})+'\\n');
if(c==='id') console.log(process.env.MOCK_UID||'0');
else if(c==='stat') console.log('2');
else if(c==='date') console.log('20261113T010000Z');
else if(c==='chown') {}
else if(c==='mv') { const from=a.at(-2),to=a.at(-1); if(!fs.existsSync(to)) fs.renameSync(from,to); }
else if(c==='docker') {
 if(a[0]==='ps') { if(process.env.ACTIVE_CONTAINER==='true'||(process.env.ACTIVE_OLD_BACKEND==='true'&&a.includes('name=^/turbo-template-backend$'))||(process.env.ACTIVE_OLD_PROJECT==='true'&&a.includes('label=com.docker.compose.project=accounting'))) console.log('example'); }
 else if(a.includes('--execute')) {
  if(process.env.FAIL_COPY==='true') process.exit(1);
  const bind=a.find(x=>x.startsWith('type=bind,source=')&&x.includes('target=/readable-files'));
  const dest=bind.slice('type=bind,source='.length).split(',target=')[0];
  fs.writeFileSync(path.join(dest,'copied.pdf'),'verified bytes');
 } else if(a.includes('--verify-only')&&process.env.FAIL_VERIFY==='true') process.exit(1);
}
`
	for (const command of ["docker", "id", "stat", "date", "chown", "mv"])
		writeFileSync(join(directory, "bin", command), mock, { mode: 0o755 })
	return {
		root,
		run(args = [], environment = {}) {
			return spawnSync("sh", [join(directory, "scripts/migrate-readable-uploads.sh"), ...args], {
				encoding: "utf8",
				env: {
					PATH: `${join(directory, "bin")}:${process.env.PATH}`,
					CALL_LOG: log,
					...environment,
				},
			})
		},
		calls: () => readFileSync(log, "utf8"),
		close: () => rmSync(directory, { recursive: true, force: true }),
	}
}

test("migration preview is read only and does not create a destination", () => {
	const f = fixture()
	try {
		const result = f.run()
		assert.equal(result.status, 0, result.stderr)
		assert.deepEqual(readdirSync(f.root), ["uploads"])
		assert.match(f.calls(), /--cloud-copies --check/)
		assert.doesNotMatch(f.calls(), /--execute|--verify-only|"chown"/)
		assert.match(f.calls(), /--network","none/)
	} finally {
		f.close()
	}
})

test("execute preserves both original stores and publishes only after full verification", () => {
	const f = fixture()
	try {
		writeFileSync(join(f.root, "uploads", "private.qafile"), "legacy bytes")
		mkdirSync(join(f.root, "uploads-browser"))
		writeFileSync(join(f.root, "uploads-browser", "snapshot.pdf"), "previous export")
		const result = f.run(["--execute", "--writers-stopped"], { QCAS_BROWSE_GID: "1200" })
		assert.equal(result.status, 0, result.stderr)
		assert.equal(readFileSync(join(f.root, "uploads", "private.qafile"), "utf8"), "legacy bytes")
		assert.equal(
			readFileSync(join(f.root, "uploads-browser", "copied.pdf"), "utf8"),
			"verified bytes"
		)
		const preserved = readdirSync(f.root).find(name => name.startsWith("uploads-browser.snapshot-"))
		assert.ok(preserved)
		assert.equal(readFileSync(join(f.root, preserved, "snapshot.pdf"), "utf8"), "previous export")
		assert.ok(f.calls().indexOf('"--execute"') < f.calls().indexOf('"--verify-only"'))
		assert.match(f.calls(), /--readable-uploads --check/)
		assert.match(f.calls(), /"--group-add","1200"/)
	} finally {
		f.close()
	}
})

for (const environment of [{ FAIL_COPY: "true" }, { FAIL_VERIFY: "true" }])
	test("failed copy or verification retains the existing browser snapshot", () => {
		const f = fixture()
		try {
			mkdirSync(join(f.root, "uploads-browser"))
			writeFileSync(join(f.root, "uploads-browser", "preserve.pdf"), "unchanged")
			const result = f.run(["--execute", "--writers-stopped"], environment)
			assert.notEqual(result.status, 0)
			assert.equal(
				readFileSync(join(f.root, "uploads-browser", "preserve.pdf"), "utf8"),
				"unchanged"
			)
			assert.ok(readdirSync(f.root).some(name => name.startsWith(".readable-migration-")))
		} finally {
			f.close()
		}
	})

for (const [args, environment] of [
	[["--execute"], {}],
	[["--execute", "--writers-stopped"], { ACTIVE_CONTAINER: "true" }],
	[["--execute", "--writers-stopped"], { MOCK_UID: "1000" }],
	[["--execute", "--writers-stopped"], { FAIL_DISK: "true" }],
	[["--execute", "--writers-stopped"], { ACTIVE_OLD_BACKEND: "true" }],
	[["--execute", "--writers-stopped"], { ACTIVE_OLD_PROJECT: "true" }],
])
	test("unsafe maintenance conditions stop before creating migration files", () => {
		const f = fixture()
		try {
			assert.notEqual(f.run(args, environment).status, 0)
			assert.deepEqual(readdirSync(f.root), ["uploads"])
		} finally {
			f.close()
		}
	})

test("a symlinked browser destination is never replaced", () => {
	const f = fixture()
	try {
		symlinkSync(join(f.root, "uploads"), join(f.root, "uploads-browser"))
		const result = f.run(["--execute", "--writers-stopped"])
		assert.notEqual(result.status, 0)
		assert.match(result.stderr, /must not be a symlink/)
		assert.equal(existsSync(join(f.root, "uploads-browser")), true)
	} finally {
		f.close()
	}
})

test("an already migrated live store cannot be replaced from a stale legacy source", () => {
	const f = fixture()
	try {
		mkdirSync(join(f.root, "uploads-browser", ".qcas"), { recursive: true })
		writeFileSync(join(f.root, "uploads-browser", ".qcas", "migration-complete.json"), "{}")
		const result = f.run(["--execute", "--writers-stopped"])
		assert.notEqual(result.status, 0)
		assert.match(result.stderr, /already a migrated live store/)
		assert.equal(
			readdirSync(f.root).some(name => name.startsWith(".readable-migration-")),
			false
		)
	} finally {
		f.close()
	}
})
