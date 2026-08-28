const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('teatriAPI', {
  scrape: (teatro, dataStr) => ipcRenderer.invoke('scrape-teatro', { teatro, dataStr })
});
