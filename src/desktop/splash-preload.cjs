const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('splashApi',{
  onProgress:listener=>{
    const handler=(_event,progress)=>listener(progress);
    ipcRenderer.on('gamestats:startup-progress',handler);
    return ()=>ipcRenderer.removeListener('gamestats:startup-progress',handler);
  },
  retry:()=>ipcRenderer.send('gamestats:startup-retry'),
});
