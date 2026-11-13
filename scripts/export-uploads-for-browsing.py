#!/usr/bin/env python3
"""Make an owner-private, readable copy of files in a finished QCAS backup.

No application startup, credentials, network, database access or source writes.
Python 3's standard library is sufficient; previews do not create directories.
"""

import argparse
import contextlib
import datetime
import hashlib
import json
import os
import pwd
import re
import stat
import sys
import unicodedata


MAX_MANIFEST_BYTES = 32 * 1024 * 1024
MAX_FILE_BYTES = 20 * 1024 * 1024
HASH = re.compile(r"^[a-f0-9]{64}$")
DIRECTORY_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
EXTENSIONS = {
    "application/pdf": (".pdf",),
    "image/png": (".png",),
    "image/jpeg": (".jpg", ".jpeg"),
    "image/webp": (".webp",),
    "image/tiff": (".tif", ".tiff"),
}
SAFE_EXTENSIONS = {extension for values in EXTENSIONS.values() for extension in values}


class ExportError(Exception):
    def __init__(self, code):
        self.code = code


def absolute_path(value):
    if not os.path.isabs(value):
        raise ExportError("ABSOLUTE_PATH_REQUIRED")
    return os.path.abspath(value)


@contextlib.contextmanager
def directory(path):
    """Walk with directory descriptors, refusing symlink ancestors."""
    descriptor = os.open(os.path.sep, DIRECTORY_FLAGS)
    try:
        for component in path.split(os.path.sep):
            if not component:
                continue
            child = os.open(component, DIRECTORY_FLAGS, dir_fd=descriptor)
            os.close(descriptor)
            descriptor = child
        yield descriptor
    finally:
        os.close(descriptor)


@contextlib.contextmanager
def regular_file(parent, name, maximum):
    descriptor = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
    try:
        information = os.fstat(descriptor)
        if (
            not stat.S_ISREG(information.st_mode)
            or information.st_nlink != 1
            or information.st_size > maximum
        ):
            raise ExportError("UNSAFE_SOURCE_FILE")
        with os.fdopen(descriptor, "rb", closefd=False) as stream:
            yield stream, information
    finally:
        os.close(descriptor)


def manifest_from(parent):
    with regular_file(parent, "checkpoint.json", MAX_MANIFEST_BYTES) as (stream, _):
        state = json.load(stream)
    if not isinstance(state, dict) or state.get("version") != 1:
        raise ExportError("INVALID_BACKUP_MANIFEST")
    if state.get("coverage") != "database-and-current-files":
        raise ExportError("FILE_BACKUP_REQUIRED")
    if not isinstance(state.get("files"), dict) or not isinstance(state.get("issues"), list):
        raise ExportError("INVALID_BACKUP_MANIFEST")
    # complete=false can be a FINISHED backup with unresolved references. An
    # in-progress checkpoint has neither completedAt nor a database result.
    if not isinstance(state.get("completedAt"), str) or not isinstance(state.get("database"), dict):
        raise ExportError("FINISHED_BACKUP_REQUIRED")
    try:
        datetime.datetime.fromisoformat(state["completedAt"].replace("Z", "+00:00"))
    except ValueError:
        raise ExportError("INVALID_BACKUP_MANIFEST") from None
    if type(state.get("complete")) is not bool:
        raise ExportError("INVALID_BACKUP_MANIFEST")
    return state


def clean_component(value, fallback, maximum=80):
    value = unicodedata.normalize("NFKC", value)
    value = "".join(
        character if character.isalnum() or character in " ._-()" else "_"
        for character in value
        if not unicodedata.category(character).startswith("C")
    ).strip(" .")
    value = re.sub(r"[ _]+", " ", value)
    while len(value.encode("utf-8")) > maximum:
        value = value[:-1]
    return value.strip(" .") or fallback


def relative_name(key, record):
    parts = key.split("/")
    if (
        not key
        or len(key) > 512
        or len(parts) > 32
        or any(part in ("", ".", "..") for part in parts)
        or re.search(r"[\\\x00-\x1f\x7f]", key)
    ):
        raise ExportError("INVALID_STORAGE_KEY")
    metadata = record.get("metadata") or {}
    if not isinstance(metadata, dict):
        raise ExportError("INVALID_FILE_METADATA")
    names = {name.lower(): value for name, value in metadata.items()}
    original = next(
        (names[name] for name in ("originalname", "filename") if isinstance(names.get(name), str)),
        parts[-1],
    )
    # Uploaded filenames sometimes include Windows or POSIX client directories.
    original = re.split(r"[/\\]", original)[-1]
    original = clean_component(original, "upload", 150)
    stem, extension = os.path.splitext(original)
    mime = record.get("contentType", "")
    if not isinstance(mime, str):
        raise ExportError("INVALID_FILE_METADATA")
    permitted = EXTENSIONS.get(mime.lower().split(";", 1)[0].strip())
    if permitted:
        extension = extension.lower() if extension.lower() in permitted else permitted[0]
    elif extension.lower() in SAFE_EXTENSIONS:
        extension = extension.lower()
    else:
        extension = ".bin"
    stem = clean_component(stem or original, "upload", 130)
    suffix = hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]
    return [clean_component(part, "folder") for part in parts[:-1]] + [f"{stem}--{suffix}{extension}"]


def prepare_entries(state):
    entries, issues, destinations = [], [], set()
    deleted = 0
    for key, record in state["files"].items():
        reference = hashlib.sha256(key.encode("utf-8")).hexdigest()
        try:
            if not isinstance(record, dict) or record.get("key") != key:
                raise ExportError("INVALID_FILE_RECORD")
            if record.get("status") == "deleted":
                deleted += 1
                continue
            if record.get("status") not in ("copied", "verified"):
                raise ExportError("INVALID_FILE_RECORD")
            digest, size = record.get("sha256"), record.get("size")
            if not isinstance(digest, str) or not HASH.fullmatch(digest):
                raise ExportError("INVALID_FILE_HASH")
            if type(size) is not int or size < 0 or size > MAX_FILE_BYTES:
                raise ExportError("INVALID_FILE_SIZE")
            components = relative_name(key, record)
            relative = "/".join(components)
            if relative in destinations:
                raise ExportError("DISPLAY_NAME_COLLISION")
            destinations.add(relative)
            entries.append((key, record, components))
        except ExportError as error:
            issues.append({"code": error.code, "referenceHash": reference})
    return entries, issues, deleted


def owner_ids(name):
    account = pwd.getpwnam(name) if name else pwd.getpwuid(os.getuid())
    if os.geteuid() != 0 and account.pw_uid != os.geteuid():
        raise ExportError("OWNER_REQUIRES_SUDO")
    return account.pw_uid, account.pw_gid


def handoff(descriptor, owner):
    current = os.fstat(descriptor)
    if (current.st_uid, current.st_gid) != owner:
        os.fchown(descriptor, *owner)


@contextlib.contextmanager
def output_directory(root, components, owner):
    descriptor = os.dup(root)
    try:
        for component in components:
            try:
                os.mkdir(component, 0o700, dir_fd=descriptor)
            except FileExistsError:
                pass  # This invocation exclusively owns the fresh private root.
            child = os.open(component, DIRECTORY_FLAGS, dir_fd=descriptor)
            os.close(descriptor)
            descriptor = child
            os.fchmod(descriptor, 0o700)
            handoff(descriptor, owner)
        yield descriptor
    finally:
        os.close(descriptor)


def copy_entry(source, destination, components, record, owner):
    # Do not use record.filename: derive a single fixed filename from the hash.
    with regular_file(source, f"{record['sha256']}.blob", MAX_FILE_BYTES) as (stream, information):
        if information.st_size != record["size"]:
            raise ExportError("BLOB_SIZE_MISMATCH")
        with output_directory(destination, components[:-1], owner) as parent:
            descriptor = os.open(
                components[-1], os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW,
                0o600, dir_fd=parent,
            )
            try:
                os.fchmod(descriptor, 0o600)
                digest = hashlib.sha256()
                total = 0
                with os.fdopen(descriptor, "wb", closefd=False) as output:
                    for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                        total += len(chunk)
                        if total > record["size"]:
                            raise ExportError("BLOB_SIZE_MISMATCH")
                        digest.update(chunk)
                        output.write(chunk)
                    output.flush()
                if total != record["size"]:
                    raise ExportError("BLOB_SIZE_MISMATCH")
                if digest.hexdigest() != record["sha256"]:
                    raise ExportError("BLOB_HASH_MISMATCH")
                after = os.fstat(stream.fileno())
                if (after.st_size, after.st_mtime_ns) != (information.st_size, information.st_mtime_ns):
                    raise ExportError("SOURCE_CHANGED_DURING_EXPORT")
                os.fsync(descriptor)
                handoff(descriptor, owner)
            except BaseException:
                os.unlink(components[-1], dir_fd=parent)
                raise
            finally:
                os.close(descriptor)


def write_index(destination, index, owner):
    descriptor = os.open(
        "uploads-index.json", os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW,
        0o600, dir_fd=destination,
    )
    try:
        os.fchmod(descriptor, 0o600)
        with os.fdopen(descriptor, "w", encoding="utf-8", closefd=False) as stream:
            json.dump(index, stream, indent=2, ensure_ascii=False)
            stream.write("\n")
            stream.flush()
        os.fsync(descriptor)
        handoff(descriptor, owner)
    finally:
        os.close(descriptor)


def export_files(backup_path, output_path, owner, execute=False):
    # This is a standalone, single-threaded operator command. A caller's umask
    # must not make freshly created directories inaccessible before opening them.
    previous_mask = os.umask(0o077)
    try:
        return _export_files(backup_path, output_path, owner, execute)
    finally:
        os.umask(previous_mask)


def _export_files(backup_path, output_path, owner, execute):
    backup_path, output_path = absolute_path(backup_path), absolute_path(output_path)
    if os.path.commonpath((backup_path, output_path)) in (backup_path, output_path):
        raise ExportError("SOURCE_OUTPUT_MUST_BE_SEPARATE")
    parent_path, output_name = os.path.split(output_path)
    with directory(backup_path) as backup, directory(parent_path) as parent:
        try:
            os.stat(output_name, dir_fd=parent, follow_symlinks=False)
        except FileNotFoundError:
            pass
        else:
            raise ExportError("OUTPUT_ALREADY_EXISTS")
        state = manifest_from(backup)
        entries, issues, deleted = prepare_entries(state)
        summary = {
            "status": "plan", "outputDirectory": output_path,
            "filesAvailable": len(entries), "deletedEntriesSkipped": deleted,
            "sourceBackupComplete": state["complete"], "sourceIssueCount": len(state["issues"]),
            "issueCount": len(issues), "ownerUid": owner[0],
        }
        if not execute:
            return summary
        # Keep this fresh root owned by the privileged operator until the entire
        # operation ends. The SSH user cannot plant paths during root copying.
        source = os.open("files", DIRECTORY_FLAGS, dir_fd=backup)
        try:
            os.mkdir(output_name, 0o700, dir_fd=parent)
            destination = os.open(output_name, DIRECTORY_FLAGS, dir_fd=parent)
            exported = []
            try:
                information = os.fstat(destination)
                if information.st_uid != os.geteuid() or os.listdir(destination):
                    raise ExportError("UNSAFE_OUTPUT_DIRECTORY")
                os.fchmod(destination, 0o700)
                for key, record, components in entries:
                    try:
                        copy_entry(source, destination, components, record, owner)
                        exported.append({
                            "path": "/".join(components), "storageKey": key,
                            "sha256": record["sha256"], "size": record["size"],
                            "contentType": record.get("contentType"),
                        })
                    except (OSError, ExportError) as error:
                        issues.append({
                            "code": error.code if isinstance(error, ExportError) else "FILE_COPY_FAILED",
                            "referenceHash": hashlib.sha256(key.encode("utf-8")).hexdigest(),
                        })
                summary.update({
                    "status": "incomplete" if issues else "exported",
                    "filesExported": len(exported), "issueCount": len(issues),
                })
                write_index(destination, {
                    **summary, "sourceRunId": state.get("runId"),
                    "exportedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                    "coverage": "Only successful file records in this finished backup; not a live view of uploads.",
                    "files": exported, "issues": issues,
                }, owner)
                os.fsync(destination)
                handoff(destination, owner)  # Hand off the root LAST.
            finally:
                os.close(destination)
        finally:
            os.close(source)
        return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--backup-dir", required=True, help="Absolute path to a finished backup bundle")
    parser.add_argument("--output-dir", required=True, help="Fresh absolute output folder for Termix")
    parser.add_argument("--owner", default=os.environ.get("SUDO_USER"), help="SSH account that will own the copies")
    parser.add_argument("--execute", action="store_true", help="Create verified copies; default only previews")
    options = parser.parse_args()
    try:
        result = export_files(
            options.backup_dir, options.output_dir, owner_ids(options.owner), options.execute,
        )
        print(json.dumps(result))
        return 2 if result["issueCount"] else 0
    except (OSError, KeyError, ValueError, ExportError) as error:
        print(json.dumps({
            "status": "error",
            "code": error.code if isinstance(error, ExportError) else "EXPORT_FAILED",
        }), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
