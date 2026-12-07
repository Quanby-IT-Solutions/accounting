# Source

Copied from [obra/superpowers](https://github.com/obra/superpowers) at commit `22f0b463e7a5e579904dd6211a520321035526f7`, path `skills/test-driven-development`, via turbo-template. MIT licensed, see `LICENSE`.

Accounting changes (AGT-2): added "Accounting Test Runners" (per-workspace runners, existing tests unmodified, no database in unit tests) and replaced `npm test` with accounting's pnpm runners and `bash scripts/ci-unit-tests.sh`. The rest is upstream text.

To update, replace this folder with the upstream version, re-apply the accounting changes, and run `pnpm dlx @intellectronica/ruler apply`.
