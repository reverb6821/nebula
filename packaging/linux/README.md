# Packaging Linux

Icone freedesktop (`hicolor/`) e voce di menu (`com.nebula.dock.desktop`) di
Nebula Dock, dal pacchetto di design (`design/nebula-handoff/brand/`) con l'ID
reale dell'app `com.nebula.dock` (identifier in `src-tauri/tauri.conf.json`).

I pacchetti prodotti da `bun tauri build` (deb, rpm, AppImage) generano gia' le
proprie icone (da `src-tauri/icons/`) e il proprio file `.desktop`: questi file
non vengono usati dal build. `install-icons.sh` li installa per l'utente
corrente, per provare l'eseguibile compilato senza un pacchetto.
