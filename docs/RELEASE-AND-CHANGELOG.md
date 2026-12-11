# Releases and release notes

## Three different versions

Quanby E-Invoicing carries three version numbers, and they change for different reasons (README):

| Version | Example | Changes when |
|---|---|---|
| **Product version** | `1.0.0`, tag `v1.0.0` | A release of the whole product is cut from `electronic-invoicing`. This is the only one release notes are about. |
| **API version** | `/api/v1` | The HTTP contract changes incompatibly (`packages/contracts`). A product release usually keeps the same API version. |
| **BIR payload profile version** | per profile | The BIR e-invoicing payload format changes. Issued archive identities keep the profile they were issued with; they are captured facts and are never rewritten. |

## Cutting a release

1. Make sure the commit on `electronic-invoicing` passed CI.
2. Tag it with the next product version and push the tag:

   ```sh
   git tag -a v1.1.0 -m "Quanby E-Invoicing 1.1.0" <commit>
   git push origin v1.1.0
   ```

3. `.github/workflows/release-changelog.yml` (CI-8) then:
   - refuses a tag that isn't `v1.<minor>.<patch>` or isn't on `electronic-invoicing`;
   - finds the previous `v1` tag by version number;
   - lists the pull requests merged in between (from `(#123)` and `Merge pull request #123` commit subjects) and groups them by their epic label (`template-sync`, `ci-quality`, `deps`, `agent-rules`, `auth-hardening`, `api-hardening`, `observability`, `redis-optional`, `e2e`, `mobile`), with unlabeled ones under "Other";
   - publishes a GitHub release with those notes.

Only the release job has `contents: write`. The workflow commits nothing and pushes nothing back to the branch, and it doesn't deploy anything (deployment stays manual, PRD D10).

To preview the notes locally: `node scripts/release-notes.mjs v1.1.0` (with `gh` signed in for PR titles and labels; without it, commit subjects are used).

## What developers need to do

Keep pull request titles meaningful and keep the epic label that `scripts/tickets-to-issues.mjs` puts on ticket issues (auto-draft PRs copy it). The title is the release-note line.
