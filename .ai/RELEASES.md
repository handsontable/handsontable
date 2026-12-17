# Releases: majors, minors, patches, and LTS patches

How a release moves through `.github/workflows/publish.yml`. The traps behind each job are in [`CI.md`](CI.md).

The version decides the route. `.github/scripts/release-line.mjs` is the only place that turns a version into a route, and every job reads its answer.

| | Major or minor (`X.Y.0`) | Patch of the newest line | Patch of an LTS line |
|---|---|---|---|
| Example | `19.1.0` | `19.0.1` | `18.1.4` |
| Start | GitHub pre-release `X.Y.0-rc` | `cut-release` run on `develop` | `cut-release` run on `develop` |
| Cut from | `develop` | the previous release | `lts/<major>.x` |
| First RC | automatic | `publish-rc` run | `publish-rc` run |
| Next RCs | `publish-rc` run | `publish-rc` run | `publish-rc` run |
| npm tag of an RC | `rc` (1) | `rc` (1) | `rc-lts-<major>` |
| npm tag of the release | `latest` | `latest` | `lts-<major>` |
| Merges into | `master` and `develop` | `master` | `lts/<major>.x` |
| Back to `develop` | by the workflow | prepared pull request | prepared pull request, docs changelog only |
| GitHub "Latest" | this release | this release | stays on the newest release |

(1) `rc-<major>` while npm `rc` is on a newer version.

A line is an LTS line when `origin` has an `lts/<major>.x` branch. The release of `X.0.0` creates the one for the previous even major.

The script refuses a version that fits no line, before anything is pushed:

- A version lower than npm `latest` with no LTS branch, for example `17.1.1`, or `19.0.2` after `19.1.0`.
- A new minor of an LTS line, for example `18.2.0`, or a version below its newest release, for example `18.0.1`.
- Any version while npm or `origin` cannot be read.
- A patch whose base, or whose release branch, took commits from `develop` after the previous release. The error names the newest one. A revert does not help, because the commits stay in the history: an admin has to reset the branch to its last good commit. Deleting the previous release branch instead, so that the patch is cut from the release tag, works only when the `publish.yml` at that tag can release a patch. The one at `19.0.0` cannot.

## Release a patch

The steps are the same for the newest line and for an LTS line.

1. Cut the branch. This publishes nothing.

   ```bash
   gh workflow run publish.yml --ref develop -f cut-release=19.0.1
   ```

   The run summary names the commit it was cut from. When the previous release branch has commits made after that release, they are included, and the log lists them. Read that list. The run refuses a pushed merge or fast-forward of `develop`, but a squashed one is a single new commit, which the script cannot tell from a port. The push needs the release App to hold the `workflows` permission, because the workflows of an older line differ from those on `develop`. Without it GitHub rejects the new branch.
2. Open the fixes as pull requests to `release/19.0.1`, as cherry-picks with their `.changelogs/*.json` entries. Never merge `develop` into the branch.
3. Cut a release candidate. The first one also builds the changelog section and creates the GitHub pre-release.

   ```bash
   gh workflow run publish.yml --ref release/19.0.1 -f publish-rc=true
   ```

   The run stops when the branch does not continue the previous release, or when there is no changelog entry.
4. Add the release to `docs/content/guides/upgrade-and-migration/changelog-<major>/changelog-<major>.md` on the release branch. No script writes that page.
5. Publish a GitHub release with the tag `19.0.1` and the target `release/19.0.1`. For an LTS patch, untick "Set as the latest release". The workflow also puts the mark back on the newest release.
6. Merge the prepared pull request, "Merge 19.0.1 back to develop".

The `approvers` environment holds every npm and NuGet publish, as for a minor.

## The prepared pull request

`.github/scripts/patch-merge-back.mjs` builds it. It starts from `develop` and adds release data only. For the newest line that is the version bumps, the changelog sections, and the removal of the changelog entries the release published. A patch holds fixes adapted to older code, so merging its branch as text conflicts with `develop` every time.

- **Check the listed commits.** The description lists each release commit with no counterpart on `develop`. Its code is not in the pull request. Port it when `develop` needs it.
- **Decide on the listed changelog entries.** An entry that cites a public issue, or shares only its title with a published line, can belong to another change, so the script keeps it. Delete the file when the patch published that change, or the next release lists it again.
- **Newest line: use "Create a merge commit".** The commit has the release branch as its second parent. A squash drops it, and the next release then conflicts with `master`. The repository allows squash merges only, so a repository admin turns merge commits on for this merge, and off again after it.
- **It carries the release commits, with their task IDs.** On the newest line the second parent brings them in, as in every merge-back. ClickUp did not attach the tasks of the 19.0.0 merge-back (#14486), which had the same shape. The description leaves the IDs out, because an ID there does attach its task.
- **LTS line: squash as usual.** The pull request has no version bumps, because `develop` is on a newer line.
- **LTS line: docs changelog pages only.** The root `CHANGELOG.md` of `develop` does not list the patch, and the pending changelog entries stay. A fix that went to `develop` and to an LTS patch is then listed in both, the patch and the next minor. With the section in `CHANGELOG.md`, `changelog consume` refuses the entry as already published.
- **No checks started?** The release App could not open the pull request, so `GITHUB_TOKEN` did. Approve the workflows to run on the pull request.
- **The fix is already in a newer release's changelog?** Remove the duplicate line by hand.

When the step failed, fetch the branches and tags, build the commit locally, and push it to a branch:

```bash
node .github/scripts/patch-merge-back.mjs 19.0.1 false /tmp/body.md
```

## When the next release branch is already open

A patch that reaches `master` after `release/19.1.0` was cut makes that branch conflict with `master`. Merge `master` into `release/19.1.0` in a pull request, and land it with "Create a merge commit", with the same help from an admin. The RC Slack message warns about this conflict.

## Each line runs its own copy of the workflow

A `release` event uses the `publish.yml` at the tagged commit, and a dispatch uses the one on its branch. A change on `develop` reaches a patch only after it is ported to the line the patch is cut from. For the newest line that is the previous release branch, and everything merged there after the release ships in the next patch, ports included. Port with cherry-picks. `cut-release` refuses a base whose `publish.yml` cannot release a patch.

Port `publish.yml` together with every script it runs, their tests with `.github/scripts/lib/`, `bin/changelog` with `bin/lib/`, and the `release/**` push trigger in `test.yml`. Keep the runner label of that line. The test `every script publish.yml runs exists` in `release-line-workflow.test.mjs` fails when a script is missing, so port the test too.

Never rename `publish.yml` or move a publish job out of it. npm trusted publishing is pinned to that filename.
