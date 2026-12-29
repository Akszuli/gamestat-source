const { app, BrowserWindow, shell, ipcMain, Tray, Menu, nativeTheme, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const crypto = require('node:crypto');
const http = require('node:http');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { execFileSync, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { parseSteamReturnLink } = require('./steam-return.cjs');
const { isValveReplayUrl, summarizeValveMatchHistory } = require('./cs2-match-history.cjs');
const runFile = promisify(execFile);
const unbzip2 = require('unbzip2-stream');
const csgoProto = import('csgo-protobuf');

nativeTheme.themeSource = 'dark';
app.setName('gamestats.eu');
app.setAppUserModelId('eu.gamestats.desktop');
const hasSingleInstanceLock = app.requestSingleInstanceLock();
let mainWindow;
let splashWindow;
let startupTimer;
let startupReady = false;
let painted = false;
let rendererReady = false;
let startupFailed = false;
let startupProgress = 0;
let tray;
let localServer;
let allowQuit = false;
let closeRequestPending = false;
let closeFallbackTimer;
let closeFallbackOpen = false;
let pendingSteamReturn = null;
let lastGsiAt = null;
let lastGsiSummary = null;
const valveSyncLocks = new Set();
const valveNextCheckAt = new Map();
const valveFailedMatchUntil = new Map();
const websiteOrigin = 'https://gamestat.eu';
const localOrigins = new Set(app.isPackaged ? [websiteOrigin] : [websiteOrigin, 'http://localhost:3000']);
const MAX_DEMO_BYTES = 2_000_000_000;
const MAX_COMPRESSED_DEMO_BYTES = 750_000_000;

function isTrustedSender(event) {
  const senderUrl = event.senderFrame?.url ?? '';
  try { return localOrigins.has(new URL(senderUrl).origin); } catch { return false; }
}

function clearCloseFallback() {
  if (closeFallbackTimer) clearTimeout(closeFallbackTimer);
  closeFallbackTimer = null;
}

function showNativeCloseFallback(window) {
  if (!closeRequestPending || closeFallbackOpen || !window || window.isDestroyed()) return;
  closeFallbackOpen = true;
  void dialog.showMessageBox(window, {
    type: 'question',
    title: 'gamestat.eu',
    message: 'Zamknąć gamestat.eu?',
    detail: 'Aplikacja może działać w tle. Zamknięcie całkowicie zakończy synchronizację i proces aplikacji.',
    buttons: ['Wróć do aplikacji', 'Zamknij całkowicie'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  }).then(({ response }) => {
    closeFallbackOpen = false;
    if (!closeRequestPending) return;
    closeRequestPending = false;
    clearCloseFallback();
    if (response === 1) {
      allowQuit = true;
      app.quit();
    } else {
      showWindow();
    }
  }).catch(() => {
    closeFallbackOpen = false;
    closeRequestPending = false;
    clearCloseFallback();
    showWindow();
  });
}

function readSteamPath() {
  try {
    const result = execFileSync('reg.exe', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    const match = result.match(/SteamPath\s+REG_SZ\s+(.+)/i);
    if (match?.[1]) return path.resolve(match[1].trim().replace(/\//g, path.sep));
  } catch { /* use standard install locations */ }
  const candidates = [path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam'), path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Steam'), path.join(os.homedir(), '.steam', 'steam')];
  return candidates.find(candidate => fs.existsSync(candidate)) ?? null;
}

function readSteamAccount(steamPath) {
  if (!steamPath) return null;
  const file = path.join(steamPath, 'config', 'loginusers.vdf');
  try {
    const data = fs.readFileSync(file, 'utf8');
    const users = [...data.matchAll(/"(\d{17})"\s*\{([^}]*)\}/g)].map(([, steamId64, block]) => ({
      steamId64,
      personaName: block.match(/"PersonaName"\s*"([^"]*)"/i)?.[1] ?? block.match(/"AccountName"\s*"([^"]*)"/i)?.[1] ?? '',
      recent: /"MostRecent"\s*"1"/i.test(block),
      timestamp: Number(block.match(/"Timestamp"\s*"(\d+)"/i)?.[1] ?? 0),
    }));
    users.sort((a, b) => Number(b.recent) - Number(a.recent) || b.timestamp - a.timestamp);
    return users[0] ?? null;
  } catch { return null; }
}

function findCs2Folders(steamPath) {
  if (!steamPath) return { cfgPath: null, replaysPath: null };
  const libraries = new Set([steamPath]);
  try {
    const vdf = fs.readFileSync(path.join(steamPath, 'steamapps', 'libraryfolders.vdf'), 'utf8');
    for (const match of vdf.matchAll(/"path"\s*"([^"]+)"/gi)) libraries.add(match[1].replace(/\\\\/g, '\\'));
  } catch { /* Steam may not have a separate library file */ }
  for (const library of libraries) {
    const game = path.join(library, 'steamapps', 'common', 'Counter-Strike Global Offensive', 'game', 'csgo');
    if (fs.existsSync(game)) return { cfgPath: path.join(game, 'cfg'), replaysPath: path.join(game, 'replays') };
  }
  return { cfgPath: null, replaysPath: null };
}

function getLocalInfo() {
  const steamPath = readSteamPath();
  const account = readSteamAccount(steamPath);
  const cs2 = findCs2Folders(steamPath);
  let replays = [];
  if (cs2.replaysPath && fs.existsSync(cs2.replaysPath)) {
    try {
      replays = fs.readdirSync(cs2.replaysPath, { withFileTypes: true })
        .filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith('.dem'))
        .map(entry => {
          const fullPath = path.join(cs2.replaysPath, entry.name);
          const stat = fs.statSync(fullPath);
          const hash = crypto.createHash('sha256').update(`${fullPath}\0${stat.size}\0${stat.mtimeMs}`).digest('hex');
          return { name: entry.name, modifiedAt: stat.mtime.toISOString(), size: stat.size, hash, fullPath };
        })
        .filter(entry => Date.now() - Date.parse(entry.modifiedAt) <= 14 * 86400_000 && entry.size <= 2_000_000_000)
        .sort((a, b) => Date.parse(b.modifiedAt) - Date.parse(a.modifiedAt));
    } catch { replays = []; }
  }
  return { steamId64: account?.steamId64 ?? null, personaName: account?.personaName ?? null, steamFound: Boolean(steamPath), cfgPath: cs2.cfgPath, replaysPath: cs2.replaysPath, replays };
}

function parserPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'gamestats-parser.exe')
    : path.join(__dirname, '..', '..', 'desktop-parser-dist', 'gamestats-parser.exe');
}

function steamGcHelperDirectory() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'steam-gc-helper')
    : path.join(__dirname, '..', '..', 'desktop', 'node_modules', '@akiver', 'boiler-writter', 'dist', 'bin', 'win32-x64');
}

function processedValveMatchesPath() { return path.join(app.getPath('userData'), 'processed-valve-matches.json'); }
function readProcessedValveMatches() {
  try {
    const value = JSON.parse(fs.readFileSync(processedValveMatchesPath(), 'utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
function writeProcessedValveMatch(steamId64, matchId) {
  const processed = readProcessedValveMatches();
  const ids = Array.isArray(processed[steamId64]) ? processed[steamId64].filter(id => typeof id === 'string') : [];
  if (!ids.includes(matchId)) ids.push(matchId);
  processed[steamId64] = ids.slice(-500);
  fs.writeFileSync(processedValveMatchesPath(), JSON.stringify(processed), { mode: 0o600 });
}

async function isCs2Running() {
  try {
    const { stdout } = await runFile('tasklist.exe', ['/FI', 'IMAGENAME eq cs2.exe', '/NH', '/FO', 'CSV'], { windowsHide: true, timeout: 5000, maxBuffer: 128 * 1024 });
    return stdout.toLowerCase().includes('"cs2.exe"');
  } catch { return false; }
}

async function isSteamRunning() {
  try {
    const { stdout } = await runFile('tasklist.exe', ['/FI', 'IMAGENAME eq steam.exe', '/NH', '/FO', 'CSV'], { windowsHide: true, timeout: 5000, maxBuffer: 128 * 1024 });
    return stdout.toLowerCase().includes('"steam.exe"');
  } catch { return false; }
}

function syncError(code) {
  return Object.assign(new Error(code), { syncCode: code });
}

async function fetchValveReplay(replayUrl) {
  let current;
  try { current = new URL(replayUrl); } catch { throw syncError('demo_url_invalid'); }
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    if (!isValveReplayUrl(current.href)) throw syncError('demo_url_invalid');
    let response;
    try { response = await fetch(current, { signal: AbortSignal.timeout(30_000), redirect: 'manual' }); }
    catch (error) {
      throw syncError(error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'demo_timeout' : 'demo_network_error');
    }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel().catch(() => undefined);
      if (!location || redirects === 3) throw syncError('demo_redirect_failed');
      try { current = new URL(location, current); } catch { throw syncError('demo_redirect_failed'); }
      if (!isValveReplayUrl(current.href)) throw syncError('demo_redirect_failed');
      continue;
    }
    if (response.status === 404 || response.status === 410) throw syncError('demo_expired');
    if (!response.ok) throw syncError('demo_http_error');
    if (!response.body) throw syncError('demo_empty');
    return response;
  }
  throw syncError('demo_redirect_failed');
}

async function downloadAndParseValveMatch(replayUrl, steamId64, matchId, matchTime) {
  const executable = parserPath();
  if (!fs.existsSync(executable)) throw syncError('parser_missing');
  const tempDir = path.join(app.getPath('temp'), 'gamestats-valve-sync');
  const demoPath = path.join(tempDir, `${crypto.createHash('sha256').update(`${steamId64}:${matchId}`).digest('hex')}.dem`);
  fs.mkdirSync(tempDir, { recursive: true });
  try {
    const response = await fetchValveReplay(replayUrl);
    const declaredBytes = Number(response.headers.get('content-length') ?? 0);
    if (declaredBytes > MAX_COMPRESSED_DEMO_BYTES) throw syncError('demo_too_large');
    let compressedBytes = 0;
    let demoBytes = 0;
    const sizeGuards = new Transform({ transform(chunk, _encoding, callback) {
      demoBytes += chunk.length;
      callback(demoBytes > MAX_DEMO_BYTES ? syncError('demo_too_large') : null, chunk);
    } });
    const sourceGuard = new Transform({ transform(chunk, _encoding, callback) {
      compressedBytes += chunk.length;
      callback(compressedBytes > MAX_COMPRESSED_DEMO_BYTES ? syncError('demo_too_large') : null, chunk);
    } });
    try { await pipeline(Readable.fromWeb(response.body), sourceGuard, unbzip2(), sizeGuards, fs.createWriteStream(demoPath, { flags: 'wx' })); }
    catch (error) { throw error?.syncCode ? error : syncError('demo_decompress_failed'); }
    const endedAt = new Date(Number(matchTime) * 1000).toISOString();
    let stdout;
    try { ({ stdout } = await runFile(executable, [demoPath, '--steamid', steamId64, '--queue', 'unknown', '--played-at', endedAt], { windowsHide: true, timeout: 120_000, maxBuffer: 8 * 1024 * 1024 })); }
    catch (error) { throw syncError(/timed out|killed|ETIMEDOUT/i.test(error?.message ?? '') ? 'parser_timeout' : 'parser_failed'); }
    let payload;
    try { payload = JSON.parse(stdout.trim()); } catch { throw syncError('parser_invalid'); }
    if (payload?.match?.steamid64 !== steamId64 || !Array.isArray(payload?.rounds) || payload.rounds.length < 1) throw syncError('parser_invalid');
    payload.match.external_match_id = `valve-${matchId}`;
    return payload;
  } finally { fs.rmSync(demoPath, { force: true }); }
}

async function fetchRecentValveMatch(steamId64, options = {}) {
  if (!/^\d{17}$/.test(steamId64)) throw new Error('Invalid linked Steam account.');
  if (!fs.existsSync(parserPath())) return { failure: 'parser_missing' };
  const info = getLocalInfo();
  if (info.steamId64 !== steamId64) throw new Error('The active local Steam account does not match the linked Steam account.');
  if (!await isSteamRunning()) return { failure: 'steam_not_running' };
  if (await isCs2Running()) return { deferred: 'cs2_running' };
  const nextCheckAt = valveNextCheckAt.get(steamId64) ?? 0;
  if (!Boolean(options?.force) && Date.now() < nextCheckAt) return { deferred: 'cooldown', retryInSeconds: Math.ceil((nextCheckAt - Date.now()) / 1000) };
  if (valveSyncLocks.has(steamId64)) return { deferred: 'sync_running' };
  valveSyncLocks.add(steamId64);
  const matchListPath = path.join(app.getPath('temp'), `gamestats-match-list-${crypto.randomUUID()}.bin`);
  try {
    const helperDirectory = steamGcHelperDirectory();
    const helperPath = path.join(helperDirectory, 'boiler-writter.exe');
    if (!fs.existsSync(helperPath)) return { failure: 'helper_missing' };
    try { await runFile(helperPath, [matchListPath], { cwd: helperDirectory, windowsHide: true, timeout: 90_000, maxBuffer: 1024 * 1024 }); }
    catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (/timed out|killed|ETIMEDOUT/i.test(message)) return { failure: 'history_timeout' };
      return { failure: 'history_unavailable' };
    }
    let bytes;
    try { bytes = await fs.promises.readFile(matchListPath); } catch { return { failure: 'history_unavailable' }; }
    if (!bytes.length || bytes.length > 8 * 1024 * 1024) return { failure: 'history_invalid' };
    const { fromBinary, CMsgGCCStrike15_v2_MatchListSchema } = await csgoProto;
    let asObject;
    try { asObject = fromBinary(CMsgGCCStrike15_v2_MatchListSchema, bytes); } catch { return { failure: 'history_invalid' }; }
    const processedIds = readProcessedValveMatches()[steamId64];
    const summary = summarizeValveMatchHistory(asObject.matches, processedIds);
    const force = Boolean(options?.force);
    const failedUntil = valveFailedMatchUntil.get(steamId64) ?? new Map();
    const pending = (force ? summary.pending : summary.pending.filter(match => (failedUntil.get(match.matchId) ?? 0) <= Date.now())).slice(0, 3);
    let lastFailure = null;
    let failedMatches = 0;
    for (const match of pending) {
      try {
        const payload = await downloadAndParseValveMatch(match.demoUrl, steamId64, match.matchId, match.matchTime);
        failedUntil.delete(match.matchId);
        if (failedUntil.size) valveFailedMatchUntil.set(steamId64, failedUntil); else valveFailedMatchUntil.delete(steamId64);
        return { matchId: match.matchId, payload, ...summary };
      } catch (error) {
        lastFailure = error?.syncCode ?? 'demo_failed';
        failedUntil.set(match.matchId, Date.now() + 10 * 60_000);
        failedMatches += 1;
        if (['demo_timeout', 'demo_network_error', 'parser_timeout', 'parser_missing'].includes(lastFailure)) break;
      }
    }
    if (failedUntil.size) valveFailedMatchUntil.set(steamId64, failedUntil);
    if (failedMatches) {
      valveNextCheckAt.set(steamId64, Date.now() + 60_000);
      return { failure: lastFailure, failedMatches, ...summary };
    }
    if (summary.pending.length && pending.length === 0) return { failure: 'demos_unavailable', failedMatches: failedUntil.size, ...summary };
    valveNextCheckAt.set(steamId64, Date.now() + 20_000);
    return { noNewMatches: true, ...summary };
  } finally {
    valveSyncLocks.delete(steamId64);
    fs.rmSync(matchListPath, { force: true });
  }
}

function parsedHashesPath() { return path.join(app.getPath('userData'), 'parsed-replays.json'); }
function readParsedHashes() {
  try { const data = JSON.parse(fs.readFileSync(parsedHashesPath(), 'utf8')); return new Set(Array.isArray(data) ? data.filter(item => /^[a-f0-9]{64}$/.test(item)) : []); }
  catch { return new Set(); }
}
function writeParsedHashes(hashes) { fs.writeFileSync(parsedHashesPath(), JSON.stringify([...hashes].slice(-10000)), { mode: 0o600 }); }

function ensureGsiConfig(info) {
  if (!info.cfgPath) return { ready: false, token: null };
  fs.mkdirSync(info.cfgPath, { recursive: true });
  const tokenPath = path.join(app.getPath('userData'), 'gsi-token');
  let token;
  try { token = fs.readFileSync(tokenPath, 'utf8').trim(); } catch { token = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(tokenPath, token, { mode: 0o600 }); }
  const content = `"Gamestate Integration Configuration"\n{\n  "uri" "http://127.0.0.1:3005"\n  "timeout" "5.0"\n  "buffer" "0.1"\n  "throttle" "0.1"\n  "heartbeat" "15.0"\n  "auth" { "token" "${token}" }\n  "data" {\n    "provider" "1"\n    "map" "1"\n    "round" "1"\n    "player_id" "1"\n    "player_state" "1"\n    "player_weapons" "1"\n    "player_match_stats" "1"\n    "allplayers_id" "1"\n    "allplayers_state" "1"\n    "allplayers_match_stats" "1"\n    "allplayers_weapons" "1"\n  }\n}\n`;
  const configFile = path.join(info.cfgPath, 'gamestate_integration_gamestat.cfg');
  fs.writeFileSync(configFile, content, 'utf8');
  return { ready: true, configFile };
}

function startGsiReceiver() {
  const tokenPath = path.join(app.getPath('userData'), 'gsi-token');
  let token = null;
  try { token = fs.readFileSync(tokenPath, 'utf8').trim(); } catch { /* Chess engine endpoint works without Steam setup. */ }
  if (localServer) return;
  localServer = http.createServer((request, response) => {
    const engineFiles = {
      '/stockfish/stockfish-19-lite-single.js': ['stockfish-19-lite-single.js', 'text/javascript; charset=utf-8'],
      '/stockfish/stockfish-19-lite-single.wasm': ['stockfish-19-lite-single.wasm', 'application/wasm'],
    };
    const engineAsset = engineFiles[request.url];
    if (engineAsset && (request.method === 'GET' || request.method === 'HEAD')) {
      const origin = request.headers.origin;
      if (origin && !['https://gamestat.eu', 'http://localhost:3000'].includes(origin)) { response.writeHead(403).end(); return; }
      const filePath = app.isPackaged
        ? path.join(process.resourcesPath, 'stockfish', engineAsset[0])
        : path.join(__dirname, '..', '..', 'public', 'stockfish', engineAsset[0]);
      if (!fs.existsSync(filePath)) { response.writeHead(404).end(); return; }
      response.writeHead(200, { 'Access-Control-Allow-Origin': origin || 'https://gamestat.eu', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Content-Type': engineAsset[1], 'Cache-Control': 'public, max-age=31536000, immutable' });
      if (request.method === 'HEAD') { response.end(); return; }
      fs.createReadStream(filePath).pipe(response);
      return;
    }
    if (request.method !== 'POST' || request.url !== '/') { response.writeHead(404).end(); return; }
    let body = '';
    request.setEncoding('utf8');
    request.on('data', chunk => { body += chunk; if (body.length > 1_000_000) { request.destroy(); } });
    request.on('end', () => {
      try {
        const payload = JSON.parse(body);
        if (payload.auth?.token !== token) { response.writeHead(401).end(); return; }
        lastGsiAt = new Date().toISOString();
        lastGsiSummary = { map: payload.map?.name ?? null, mode: payload.map?.mode ?? null, phase: payload.map?.phase ?? null, round: payload.map?.round ?? null };
        response.writeHead(204).end();
        mainWindow?.webContents.send('gamestats:gsi-status', { lastGsiAt, lastGsiSummary });
      } catch { response.writeHead(400).end(); }
    });
  });
  localServer.on('error', error => console.error('Local CS2 GSI receiver error:', error.message));
  localServer.listen(3005, '127.0.0.1');
}

ipcMain.handle('gamestats:open-website-auth', async (event, mode) => {
  if (!isTrustedSender(event)) throw new Error('Untrusted app page.');
  if (!mainWindow || mainWindow.isDestroyed()) throw new Error('Aplikacja nie jest gotowa.');
  const authMode = mode === 'signup' ? 'signup' : 'login';
  await mainWindow.loadURL(`${websiteOrigin}/app/?auth=${authMode}&desktopWebAuth=1`);
});

ipcMain.handle('gamestats:open-steam-auth', async (event, address) => {
  if (!isTrustedSender(event) || typeof address !== 'string' || address.length > 8192) throw new Error('Invalid Steam request.');
  const url = new URL(address);
  const back = new URL(url.searchParams.get('openid.return_to') || '');
  if (url.origin !== 'https://steamcommunity.com' || url.pathname !== '/openid/login' ||
      url.username || url.password || back.origin !== websiteOrigin ||
      back.pathname !== '/steam/callback/' || !back.searchParams.get('state')) {
    throw new Error('Invalid Steam sign-in address.');
  }
  await shell.openExternal(url.toString());
});

ipcMain.handle('gamestats:get-local-status', async event => {
  if (!isTrustedSender(event)) throw new Error('Untrusted app page.');
  const info = getLocalInfo();
  const gsi = ensureGsiConfig(info);
  startGsiReceiver();
  const parsed = readParsedHashes();
  return { steamId64: info.steamId64, personaName: info.personaName, steamFound: info.steamFound, gsiReady: gsi.ready, configFile: gsi.configFile ?? null, replayCount: info.replays.length, pendingCount: info.replays.filter(replay => !parsed.has(replay.hash)).length, lastGsiAt, lastGsiSummary, replays: info.replays.map(({ name, modifiedAt, size, hash }) => ({ name, modifiedAt, size, hash, processed: parsed.has(hash) })) };
});

ipcMain.handle('gamestats:parse-local-replay', async (event, { hash, steamId64, queue }) => {
  if (!isTrustedSender(event)) throw new Error('Untrusted app page.');
  if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash) || !/^\d{17}$/.test(steamId64) || !['premier','competitive','wingman','unknown'].includes(queue)) throw new Error('Invalid local replay request.');
  const info = getLocalInfo();
  if (info.steamId64 !== steamId64) throw new Error('The active local Steam account does not match the linked Steam account.');
  const replay = info.replays.find(item => item.hash === hash);
  if (!replay) throw new Error('Replay file is no longer available.');
  if (readParsedHashes().has(hash)) return { alreadyProcessed: true };
  const executable = parserPath();
  if (!fs.existsSync(executable)) throw new Error('The local replay parser is not installed. Update the desktop app.');
  const workPath = path.join(app.getPath('temp'), 'gamestats', `${hash}.dem`);
  fs.mkdirSync(path.dirname(workPath), { recursive: true });
  await fs.promises.copyFile(replay.fullPath, workPath);
  try {
    const { stdout } = await runFile(executable, [workPath, '--steamid', steamId64, '--queue', queue, '--played-at', replay.modifiedAt], { windowsHide: true, timeout: 180_000, maxBuffer: 8 * 1024 * 1024 });
    return { alreadyProcessed: false, hash, payload: JSON.parse(stdout.trim()) };
  } finally { fs.rmSync(workPath, { force: true }); }
});

ipcMain.handle('gamestats:mark-replay-processed', (event, hash) => {
  if (!isTrustedSender(event)) throw new Error('Untrusted app page.');
  if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) throw new Error('Invalid replay hash.');
  const hashes = readParsedHashes();
  hashes.add(hash);
  writeParsedHashes(hashes);
  return true;
});

ipcMain.handle('gamestats:fetch-recent-valve-match', async (event, steamId64, options) => {
  if (!isTrustedSender(event)) throw new Error('Untrusted app page.');
  return await fetchRecentValveMatch(steamId64, options);
});

ipcMain.handle('gamestats:mark-valve-match-processed', (event, { steamId64, matchId }) => {
  if (!isTrustedSender(event)) throw new Error('Untrusted app page.');
  if (!/^\d{17}$/.test(steamId64) || !/^\d{1,20}$/.test(matchId)) throw new Error('Invalid Valve match identifier.');
  writeProcessedValveMatch(steamId64, matchId);
  return true;
});

function showWindow() {
  const window = startupReady ? mainWindow : splashWindow;
  if (window && !window.isDestroyed()) { window.show(); window.focus(); }
}
function handleSteamReturn(value) {
  const result = parseSteamReturnLink(value);
  if (!result) return false;
  showWindow();
  if (result.status !== 'focus') {
    pendingSteamReturn = result;
    if (startupReady && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('gamestats:steam-auth-result', result);
      pendingSteamReturn = null;
    }
  }
  return true;
}
function handleSecondInstance(commandLine) {
  const returnLink = commandLine.find(value => parseSteamReturnLink(value));
  if (returnLink) handleSteamReturn(returnLink);
  else showWindow();
}
function progress(value,message,failed=false) {
  if(!failed && value<startupProgress)return;
  startupProgress=value;
  if(splashWindow && !splashWindow.isDestroyed())
    splashWindow.webContents.send('gamestats:startup-progress',{value,message,failed});
}
function finishStartup() {
  if(startupReady || startupFailed || !painted || !rendererReady || !mainWindow || mainWindow.isDestroyed()) return;
  startupReady=true;
  clearTimeout(startupTimer);
  progress(100,'Ready');
  mainWindow.show();
  mainWindow.focus();
  if (pendingSteamReturn) {
    mainWindow.webContents.send('gamestats:steam-auth-result', pendingSteamReturn);
    pendingSteamReturn = null;
  }
  setTimeout(()=>{if(splashWindow && !splashWindow.isDestroyed())splashWindow.close();},180);
  setImmediate(()=>{
    try {const info=getLocalInfo();ensureGsiConfig(info);startGsiReceiver();}
    catch(error){console.error('Local setup:',error.message);}
  });
}
function failStartup() {
  if(startupReady || startupFailed)return;
  startupFailed=true;
  clearTimeout(startupTimer);
  progress(0,'Could not connect to gamestat.eu. Check your connection and retry.',true);
}
function startMainWindow() {
  startupReady=false; startupFailed=false; painted=false; rendererReady=false; startupProgress=0;
  clearTimeout(startupTimer);
  if(mainWindow && !mainWindow.isDestroyed())mainWindow.destroy();
  mainWindow = new BrowserWindow({
    width:1440,height:920,minWidth:760,minHeight:620,title:'gamestat.eu',autoHideMenuBar:true,
    show:false,backgroundColor:'#101214',
    icon:app.isPackaged?path.join(process.resourcesPath,'app-icon.ico'):path.join(__dirname,'..','..','installer','icon.ico'),
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true},
  });
  const window=mainWindow;
  progress(15,'Connecting to gamestat.eu…');
  window.webContents.on('dom-ready',()=>{if(mainWindow===window&&!startupReady&&!startupFailed)progress(65,'Preparing the panel…');});
  window.webContents.on('did-finish-load',()=>{if(mainWindow===window&&!startupReady&&!startupFailed)progress(80,'Checking your session…');});
  window.on('ready-to-show',()=>{painted=true;finishStartup();});
  window.webContents.on('did-fail-load',(_event,code,_description,_url,isMainFrame)=>{
    if(mainWindow===window && isMainFrame && code!==-3)failStartup();
  });
  window.webContents.setWindowOpenHandler(({url})=>{if(url.startsWith('https://'))shell.openExternal(url);return {action:'deny'};});
  window.webContents.on('will-navigate',(event,url)=>{
    try {
      const target = new URL(url);
      if (localOrigins.has(target.origin)) {
        if (target.pathname === '/' || target.pathname === '/index.html') {
          event.preventDefault();
          if (mainWindow === window) void window.loadURL(`${websiteOrigin}/app/`);
        }
        return;
      }
      event.preventDefault();
      if(url.startsWith('https://'))shell.openExternal(url);
    }
    catch{event.preventDefault();}
  });
  window.on('close',event=>{
    if(allowQuit)return;
    event.preventDefault();
    if(closeRequestPending)return;
    closeRequestPending=true;
    window.show();
    window.focus();
    if (!startupReady || window.webContents.isCrashed()) {
      showNativeCloseFallback(window);
      return;
    }
    closeFallbackTimer=setTimeout(()=>showNativeCloseFallback(window),2500);
    try { window.webContents.send('gamestats:request-close-confirmation'); }
    catch { showNativeCloseFallback(window); }
  });
  window.webContents.on('render-process-gone',()=>{if(closeRequestPending)showNativeCloseFallback(window);});
  window.on('closed',()=>{clearCloseFallback();closeRequestPending=false;if(mainWindow===window)mainWindow=null;});
  startupTimer=setTimeout(failStartup,45000);
  window.loadURL(`${websiteOrigin}/app/`).catch(()=>{if(mainWindow===window)failStartup();});
}
ipcMain.handle('gamestats:resolve-close-request', (event, shouldQuit) => {
  if (!isTrustedSender(event) || !mainWindow || event.sender !== mainWindow.webContents || !closeRequestPending) return false;
  closeRequestPending = false;
  clearCloseFallback();
  if (shouldQuit === true) {
    allowQuit = true;
    app.quit();
  } else {
    showWindow();
  }
  return true;
});
ipcMain.on('gamestats:close-confirmation-ready', event => {
  if (!isTrustedSender(event) || !mainWindow || event.sender !== mainWindow.webContents || !closeRequestPending) return;
  clearCloseFallback();
});
ipcMain.on('gamestats:renderer-ready',event=>{
  if(!mainWindow || event.sender!==mainWindow.webContents || !isTrustedSender(event) || startupFailed)return;
  rendererReady=true;
  progress(90,'Finishing startup…');
  finishStartup();
});
ipcMain.on('gamestats:startup-retry',event=>{
  if(!splashWindow || event.sender!==splashWindow.webContents || !startupFailed)return;
  startMainWindow();
});
async function createWindow() {
  splashWindow=new BrowserWindow({
    width:720,height:420,resizable:false,show:false,title:'gamestat.eu',backgroundColor:'#101214',autoHideMenuBar:true,
    icon:app.isPackaged?path.join(process.resourcesPath,'app-icon.ico'):path.join(__dirname,'..','..','installer','icon.ico'),
    webPreferences:{preload:path.join(__dirname,'splash-preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true},
  });
  splashWindow.on('close',()=>{if(!startupReady){allowQuit=true;app.quit();}});
  splashWindow.on('closed',()=>{splashWindow=null;});
  await splashWindow.loadFile(path.join(__dirname,'splash.html'));
  splashWindow.show();
  progress(5,'Starting application…');
  startMainWindow();
}
if (!hasSingleInstanceLock) {
  app.quit();
} else {
app.on('second-instance', (_event, commandLine) => handleSecondInstance(commandLine));
app.on('open-url', (event, url) => { if (parseSteamReturnLink(url)) { event.preventDefault(); handleSteamReturn(url); } });
app.whenReady().then(()=>{
  const startupReturn = process.argv.find(value => parseSteamReturnLink(value));
  if (startupReturn) pendingSteamReturn = parseSteamReturnLink(startupReturn);
  app.setAsDefaultProtocolClient('gamestats');
  const iconPath=app.isPackaged?path.join(process.resourcesPath,'app-icon.ico'):path.join(__dirname,'..','..','installer','icon.ico');
  tray=new Tray(iconPath);
  tray.setToolTip('gamestat.eu');
  tray.setContextMenu(Menu.buildFromTemplate([{label:'Open gamestat.eu',click:showWindow},{type:'separator'},{label:'Quit',click:()=>{allowQuit=true;app.quit();}}]));
  tray.on('click',showWindow);
  return createWindow();
}).catch(error=>{console.error('gamestats.eu could not start:',error);app.quit();});

app.on('before-quit', () => { allowQuit = true; localServer?.close(); });
app.on('window-all-closed', () => { if (allowQuit) app.quit(); });
}
