# Nebula Dock

Nebula Dock is a desktop system monitor for Linux. It shows live resource
usage, running processes and systemd services, and manages Docker containers
and images. An alert center watches the system in the background and reports
problems such as failed services or resource pressure.

The interface uses the "Modern" design (floating panels, a dark backdrop and
pill-shaped controls, see `DESIGN.md`) and feels at home on Fedora, Nobara and
other GNOME desktops. The
app is built with Vue 3 and runs as a native window through Tauri 2.

![Overview](docs/screenshots/overview.png)

## Features

- **Overview**: CPU, memory, disk and network at a glance, a 60 second history
  per core, memory and swap breakdown, network and disk activity, top
  processes, containers, temperatures, power draw and file systems. A health
  banner appears when alerts are active.
- **Processes**: an htop-style table with per-core load, sorting, search,
  status filters, priority changes, and end or kill actions. Destructive
  actions ask for confirmation.
- **Services**: every systemd unit with its state, boot setting and
  start, stop and restart actions. Failed units are listed first, and units
  can be pinned.
- **Docker**: container cards with start, stop, restart, logs and remove,
  and an image list with pull and delete. Images used by a container cannot
  be deleted.
- **Alerts**: alerts for CPU, memory, swap, disk space, process load, failed
  services and temperatures, with a timeline, acknowledge, export and
  desktop notifications. The sidebar badge, the Overview banner and the
  Alerts page always show the same count.
- **Preferences**: English and Italian, five accent colors, text size, line
  spacing, interface font, reduced motion and high contrast.
- **Global search**: Ctrl K searches processes, services and containers from
  any page.
- **Privacy & security**: a page under Preferences explains what Nebula
  reads, what it stores and which actions change the system.
- **Works offline**: fonts and assets ship with the app, and the content
  security policy blocks every external resource.

## Screenshots

| Processes | Services |
| --- | --- |
| ![Processes](docs/screenshots/processes.png) | ![Services](docs/screenshots/services.png) |

| Docker | Alerts |
| --- | --- |
| ![Docker](docs/screenshots/docker.png) | ![Alerts](docs/screenshots/alerts.png) |

| Preferences | Privacy & security |
| --- | --- |
| ![Preferences](docs/screenshots/preferences.png) | ![Privacy & security](docs/screenshots/privacy.png) |

The screenshots were taken with sample data.

## Tech stack

| Area | Tools |
| --- | --- |
| Frontend | Vue 3 (Composition API, `<script setup>`, Pug templates), TypeScript |
| UI | Tailwind CSS v4, shadcn-vue, Reka UI, Lucide icons |
| State and data | Pinia, Pinia Colada, vue-i18n |
| Desktop runtime | Tauri 2 (Rust), WebKitGTK on Linux |
| Tooling | Bun, Vite, Vitest, Playwright, oxlint, ESLint, Cargo |

## Repository layout

| Path | Purpose |
| --- | --- |
| `src/` | Vue 3 frontend (views, stores, composables, UI components) |
| `public/` | Static frontend assets |
| `e2e/` | Playwright end-to-end tests |
| `src-tauri/` | Tauri shell: Rust backend, configuration, capabilities, icons |
| `src-tauri/src/cmd.rs` | Native command execution used by the frontend |
| `docs/screenshots/` | Screenshots used in this README |
| `packaging/linux/` | freedesktop icons and `.desktop` entry for testing a local build |
| `DESIGN.md` | Design guidelines for the user interface |
| `MIGRATION.md` | Notes on the migration from Neutralinojs to Tauri 2 |
| `CONTRIBUTING.md` | Contributor workflow and development standards |
| `PRIVACY.md` | What the app reads, stores and changes, network use and disclaimer |

## Requirements

To run Nebula Dock:

- Linux with systemd. Docker is optional: the Docker page shows a notice
  when the engine is not reachable.
- WebKitGTK 4.1 (`webkit2gtk4.1` on Fedora, `libwebkit2gtk-4.1-0` on Debian
  and Ubuntu). The `.deb` and `.rpm` packages install it as a dependency.
- polkit with `pkexec`. Actions that need root privileges, such as stopping a
  service or ending another user's process, ask for authentication through it.
- Optional: `lm-sensors` for temperatures, and RAPL (Intel) or `nvidia-smi`
  for power readings.

To build from source you also need:

- Git
- Bun 1.4.0 or a compatible release
- Node.js `^22.18.0 || >=24.12.0` for the frontend toolchain
- Rust (stable, 1.85 or newer) installed with [rustup](https://rustup.rs)
- The Tauri system libraries. On Fedora:

  ```bash
  sudo dnf install webkit2gtk4.1-devel librsvg2-devel
  sudo dnf group install c-development
  ```

  For other distributions see the
  [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).
- [git-flow-next](https://github.com/gittower/git-flow-next), installed as
  the external `git flow` command, if you plan to contribute

## Getting started

Install the dependencies from the repository root:

```bash
bun install
```

Run the desktop app in development mode (Vite with hot reload, and the Rust
backend rebuilt on change):

```bash
bun tauri dev
```

Or run only the frontend in a browser:

```bash
bun run dev
```

In a browser the native calls are mocked, so the pages load but show no
system data, and preferences are kept in `localStorage`. Use `bun tauri dev`
for anything that depends on the native backend.

## Production build

```bash
bun install
bun tauri build
```

`tauri build` runs `bun run build` (type check and Vite build into `dist/`),
compiles the Rust backend in release mode with the frontend embedded, and
creates the Linux packages:

| Path | Content |
| --- | --- |
| `src-tauri/target/release/nebula-dock` | Standalone executable |
| `src-tauri/target/release/bundle/deb/` | Debian and Ubuntu package |
| `src-tauri/target/release/bundle/rpm/` | Fedora and openSUSE package |
| `src-tauri/target/release/bundle/appimage/` | AppImage |

To build only some formats, pass them explicitly, for example
`bun tauri build --bundles appimage`.

The AppImage bundles the libraries it needs except the system tools Nebula
Dock calls (`systemctl`, `pkexec`, `docker`). Settings and pinned items are
stored in `~/.local/share/com.nebula.dock/nebula.json`.

Nebula Dock reads system data through `systemctl`, `/proc` and the Docker
CLI, so only the Linux builds are fully functional today.

## Commands

| Command | Purpose |
| --- | --- |
| `bun tauri dev` | Run the desktop app in development mode |
| `bun tauri build` | Build the release executable and the Linux packages |
| `bun run dev` | Run only the frontend in a browser |
| `bun run build` | Type-check and build the frontend into `dist/` |
| `bun run type-check` | Run Vue and TypeScript type checking |
| `bun run lint` | Run oxlint and ESLint |
| `bun run test:unit` | Run the Vitest unit tests |
| `bun run test:e2e` | Run the Playwright end-to-end tests |
| `cargo test --manifest-path src-tauri/Cargo.toml` | Run the Rust tests |
| `bun run release` | Start the Release-it release workflow |

## Contributing

Use `develop` as the integration branch and `main` as the production branch.
After installing git-flow-next, activate the shared branch configuration:

```bash
git flow config sync
```

Create `feature/*`, `release/*` and `hotfix/*` branches with git-flow-next and
open a pull request for every change. Commits follow Conventional Commits and
are checked by commitlint.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full workflow.

## Privacy

Nebula Dock runs entirely on your computer: no telemetry, no account and no
network connections of its own. See [PRIVACY.md](PRIVACY.md) for what it
reads and stores, the actions that change your system, and the disclaimer.
Nebula Dock is not affiliated with Docker, Inc.

## License

Nebula Dock is released under the [MIT License](LICENSE).
