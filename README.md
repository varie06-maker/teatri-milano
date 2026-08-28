# Teatri di Milano — App Desktop (scraping diretto, nessuna API key)

## Come funziona
L'app apre ogni sito del teatro in background, estrae il testo della programmazione
e cerca gli spettacoli nella data scelta. Nessuna API key richiesta.

## Requisiti per compilare
- Node.js (https://nodejs.org) — versione LTS

## Struttura file
```
teatri-scraper/
  package.json
  src/
    main.js       ← processo Electron principale + scraper
    preload.js    ← bridge sicuro tra main e UI
    index.html    ← interfaccia utente
    icon.ico      ← (opzionale)
```

## Compilazione

1. Apri il Prompt dei comandi nella cartella `teatri-scraper`
2. Installa dipendenze:
   ```
   npm install
   ```
3. Per avviare in modalità sviluppo (senza compilare):
   ```
   npm start
   ```
4. Per creare l'installer .exe:
   ```
   npm run build
   ```
5. Trovi l'installer in `dist/Teatri di Milano Setup 1.0.0.exe`

## Icona personalizzata (opzionale)
Metti un file `icon.ico` (256×256px) in `src/`.
Se non ce l'hai, rimuovi le righe "icon" dal package.json prima di compilare.

## Note
- La ricerca fa fino a 3 giri per i teatri che non trovano spettacoli al primo tentativo
- Alcuni siti possono impiegare 10-15 secondi per caricare
- La ricerca completa di 20 teatri dura circa 3-5 minuti
