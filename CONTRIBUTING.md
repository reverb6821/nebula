# Contributing to Nebula Dock

Thank you for contributing to Nebula Dock. This guide describes the local
development setup, validation requirements, Git workflow, and release
handoff.

## Local setup

Install Git, Bun 1.4.0 or a compatible Bun release, Node.js
`^22.18.0 || >=24.12.0`, Rust (stable, through rustup), the Tauri system
libraries listed in the README, and git-flow-next.

Clone the repository and install dependencies from the repository root:

```bash
git clone <repository-url>
cd nebula
bun install
git flow config sync
```

The `git flow config sync` command requires git-flow-next. It copies the
committed `.gitflow` configuration into the local Git configuration so that
branch operations use the repository's shared workflow.

## Development

### Browser development

Start the Vite dev server from the repository root:

```bash
bun run dev
```

This mode is useful for browser-based UI work. Native calls are mocked and
return empty results.

### Desktop development

Start the Tauri app from the repository root:

```bash
bun tauri dev
```

Use the desktop app when testing native APIs, operating-system commands,
filesystem access, notifications, or window behavior.

Native code follows these rules:

- Operating-system commands go through `@/composables/useNativeCmd`, never
  through `invoke` directly from a component, store or view.
- Any argument that comes from data (container ids, service names, pids,
  user input) is passed with `runProgram(program, args)`, which runs the
  program without a shell. Never interpolate data into a `runCmd` or
  `spawnStream` string: those run through `sh -c`. Validate the arguments too,
  as `useDockerApi.ts`, `useDaemonAction.ts` and `useProcessApi.ts` do.
- Native calls stay guarded with `isTauri()` so the browser mode keeps
  working.
- A new Rust command must be listed in `src-tauri/build.rs` and granted in
  `src-tauri/capabilities/default.json`. A new plugin API needs its permission
  in the same capability, with the narrowest scope that works.
- New external resources need a change to the content security policy in
  `src-tauri/tauri.conf.json`. Check the release build, because `tauri dev`
  does not apply the policy on Linux.

## Validation before a pull request

Run the relevant checks from the repository root:

```bash
bun run type-check
bun run lint
bun run test:unit -- --run
bun run test:e2e
bun run build
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets
cargo test --manifest-path src-tauri/Cargo.toml
```

Playwright may require browser installation on a new machine. Desktop-only
behavior must be tested with `bun tauri dev`; browser-only tests cannot
provide native runtime coverage.

## Commit messages

Commitlint enforces Conventional Commits. The configured commit types are:

```text
chore, docs, ticket, feat, fix, perf, refactor, revert, style
```

Use one of the repository scopes:

```text
client, tauri, config, deps, release
```

Use `client` for the Vue frontend and `tauri` for `src-tauri/` (Rust backend,
capabilities, bundle configuration).

Examples:

```text
feat(client): add process filter
fix(tauri): kill child processes when a stream stops
docs(release): document release handoff
```

Husky installs the Git hooks on `bun install`. The pre-commit hook runs
lint-staged (ESLint on staged TypeScript and Vue files, rustfmt on staged Rust
files) and the commit-msg hook runs Commitlint.

## Branch workflow

The repository uses `main` for production and `develop` for integration.
Feature, release, and hotfix branches are managed with git-flow-next. Pull
Requests are the integration mechanism; local `finish` commands must not be
used as a substitute for review.

### Feature branches

Start from the current integration branch:

```bash
git switch develop
git pull --ff-only origin develop
git flow feature start <short-name>
git flow feature publish <short-name>
```

Update a feature branch when needed:

```bash
git flow feature update --rebase
```

Open a Pull Request against `develop`. After the Pull Request has been merged,
the local feature branch can be removed with the appropriate git-flow-next
cleanup command. Do not use local branch finishing to bypass the Pull Request.

### Release branches

Start release preparation from `develop`:

```bash
git flow release start <version>
git flow release publish <version>
```

Open a Pull Request from the release branch into `main`. Release and hotfix
branches do not create tags automatically. Release-it is the single authority
for version updates and tag creation, so run the existing release workflow only
after the reviewed change is ready and do not create a second tag through
git-flow-next.

Run `bun run release` on `main`. It bumps the version in `package.json` (Tauri
reads the app version from there), updates `src-tauri/Cargo.toml` and
`src-tauri/Cargo.lock` to match, commits `chore(release): v<version>` and
creates the `v<version>` tag.

### Hotfix branches

Start an urgent production fix from `main`:

```bash
git flow hotfix start <name>
git flow hotfix publish <name>
```

Open a Pull Request into `main`. After the fix is merged, use Release-it for
any version update and tag creation, then synchronize the resulting production
change back into `develop`.

## Pull request expectations

Pull Requests should include:

- A focused description of the problem and the change.
- A linked issue when one exists.
- The validation commands that were run and their results.
- Screenshots or recordings when UI behavior changes.
- Any new Tauri permission, capability, plugin, or platform requirement.

Keep unrelated refactors out of feature Pull Requests. Update the relevant
documentation when commands, workflows, or public contributor behavior
changes.

## Troubleshooting

### Shared branch configuration is stale

Synchronize the committed configuration again:

```bash
git flow config sync
git flow config status
```

### Native calls fail or return nothing

Run the application with `bun tauri dev` instead of only using the Vite
browser server. If `invoke` rejects with a permission error, the command or
plugin API is missing from `src-tauri/capabilities/default.json` (and, for an
app command, from `src-tauri/build.rs`).

### Playwright browsers are missing

Install the browsers required by the local Playwright setup, then rerun:

```bash
bun run test:e2e
```

### A native command fails

Inspect the command's stderr and the user-visible error path. Native command
failures must not be treated as successful empty results, and privileged
operations use `pkexec` through `runProgram`, never through a shell string.
