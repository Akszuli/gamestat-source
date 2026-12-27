const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gameStatsDesktop', {
  notifyReady: () => ipcRenderer.send('gamestats:renderer-ready'),
  openWebsiteAuth: (mode) => ipcRenderer.invoke('gamestats:open-website-auth', mode),
  openSteamAuth: (url) => ipcRenderer.invoke('gamestats:open-steam-auth', url),
  getLocalStatus: () => ipcRenderer.invoke('gamestats:get-local-status'),
  parseLocalReplay: (request) => ipcRenderer.invoke('gamestats:parse-local-replay', request),
  markReplayProcessed: (hash) => ipcRenderer.invoke('gamestats:mark-replay-processed', hash),
  fetchRecentValveMatch: (steamId64) => ipcRenderer.invoke('gamestats:fetch-recent-valve-match', steamId64),
  markValveMatchProcessed: (request) => ipcRenderer.invoke('gamestats:mark-valve-match-processed', request),
  onGsiStatus: (listener) => {
    const handler = (_event, status) => listener(status);
    ipcRenderer.on('gamestats:gsi-status', handler);
    return () => ipcRenderer.removeListener('gamestats:gsi-status', handler);
  },
});
