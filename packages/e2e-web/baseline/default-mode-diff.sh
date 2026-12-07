#!/usr/bin/env bash
# SYNC-2: compare default-mode behaviour of a migration PR with its own merge
# base. Both sides run on the harness-owned e2e stack (no shared database).
#
#   bash packages/e2e-web/baseline/default-mode-diff.sh [base-ref] [--env KEY=VALUE ...]
#
# base-ref defaults to the merge base with origin/electronic-invoicing.
# --env applies only to the head: a class B ticket uses it to show what its
# flag changes when turned on.
# DIFF_IMAGES=1 also builds the backend, web and ocr-worker images for both sides.
# DIFF_OUT sets the output directory (default .default-mode-diff, git-ignored).
#
# Exit status: 0 when the diff is empty, 1 when it isn't, 2 on harness errors.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
here="packages/e2e-web/baseline"

base_ref="${1:-}"
[[ "$base_ref" == --* || -z "$base_ref" ]] && base_ref="$(git merge-base HEAD origin/electronic-invoicing)" || shift
head_args=("$@")
out="$(pwd)/${DIFF_OUT:-.default-mode-diff}"
rm -rf "$out" && mkdir -p "$out"

worktree="$(mktemp -d)/merge-base"
cleanup() { git worktree remove --force "$worktree" >/dev/null 2>&1 || true; }
trap cleanup EXIT

echo "[sync-2] merge base $(git rev-parse --short "$base_ref"), head $(git rev-parse --short HEAD)"
git worktree add --detach "$worktree" "$base_ref" >/dev/null
(cd "$worktree" && pnpm install --frozen-lockfile --prefer-offline >/dev/null)

node "$here/capture.mjs" --app-root "$worktree" --out "$out/base" || exit 2
node "$here/capture.mjs" --app-root . --out "$out/head" ${head_args[@]+"${head_args[@]}"} || exit 2

diff_args=()
if [[ "${DIFF_IMAGES:-0}" == "1" ]]; then
	: > "$out/images.txt"
	for side in base head; do
		root=$([[ $side == base ]] && echo "$worktree" || pwd)
		for image in backend web ocr-worker; do
			case $image in
				backend) args=(-f "$root/apps/backend/Dockerfile" "$root") ;;
				web) args=(-f "$root/apps/web/Dockerfile" --build-arg NEXT_PUBLIC_APP_URL=https://example.invalid --build-arg NEXT_PUBLIC_API_BASE_URL=https://example.invalid/api --build-arg NEXT_PUBLIC_API_VERSION=v1 "$root") ;;
				ocr-worker) args=("$root/apps/ocr-worker") ;;
			esac
			if docker build -q "${args[@]}" >"$out/image-$side-$image.log" 2>&1; then
				echo "$side $image ok" >>"$out/images.txt"
			else
				echo "$side $image FAILED (see image-$side-$image.log)" >>"$out/images.txt"
			fi
		done
	done
	diff_args=(--images "$out/images.txt")
fi

set +e
node "$here/diff.mjs" "$out/base" "$out/head" ${diff_args[@]+"${diff_args[@]}"} | tee "$out/diff.md"
exit "${PIPESTATUS[0]}"
