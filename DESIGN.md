<!--
  Specifica del design "Modern", implementata nel codice. Origine:
  design/nebula-handoff/DESIGN.md (pacchetto locale, non versionato, con
  anteprime in preview/ e valori esatti in source/).
-->

# Nebula — Redesign "Modern"

Specifica per implementare il redesign di Nebula (monitor di sistema e Docker per Linux, target Nobara/GNOME) con **Vue 3 + Tailwind CSS v4 + shadcn-vue**.

- Riferimento visivo: `design/nebula-handoff/preview/*.html` (apri `preview/index.html`, la sidebar naviga fra le pagine). I dati sono **mock**.
- Valori esatti (padding, raggi, dimensioni): `design/nebula-handoff/source/*.dc.html`, negli stili inline. Copiali, non arrotondarli.
- Token: `theme.css`. Logo, icone e componenti Vue: `brand/`.
- Non cambiare backend, store, API né la persistenza delle impostazioni: solo presentazione.

---

## 1. Principi

1. **Riquadri flottanti**: la finestra ha 10px di margine; sidebar e card sono pannelli separati con raggio 22px e bordo bianco al 5%, su un fondo quasi nero con due bagliori tenui (`.nebula-backdrop`).
2. **Gerarchia a tre livelli**: fondo `#101015` → card `bg-card #1a1a22` → righe/sottocard `bg-muted` (bianco 3%) raggio 16px.
3. **Pillole ovunque**: filtri, tab, badge di stato, pulsanti d'azione e contatori sono `rounded-full`.
4. **Numeri grandi e monospace**: valori KPI 28–32px/700 `tracking-tight`; PID, byte, nomi unit, ID e comandi in `font-mono`; `tabular-nums` globale.
5. **Prima i problemi**: failed/degradato sempre in alto, con l'azione accanto.
6. **Colore = significato**: accento lavanda per selezione e serie principale; verde running/attivo; ambra disco e valori alti; lilla memoria; rosso errori e azioni distruttive; giallo degradato. Lo stato ha sempre anche una label testuale.

## 2. Token (classi Tailwind dal tema)

| Ruolo | Classe | Valore |
|---|---|---|
| Fondo finestra | `nebula-backdrop` | `#101015` + bagliori |
| Sidebar | `bg-sidebar` | `#17171e` |
| Card | `bg-card border border-border rounded-xl` | `#1a1a22`, 22px |
| Riga / sottocard | `bg-muted rounded-lg` | bianco 3%, 16px |
| Barra flottante / popover | `bg-popover` | `#24242e` + `shadow-[0_16px_40px_#00000080]` |
| Testo secondario | `text-muted-foreground` | `#8e8ea0` |
| Testo normale attenuato | `text-subtle-foreground` | `#c9c9d6` |
| Accento | `bg-primary text-primary-foreground` | `#7b8cff` / `#0d0f2a` |
| Accento come testo/linee | `text-primary-text` | `#a9b4ff` |
| Pulsante tonale | `bg-secondary` | bianco 7%, hover 12% |
| Input | `bg-input` | bianco 4% |
| Errore | `bg-destructive text-destructive-foreground`, `text-destructive-text`, `text-destructive-icon` | `#ff6b5a`, `#ffb4ab`, `#ff8a7a` |
| Superfici di stato | `bg-destructive/8 border-destructive/15`, `bg-warning/7`, `bg-success/6` | |
| Running | `text-success` | `#7ee2a8` |
| Warning | `text-warning-text` | `#f9e27d` |
| Disco / valori alti | `text-caution` | `#ffc06a` |
| Memoria | `text-memory` | `#c4a7ff` |
| Fermo | `bg-idle` | `#5e5e6e` |

**Tipografia**: Inter + JetBrains Mono (via @fontsource, offline). Body 14px. H1 pagina 26px/700 `tracking-tight`. Titolo card 15px/600. Label 13px/500 muted. Badge 11px/700.

**Raggi**: card/sidebar 22px · righe e tile interne 16px · input/controlli/icon button 12–14px · pillole `rounded-full`.

**Spaziatura**: gap fra card 10px (`gap-2.5`), padding card 20–26px, righe min-height 64px, icon button 40×40.

**Icone**: `brand/vue/NebulaIcon.vue` (30 icone, griglia 16px, tratto 1.5). Per ciò che manca usa lucide-vue-next con `stroke-width="1.5"`.

**Accento personalizzabile**: lavanda (default), blu, viola, verde, arancio → `data-accent` su `<html>` (vedi `theme.css`).

## 3. Shell

Componenti: `SidebarProvider`, `Sidebar` (variant `floating`), `SidebarHeader`, `SidebarContent`, `SidebarMenu`, `SidebarMenuButton`, `SidebarMenuBadge`, `SidebarFooter`.

Layout: contenitore `flex gap-2.5 p-2.5 min-h-screen nebula-backdrop`. Sidebar ~240px, `bg-sidebar rounded-xl border`, padding 14/10.

- **Header sidebar**: `NebulaLogo` 36px, "Nebula" 16px/700, sotto `host · utente` 12px muted.
- **Voci** (44px, `rounded-md`, icona 18px muted, label 14px/500): Overview, Processes (badge `447` mono), Services (pillola `2 failed` rossa tenue), Containers (`1/3` mono), Alerts (pillola rossa piena con conteggio). Attiva: `.nav-active`, icona `text-primary-text`.
- **Fondo sidebar**: Preferences come voce, poi un box `bg-muted rounded-lg` con Uptime, Load, Version (label muted a sinistra, valore mono a destra).
- **Header pagina** (nessuno sfondo): H1 + sottotitolo (con `.live-dot` sulle pagine live), slot azioni della pagina, **ricerca globale** (input 44px `bg-card rounded-[14px]`, placeholder "Search processes, services, containers…", kbd `Ctrl K` → apre un `CommandDialog` di shadcn-vue), Refresh e `SidebarTrigger` come icon button.

## 4. Pagine

### Overview
- **System health** (card a tutta larghezza): tre anelli SVG 92px (stroke 9, `rounded` cap, traccia bianco 7%) per CPU (accento), Memoria (lilla), Disco (ambra) con valore 32px, label e meta mono; quarta colonna Network con sparkline verde. In alto a destra una pillola gialla "Monitoring degraded · network" che porta ad Alerts (solo se c'è una sorgente degradata).
- **Processor** (2 colonne): `ToggleGroup` a pillola 1m/5m/15m; area chart con sfumatura dell'accento e griglia a 3 linee; sotto "Per core" 12 colonnine (44px, `rounded-[10px]`, riempimento proporzionale, ambra sopra 15%) con valore mono.
- **Needs attention**: contatore rosso; righe su superficie rossa/gialla con icona, nome unit mono, "Failed · ora", restart.
- **Memory**: barra segmentata a pillola (in uso lilla, cache lilla 25%, libera), legenda, sottocard Swap.
- **Network** e **Disk activity**: line chart a due serie (seconda tratteggiata), due sottocard con i valori correnti.
- **Top processes** (2 colonne): nome, PID mono, CPU% e barra sottile.
- **Containers**: mini-card; running con superficie verde, fermi con pulsante play.

### Processes
- Card "Cores" (12 colonnine, come Overview) + Memory/Swap con barre a pillola.
- Toolbar: filtro + `ToggleGroup` pillole All 447 / My processes / Running 2 / Tree.
- `Table` in card: header 12px muted senza sfondo, righe senza bordi, hover bianco 2%, selezionata `bg-primary/15`. Colonna CPU con barra inline (ambra ≥15%) e valore. NI negativo rosso, stato R verde. Command: nome 600 + argomenti mono muted, ellipsis.
- **Barra azioni flottante** `sticky bottom-2.5` centrata, `bg-popover rounded-full` con ombra: nome+PID selezionato, Properties, Priority, Stop, **End process** (destructive pieno, con `AlertDialog`).

### Services
- 4 tile: Running (verde), Failed (rosso), Inactive, Start at boot.
- Filtro + pillole All / Running / Failed (rosse) / Inactive / User units.
- Card **Failed**: righe su superficie rossa con Journal e Restart (pillole; Restart destructive).
- Card **Units**: prima i pinned (superficie accento tenue, stella gialla), poi l'elenco. Riga: pallino stato (alone sul verde), `nome.service` mono, badge stato a pillola, descrizione; a destra `Switch` "Boot", Start/Stop, Restart, Journal. "Show N more" in fondo.

### Containers (ex Docker)
- Header con `Tabs` a pillola Containers / Images.
- 3 tile: Engine (verde), Containers, Images (spazio su disco).
- Containers: griglia di card (`minmax(320px,1fr)`), icona 44px su superficie di stato, nome 16px, immagine mono, badge; in basso un vassoio `bg-muted rounded-[14px]` con Logs e Start|Stop, Restart, Remove (rosso, conferma). Running ha un contorno verde tenue.
- Images: righe con `repo:tag` (tag in accento), badge "used by …", ID e data mono, barra ambra = quota sullo spazio totale, dimensione, delete.

### Alerts
- 4 tile: Active (rosso), Acknowledged, Resolved, Degraded source (giallo).
- Filtro + pillole.
- Master-detail: lista di righe-pulsante (icona 40px rossa, titolo, unit mono, badge + ora; selezionata accento 14% con contorno), dettaglio con badge, titolo 22px, unit in accento, tre sottocard (First seen, Unit state, Occurrences), timeline, azioni a pillola Acknowledge (primary), Restart unit, Open in Services, Resolve (ghost).

### Preferences
Colonna `max-w-[820px]`, card per gruppo (titolo 15px dentro la card, righe 64px):
- **Appearance**: swatch accento 30px con anello doppio e spunta (`RadioGroup`), Text size e Line spacing come `ToggleGroup` a pillola.
- **Font**: righe radio con anteprima "Aa" nel font (selezionata accento 12%).
- **Language**: `Select`.
- **Accessibility**: Reduce motion, High contrast (`Switch`).
- **About**: logo 40px, "Nebula Dock", versione mono; sotto tre righe-link (64px, chevron a destra) verso la pagina Privacy & security: *Privacy & security*, *License*, *Report a security issue* (le ultime due portano alle relative sezioni con ancora `#license` / `#security`).
- "Reset to defaults" pillola rossa tenue in basso a destra.

### Privacy & security (nuova route, es. `/preferences/privacy`)
Pagina figlia di Preferences: in sidebar resta attiva la voce Preferences. Header con pulsante a pillola "← Preferences", H1 "Privacy & security" e sottotitolo. Colonna `max-w-[880px]`.
- **Riepilogo**: card con sfumatura verde tenue, icona scudo 64px, titolo "Nebula runs entirely on this computer", testo su assenza di connessioni (no telemetry, analytics, crash report, update check), pillole "No telemetry" e "Offline".
- **What Nebula reads**, **What Nebula stores**, **Network**, **Permissions and risk**: card con righe icona 40px (tono: accento informativo, verde rassicurante, giallo attenzione, rosso rischio) + titolo + testo 13px `leading-relaxed`.
- **Disclaimer** (`#license`): paragrafo "as is" e riga License con pulsante "View license".
- **Report a security issue** (`#security`): testo e pulsante "Copy contact".
- Footer "Last updated …".

I testi sono in `source/Privacy.dc.html`: copiali **parola per parola**. I segnaposto gialli tratteggiati (`[YOUR LICENSE]`, `[CONFIRM PATH]`, `[CONTACT EMAIL…]`, `[DATE]`) **non vanno inventati**: chiedimeli o lasciali come TODO ben visibili. Se l'app non salva lo storico alert su disco, rimuovi quella riga. Il testo della licenza ("View license") va mostrato da un file `LICENSE` incluso nell'app, non da un link esterno (l'app non usa la rete).

## 5. Componenti da creare

`AppShell.vue`, `PageHeader.vue`, `GlobalSearch.vue` (CommandDialog), `StatTile.vue` (tone: default/ok/warn/bad), `RingGauge.vue`, `CoreBars.vue`, `Sparkline.vue`, `ListRow.vue`, `StatusDot.vue`, `StatusPill.vue`, `FilterPills.vue` (ToggleGroup con conteggi), `FloatingActionBar.vue`, `PrefGroup.vue` + `PrefRow.vue`.

Grafici: componenti Chart di shadcn-vue (`@unovis/vue`) o SVG semplici come nelle anteprime. Niente animazioni d'ingresso; transizioni ≤150ms, disattivate con reduce motion.

## 6. Accessibilità

- Icon button sempre con `aria-label` specifico ("Restart docker").
- Target ≥40px; voci sidebar 44px.
- Testo ≥4.5:1: non usare grigi più scuri di `#8e8ea0` su `bg-card`.
- Testo su accento pieno: `text-primary-foreground` (scuro), non bianco.
- `aria-current="page"`, `aria-sort`, `aria-pressed` sui filtri, `role="switch"` / `Switch`.
- High contrast: `--border` a bianco 18%, `--muted-foreground` a `#c9c9d6`.

## 7. Bug da correggere

Il conteggio degli alert deve venire da **una sola fonte** per sidebar, Overview e pagina Alerts (la vecchia dashboard mostrava 0, la pagina Alerts 2).


---

## 8. Implementazione (stato nel codice)

- Tema: `src/assets/main.css` (da `theme.css`, con le preferenze utente font,
  dimensione, interlinea, high contrast e reduce motion).
- Brand: `src/components/brand/` (`NebulaIcon`, `NebulaLogo`, `icons.ts`);
  icone Tauri in `src-tauri/icons/` generate da `nebula-app-icon.svg`;
  packaging Linux in `packaging/linux/` con l'ID reale `com.nebula.dock`.
- Shell: `src/components/layout/` (`AppShell`, `AppSidebar`, `PageHeader`,
  `GlobalSearch`). L'header si configura dalla vista con `usePageHeader`
  (`live`, `back`, `search`, `titleComponent`, `toolsComponent`, `onRefresh`).
- Componenti §5 in `src/components/shared/`: `StatTile`, `RingGauge`,
  `CoreBars`, `SparkLine`, `ListRow`, `StatusDot`, `StatusPill`, `FilterPills`,
  `FloatingActionBar`, `PrefGroup`, `PrefRow` (piu' `TrendChart` per i grafici).
- Accenti salvati: lavanda (default), blue, violet, green, orange; valori del
  tema precedente tornano a lavanda al caricamento.
- Differenze volute dalle anteprime, perche' l'app non ha (ancora) la funzione:
  niente Journal in Services, niente filtro "User units", niente "My processes"
  e "Tree" in Processes, niente "Properties" e "Stop" (SIGSTOP) nella barra
  azioni, niente "Run container" e "Prune unused", niente "Resolve" in Alerts
  (al suo posto Export), niente host nella sidebar (solo l'utente), niente font
  OpenDyslexic. La card Processor tiene 5m/15m in un buffer della pagina
  (lo store conserva 60 secondi).
- Privacy: contatto di sicurezza e data in `src/modules/settings/utils/privacy.ts`
  (null = segnaposto visibile).
