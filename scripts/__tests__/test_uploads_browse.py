"""Exercise the operator export through its public CLI, with no app or network."""

import hashlib
import importlib.util
import json
import os
from pathlib import Path
import pwd
import stat
import subprocess
import sys
import tempfile
import unittest
from unittest import mock


REPOSITORY = Path(__file__).resolve().parents[2]
COMMAND = REPOSITORY / "scripts" / "export-uploads-for-browsing.py"


class UploadsBrowseTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="qcas-browse-test-")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name).resolve()
        self.backup = self.root / "backup"
        self.backup.mkdir(mode=0o700)
        (self.backup / "files").mkdir(mode=0o700)
        self.output = self.root / "browse"
        self.owner = pwd.getpwuid(os.getuid()).pw_name
        self.state = {
            "version": 1,
            "runId": "test-run",
            "binding": "f" * 64,
            "coverage": "database-and-current-files",
            "complete": True,
            "files": {},
            "issues": [],
            "createdAt": "2026-11-13T00:00:00.000Z",
            "completedAt": "2026-11-13T01:00:00.000Z",
            "database": {
                "filename": "database-test.dump",
                "bytes": 100,
                "sha256": "d" * 64,
                "format": "postgresql-custom",
                "archiveInventoryVerified": True,
            },
            "expectedFiles": [],
        }

    def add_file(self, key, data, *, name="Supplier invoice.pdf", mime="application/pdf"):
        digest = hashlib.sha256(data).hexdigest()
        blob = self.backup / "files" / (digest + ".blob")
        blob.write_bytes(data)
        blob.chmod(0o600)
        record = {
            "key": key,
            "status": "copied",
            "sha256": digest,
            "size": len(data),
            "generation": "80986646-d659-4fa4-bf2a-d5604a136a81",
            "filename": "files/" + digest + ".blob",
            "contentType": mime,
            "metadata": {"originalName": name},
        }
        self.state["files"][key] = record
        self.state["expectedFiles"].append({"key": key, "sources": ["test"]})
        return record, blob

    def write_state(self):
        checkpoint = self.backup / "checkpoint.json"
        encoded = json.dumps(self.state)
        if checkpoint.exists() and checkpoint.read_text(encoding="utf-8") == encoded:
            return
        checkpoint.write_text(encoded, encoding="utf-8")
        checkpoint.chmod(0o600)

    def invoke(self, *, execute=False, output=None, umask=-1):
        self.write_state()
        arguments = [
            sys.executable,
            "-B",
            str(COMMAND),
            "--backup-dir",
            str(self.backup),
            "--output-dir",
            str(output or self.output),
            "--owner",
            self.owner,
        ]
        if execute:
            arguments.append("--execute")
        environment = os.environ.copy()
        environment.pop("SUDO_USER", None)
        environment.pop("SUDO_UID", None)
        environment.pop("SUDO_GID", None)
        environment["AWS_SECRET_ACCESS_KEY"] = "do-not-print-this-test-secret"
        result = subprocess.run(
            arguments,
            cwd=REPOSITORY,
            env=environment,
            text=True,
            capture_output=True,
            timeout=20,
            check=False,
            umask=umask,
        )
        self.assertNotIn("do-not-print-this-test-secret", result.stdout + result.stderr)
        try:
            summary = json.loads(result.stdout or result.stderr)
        except json.JSONDecodeError:
            self.fail("CLI did not return JSON: " + repr((result.stdout, result.stderr)))
        return result, summary

    def snapshot_source(self):
        result = {}
        for entry in [self.backup, *self.backup.rglob("*")]:
            info = entry.lstat()
            result[str(entry.relative_to(self.backup))] = (
                stat.S_IMODE(info.st_mode),
                info.st_uid,
                info.st_gid,
                info.st_ino,
                info.st_mtime_ns,
                hashlib.sha256(entry.read_bytes()).hexdigest() if entry.is_file() else None,
            )
        return result

    def test_preview_is_read_only_and_does_not_print_private_names(self):
        key = "companies/secret-company/supplier-invoices/private-key.pdf"
        self.add_file(key, b"%PDF-1.4 preview", name="Confidential supplier invoice.pdf")
        self.write_state()
        before = self.snapshot_source()
        result, summary = self.invoke()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(summary["status"], "plan")
        self.assertEqual(summary["filesAvailable"], 1)
        self.assertFalse(self.output.exists())
        self.assertNotIn(key, result.stdout)
        self.assertNotIn("Confidential supplier invoice", result.stdout)
        self.assertEqual(before, self.snapshot_source())

    def test_exports_readable_private_copies_without_changing_source(self):
        first, first_blob = self.add_file(
            "companies/company-1/supplier-invoices/first.pdf", b"%PDF-1.4 first"
        )
        first["metadata"] = {"originalname": "November invoice.pdf"}
        second, _ = self.add_file(
            "companies/company-1/profile/logo.png",
            b"\x89PNG\r\n\x1a\ncompany-logo",
            name="company-logo",
            mime="image/png",
        )
        second["status"] = "verified"
        self.write_state()
        before = self.snapshot_source()
        result, summary = self.invoke(execute=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(summary["status"], "exported")
        self.assertEqual(summary["filesExported"], 2)
        pdfs = list(self.output.rglob("*.pdf"))
        images = list(self.output.rglob("*.png"))
        self.assertEqual(len(pdfs), 1)
        self.assertEqual(len(images), 1)
        self.assertIn("November invoice", pdfs[0].name)
        self.assertIn("company-logo", images[0].name)
        self.assertEqual(pdfs[0].read_bytes(), first_blob.read_bytes())
        self.assertNotEqual(pdfs[0].stat().st_ino, first_blob.stat().st_ino)
        for entry in [self.output, *self.output.rglob("*")]:
            self.assertEqual(stat.S_IMODE(entry.stat().st_mode), 0o700 if entry.is_dir() else 0o600)
            self.assertEqual(entry.stat().st_uid, os.getuid())
        self.assertEqual(before, self.snapshot_source())

    def test_duplicate_original_names_keep_both_documents(self):
        self.add_file("companies/company-1/supplier-invoices/first.pdf", b"%PDF-1.4 one")
        self.add_file("companies/company-1/supplier-invoices/second.pdf", b"%PDF-1.4 two")
        result, summary = self.invoke(execute=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(summary["filesExported"], 2)
        pdfs = list(self.output.rglob("*.pdf"))
        self.assertEqual(len(pdfs), 2)
        self.assertEqual({item.read_bytes() for item in pdfs}, {b"%PDF-1.4 one", b"%PDF-1.4 two"})

    def test_restrictive_invoking_umask_does_not_make_copies_unreadable(self):
        self.add_file("companies/company-1/supplier-invoices/invoice.pdf", b"%PDF-1.4 private")
        result, summary = self.invoke(execute=True, umask=0o777)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(summary["filesExported"], 1)
        pdfs = list(self.output.rglob("*.pdf"))
        self.assertEqual(len(pdfs), 1)
        self.assertEqual(pdfs[0].read_bytes(), b"%PDF-1.4 private")
        for entry in [self.output, *self.output.rglob("*")]:
            self.assertEqual(stat.S_IMODE(entry.stat().st_mode), 0o700 if entry.is_dir() else 0o600)

    def test_output_root_ownership_is_handed_off_last(self):
        self.add_file("companies/company-1/supplier-invoices/invoice.pdf", b"%PDF-1.4 handoff")
        self.write_state()
        specification = importlib.util.spec_from_file_location("qcas_uploads_browse_test", COMMAND)
        command = importlib.util.module_from_spec(specification)
        specification.loader.exec_module(command)
        calls = []
        real_handoff = command.handoff

        def observed_handoff(descriptor, owner):
            information = os.fstat(descriptor)
            calls.append((information.st_dev, information.st_ino))
            self.assertEqual(stat.S_IMODE(self.output.stat().st_mode), 0o700)
            return real_handoff(descriptor, owner)

        with mock.patch.object(command, "handoff", side_effect=observed_handoff):
            summary = command.export_files(
                str(self.backup), str(self.output), (os.getuid(), os.getgid()), execute=True
            )
        self.assertEqual(summary["filesExported"], 1)
        root_identity = (self.output.stat().st_dev, self.output.stat().st_ino)
        self.assertEqual(calls[-1], root_identity)
        self.assertEqual(calls.count(root_identity), 1)
        self.assertGreater(len(calls), 2)

    def test_malicious_display_name_cannot_escape_or_hide_the_extension(self):
        self.add_file(
            "companies/company-1/supplier-invoices/safe.pdf",
            b"%PDF-1.4 safe",
            name="../../outside\\../../invoice\nbad\u202e.pdf",
        )
        result, summary = self.invoke(execute=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(summary["filesExported"], 1)
        pdfs = list(self.output.rglob("*.pdf"))
        self.assertEqual(len(pdfs), 1)
        self.assertNotIn("\n", pdfs[0].name)
        self.assertNotIn("\u202e", pdfs[0].name)
        self.assertNotIn("\\", pdfs[0].name)
        self.assertLessEqual(len(pdfs[0].name.encode("utf-8")), 255)
        self.assertFalse((self.root / "outside").exists())

    def test_corrupt_blob_is_not_published_and_valid_files_still_export(self):
        _, broken = self.add_file("companies/company-1/supplier-invoices/broken.pdf", b"%PDF-1.4 expected")
        broken.write_bytes(b"%PDF-1.4 tampered")
        self.add_file("companies/company-1/supplier-invoices/good.pdf", b"%PDF-1.4 good")
        result, summary = self.invoke(execute=True)
        self.assertEqual(result.returncode, 2, result.stderr)
        self.assertEqual(summary["status"], "incomplete")
        self.assertEqual(summary["filesExported"], 1)
        self.assertGreaterEqual(summary["issueCount"], 1)
        self.assertEqual([p.read_bytes() for p in self.output.rglob("*.pdf")], [b"%PDF-1.4 good"])
        self.assertEqual(broken.read_bytes(), b"%PDF-1.4 tampered")

    def test_blob_size_mismatch_is_not_published(self):
        record, _ = self.add_file("companies/company-1/supplier-invoices/invoice.pdf", b"%PDF-1.4 size")
        record["size"] += 1
        result, summary = self.invoke(execute=True)
        self.assertEqual(result.returncode, 2, result.stderr)
        self.assertEqual(summary["filesExported"], 0)
        self.assertGreaterEqual(summary["issueCount"], 1)
        self.assertEqual(list(self.output.rglob("*.pdf")), [])

    def test_symlinked_blob_is_refused(self):
        data = b"%PDF-1.4 same expected bytes"
        _, blob = self.add_file("companies/company-1/supplier-invoices/invoice.pdf", data)
        outside = self.root / "outside-private.pdf"
        outside.write_bytes(data)
        blob.unlink()
        blob.symlink_to(outside)
        result, summary = self.invoke(execute=True)
        self.assertEqual(result.returncode, 2, result.stderr)
        self.assertEqual(summary["filesExported"], 0)
        self.assertEqual(outside.read_bytes(), data)
        self.assertTrue(blob.is_symlink())

    def test_hardlinked_blob_is_refused(self):
        _, blob = self.add_file("companies/company-1/supplier-invoices/invoice.pdf", b"%PDF-1.4 linked")
        outside = self.root / "second-link.pdf"
        os.link(blob, outside)
        result, summary = self.invoke(execute=True)
        self.assertEqual(result.returncode, 2, result.stderr)
        self.assertEqual(summary["filesExported"], 0)
        self.assertEqual(outside.read_bytes(), b"%PDF-1.4 linked")

    def test_existing_output_is_not_overwritten(self):
        self.add_file("companies/company-1/supplier-invoices/invoice.pdf", b"%PDF-1.4 new")
        self.output.mkdir(mode=0o700)
        sentinel = self.output / "keep.txt"
        sentinel.write_text("keep this", encoding="utf-8")
        result, summary = self.invoke(execute=True)
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertEqual(summary["status"], "error")
        self.assertEqual(sentinel.read_text(encoding="utf-8"), "keep this")
        self.assertEqual(list(self.output.iterdir()), [sentinel])

    def test_symlinked_output_and_ancestor_are_refused(self):
        self.add_file("companies/company-1/supplier-invoices/invoice.pdf", b"%PDF-1.4 new")
        actual = self.root / "actual"
        actual.mkdir(mode=0o700)
        link = self.root / "link"
        link.symlink_to(actual, target_is_directory=True)
        for output in [link, link / "new-directory"]:
            with self.subTest(output=output):
                result, summary = self.invoke(execute=True, output=output)
                self.assertEqual(result.returncode, 1, result.stderr)
                self.assertEqual(summary["status"], "error")
                self.assertEqual(list(actual.iterdir()), [])

    def test_symlinked_source_directory_is_refused(self):
        self.add_file("companies/company-1/supplier-invoices/invoice.pdf", b"%PDF-1.4 source")
        actual = self.root / "actual-source"
        (self.backup / "files").rename(actual)
        (self.backup / "files").symlink_to(actual, target_is_directory=True)
        result, summary = self.invoke(execute=True)
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertEqual(summary["status"], "error")
        self.assertFalse(self.output.exists())

    def test_symlinked_source_ancestor_is_refused(self):
        self.add_file("companies/company-1/supplier-invoices/invoice.pdf", b"%PDF-1.4 source")
        link = self.root / "source-link"
        link.symlink_to(self.root, target_is_directory=True)
        self.backup = link / "backup"
        result, summary = self.invoke(execute=True)
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertEqual(summary["status"], "error")
        self.assertFalse(self.output.exists())

    def test_output_inside_source_is_refused(self):
        self.add_file("companies/company-1/supplier-invoices/invoice.pdf", b"%PDF-1.4 source")
        result, summary = self.invoke(execute=True, output=self.backup / "new-output")
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertEqual(summary["status"], "error")
        self.assertFalse((self.backup / "new-output").exists())

    def test_execute_requires_a_finished_checkpoint(self):
        self.add_file("companies/company-1/supplier-invoices/invoice.pdf", b"%PDF-1.4 unfinished")
        for field in ["completedAt", "database"]:
            with self.subTest(field=field):
                saved = self.state.pop(field)
                result, summary = self.invoke(execute=True)
                self.assertEqual(result.returncode, 1, result.stderr)
                self.assertEqual(summary["status"], "error")
                self.assertFalse(self.output.exists())
                self.state[field] = saved

    def test_finished_incomplete_backup_is_explicitly_identified(self):
        self.add_file("companies/company-1/supplier-invoices/invoice.pdf", b"%PDF-1.4 available")
        self.state["complete"] = False
        self.state["issues"] = [
            {"code": "EXTERNAL_FILE_REFERENCE", "source": "test"},
            {"code": "FILE_LOCAL_COPY_FAILED", "source": "file-copy", "referenceHash": "a" * 64},
        ]
        self.state["expectedFiles"].append({"key": "companies/company-1/profile/missing.png"})
        result, summary = self.invoke(execute=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(summary["status"], "exported")
        self.assertEqual(summary["filesExported"], 1)
        self.assertIs(summary["sourceBackupComplete"], False)
        self.assertEqual(summary["sourceIssueCount"], 2)
        self.assertEqual(summary["issueCount"], 0)

    def test_deleted_tombstone_is_omitted(self):
        key = "companies/company-1/supplier-invoices/deleted.pdf"
        self.state["files"][key] = {"key": key, "status": "deleted"}
        self.state["expectedFiles"] = [{"key": key, "sources": ["mirror-tombstone"]}]
        result, summary = self.invoke(execute=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(summary["filesExported"], 0)
        self.assertEqual(list(self.output.rglob("*.pdf")), [])

    def test_manifest_filename_cannot_redirect_the_blob_read(self):
        record, _ = self.add_file("companies/company-1/supplier-invoices/invoice.pdf", b"%PDF-1.4 correct")
        outside = self.root / "outside-private.pdf"
        outside.write_bytes(b"private source must never be exported")
        record["filename"] = "../../outside-private.pdf"
        result, summary = self.invoke(execute=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(summary["filesExported"], 1)
        self.assertEqual([p.read_bytes() for p in self.output.rglob("*.pdf")], [b"%PDF-1.4 correct"])
        self.assertEqual(outside.read_bytes(), b"private source must never be exported")


if __name__ == "__main__":
    unittest.main()
