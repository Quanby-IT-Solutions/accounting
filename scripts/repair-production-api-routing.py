#!/usr/bin/env python3
"""Repair only the confirmed production /api/ nginx upstream; no Docker changes."""

import argparse
import dataclasses
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import socket
import ssl
import stat
import subprocess
import tempfile
import time


DOMAIN = "qaccounting.quanbyit.com"
OLD_UPSTREAM = "http://127.0.0.1:3000/api/"
NEW_UPSTREAM = "http://127.0.0.1:3001/api/"


class RepairError(Exception):
    pass


@dataclasses.dataclass
class Token:
    value: str
    start: int
    end: int


@dataclasses.dataclass
class Block:
    header: list
    directives: list = dataclasses.field(default_factory=list)
    children: list = dataclasses.field(default_factory=list)


@dataclasses.dataclass
class Plan:
    path: Path
    original: bytes
    replacement: bytes


def within(path, root):
    try:
        path.relative_to(root)
        return True
    except ValueError:
        return False


def tokenize(text):
    index = 0
    while index < len(text):
        if text[index].isspace():
            index += 1
            continue
        if text[index] == "#":
            end = text.find("\n", index)
            index = len(text) if end < 0 else end + 1
            continue
        start = index
        if text[index] in "{};":
            index += 1
            yield Token(text[start:index], start, index)
            continue
        quote = text[index] if text[index] in "\"'" else None
        if quote:
            index += 1
        value = []
        while index < len(text):
            character = text[index]
            if character == "\\" and index + 1 < len(text):
                value.append(text[index + 1])
                index += 2
                continue
            if quote and character == quote:
                index += 1
                break
            if not quote and (character.isspace() or character in "{};#"):
                break
            value.append(character)
            index += 1
        else:
            if quote:
                raise RepairError("NGINX_UNTERMINATED_QUOTE")
        yield Token("".join(value), start, index)


def parse_blocks(text):
    root = Block([])
    stack = [root]
    pending = []
    for token in tokenize(text):
        symbol = token.end == token.start + 1
        if symbol and token.value == ";":
            if not pending:
                raise RepairError("NGINX_EMPTY_DIRECTIVE")
            stack[-1].directives.append(pending)
            pending = []
        elif symbol and token.value == "{":
            if not pending:
                raise RepairError("NGINX_UNNAMED_BLOCK")
            block = Block(pending)
            stack[-1].children.append(block)
            stack.append(block)
            pending = []
        elif symbol and token.value == "}":
            if pending or len(stack) == 1:
                raise RepairError("NGINX_UNBALANCED_BLOCK")
            stack.pop()
        else:
            pending.append(token)
    if pending or len(stack) != 1:
        raise RepairError("NGINX_INCOMPLETE_CONFIGURATION")
    return root


def walk_blocks(block):
    for child in block.children:
        yield child
        yield from walk_blocks(child)


def production_target(text):
    targets = []
    for server in walk_blocks(parse_blocks(text)):
        if not server.header or server.header[0].value != "server":
            continue
        names = [token.value for row in server.directives
                 if row[0].value == "server_name" for token in row[1:]]
        if DOMAIN not in names:
            continue
        locations = [block for block in server.children
                     if [token.value for token in block.header] in
                     (["location", "/api/"], ["location", "^~", "/api/"])]
        if not locations:
            continue
        if set(names) != {DOMAIN} or len(locations) != 1:
            raise RepairError("NGINX_SHARED_OR_AMBIGUOUS_PRODUCTION_SCOPE")
        if any(block.header[0].value == "location" and
               len(block.header) > 2 and block.header[1].value in ("~", "~*") and
               "api" in block.header[-1].value.lower() for block in server.children):
            raise RepairError("NGINX_REGEX_API_OVERRIDE_REQUIRES_REVIEW")
        location = locations[0]
        proxies = [row for row in location.directives if row[0].value == "proxy_pass"]
        if location.children or len(proxies) != 1 or len(proxies[0]) != 2:
            raise RepairError("NGINX_API_ROUTE_REQUIRES_REVIEW")
        target = proxies[0][1]
        if target.value not in (OLD_UPSTREAM, NEW_UPSTREAM):
            raise RepairError("NGINX_API_UPSTREAM_DIFFERS_FROM_CONFIRMED_FAILURE")
        targets.append(target)
    if len(targets) > 1:
        raise RepairError("NGINX_MULTIPLE_PRODUCTION_API_ROUTES")
    return targets[0] if targets else None


def discover_plan(dump, config_root=Path("/etc/nginx")):
    root = config_root.resolve(strict=True)
    paths = set()
    plans = []
    for name in re.findall(r"^# configuration file (.+):\s*$", dump, re.MULTILINE):
        source = Path(name)
        # nginx also dumps external TLS option snippets. They are not repair
        # targets; only files under its own configuration directory may change.
        if not source.is_absolute() or not within(source, root):
            continue
        path = source.resolve(strict=True)
        if not within(path, root):
            raise RepairError("NGINX_CONFIG_OUTSIDE_EXPECTED_DIRECTORY")
        if path in paths:
            continue
        paths.add(path)
        original = path.read_bytes()
        text = original.decode("utf-8")
        target = production_target(text)
        if target is None:
            continue
        raw = text[target.start:target.end]
        replacement = (text[:target.start] + raw.replace(OLD_UPSTREAM, NEW_UPSTREAM) +
                       text[target.end:]).encode("utf-8")
        plans.append(Plan(path, original, replacement))
    if len(plans) != 1:
        raise RepairError("NGINX_PRODUCTION_ROUTE_NOT_UNIQUELY_IDENTIFIED")
    return plans[0]


def nginx_command(binary, arguments):
    result = subprocess.run([binary, *arguments], capture_output=True, text=True, timeout=20)
    if result.returncode:
        raise RepairError("NGINX_COMMAND_FAILED_" + "_".join(arguments).replace("-", ""))
    return result.stdout


def probe(port, route, tls=False):
    connection = None
    try:
        if tls:
            connection = http.client.HTTPSConnection(DOMAIN, port, timeout=4)
            raw = socket.create_connection(("127.0.0.1", port), timeout=4)
            try:
                connection.sock = ssl.create_default_context().wrap_socket(raw, server_hostname=DOMAIN)
            except Exception:
                raw.close()
                raise
        else:
            connection = http.client.HTTPConnection("127.0.0.1", port, timeout=4)
        connection.request("GET", route, headers={
            "Host": DOMAIN, "X-Forwarded-Proto": "https", "Cache-Control": "no-cache",
        })
        response = connection.getresponse()
        payload = json.loads(response.read(65536))
        if response.status != 200 or not isinstance(payload, dict):
            return False
        if route.endswith("/auth/ok"):
            return payload.get("ok") is True
        checks = payload.get("checks")
        database = checks.get("database") if isinstance(checks, dict) else None
        return isinstance(database, dict) and database.get("status") == "up"
    except (OSError, ValueError, http.client.HTTPException):
        return False
    finally:
        if connection:
            connection.close()


def routes_healthy(port, tls=False):
    return (probe(port, "/api/v1/auth/ok", tls) and
            probe(port, "/api/v1/health", tls))


def atomic_write(path, content, metadata):
    fd, temporary = tempfile.mkstemp(prefix=".qcas-api-repair-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            os.fchmod(stream.fileno(), stat.S_IMODE(metadata.st_mode))
            os.fchown(stream.fileno(), metadata.st_uid, metadata.st_gid)
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def apply_plan(plan, binary, backup_root=Path("/var/backups/qaccounting-nginx")):
    if plan.path.read_bytes() != plan.original:
        raise RepairError("NGINX_CONFIG_CHANGED_BEFORE_REPAIR")
    if plan.original == plan.replacement:
        return None
    backup_root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if backup_root.is_symlink() or backup_root.stat().st_uid != 0:
        raise RepairError("NGINX_BACKUP_DIRECTORY_NOT_PRIVATE")
    os.chmod(backup_root, 0o700)
    fd, backup = tempfile.mkstemp(prefix="api-routing-", suffix=".conf", dir=backup_root)
    with os.fdopen(fd, "wb") as stream:
        stream.write(plan.original)
        stream.flush()
        os.fsync(stream.fileno())
    metadata = plan.path.stat()
    if plan.path.read_bytes() != plan.original:
        raise RepairError("NGINX_CONFIG_CHANGED_BEFORE_REPAIR")
    print("Private backup:", backup)
    atomic_write(plan.path, plan.replacement, metadata)
    reload_attempted = False
    try:
        nginx_command(binary, ["-t"])
        reload_attempted = True
        nginx_command(binary, ["-s", "reload"])
        deadline = time.monotonic() + 20
        while not routes_healthy(443, tls=True):
            if time.monotonic() >= deadline:
                raise RepairError("PRODUCTION_NGINX_HTTPS_POSTCHECK_FAILED")
            time.sleep(0.5)
    except Exception as failure:
        if plan.path.read_bytes() != plan.replacement:
            raise RepairError("CONCURRENT_CONFIG_CHANGE_REQUIRES_MANUAL_RECOVERY; backup: " + backup) from failure
        atomic_write(plan.path, plan.original, metadata)
        try:
            nginx_command(binary, ["-t"])
            if reload_attempted:
                nginx_command(binary, ["-s", "reload"])
        except Exception as rollback:
            raise RepairError("NGINX_ROLLBACK_RELOAD_FAILED; backup: " + backup) from rollback
        reason = str(failure) if isinstance(failure, RepairError) else type(failure).__name__
        raise RepairError("REPAIR_ROLLED_BACK (" + reason + "); backup: " + backup) from failure
    return backup


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="back up, change, validate and reload nginx")
    options = parser.parse_args()
    if not hasattr(os, "geteuid") or os.geteuid() != 0:
        raise RepairError("Run this Linux server diagnostic with sudo.")
    binary = shutil.which("nginx")
    if not binary:
        raise RepairError("NGINX_EXECUTABLE_NOT_FOUND")
    plan = discover_plan(nginx_command(binary, ["-T"]))
    if not routes_healthy(3001):
        raise RepairError("GATEWAY_3001_AUTH_OR_DATABASE_PREFLIGHT_FAILED; no changes made")
    print("Production virtual host:", DOMAIN)
    print("Configuration:", plan.path)
    print("API upstream:", NEW_UPSTREAM if plan.original == plan.replacement else OLD_UPSTREAM + " -> " + NEW_UPSTREAM)
    if not options.apply:
        print("Dry run passed. Use --apply to back up and repair only this production API route.")
        return
    apply_plan(plan, binary)
    if not routes_healthy(443, tls=True):
        raise RepairError("PRODUCTION_NGINX_HTTPS_VERIFICATION_FAILED")
    print("Verified production nginx HTTPS: auth ready and database up.")
    print("No application containers, environment files, staging routes or database records were changed.")


if __name__ == "__main__":
    try:
        main()
    except (RepairError, OSError, subprocess.SubprocessError) as error:
        print("Production API repair stopped:", error)
        raise SystemExit(1)
