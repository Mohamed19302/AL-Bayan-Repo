const {app, BrowserWindow, shell} = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const DIST_DIR = app.isPackaged
  ? path.join(process.resourcesPath, 'dist')
  : path.resolve(__dirname, '../../dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

let server = null;
let mainWindow = null;

function createLocalServer() {
  return new Promise((resolve) => {
    const srv = http.createServer(async (req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');

      // Proxy Quran Foundation Tafsir API directly when online
      if (reqUrl.pathname === '/api/tafsir/verse') {
        try {
          const verseKey = reqUrl.searchParams.get('verseKey') || '1:1';
          const sources = (reqUrl.searchParams.get('sources') || '16,14,15,90,94,91,169').split(',');
          const tafsirs = {};
          await Promise.all(
            sources.map(async (id) => {
              const r = await fetch(`https://api.quran.com/api/v4/tafsirs/${id.trim()}/by_ayah/${encodeURIComponent(verseKey)}`);
              if (!r.ok) return;
              const d = await r.json();
              const raw = d?.tafsir?.text || '';
              if (raw) {
                tafsirs[id.trim()] = {
                  id: Number(id),
                  nameAr: d?.tafsir?.resource_name || `Tafsir ${id}`,
                  nameEn: d?.tafsir?.resource_name || `Tafsir ${id}`,
                  authorAr: d?.tafsir?.resource_name || '',
                  authorEn: d?.tafsir?.resource_name || '',
                  text: raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
                };
              }
            }),
          );
          res.writeHead(200, {'Content-Type': 'application/json; charset=utf-8'});
          res.end(JSON.stringify({verseKey, tafsirs}));
          return;
        } catch {
          res.writeHead(200, {'Content-Type': 'application/json; charset=utf-8'});
          res.end(JSON.stringify({tafsirs: {}}));
          return;
        }
      }

      if (reqUrl.pathname === '/api/audio/chapter') {
        try {
          const reciterId = Number(reqUrl.searchParams.get('reciterId') || 7);
          const chapter = Number(reqUrl.searchParams.get('chapter') || 1);
          const r = await fetch(`https://api.quran.com/api/v4/chapter_recitations/${reciterId}/${chapter}?segments=true`);
          if (!r.ok) throw new Error('Audio lookup failed');
          const d = await r.json();
          let audioUrl = String(d?.audio_file?.audio_url || '');
          if (audioUrl.startsWith('//')) audioUrl = `https:${audioUrl}`;
          audioUrl = audioUrl.replace(/([^:]\/)\/+/g, '$1');
          res.writeHead(200, {'Content-Type': 'application/json; charset=utf-8'});
          res.end(JSON.stringify({audioUrl, timestamps: d?.audio_file?.timestamps || []}));
          return;
        } catch (err) {
          res.writeHead(502, {'Content-Type': 'application/json; charset=utf-8'});
          res.end(JSON.stringify({error: String(err)}));
          return;
        }
      }

      if (reqUrl.pathname === '/api/health') {
        res.writeHead(200, {'Content-Type': 'application/json; charset=utf-8'});
        res.end(JSON.stringify({ok: true, desktop: true}));
        return;
      }

      const safePath = decodeURIComponent(reqUrl.pathname).replace(/\.\./g, '');
      let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST_DIR, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {'Content-Type': MIME_TYPES[ext] || 'application/octet-stream'});
      fs.createReadStream(filePath).pipe(res);
    });

    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({srv, port: addr.port});
    });
  });
}

async function createWindow() {
  const started = await createLocalServer();
  server = started.srv;

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 360,
    minHeight: 600,
    title: 'البيان — المصحف الشريف والتفسير كلمة بكلمة',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({url}) => {
    shell.openExternal(url);
    return {action: 'deny'};
  });

  await mainWindow.loadURL(`http://127.0.0.1:${started.port}`);
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (server) server.close();
  if (process.platform !== 'darwin') app.quit();
});
