#!/bin/sh
set -eu

# Fixed host paths: this helper never mounts, formats or selects a device.
data_mount=/data
data_root=/data/qcas
check_only=false
cloud_copies=false
readable_uploads=false
backups_only=false
browse_gid=${QCAS_BROWSE_GID:-1000}

usage() {
	printf '%s\n' \
		"Usage: sudo sh scripts/prepare-data-disk.sh [--cloud-copies|--readable-uploads|--backups-only]" \
		"       sh scripts/prepare-data-disk.sh [directory mode] --check" \
		"" \
		"Prepare only missing local data directories on the already mounted /data disk." \
		"--check validates the mount and directory metadata without changing anything." \
		"--cloud-copies prepares legacy private uploads/backups only." \
		"--readable-uploads prepares uploads-browser/backups; migration is still required before startup." \
		"--backups-only prepares backups without requiring either upload format." \
		"QCAS_BROWSE_GID selects the private read-only browse group (default 1000)."
}

fail() {
	printf 'Data disk check failed: %s\n' "$*" >&2
	exit 1
}

while [ "$#" -gt 0 ]; do
	case "$1" in
		--check) check_only=true ;;
		--cloud-copies) cloud_copies=true ;;
		--readable-uploads) readable_uploads=true ;;
		--backups-only) backups_only=true ;;
		--help|-h) usage; exit 0 ;;
		*) usage >&2; exit 2 ;;
	esac
	shift
done
case "$browse_gid" in ''|*[!0-9]*|0|0*) fail "QCAS_BROWSE_GID must be a positive numeric group ID without leading zeros." ;; esac
[ "${#browse_gid}" -le 10 ] && [ "$browse_gid" -le 2147483647 ] || fail "QCAS_BROWSE_GID is outside the supported group ID range."
mode_count=0
for selected_mode in "$cloud_copies" "$readable_uploads" "$backups_only"; do
	[ "$selected_mode" = false ] || mode_count=$((mode_count + 1))
done
[ "$mode_count" -le 1 ] || fail "Select only one directory mode."

[ "$(uname -s)" = Linux ] || fail "This helper requires Ubuntu/Linux."
for required_command in mountpoint stat; do
	command -v "$required_command" >/dev/null 2>&1 || fail "Install the Linux $required_command command first."
done
if [ "$check_only" = false ] && [ "$(id -u)" != 0 ]; then
	fail "Preparation requires root. Run sudo sh scripts/prepare-data-disk.sh; --check does not require root."
fi

[ ! -L "$data_mount" ] || fail "$data_mount must be a real mount directory, not a symlink."
[ -d "$data_mount" ] || fail "$data_mount is missing. Mount the intended data disk before continuing."
mountpoint -q "$data_mount" || fail "$data_mount is not a mount point. Mount the intended data disk before continuing."
root_device=$(stat -c '%d' -- /) || fail "Cannot inspect the boot filesystem."
data_device=$(stat -c '%d' -- "$data_mount") || fail "Cannot inspect the data filesystem."
[ "$root_device" != "$data_device" ] || fail "$data_mount is on the boot filesystem. A separate mounted data filesystem is required."
mount_owner=$(stat -c '%u' -- "$data_mount") || fail "Cannot inspect the data mount owner."
mount_mode=$(stat -c '%a' -- "$data_mount") || fail "Cannot inspect the data mount permissions."
[ "$mount_owner" = 0 ] && [ "$((0$mount_mode & 0022))" -eq 0 ] || fail "$data_mount must be root-owned and not writable by group or others. Existing metadata was preserved."

validate_directory() {
	directory=$1
	expected_owner=$2
	expected_mode=$3
	[ ! -L "$directory" ] || fail "$directory must not be a symlink."
	if [ ! -e "$directory" ]; then
		[ "$check_only" = false ] || fail "$directory is missing. Run sudo sh scripts/prepare-data-disk.sh with the same directory mode first."
		return
	fi
	[ -d "$directory" ] || fail "$directory exists but is not a directory."
	[ "$(stat -c '%d' -- "$directory")" = "$data_device" ] || fail "$directory must be on the mounted /data filesystem."
	facts=$(stat -c '%u:%g:%a' -- "$directory") || fail "Cannot inspect $directory. Its parent directories must permit traversal."
	if [ "$expected_owner" = preserve ]; then
		# The image entrypoint owns PostgreSQL's UID; do not assume one here or
		# change an existing database directory's ownership.
		case "$facts" in
			*:700|*:750) ;;
			*) fail "$directory must have mode 0700 or 0750. Existing ownership and permissions were preserved; review them before continuing." ;;
		esac
	elif [ "$facts" != "$expected_owner:$expected_mode" ]; then
		fail "$directory requires owner $expected_owner and mode 0$expected_mode (found $facts). Existing ownership and permissions were preserved; have the server administrator review and correct them."
	fi
}

# Inspect every existing destination before creating the first directory.
validate_directory "$data_root" 0:0 755
if [ "$readable_uploads" = true ]; then
	validate_directory "$data_root/uploads-browser" "1001:$browse_gid" 750
elif [ "$backups_only" = false ]; then
	validate_directory "$data_root/uploads" 1001:1001 700
fi
if [ "$cloud_copies" = true ] || [ "$readable_uploads" = true ] || [ "$backups_only" = true ]; then
	validate_directory "$data_root/backups" 1001:1001 700
else
	validate_directory "$data_root/postgres" preserve 700
	validate_directory "$data_root/ocr-models" 10001:10001 700
fi

create_missing_directory() {
	directory=$1
	owner=$2
	mode=$3
	[ ! -L "$directory" ] || fail "$directory must not be a symlink."
	if [ ! -e "$directory" ]; then
		# mkdir is exclusive: unlike install -d, it cannot change an existing
		# directory's metadata if another process creates that path first.
		(umask 077; mkdir -m "$mode" -- "$directory") || fail "Could not create $directory. No existing directory was changed."
		chown "$owner" "$directory" || fail "Could not set ownership on the newly created $directory."
	fi
}

if [ "$check_only" = false ]; then
	create_missing_directory "$data_root" 0:0 755
	if [ "$readable_uploads" = true ]; then
		create_missing_directory "$data_root/uploads-browser" "1001:$browse_gid" 750
	elif [ "$backups_only" = false ]; then
		create_missing_directory "$data_root/uploads" 1001:1001 700
	fi
	if [ "$cloud_copies" = true ] || [ "$readable_uploads" = true ] || [ "$backups_only" = true ]; then
		create_missing_directory "$data_root/backups" 1001:1001 700
	else
		create_missing_directory "$data_root/postgres" 0:0 700
		create_missing_directory "$data_root/ocr-models" 10001:10001 700
	fi
	check_only=true
	validate_directory "$data_root" 0:0 755
	if [ "$readable_uploads" = true ]; then
		validate_directory "$data_root/uploads-browser" "1001:$browse_gid" 750
	elif [ "$backups_only" = false ]; then
		validate_directory "$data_root/uploads" 1001:1001 700
	fi
	if [ "$cloud_copies" = true ] || [ "$readable_uploads" = true ] || [ "$backups_only" = true ]; then
		validate_directory "$data_root/backups" 1001:1001 700
	else
		validate_directory "$data_root/postgres" preserve 700
		validate_directory "$data_root/ocr-models" 10001:10001 700
	fi
fi

printf '%s\n' "Data disk directories are ready under $data_root. Existing directories and data were preserved."
