# Migrazione Neutralinojs -> Tauri 2

Piano di migrazione di Nebula Dock da Neutralinojs (6.8) a Tauri 2.
Il frontend (Vue 3 + Pug + Pinia + shadcn-vue + Tailwind 4) resta invariato:
cambia solo lo strato che parla con il sistema operativo.

Il vecchio progetto resta in `nebula_old/` (ignorato da git) come riferimento
finche' la migrazione non e' chiusa.

---

## Stato attuale

### Fase 0 - Spostamento frontend (FATTA)

Layout Tauri standard a pacchetto singolo (niente piu' workspace Bun `client/`):

```
.
  src/              <- nebula_old/client/src        (codice Vue, invariato)
  public/           <- nebula_old/client/public
  e2e/              <- nebula_old/client/e2e
  docs/screenshots/ <- nebula_old/docs/screenshots
  index.html        <- nebula_old/client/index.html (rimosso __neutralino_globals.js)
  env.d.ts, tsconfig*.json, vitest.config.ts, playwright.config.ts,
  eslint.config.ts, .oxlintrc.json, .oxfmtrc.json, components.json,
  .editorconfig, .gitattributes, .vscode/, DESIGN.md  <- da nebula_old/client
  vite.config.ts    config client + opzioni Tauri (clearScreen, envPrefix, watch)
  package.json      dipendenze del client + @tauri-apps/api, plugin-opener, cli
  src-tauri/        shell Rust (scaffold Tauri)
```

Modifiche fatte alla shell:

- `src-tauri/tauri.conf.json`: `productName` "Nebula Dock", `identifier`
  `com.nebula.dock` (come `applicationId` Neutralino), versione letta da
  `../package.json`, `devUrl` su `:5173` (stessa porta di Vite e Playwright),
  finestra `main` 1280x800, minimo 800x500.
- `src-tauri/Cargo.toml`: nome pacchetto `nebula-dock`.
- `eslint.config.ts`: ignora `nebula_old/**` e `src-tauri/**`.

Verificato: `bun run type-check`, `bun run build`, `bunx vitest run`
(41 file, 281 test) passano.

---

## Inventario API Neutralino usate

| API Neutralino | Dove | Sostituto Tauri 2 |
|---|---|---|
| `os.execCommand` | `composables/useNeutralinoCmd.ts` (`runCmd`), usato da dashboard, process, daemons, docker | comando Rust `run_cmd` (vedi Fase 1) |
| `os.spawnProcess`, `os.updateSpawnedProcess`, evento `spawnedProcess` | `useNeutralinoCmd.ts` (`spawnStream`), usato da `useSystemSummary`, `useProcessApi` | comandi Rust `spawn_stream` / `stop_stream` + `Channel` |
| `storage.getData` / `setData` | `modules/settings/store.ts`, `modules/daemons/store.ts`, `modules/docker/store.ts` | `@tauri-apps/plugin-store` |
| `os.getPath('documents')`, `filesystem.createDirectory`, `filesystem.writeFile` | `modules/alerts/composables/useAlertExport.ts` | `@tauri-apps/api/path` (`documentDir`) + `@tauri-apps/plugin-fs` (`mkdir`, `writeTextFile`) |
| `os.showNotification` | `modules/alerts/composables/useAlertNotifications.ts` | `@tauri-apps/plugin-notification` |
| `init()`, `events.on('windowClose')`, `app.exit()` | `main.ts` | `getCurrentWindow().onCloseRequested()` da `@tauri-apps/api/window` |
| `window.NL_APPVERSION` | `components/layout/AppSidebar.vue`, `modules/settings/views/SettingsView.vue` | `getVersion()` da `@tauri-apps/api/app` |
| `window.NL_OS` | `daemons/composables/useDaemonAction.ts`, `docker/composables/useDockerApi.ts` | `platform()` da `@tauri-apps/plugin-os`, oppure `import.meta.env.TAURI_ENV_PLATFORM` |
| `window.NL_PORT` (guardia runtime) | `useNeutralinoCmd.ts`, alerts | `isTauri()` da `@tauri-apps/api/core` |

Chiavi di storage da preservare: `nebula_settings`, `daemons_favorites`,
`daemons_view_mode`, `docker_favorites`, `docker_view_mode`
(`nebula_locale` in `i18n/index.ts` usa gia' `localStorage`: nessuna modifica).

---

## Fase 1 - Backend Rust: esecuzione comandi (FATTA)

Implementata in `src-tauri/src/cmd.rs`, registrata in `src-tauri/src/lib.rs`.
Verificato su Linux: `cargo check`, `cargo clippy --all-targets` e `cargo test` (3 test in `cmd.rs`) passano. Il ramo Windows (`cmd /S /C`, `taskkill`) non e' ancora compilato ne' provato.

Contratto IPC per la Fase 2:

```ts
invoke<{ stdout: string; stderr: string; exitCode: number }>('run_cmd', { cmd })

type StreamEvent =
  | { event: 'stdout'; data: string }   // una riga, newline inclusa
  | { event: 'stderr'; data: string }
  | { event: 'exit'; data: number }     // -1 se terminato da un segnale
const onEvent = new Channel<StreamEvent>()
onEvent.onmessage = (msg) => { ... }
const id = await invoke<number>('spawn_stream', { cmd, onEvent })
await invoke('stop_stream', { id })     // nessun evento 'exit' dopo lo stop
```

Dettagli rispetto al piano originale:

- Ogni processo di `spawn_stream` parte in un gruppo dedicato
  (`process_group(0)`); `stop_stream` e l'uscita dell'app fanno `killpg`
  con SIGKILL, cosi' muoiono anche `bash` e `sleep` dei cicli
  `while true`. Su Windows: `taskkill /T /F`.
- Il registro tiene solo `id -> pid`; il task che attende il processo
  rimuove l'id prima di inviare `exit`, quindi `stop_stream` dopo la
  fine naturale e' un no-op.
- Windows: `cmd /S /C "<cmd>"` con `raw_arg` (nessun escaping di Rust
  sulle virgolette di `powershell -Command "..."`) e `CREATE_NO_WINDOW`.
- Il comando di esempio `greet` e' stato rimosso.

Piano originale:

I comandi del frontend sono stringhe shell complete (pipe, `while true; do ...`,
`pkexec`, `powershell -Command ...`). Neutralino le esegue via shell di sistema.
Per avere parita' senza riscrivere i moduli, il backend espone lo stesso
contratto di `useNeutralinoCmd`:

1. `src-tauri/src/cmd.rs`
   - `#[tauri::command] async fn run_cmd(cmd: String) -> Result<CmdResult, String>`
     esegue `sh -c <cmd>` (Linux/macOS) o `cmd /C <cmd>` (Windows) con
     `tokio::process::Command`, ritorna `{ stdout, stderr, exitCode }`
     (serde `rename_all = "camelCase"`).
   - `#[tauri::command] async fn spawn_stream(cmd: String, on_event: Channel<StreamEvent>) -> Result<u32, String>`
     avvia il processo, legge stdout/stderr riga per riga e invia
     `StreamEvent::Stdout(String) | Stderr(String) | Exit(i32)` sul `Channel`.
     Salva il `Child` in uno stato `Mutex<HashMap<u32, Child>>`.
   - `#[tauri::command] async fn stop_stream(id: u32)` fa `kill()` del figlio.
   - Alla chiusura dell'app (`RunEvent::Exit`) uccidere tutti i figli rimasti:
     sostituisce lo `stopAutoRefresh()` + `app.exit()` di `main.ts`.
2. `Cargo.toml`: aggiungere `tokio = { version = "1", features = ["process", "io-util", "sync", "macros"] }`.
3. `lib.rs`: registrare i comandi in `generate_handler!` e lo stato con `.manage(...)`.
   Rimuovere il comando di esempio `greet`.

Nota sicurezza: `run_cmd` esegue qualsiasi stringa, come faceva
`os.execCommand` nella `nativeAllowList` Neutralino. L'esposizione non
peggiora, ma resta ampia.

- Docker (RISOLTO): `useDockerApi.ts` non interpola piu' id/nomi in una
  stringa shell. Usa il comando Rust `run_program(program, args)` (nessuna
  shell, argomenti passati come argv) e valida id/nomi/riferimenti immagine
  (`InvalidDockerArgumentError`: niente `-` iniziale, solo caratteri ammessi
  da Docker). Coperto da test in `useDockerApi.spec.ts`.
- Servizi (RISOLTO): `useDaemonAction.ts` usa
  `runProgram('pkexec', ['systemctl', azione, '--', '<nome>.service'])` e su
  Windows `runProgram('powershell', ['-NoProfile', '-NonInteractive',
  '-Command', "Start-Service -Name '<nome>'"])`. Nomi validati
  (`InvalidServiceNameError`): Linux `[A-Za-z0-9][A-Za-z0-9:_.@\-]*`, Windows
  senza apici (nemmeno quelli tipografici) ne' `/` `\`, massimo 256 caratteri.
  Anche `systemctl show` passa le unit come argomenti separati e salta i nomi
  non validi.
- Processi (RISOLTO): `kill`/`renice` via
  `runProgram('pkexec', ['kill', '-9', pid])` e
  `['renice', '--priority', n, '-p', pid]` (`--priority` e' sempre assoluto,
  `-n` diventa relativo con `POSIXLY_CORRECT`). `pid` intero positivo, `nice`
  intero (`InvalidProcessArgumentError`). La lettura di SHR usa uno script
  costante con i pid come parametri posizionali (`sh -c '...' sh <pid>...`);
  l'intervallo dello stream deve essere un numero positivo.
- Le stringhe rimaste su `runCmd`/`spawnStream` interpolano solo costanti
  (delimitatori, `PS_CMD`, `POLL_MS`). Passo
successivo consigliato (fuori da questo piano): sostituire i comandi generici
con comandi Rust tipizzati (`sysinfo` per risorse/processi, `bollard` per Docker).

---

## Fase 2 - Adapter frontend (FATTA)

Il frontend non dipende piu' da `@neutralinojs/lib` (rimossa da
`package.json`). Verificato: `bun run type-check`, `bun run lint`,
`bunx oxlint .`, `bun run build-only`, `bunx vitest run` (43 file, 293 test),
`cargo clippy --all-targets`, `cargo test`. Smoke test con `bun tauri dev`:
l'app si avvia, i due stream (`ps` dei processi e summary della sidebar)
girano come processi `sh`/`bash`, `nebula.json` viene creato in
`~/.local/share/com.nebula.dock/` con `nebula_settings`. Uccidendo l'app
con SIGTERM (nessun `RunEvent::Exit`) i cicli muoiono comunque per
SIGPIPE entro un intervallo di polling (al massimo 30s).

Differenze rispetto al piano sotto:

- Plugin `store`, `fs`, `notification` aggiunti gia' qui (erano in Fase 3):
  senza di loro l'adapter non funziona. `fs:default` sostituito da
  `fs:allow-mkdir` su `$DOCUMENT/nebula-alerts` e
  `fs:allow-write-text-file` su `$DOCUMENT/nebula-alerts/*`.
- `lib/storage.ts` esporta `storage = { getData, setData }` con la stessa forma
  di `Neutralino.storage`: negli store cambia solo la riga di import.
  Chiave mancante -> `StorageKeyNotFoundError`. Store: `LazyStore('nebula.json',
  { autoSave: 100 })`.
- `isWindows()` usa `import.meta.env.TAURI_ENV_PLATFORM` (niente `plugin-os`).
  Nei test: `vi.stubEnv('TAURI_ENV_PLATFORM', 'windows')`.
- `main.ts`: nessun `onCloseRequested`. In Tauri 2 l'handler chiude la
  finestra con `destroy()`, che richiede il permesso extra
  `core:window:allow-destroy`; inoltre il backend termina gia' tutti gli stream
  su `RunEvent::Exit`. Il listener JS sarebbe stato ridondante.
- Nuovi test: `src/composables/__tests__/useNativeCmd.spec.ts`,
  `src/lib/__tests__/storage.spec.ts`; `useAlertNotifications.spec.ts`
  riscritto sui mock dei moduli Tauri.

Da verificare a mano (non coperto dai test):

- Link esterni in Impostazioni (`<a target="_blank">`): dovrebbero aprirsi nel
  browser tramite `tauri-plugin-opener` (`opener:default`).
- "Scarica log" in `docker/components/LogsViewer.vue` usa un `<a download>`
  con URL blob: in WebKitGTK il comportamento dei download va controllato;
  se non funziona, passare a `plugin-dialog` `save()` + `writeTextFile()`.
- Notifiche ed export alert in un'app reale.

Piano originale:

Obiettivo: nessun file fuori da `src/composables/` e dai due composable alerts
cambia firma. Le viste e gli store restano identici.

1. Rinominare `src/composables/useNeutralinoCmd.ts` in `src/composables/useNativeCmd.ts`
   (stesse esportazioni `runCmd`, `spawnStream`, `CmdResult`, `CmdStream`,
   `StreamHandlers`). Implementazione con `invoke('run_cmd')`,
   `invoke('spawn_stream', { cmd, onEvent: new Channel() })`, `invoke('stop_stream')`.
   Guardia: `if (!isTauri())` -> mock con `console.debug`, come oggi.
   Aggiornare gli import (9 file: `useSystemSummary`, `useResourcesApi`,
   `useSensorsApi`, `useFileSystemApi`, `useSystemMeters`, `useProcessApi`,
   `process/store`, `useDaemonAction`, `useDockerApi`).
2. Nuovo `src/lib/platform.ts`: `isDesktop()` (`isTauri()`), `isWindows()`,
   `appVersion` (ref popolato da `getVersion()`, fallback `'0.0.1'`).
   Sostituire `window.NL_OS` e `window.NL_APPVERSION` nei 4 file elencati sopra.
3. Nuovo `src/lib/storage.ts` con `getData(key)` / `setData(key, value)` sopra
   `@tauri-apps/plugin-store` (`load('nebula.json', { autoSave: true })`).
   Mantiene la semantica Neutralino: `getData` lancia se la chiave manca, cosi'
   i `try/catch` esistenti negli store funzionano senza modifiche.
   In browser (dev/E2E) fallback su `localStorage`.
   Negli store: `import { storage } from '@neutralinojs/lib'` -> `import * as storage from '@/lib/storage'`.
4. `useAlertExport.ts`: `documentDir()`, `join()`, `mkdir(dir, { recursive: true })`,
   `writeTextFile()`. Eliminare il blocco di cast `window.Neutralino`.
5. `useAlertNotifications.ts`: `isPermissionGranted()` / `requestPermission()`
   una volta, poi `sendNotification({ title, body })`.
6. `main.ts`: rimuovere `init()`, `events`, `neuApp`. Aggiungere
   `getCurrentWindow().onCloseRequested(async () => { await processesStore.stopAutoRefresh() })`
   (solo se `isTauri()`); la finestra si chiude da sola dopo l'handler.
7. Commento in `components/layout/PageHeader.vue` riga 11: aggiornare
   "finestra Neutralino" in "finestra Tauri" (finestra decorata, invariato).
8. Rimuovere `@neutralinojs/lib` da `package.json`.
9. Aggiornare i test che mockano `@neutralinojs/lib` o `window.NL_*`
   (9 file: `App.spec.ts`, `daemons/__tests__/*` (2), `docker/__tests__/*` (3),
   `settings/__tests__/*` (2), `useAlertNotifications.spec.ts`): mockare
   `@/lib/storage`, `@/lib/platform`, `@tauri-apps/api/core` invece di Neutralino.

---

## Fase 3 - Plugin e permessi Tauri (FATTA)

Plugin e capability dei plugin fatti in Fase 2. In questa fase:

- Comandi custom: `src-tauri/build.rs` dichiara `run_cmd`, `run_program`,
  `spawn_stream`, `stop_stream` nell'`AppManifest`. Non sono piu' concessi a
  ogni finestra per default: li abilitano i permessi `allow-run-cmd`,
  `allow-run-program`, `allow-spawn-stream`, `allow-stop-stream` nella
  capability `default` (solo finestra `main`). Una nuova finestra o un
  contenuto remoto non puo' eseguire comandi senza una capability esplicita.
- CSP in `tauri.conf.json` (`app.security.csp`):
  `default-src 'self'; script-src 'self'; style-src 'self';
  img-src 'self' data: blob:; font-src 'self' data:;
  connect-src ipc: http://ipc.localhost; object-src 'none'; base-uri 'self';
  form-action 'none'; frame-ancestors 'none'`.
  Nessuna risorsa esterna: font da `@fontsource` (file locali e `data:`),
  icone da `simple-icons` (SVG nel bundle), grafici Unovis in SVG.
- `devCsp`: uguale, piu' `'unsafe-inline'` sugli stili (Vite inietta i CSS
  come `<style>`) e `ws://localhost:5173` per l'HMR. Su Linux `tauri dev`
  carica l'URL di Vite senza applicare la CSP (verificato), quindi va provata
  sulla build.

Verifica fatta con `bun tauri build --debug --no-bundle` e una sonda
temporanea (rimossa) che registrava gli eventi `securitypolicyviolation` e
visitava tutte le route: nessuna violazione su Panoramica, Processi, Servizi,
Docker, Alert, Preferenze; il controllo positivo (un `<img>` verso
`https://example.com`) viene bloccato; IPC e stream funzionano con la CSP
attiva.

Attenzione per il futuro: `componentToString` in
`src/components/ui/chart/utils.ts` (tooltip shadcn per Unovis) genera HTML con
attributi `style` inseriti via `innerHTML`, che `style-src 'self'` blocca.
Oggi non e' usato; se si aggiungono tooltip ai grafici serve
`'unsafe-inline'` in `style-src` e
`"dangerousDisableAssetCspModification": ["style-src"]` (con un nonce nella
direttiva i browser ignorano `'unsafe-inline'`).

Piano originale:

```bash
bun tauri add store
bun tauri add fs
bun tauri add notification
bun tauri add os        # solo se si usa platform() invece di TAURI_ENV_PLATFORM
```

`src-tauri/capabilities/default.json` (permessi minimi):

- `core:default`, `opener:default` (gia' presenti)
- `store:default`
- `notification:default`
- `fs:allow-mkdir`, `fs:allow-write-text-file` con scope `$DOCUMENT/nebula-alerts/**`
- `os:default` (se usato)

I comandi custom (`run_cmd`, ...) sono permessi di default per l'app; se si
vuole restringerli alla sola finestra `main` definire un file
`src-tauri/permissions/` con `allow-run-cmd` ecc.

CSP: oggi `"csp": null`. Impostare almeno
`default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:`
e verificare che Unovis/devicon/simple-icons funzionino.

---

## Fase 4 - Migrazione dati utente (SALTATA)

Decisione: non migrare i vecchi file `.neustorage`. Al primo avvio della
versione Tauri le preferenze ripartono dai default.

Piano originale:

Neutralino salvava in `.storage/*.neustorage` accanto al binario (JSON testuale
per chiave). Tauri store salva in `$APPDATA/com.nebula.dock/nebula.json`.
Le impostazioni sono poche e non critiche: proposta di NON migrarle
(l'utente reimposta tema/font e preferiti). Se serve, aggiungere al primo
avvio un import one-shot in Rust che legge i 5 file `.neustorage` dalla
cartella del vecchio eseguibile, se esiste.

---

## Fase 5 - Build, release e tooling (FATTA)

- Icone: generate con `bun tauri icon` da `public/logo.png` portato a 1024x1024
  (padding trasparente a quadrato e ingrandimento Lanczos). Il sorgente e'
  150x153: le icone grandi (512, `.icns`) sono morbide. Rigenerarle quando c'e'
  un logo sorgente ad alta risoluzione: `bun tauri icon <file-1024.png>`, poi
  cancellare `src-tauri/icons/android` e `src-tauri/icons/ios`.
- Bundle (`tauri.conf.json`): categoria `Utility`, publisher, licenza MIT,
  homepage, descrizioni. Dipendenze per `pkexec`: deb `pkexec | policykit-1`,
  rpm e pacman `polkit` (WebKitGTK e GTK le aggiunge Tauri).
- `src-tauri/Cargo.toml`: versione `0.0.1`, autore, licenza, repository.
- Tooling di root: husky 9 (`.husky/pre-commit` -> `bun run lint-staged`,
  `.husky/commit-msg` -> commitlint), `.lintstagedrc.json` (ESLint su
  ts/vue, rustfmt su `src-tauri/**/*.rs`), `commitlint.config.cjs` (stesse
  regole di prima; `.cjs` perche' il pacchetto e' `"type": "module"`),
  `.release-it.json` (`chore(release): v${version}`, tag `v${version}`, solo
  da `main`, niente publish npm, hook che allinea la versione in
  `src-tauri/Cargo.toml` e `Cargo.lock`), `.gitflow`, `LICENSE`.
  Nota: nel vecchio progetto `huskyrc.json` era in formato husky 4 e non
  veniva letto da husky 9, quindi gli hook non giravano.
- Documentazione riscritta per Tauri: `README.md`, `CONTRIBUTING.md`,
  `CLAUDE.md` (unione di root e client), `AGENTS.md`. Scope commit:
  `neutralino`/`extensions` sostituiti da `tauri`.
- CI: il vecchio repository non ne aveva, non aggiunta.

Verificato: `bun tauri build` produce deb, rpm, AppImage e pacman
(`src-tauri/target/release/bundle/`); dipendenze controllate nei metadati di
deb e rpm; l'AppImage si avvia e gli stream partono. Hook: commit-msg rifiuta
"bad message" e accetta "fix(tauri): ok"; lint-staged gira su ESLint e
rustfmt.

Piano originale:

1. Icone: `bun tauri icon <sorgente>` richiede un'immagine quadrata (ideale
   1024x1024). `public/logo.png` e' 150x153: serve un logo sorgente piu'
   grande e quadrato. Fino ad allora restano le icone Tauri di default.
2. Bundle Linux: `tauri build` produce gia' AppImage, `.deb` e `.rpm`
   (`bundle.targets: "all"`). `nebula_old/scripts/build-appimage.sh` e lo
   script `build:appimage` non servono piu'. Impostare in `tauri.conf.json`
   `bundle.category`, `shortDescription`, `linux.deb.depends` (es. `policykit-1`
   per `pkexec`).
3. Tooling di root da riportare da `nebula_old/`: husky + lint-staged,
   commitlint (`.commitlint.config.js`), release-it (`bun run release`),
   `.gitflow`. Configurare release-it per aggiornare anche la versione in
   `package.json` (Tauri la legge da li').
4. Documentazione: riscrivere `README.md`, `CLAUDE.md`, `AGENTS.md`,
   `CONTRIBUTING.md` partendo da quelli in `nebula_old/` sostituendo le parti
   Neutralino (regola "Neutralino Execution Guard" -> "Tauri guard con
   `isTauri()`", comandi `neu run` -> `bun tauri dev`). Copiare `LICENSE`.
5. CI (se presente): installare Rust + dipendenze di sistema Tauri
   (`webkit2gtk-4.1`, `libayatana-appindicator3`, `librsvg2`) e usare
   `tauri-apps/tauri-action` per i rilasci.

---

## Fase 6 - Verifica

- `bun run type-check`, `bun run lint`, `bunx vitest run`, `bun run test:e2e`
  (E2E girano in browser su Vite: devono continuare a passare grazie ai fallback).
- `bun tauri dev`, controllo manuale per ogni sezione:
  Dashboard (CPU/RAM/disco/sensori), Processi (stream, kill/renice con
  `pkexec`), Servizi (systemctl start/stop), Docker (lista, start/stop, logs,
  pull), Alert (notifica nativa, export JSON in `~/Documents/nebula-alerts/`),
  Impostazioni (persistenza dopo riavvio), chiusura finestra senza processi
  `bash` orfani (`pgrep -f STREAM_MARKER`).
- `bun tauri build` e avvio dell'AppImage prodotto.
- Rimuovere `nebula_old/` quando tutto sopra passa.

## Prerequisiti macchina

`cargo` non e' installato su questa macchina: serve per `bun tauri dev`.
Installare con `rustup` e le dipendenze Fedora/Nobara:
`sudo dnf install webkit2gtk4.1-devel openssl-devel libappindicator-gtk3-devel librsvg2-devel`
e il gruppo "C Development Tools and Libraries".
