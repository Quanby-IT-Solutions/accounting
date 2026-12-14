#!/usr/bin/env python3
# apps/mobile/tool/check_16kb_alignment.py
"""Fail when a native library in an Android App Bundle or APK is not 16 KB aligned.

Google Play requires apps targeting Android 15+ to support 16 KB memory pages.
Every 64-bit .so (arm64-v8a, x86_64) must have each PT_LOAD segment aligned to
at least 16384 bytes. 32-bit ABIs are not checked (they run on 4 KB devices only).

Usage: python3 check_16kb_alignment.py path/to/app-release.aab [more.aab|.apk ...]
Exit 0 when every 64-bit library passes, 1 otherwise.
"""
import struct
import sys
import zipfile

PAGE = 16384
CHECKED_ABIS = ("arm64-v8a", "x86_64")
PT_LOAD = 1


def min_load_align(data: bytes):
    """Smallest p_align over PT_LOAD segments of a 64-bit ELF, or None if not ELF64."""
    if len(data) < 64 or data[:4] != b"\x7fELF" or data[4] != 2:
        return None
    endian = "<" if data[5] == 1 else ">"
    e_phoff = struct.unpack_from(endian + "Q", data, 0x20)[0]
    e_phentsize, e_phnum = struct.unpack_from(endian + "HH", data, 0x36)
    aligns = []
    for i in range(e_phnum):
        off = e_phoff + i * e_phentsize
        p_type = struct.unpack_from(endian + "I", data, off)[0]
        if p_type == PT_LOAD:
            aligns.append(struct.unpack_from(endian + "Q", data, off + 0x30)[0])
    return min(aligns) if aligns else None


def check(path: str) -> list:
    """The 64-bit libraries in [path] that fail; [path] itself when it has none."""
    failures = []
    checked = 0
    with zipfile.ZipFile(path) as archive:
        for name in archive.namelist():
            parts = name.split("/")
            if not name.endswith(".so") or not any(abi in parts for abi in CHECKED_ABIS):
                continue
            checked += 1
            align = min_load_align(archive.read(name))
            status = "OK" if align is not None and align >= PAGE else "FAIL"
            print(f"{status:4}  align={align}  {name}")
            if status == "FAIL":
                failures.append(name)
    if checked == 0:
        # A wrong file must not pass silently: a Flutter release bundle
        # always ships 64-bit libraries.
        print(f"FAIL  no 64-bit native library found in {path}")
        failures.append(path)
    return failures


def main(paths) -> int:
    if not paths:
        print(__doc__)
        return 2
    failures = [f for p in paths for f in check(p)]
    if failures:
        print(f"\n{len(failures)} native librar{'y is' if len(failures) == 1 else 'ies are'} "
              "not 16 KB aligned. Upgrade the package that ships each one.")
        return 1
    print("\nAll 64-bit native libraries are 16 KB aligned.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
