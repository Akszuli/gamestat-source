const { contextBridge, ipcRenderer } = require('electron');
let pendingSteamAuthResult = null;
const steamAuthListeners = new Set();

ipcRenderer.on('gamestats:steam-auth-result', (_event, result) => {
  if (!result || (result.status !== 'connected' && result.status !== 'error')) return;
  if (steamAuthListeners.size) {
    pendingSteamAuthResult = null;
    for (const listener of steamAuthListeners) listener(result);
  } else {
    pendingSteamAuthResult = result;
  }
});

contextBridge.exposeInMainWorld('gameStatsDesktop', {
  notifyReady: () => ipcRenderer.send('gamestats:renderer-ready'),
  openWebsiteAuth: (mode) => ipcRenderer.invoke('gamestats:open-website-auth', mode),
  openSteamAuth: (url) => ipcRenderer.invoke('gamestats:open-steam-auth', url),
  getLocalStatus: () => ipcRenderer.invoke('gamestats:get-local-status'),
  parseLocalReplay: (request) => ipcRenderer.invoke('gamestats:parse-local-replay', request),
  markReplayProcessed: (hash) => ipcRenderer.invoke('gamestats:mark-replay-processed', hash),
  fetchRecentValveMatch: (steamId64, options) => ipcRenderer.invoke('gamestats:fetch-recent-valve-match', steamId64, options),
  markValveMatchProcessed: (request) => ipcRenderer.invoke('gamestats:mark-valve-match-processed', request),
  onSteamAuthResult: (listener) => {
    steamAuthListeners.add(listener);
    if (pendingSteamAuthResult) {
      const result = pendingSteamAuthResult;
      pendingSteamAuthResult = null;
      queueMicrotask(() => { if (steamAuthListeners.has(listener)) listener(result); });
    }
    return () => steamAuthListeners.delete(listener);
  },
  onGsiStatus: (listener) => {
    const handler = (_event, status) => listener(status);
    ipcRenderer.on('gamestats:gsi-status', handler);
    return () => ipcRenderer.removeListener('gamestats:gsi-status', handler);
  },
});
