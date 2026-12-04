# CLAUDE.md - Assistant Guidelines for Nebula Dock

This document defines the guidelines and workflows for AI assistants working
on this repository.

---

## Project Overview

**Nebula Dock** is a desktop client for PC resource management and system
diagnostics, and for Docker container/image management.

Main areas of the app:
- **Resources monitoring**: daemons/services, running processes, and a dashboard with live system statistics.
- **Docker management**: containers and images (start/stop, inspect, logs, etc.).
- **Alerts**: background monitoring with notifications and export.

### Repository structure
A single package (no workspaces):
- `src/`, `public/`, `index.html` - Vue 3 frontend.
- `e2e/` - Playwright tests.
- `src-tauri/` - Tauri 2 shell: Rust backend (`src/cmd.rs`, `src/lib.rs`), `tauri.conf.json`, `capabilities/`, `build.rs`, icons.

- **Frontend Framework**: Vue 3 (Composition API, strictly `<script setup lang="ts">`)
- **Template Engine**: Pug (`<template lang="pug">`) - do not write plain HTML templates
- **Desktop Runtime**: Tauri 2, accessed only through `@/composables/useNativeCmd`, `@/lib/storage` and `@/lib/platform`
- **State Management**: Pinia & Pinia Colada
- **Routing**: Vue Router
- **UI Components**: shadcn-vue (`@/components/ui`), TailwindCSS, Lucide Vue Icons
- **i18n**: vue-i18n
- **Testing**: Vitest (unit), Playwright (E2E), `cargo test` (Rust)
- **Package Manager**: bun (`packageManager: bun@1.4.0`)
- **Git Hooks**: Husky + lint-staged
- **Commit Convention**: Conventional Commits, enforced via commitlint
- **Releases**: release-it

---

## Commands & Workflows

```bash
bun install                 # install deps and the Git hooks
bun tauri dev               # desktop app in development mode
bun run dev                 # frontend only, in a browser (native calls mocked)
bun tauri build             # release executable + deb/rpm/AppImage
bun run test:unit           # Vitest
bun run test:e2e            # Playwright
bun run type-check
bun run lint
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets
cargo test --manifest-path src-tauri/Cargo.toml
bun run release             # release-it: version bump, commit, tag
```

---

## Project Structure

```
src/
  __tests__/       # cross-cutting/global tests
  assets/
  components/      # global, generic, reusable components (shared UI, not tied to one flow)
  components/brand/ # NebulaIcon, NebulaLogo, icons.ts (design "Modern")
  composables/     # global, generic composables (e.g. useNativeCmd, usePageHeader, useGlobalSearch)
  i18n/
  lib/             # utils, storage (plugin-store), platform (OS, app version)
  modules/         # one folder per business flow
    alerts/
      __tests__/
      components/  # components specific to this flow
      composables/ # composables specific to this flow
      utils/
      views/       # routed views for this flow
      store.ts     # Pinia store for this flow
    daemons/
    dashboard/
    docker/
    process/
    settings/
  router/
  stores/          # global Pinia stores (not tied to a single flow)
  types/
  App.vue
  main.ts
src-tauri/
  src/cmd.rs       # run_cmd, run_program, spawn_stream, spawn_program, stop_stream
  src/stats.rs     # read_system_stats, read_hwmon_temps, read_filesystems (no process spawn)
  src/lib.rs       # plugins, command registration, exit cleanup
  build.rs         # app command manifest (permissions)
  capabilities/    # permissions granted to the main window
  tauri.conf.json  # window, bundle, CSP
```

**Rule of thumb**: if a component/composable/store is generic and reusable across flows, it goes in the top-level `src/components`, `src/composables`, or `src/stores`. If it belongs to one specific flow (e.g. `alerts`, `docker`, `dashboard`), it goes inside `modules/<flow>/` alongside that flow's own `components/`, `composables/`, `utils/`, `views/`, `store.ts`, and `__tests__/`.

---

## Architecture & Code Conventions

### 1. Native Execution (`useNativeCmd`)
- All OS commands go through `@/composables/useNativeCmd`:
  - `runProgram(program, args)` runs a program without a shell. Use it whenever an argument comes from data (ids, names, pids, user input).
  - `runCmd(cmd)` runs a shell string (`sh -c`). Only for constant strings (pipes, loops); never interpolate data into it.
  - `spawnStream(cmd, handlers)` keeps a long-running shell process alive and streams its output over a Tauri `Channel`. Same rule: constant strings only.
  - `spawnProgramStream(program, args, handlers)` is the stream variant of `runProgram` (no shell): use it when a long-running command takes data arguments (e.g. `docker logs --follow <id>`).
  - `readSystemStats()` returns the raw text of `/proc/stat`, `meminfo`, `net/dev`, `diskstats`, `loadavg`, `uptime` and RAPL energy, read natively without spawning processes. Use it for live counters instead of `cat` in `runCmd`.
  - `readHwmonTemps()` returns the `/sys/class/hwmon` chips and temperatures (the data `sensors` reads), without spawning `sensors`.
  - `readFilesystems()` returns the mounted filesystems with size/avail/used bytes (`/proc/self/mounts` + `statvfs`), instead of `df`.
- Live samplers use `useSampleLoop` (`@/composables/useSampleLoop`), not `setInterval`/`useIntervalFn`: the next tick starts only after the previous one ends, at a fixed cadence. Views that show the live resources attach to the shared `resources` store (`start`/`stop` for the Overview, `attachMeters` for cards that only show current values) instead of creating their own sampler.
- Validate arguments before running a command (see `useDockerApi.ts`, `useDaemonAction.ts`, `useProcessApi.ts`): reject values that start with `-` or contain characters the target tool does not accept.
- Privileged actions use `pkexec` through `runProgram`.
- Never call `invoke` or Tauri plugin APIs directly from a component, store, or view.
- Guard native access with `isTauri()` so the browser mode falls back to a mock (`console.debug` only, no throw).
- Prefer `spawnStream` over polling (`setInterval` + repeated `runCmd`) for live data.
- Run live sampling and streams only while a view shows them, and pause them while the window is hidden (`useDocumentVisibility`).

### 2. Tauri backend and permissions
- A new Rust command goes in `src-tauri/src/`, is registered in `generate_handler!` in `lib.rs`, listed in `build.rs` (`AppManifest::commands`) and granted in `capabilities/default.json` (`allow-<command>`).
- A new plugin API needs its permission in `capabilities/default.json`, with the narrowest scope that works (see the `fs` scope on `$DOCUMENT/nebula-alerts`).
- The CSP in `tauri.conf.json` blocks every external resource. `tauri dev` does not apply it on Linux: verify CSP-related changes on a build (`bun tauri build --debug --no-bundle`).

### 3. Persistence and platform
- Preferences go through `@/lib/storage` (`storage.getData` / `storage.setData`, string values; `getData` rejects with `StorageKeyNotFoundError` for a missing key). It uses `@tauri-apps/plugin-store` in the app and `localStorage` in the browser.
- OS checks use `isWindows()` from `@/lib/platform` (`TAURI_ENV_PLATFORM`, fixed at build time); the app version is `appVersion` from the same module.

### 4. Cross-Platform OS Logic
- Isolate system-level actions (e.g. Windows PowerShell vs. Linux `systemctl`) inside the relevant flow's `modules/<feature>/composables/`, built on top of `useNativeCmd`. Do not branch on OS inside components or views.

### 5. Page Header & Search Filters (`usePageHeader`)
- `usePageHeader` is a global Pinia store composable that drives the app's top header (title, subtitle, refresh button, and a `toolsComponent` slot for flow-specific tools).
- Each flow's **view** (in `modules/<flow>/views/`) is responsible for calling `setHeader(...)` on mount (and updating it via `watch` when relevant state changes) and `clearHeader()` on unmount.
- The header ("Modern" design, see `DESIGN.md`) shows the H1 and subtitle on the left (`live: true` adds the green live dot, `back` adds a "<- Preferences" pill for child pages), then `titleComponent` (e.g. the Containers/Images tabs) and `toolsComponent`, the global search (Ctrl K, `GlobalSearch.vue`), Refresh and the sidebar toggle. `search: false` hides search and Refresh on static pages (Privacy).
- Search fields and filter pills live in a toolbar inside the view body, above the content (`SearchField` + `FilterPills` from `@/components/shared`), not in the header.
- Build pages from the shared "Modern" components (`StatTile`, `ListRow`, `StatusPill`, `StatusDot`, `RingGauge`, `CoreBars`, `SparkLine`, `TrendChart`, `FloatingActionBar`, `PrefGroup`/`PrefRow`) and the icons in `@/components/brand` (`NebulaIcon`; lucide with `stroke-width="1.5"` for anything missing). Cards are `rounded-xl border border-border bg-card`, rows `rounded-lg`, pills `rounded-full`.
- Components rendered via `toolsComponent`/`titleComponent` and toolbar controls stay dumb/presentational, driven entirely by props/emits - do not have them read the module store directly. Event handlers can be passed as `onUpdate:xxx` keys inside `toolsProps`/`titleProps`, since the header renders them with `v-bind`.

### 6. Store Pattern (Pinia)
- Use Setup Store syntax (`defineStore('name', () => { ... })`).
- Flow-specific state goes in `modules/<flow>/store.ts`; only truly cross-flow/global state goes in `src/stores`.
- Use `storeToRefs` when destructuring state/getters from any Pinia store to preserve reactivity.
- Use `refDebounced` from `@vueuse/core` for search inputs to avoid rapid refetches.
- Maintain clean Vue reactivity: do not mutate nested reactive state directly; go through store actions.

### 7. Vue Components
- Use strictly `<script setup lang="ts">` with `<template lang="pug">`.
- Build UI from primitive components in `@/components/ui` (shadcn-vue) and shared, generic controls in `@/components/shared`; only build a flow-specific component in `modules/<flow>/components` when it isn't reusable elsewhere.
- Keep flow-specific components dumb where possible (props in, events out) so they can be reused in different contexts (e.g. inline vs. in the page header).

### 8. Testing (Vitest + Playwright + cargo test)
- Do not test simple wrappers/presentational components that just pass props/emit events with no real logic.
- Write **unit tests (Vitest)** for flows and components that contain actual logic worth verifying: store actions/getters with non-trivial logic, composables with branching/OS-specific behavior, argument validation, filtering/formatting utilities, etc. Place them in the relevant `__tests__/` folder (global in `src/__tests__`, flow-specific in `modules/<flow>/__tests__`).
- Mock native access at the module boundary (`@/composables/useNativeCmd`, `@/lib/storage`, `@tauri-apps/*`); use `vi.stubEnv('TAURI_ENV_PLATFORM', 'windows')` for Windows branches.
- Write **E2E tests (Playwright)** for critical user flows end-to-end, not for every screen.
- Rust logic in `src-tauri/src/` gets `#[cfg(test)]` tests.

### 9. Commits & Releases
- Commits must follow Conventional Commits (enforced by commitlint via Husky's commit-msg hook). Scopes: `client`, `tauri`, `config`, `deps`, `release`.
- Husky's pre-commit hook runs `lint-staged` (ESLint, rustfmt).
- Releases (version bump in `package.json` and `src-tauri/Cargo.toml`, git tag) are cut with `release-it` - do not manually edit version numbers.

---

## Critical Rules

1. **No Emojis**: Do not use emojis in code, comments, commit messages, or documentation.
2. **No shell interpolation**: data never goes into a `runCmd`/`spawnStream` string; use `runProgram` with validated arguments.
3. **Native Execution Guard**: native calls go through `useNativeCmd`, `@/lib/storage` or `@/lib/platform`, guarded by `isTauri()`.
4. **Least privilege**: every new Rust command or plugin API gets an explicit, narrowly scoped permission in `capabilities/default.json`.
5. **No Console Logs**: Use `console.debug` only for development mocks.
6. **Immutability**: Maintain clean Vue reactivity; do not mutate nested reactive state directly.
7. **Pug Templates Only**: All `<template>` blocks use `lang="pug"`.
8. **Respect the module boundary**: generic/reusable code in `src/{components,composables,stores}`; flow-specific code stays inside `modules/<flow>/`.
9. **In-page filters**: a flow's search/filter UI is a toolbar inside the view (`SearchField` + `FilterPills`); the header keeps title, subtitle, page actions and the global search, set from the view via `usePageHeader`.
10. **Test what has logic**: no tests for trivial wrappers; unit tests (Vitest) for real logic, E2E (Playwright) for critical flows only.
11. **No TypeScript syntax in Pug templates**: casts (`as T`) and non-null assertions (`x!`) are not stripped from Pug template expressions in dev and break the page at runtime; move them into `<script setup>`.
12. **Conventional Commits**: All commits must pass commitlint; do not bypass Husky hooks.
