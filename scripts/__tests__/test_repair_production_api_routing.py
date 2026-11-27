"""Isolated parsing and rollback checks; no nginx commands or network access."""

import contextlib
import importlib.util
import os
from pathlib import Path
import stat
import sys
import tempfile
import unittest
from unittest import mock


sys.dont_write_bytecode = True
SOURCE = Path(__file__).resolve().parents[1] / "repair-production-api-routing.py"
SPEC = importlib.util.spec_from_file_location("production_api_repair_under_test", SOURCE)
REPAIR = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = REPAIR
SPEC.loader.exec_module(REPAIR)


def server(domain=REPAIR.DOMAIN, upstream=REPAIR.OLD_UPSTREAM, extra=""):
    return (
        "server {\n"
        "    listen 443 ssl;\n"
        f"    server_name {domain};\n"
        f"    location /api/ {{ proxy_pass {upstream}; }}\n"
        f"    {extra}\n"
        "}\n"
    )


class DiscoveryTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name) / "nginx"
        self.root.mkdir()

    def plan_for(self, content, name="production.conf"):
        path = self.root / name
        path.write_bytes(content.encode("utf-8"))
        dump = f"# configuration file {path}:\n{content}"
        return REPAIR.discover_plan(dump, self.root)

    def test_changes_only_production_api_port_and_preserves_slashes(self):
        staging = server("qcas.quanbyit.com")
        production = server(extra="location / { proxy_pass http://127.0.0.1:3001; }")
        content = staging + production
        plan = self.plan_for(content)
        self.assertEqual(plan.original.decode(), content)
        self.assertEqual(plan.replacement.decode(), staging + production.replace(
            REPAIR.OLD_UPSTREAM, REPAIR.NEW_UPSTREAM
        ))
        self.assertEqual(plan.replacement.count(REPAIR.NEW_UPSTREAM.encode()), 1)
        self.assertTrue(plan.path.is_relative_to(self.root))

    def test_comments_quoted_braces_semicolons_and_url_are_not_syntax(self):
        content = (
            "# server { server_name qaccounting.quanbyit.com; }\n"
            "server {\n"
            f'    server_name "{REPAIR.DOMAIN}";\n'
            '    add_header X-Example "{ ; } # not a comment";\n'
            "    location ^~ /api/ {\n"
            '        add_header X-Other "\\\"quoted\\\" {text}";\n'
            f'        proxy_pass "{REPAIR.OLD_UPSTREAM}"; # preserve this comment\n'
            "    }\n"
            "}\n"
        )
        plan = self.plan_for(content)
        self.assertEqual(plan.replacement.decode(), content.replace(
            REPAIR.OLD_UPSTREAM, REPAIR.NEW_UPSTREAM
        ))

    def test_shared_production_and_staging_scope_is_rejected(self):
        with self.assertRaisesRegex(REPAIR.RepairError, "SHARED_OR_AMBIGUOUS"):
            self.plan_for(server(f"{REPAIR.DOMAIN} qcas.quanbyit.com"))

    def test_duplicate_api_locations_are_rejected(self):
        with self.assertRaisesRegex(REPAIR.RepairError, "SHARED_OR_AMBIGUOUS"):
            self.plan_for(server(extra=f"location /api/ {{ proxy_pass {REPAIR.OLD_UPSTREAM}; }}"))

    def test_duplicate_proxy_directives_are_rejected(self):
        content = server().replace(
            f"proxy_pass {REPAIR.OLD_UPSTREAM};",
            f"proxy_pass {REPAIR.OLD_UPSTREAM}; proxy_pass {REPAIR.OLD_UPSTREAM};",
        )
        with self.assertRaisesRegex(REPAIR.RepairError, "API_ROUTE_REQUIRES_REVIEW"):
            self.plan_for(content)

    def test_multiple_production_server_targets_are_rejected(self):
        with self.assertRaisesRegex(REPAIR.RepairError, "MULTIPLE_PRODUCTION"):
            self.plan_for(server() + server())

    def test_unexpected_upstream_and_path_are_rejected(self):
        for upstream in ("http://127.0.0.1:3000/", "http://staging:3000/api/", "$backend"):
            with self.subTest(upstream=upstream):
                with self.assertRaisesRegex(REPAIR.RepairError, "UPSTREAM_DIFFERS"):
                    self.plan_for(server(upstream=upstream))

    def test_regex_and_nested_locations_require_review(self):
        for content in (
            server(extra="location ~ /api/.* { return 404; }"),
            server().replace("proxy_pass", "location /nested { return 404; } proxy_pass"),
        ):
            with self.subTest(content=content):
                with self.assertRaises(REPAIR.RepairError):
                    self.plan_for(content)

    def test_already_repaired_route_is_idempotent(self):
        plan = self.plan_for(server(upstream=REPAIR.NEW_UPSTREAM))
        self.assertEqual(plan.original, plan.replacement)
        with mock.patch.object(REPAIR, "nginx_command") as command:
            self.assertIsNone(REPAIR.apply_plan(plan, "nginx", self.root / "unused-backups"))
        command.assert_not_called()
        self.assertFalse((self.root / "unused-backups").exists())

    def test_configuration_outside_root_including_prefix_sibling_is_rejected(self):
        outside = self.root.parent / "nginx-other"
        outside.mkdir()
        config = outside / "production.conf"
        config.write_text(server(), encoding="utf-8")
        with self.assertRaisesRegex(REPAIR.RepairError, "NOT_UNIQUELY_IDENTIFIED|OUTSIDE_EXPECTED_DIRECTORY"):
            REPAIR.discover_plan(f"# configuration file {config}:\n", self.root)

    def test_external_tls_snippet_does_not_hide_the_in_root_production_route(self):
        outside = self.root.parent / "tls-options.conf"
        outside.write_text("ssl_protocols TLSv1.2 TLSv1.3;\n", encoding="utf-8")
        target = self.root / "production.conf"
        target.write_text(server(), encoding="utf-8")
        dump = f"# configuration file {outside}:\n# configuration file {target}:\n"
        plan = REPAIR.discover_plan(dump, self.root)
        self.assertEqual(plan.path, target.resolve())
        self.assertEqual(outside.read_text(encoding="utf-8"), "ssl_protocols TLSv1.2 TLSv1.3;\n")

    def test_resolved_aliases_are_deduplicated_without_requiring_symlink_privilege(self):
        target = self.root / "production.conf"
        target.write_text(server(), encoding="utf-8")
        alias = self.root / "enabled.conf"
        original_resolve = Path.resolve

        def resolved_alias(path, *args, **kwargs):
            if path == alias:
                return original_resolve(target, *args, **kwargs)
            return original_resolve(path, *args, **kwargs)

        dump = f"# configuration file {alias}:\n# configuration file {target}:\n"
        with mock.patch.object(Path, "resolve", resolved_alias):
            plan = REPAIR.discover_plan(dump, self.root)
        self.assertEqual(plan.path, target.resolve())

    def test_resolved_outside_target_is_rejected_without_requiring_symlink_privilege(self):
        outside = self.root.parent / "outside.conf"
        outside.write_text(server(), encoding="utf-8")
        alias = self.root / "enabled.conf"
        original_resolve = Path.resolve

        def outside_alias(path, *args, **kwargs):
            if path == alias:
                return original_resolve(outside, *args, **kwargs)
            return original_resolve(path, *args, **kwargs)

        with mock.patch.object(Path, "resolve", outside_alias):
            with self.assertRaisesRegex(REPAIR.RepairError, "OUTSIDE_EXPECTED_DIRECTORY"):
                REPAIR.discover_plan(f"# configuration file {alias}:\n", self.root)

    def test_resolved_symlink_is_used_and_duplicate_dump_paths_are_deduplicated(self):
        target = self.root / "production.conf"
        target.write_text(server(), encoding="utf-8")
        alias = self.root / "enabled.conf"
        try:
            alias.symlink_to(target)
        except OSError:
            self.skipTest("Creating symlinks requires a platform privilege")
        dump = f"# configuration file {alias}:\n# configuration file {target}:\n"
        plan = REPAIR.discover_plan(dump, self.root)
        self.assertEqual(plan.path, target.resolve())

    def test_symlink_escape_is_rejected(self):
        outside = self.root.parent / "outside.conf"
        outside.write_text(server(), encoding="utf-8")
        alias = self.root / "escape.conf"
        try:
            alias.symlink_to(outside)
        except OSError:
            self.skipTest("Creating symlinks requires a platform privilege")
        with self.assertRaisesRegex(REPAIR.RepairError, "OUTSIDE_EXPECTED_DIRECTORY"):
            REPAIR.discover_plan(f"# configuration file {alias}:\n", self.root)


class ApplyTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.target = self.root / "production.conf"
        self.staging = self.root / "staging.conf"
        self.target.write_bytes(server().encode())
        self.staging.write_bytes(server("qcas.quanbyit.com").encode())
        self.original_staging = self.staging.read_bytes()
        self.original = self.target.read_bytes()
        self.replacement = self.original.replace(
            REPAIR.OLD_UPSTREAM.encode(), REPAIR.NEW_UPSTREAM.encode()
        )
        self.plan = REPAIR.Plan(self.target, self.original, self.replacement)
        self.backup_root = self.root / "backups"
        self.stack = contextlib.ExitStack()
        self.addCleanup(self.stack.close)
        original_stat = Path.stat

        def root_owned_backup(path, *args, **kwargs):
            metadata = original_stat(path, *args, **kwargs)
            if path == self.backup_root:
                fields = list(metadata)
                fields[4] = 0
                return os.stat_result(fields)
            return metadata

        self.stack.enter_context(mock.patch.object(Path, "stat", root_owned_backup))
        for operation in ("fchmod", "fchown"):
            if not hasattr(REPAIR.os, operation):
                self.stack.enter_context(mock.patch.object(REPAIR.os, operation, create=True))
        self.command = self.stack.enter_context(mock.patch.object(REPAIR, "nginx_command", return_value=""))
        self.healthy = self.stack.enter_context(mock.patch.object(REPAIR, "routes_healthy", return_value=True))
        self.stack.enter_context(mock.patch("builtins.print"))

    def apply(self):
        return REPAIR.apply_plan(self.plan, "nginx", self.backup_root)

    def test_success_changes_only_target_and_creates_private_original_backup(self):
        with mock.patch.object(REPAIR.os, "chmod", wraps=os.chmod) as chmod:
            backup = Path(self.apply())
        self.assertEqual(self.target.read_bytes(), self.replacement)
        self.assertEqual(self.staging.read_bytes(), self.original_staging)
        self.assertEqual(backup.parent, self.backup_root)
        self.assertEqual(backup.read_bytes(), self.original)
        chmod.assert_any_call(self.backup_root, 0o700)
        if os.name != "nt":
            self.assertEqual(stat.S_IMODE(backup.stat().st_mode), 0o600)
        self.assertEqual(self.command.call_args_list, [
            mock.call("nginx", ["-t"]), mock.call("nginx", ["-s", "reload"])
        ])
        self.healthy.assert_called_with(443, tls=True)
        self.assertFalse(list(self.root.glob(".qcas-api-repair-*")))

    def test_validation_failure_restores_original_without_reload(self):
        self.command.side_effect = [REPAIR.RepairError("invalid nginx configuration"), ""]
        with self.assertRaisesRegex(REPAIR.RepairError, "REPAIR_ROLLED_BACK"):
            self.apply()
        self.assertEqual(self.target.read_bytes(), self.original)
        self.assertEqual(self.command.call_args_list, [
            mock.call("nginx", ["-t"]), mock.call("nginx", ["-t"])
        ])
        self.healthy.assert_not_called()

    def test_reload_failure_restores_and_reloads_original(self):
        self.command.side_effect = ["", REPAIR.RepairError("reload failed"), "", ""]
        with self.assertRaisesRegex(REPAIR.RepairError, "REPAIR_ROLLED_BACK"):
            self.apply()
        self.assertEqual(self.target.read_bytes(), self.original)
        self.assertEqual(self.command.call_args_list, [
            mock.call("nginx", ["-t"]), mock.call("nginx", ["-s", "reload"]),
            mock.call("nginx", ["-t"]), mock.call("nginx", ["-s", "reload"]),
        ])

    def test_postcheck_failure_restores_and_reloads_original(self):
        self.healthy.return_value = False
        with mock.patch.object(REPAIR.time, "monotonic", side_effect=[0, 21]):
            with self.assertRaisesRegex(REPAIR.RepairError, "REPAIR_ROLLED_BACK"):
                self.apply()
        self.assertEqual(self.target.read_bytes(), self.original)
        self.assertEqual(self.command.call_args_list, [
            mock.call("nginx", ["-t"]), mock.call("nginx", ["-s", "reload"]),
            mock.call("nginx", ["-t"]), mock.call("nginx", ["-s", "reload"]),
        ])

    def test_concurrent_edit_before_apply_is_never_overwritten(self):
        self.target.write_bytes(b"# operator edit\n")
        with self.assertRaisesRegex(REPAIR.RepairError, "CHANGED_BEFORE_REPAIR"):
            self.apply()
        self.assertEqual(self.target.read_bytes(), b"# operator edit\n")
        self.command.assert_not_called()
        self.assertFalse(self.backup_root.exists())

    def test_concurrent_edit_after_reload_requires_manual_recovery(self):
        def changed_during_probe(*args, **kwargs):
            self.target.write_bytes(b"# concurrent operator change\n")
            return False

        self.healthy.side_effect = changed_during_probe
        with mock.patch.object(REPAIR.time, "monotonic", side_effect=[0, 21]):
            with self.assertRaisesRegex(REPAIR.RepairError, "CONCURRENT_CONFIG_CHANGE"):
                self.apply()
        self.assertEqual(self.target.read_bytes(), b"# concurrent operator change\n")
        self.assertEqual(self.command.call_count, 2)


if __name__ == "__main__":
    unittest.main()
