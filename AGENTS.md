<!-- AGENTS.md - ROOT -->
# Nebula Dock - Agent Rules

These rules are always active for every session in this repository.

## Before writing any code

1. Read `CLAUDE.md` for the project overview, structure and conventions.
2. If writing UI, activate the design skill: read `DESIGN.md` in full.

## Tauri rules (mandatory)

### Runtime availability
- Tauri APIs exist only inside the desktop app, not in the browser dev server
  or in unit tests.
- Guard every native call:
```ts
  import { isTauri } from '@tauri-apps/api/core'
  if (!isTauri()) return
```
- Native access goes through `@/composables/useNativeCmd`, `@/lib/storage`
  and `@/lib/platform`. Never call `invoke` or a plugin API from a component,
  store or view.

### System commands
- Commands with data in their arguments use `runProgram` (no shell):
```ts
  await runProgram('pkexec', ['systemctl', action, '--', `${name}.service`])
```
- Never interpolate data into a `runCmd` or `spawnStream` string. Those run
  through `sh -c` and are only for constant scripts.
- Validate every argument before running the command: reject values that
  start with `-` or contain characters the tool does not accept.
- Commands that require elevated privileges use `pkexec`.
- Always handle `stderr` and the exit code - do not assume commands succeed
  silently.
- Never use Node.js `child_process` or `fs` in frontend code.

### File system
- Use `@tauri-apps/plugin-fs` with paths from `@tauri-apps/api/path`
  (`documentDir()`, `join()`).
- Every path the app writes to must be inside a scope granted in
  `src-tauri/capabilities/default.json`. Keep scopes as narrow as possible.

### Permissions and configuration
- `src-tauri/capabilities/default.json` controls which commands and plugin
  APIs the `main` window can use. Never grant a permission that is not
  strictly needed.
- A new Rust command must be added to `generate_handler!` in
  `src-tauri/src/lib.rs`, to `AppManifest::commands` in `src-tauri/build.rs`,
  and granted with `allow-<command>` in the capability.
- The content security policy in `src-tauri/tauri.conf.json` blocks external
  resources. Do not loosen it without a reason, and verify CSP changes on a
  build: `tauri dev` does not apply the policy on Linux.

## Repository rules (mandatory)

- Single package: install dependencies from the repository root with
  `bun add <pkg>` or `bun add -d <pkg>`.
- Tauri plugins are added with `bun tauri add <plugin>`, which updates
  `package.json`, `src-tauri/Cargo.toml`, `src-tauri/src/lib.rs` and the
  capability. Review the permission it adds and narrow it if needed.

## Commit rules (mandatory)

- Conventional Commits enforced by commitlint.
- Format: `type(scope): message`
- Scopes: `client`, `tauri`, `config`, `deps`, `release`
- Examples:
  - `feat(client): add container stats panel`
  - `fix(tauri): kill child processes when a stream stops`
  - `chore(deps): update tauri plugins`

## Output rules (mandatory)

- Ship complete files. No placeholder comments, no "// TODO: implement".
- No truncated output. If a file is long, write it in full.
- Never describe what code should do instead of writing it.
