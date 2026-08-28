const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('path');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 800,
    minWidth: 700,
    minHeight: 500,
    title: 'Teatri di Milano',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    },
    autoHideMenuBar: true,
    backgroundColor: '#f5f2eb'
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

// ── Scraper: apre ogni sito in una BrowserWindow nascosta ────────
async function scrapeSite(url, scrapeScript) {
  return new Promise((resolve) => {
    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: false,
        javascript: true
      }
    });

    const timeout = setTimeout(() => {
      try { win.destroy(); } catch {}
      resolve({ error: 'timeout', testo: '' });
    }, 15000);

    win.webContents.on('did-finish-load', async () => {
      clearTimeout(timeout);
      try {
        const result = await win.webContents.executeJavaScript(scrapeScript);
        win.destroy();
        resolve({ testo: result || '' });
      } catch (e) {
        win.destroy();
        resolve({ error: e.message, testo: '' });
      }
    });

    win.webContents.on('did-fail-load', () => {
      clearTimeout(timeout);
      try { win.destroy(); } catch {}
      resolve({ error: 'load-failed', testo: '' });
    });

    // Blocca risorse inutili per velocizzare
    win.webContents.session.webRequest.onBeforeRequest(
      { urls: ['*://*/*'] },
      (details, callback) => {
        const blocked = ['png','jpg','gif','woff','woff2','ttf','svg','mp4','webm'];
        const ext = details.url.split('?')[0].split('.').pop().toLowerCase();
        if (blocked.includes(ext)) return callback({ cancel: true });
        callback({});
      }
    );

    win.loadURL(url, {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36'
    });
  });
}

// Script JS da iniettare in ogni pagina per estrarre il testo della programmazione
const DEFAULT_SCRIPT = `
(function() {
  // Rimuovi navbar, footer, script, style
  ['script','style','nav','footer','header'].forEach(tag => {
    document.querySelectorAll(tag).forEach(el => el.remove());
  });
  // Cerca elementi con parole chiave legate alla programmazione
  const keywords = ['calendario','programmazione','spettacol','stagione','in scena','novembre','dicembre','gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre'];
  let best = '';
  document.querySelectorAll('main, article, section, .content, #content, .calendar, .programma, .eventi, .spettacoli, [class*="calendar"], [class*="event"], [class*="show"], [class*="programm"], [class*="spettac"]').forEach(el => {
    const t = el.innerText || '';
    const score = keywords.filter(k => t.toLowerCase().includes(k)).length;
    if (score > 2 && t.length > best.length) best = t;
  });
  if (!best) best = document.body.innerText || '';
  // Limita a 8000 caratteri
  return best.slice(0, 8000);
})()
`;

// Regole specifiche per teatri con URL del calendario
const TEATRO_RULES = {
  'www.piccoloteatro.org':    { url: 'https://www.piccoloteatro.org/it/calendario' },
  'www.elfo.org':             { url: 'https://ticket.elfo.org/list/events?orderBy=TYPE&lang=it' },
  'teatrofrancoparenti.it':   { url: 'https://teatrofrancoparenti.it/stagione/' },
  'www.teatromanzoni.it':     { url: 'https://www.teatromanzoni.it/stagione/' },
  'www.teatrocarcano.com':    { url: 'https://www.teatrocarcano.com/stagione/' },
  'teatronazionale.it':       { url: 'https://teatronazionale.it/stagione/' },
  'www.teatroarcimboldi.it':  { url: 'https://www.teatroarcimboldi.it/stagione/' },
  'www.ipomeriggi.it':        { url: 'https://www.ipomeriggi.it/concerti/' },
  'teatroliricogiorgiogaber.it': { url: 'https://teatroliricogiorgiogaber.it/stagione/' },
  'triennale.org':            { url: 'https://triennale.org/eventi/' },
  'teatrofontana.it':         { url: 'https://teatrofontana.it/stagione/' },
  'mtmteatro.it':             { url: 'https://mtmteatro.it/stagione/' },
};

// ── IPC: ricevi richiesta di scraping dalla UI ───────────────────
ipcMain.handle('scrape-teatro', async (event, { teatro, dataStr }) => {
  const urlBase = teatro.url.replace('https://','').replace('http://','').replace(/\//,'');
  const domain = urlBase.split('/')[0];
  const rule = TEATRO_RULES[domain];
  const targetUrl = rule ? rule.url : teatro.url;

  const { testo, error } = await scrapeSite(targetUrl, DEFAULT_SCRIPT);

  if (error && !testo) {
    return { haSpettacolo: false, spettacoli: [], errore: error };
  }

  // Analisi locale del testo per trovare spettacoli nella data
  const d = new Date(dataStr + 'T12:00:00');
  const giorno = d.getDate();
  const mese = d.toLocaleDateString('it-IT', { month: 'long' }).toLowerCase();
  const meseNum = String(d.getMonth() + 1).padStart(2, '0');
  const anno = d.getFullYear();

  const spettacoli = parseSpettacoli(testo, giorno, mese, meseNum, anno);

  return {
    haSpettacolo: spettacoli.length > 0,
    spettacoli,
    testo: testo.slice(0, 500) // debug preview
  };
});

// ── Parser locale ────────────────────────────────────────────────
function parseSpettacoli(testo, giorno, mese, meseNum, anno) {
  const righe = testo.split('\n').map(r => r.trim()).filter(r => r.length > 2);
  const spettacoli = [];
  const found = new Set();

  // Pattern di date italiani
  // Es: "12 novembre", "12/11", "12 nov", "dal 12 al 30 novembre", "12 novembre / 6 gennaio"
  const datePatterns = [
    // Range: "5 novembre / 15 gennaio" o "5 nov - 15 gen"
    new RegExp(`(\\d{1,2})\\s+${mese.slice(0,3)}[a-z]*\\s*[/\\-–]\\s*\\d{1,2}\\s+[a-z]+`, 'i'),
    // Data diretta: "29 novembre"
    new RegExp(`\\b${giorno}\\s+${mese.slice(0,3)}[a-z]*\\b`, 'i'),
    // Formato numerico: "29/11" o "29.11"
    new RegExp(`\\b${giorno}[/.]${meseNum}\\b`),
    // Range che include il giorno: "dal 12 al 30 novembre" dove giorno è incluso
    new RegExp(`dal\\s+(\\d{1,2})\\s+${mese.slice(0,3)}[a-z]*\\s+al\\s+(\\d{1,2})`, 'i'),
    // "fino al 30 novembre"
    new RegExp(`fino al\\s+(\\d{1,2})\\s+${mese.slice(0,3)}[a-z]*`, 'i'),
  ];

  // Cerca nel testo riga per riga
  for (let i = 0; i < righe.length; i++) {
    const riga = righe[i];
    let match = false;

    for (const pat of datePatterns) {
      const m = pat.exec(riga);
      if (!m) continue;

      // Per i range, verifica che il giorno sia incluso
      if (pat.source.includes('dal')) {
        const nums = riga.match(/\d+/g) || [];
        const start = parseInt(nums[0]);
        const end = parseInt(nums[1]);
        if (giorno >= start && giorno <= end) { match = true; break; }
        continue;
      }
      if (pat.source.includes('fino')) {
        const nums = riga.match(/\d+/g) || [];
        const end = parseInt(nums[0]);
        if (giorno <= end) { match = true; break; }
        continue;
      }
      // Range tipo "12 novembre / 6 gennaio": il giorno cercato ≥ startDay del mese corrente
      if (pat.source.includes('[/\\\\-')) {
        const startDay = parseInt(riga.match(/\d+/)?.[0]);
        if (!isNaN(startDay) && giorno >= startDay) { match = true; break; }
        continue;
      }
      match = true;
      break;
    }

    if (match) {
      // Cerca il titolo nelle righe vicine (±3)
      const ctx = righe.slice(Math.max(0, i - 3), Math.min(righe.length, i + 4));
      // Il titolo è la riga più lunga e significativa nel contesto
      let titolo = '';
      let sala = '';
      ctx.forEach(r => {
        // Cerca nomi sala
        if (/sala|theatre|palco/i.test(r) && r.length < 40) sala = r;
        // Titolo: riga in maiuscolo o con più di 5 parole non-data
        if (!titolo && r.length > 8 && r.length < 120 &&
            !/^\d/.test(r) && !/^(dal|al|fino|da|il|la|lo|le|gli)\b/i.test(r) &&
            !/bigliett|acquist|info|prezz|orari|tel\.|email/i.test(r)) {
          titolo = r;
        }
      });

      const key = (titolo || riga).slice(0, 40);
      if (!found.has(key) && titolo) {
        found.add(key);
        spettacoli.push({
          sala: sala || null,
          titolo: titolo,
          dettaglio: riga.length < 80 && riga !== titolo ? riga : null
        });
      }
    }
  }

  return spettacoli.slice(0, 8); // max 8 spettacoli per teatro
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
