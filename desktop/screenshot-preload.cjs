const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('screenClip',{ready:()=>ipcRenderer.invoke('screenshot-ready'),copy:rect=>ipcRenderer.invoke('screenshot-copy',rect),cancel:()=>ipcRenderer.invoke('screenshot-cancel')});
