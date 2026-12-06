const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('desktop',{
 version:'0.8.8',
 copyContactEmail:()=>ipcRenderer.invoke('contact-copy-email'),
 openContactMail:()=>ipcRenderer.invoke('contact-open-mail'),
 screenshot:()=>ipcRenderer.invoke('quick-screenshot'),
 saveFile:payload=>ipcRenderer.invoke('save-file',payload),
 openBrowser:url=>ipcRenderer.invoke('browser-open',url),
 closeBrowser:()=>ipcRenderer.invoke('browser-close'),
 navigate:url=>ipcRenderer.invoke('browser-navigate',url),
 back:()=>ipcRenderer.invoke('browser-back'),forward:()=>ipcRenderer.invoke('browser-forward'),
 capture:()=>ipcRenderer.invoke('browser-capture'),
 onStatus:cb=>ipcRenderer.on('browser-status',(_e,data)=>cb(data))
});
