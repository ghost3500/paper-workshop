const {BrowserWindow,desktopCapturer,screen,clipboard,ClipboardItem,nativeImage,ipcMain}=require('electron'),path=require('path');
function installScreenshots(getEditor){
 let state=null,starting=false;
 function finish(result){const current=state;if(!current)return;state=null;current.image=null;if(!current.window.isDestroyed())current.window.destroy();current.resolve(result);}
 ipcMain.handle('quick-screenshot',async event=>{
  const editor=getEditor();if(event.sender!==editor?.webContents)throw new Error('只允许从软件窗口启动截图');
  if(state){state.window.focus();return{pending:true};}if(starting)return{pending:true};starting=true;
  try{
   const display=screen.getDisplayMatching(editor.getBounds()),size=display.size;
   const sources=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:Math.round(size.width*display.scaleFactor),height:Math.round(size.height*display.scaleFactor)}});
   const source=sources.find(s=>String(s.display_id)===String(display.id));if(!source||source.thumbnail.isEmpty())throw new Error('未能获取当前屏幕，请检查屏幕录制权限后重试');
   // Normalize to a single 1x PNG representation; crop coordinates then refer
   // to actual pixels, regardless of Windows display scaling.
   const image=nativeImage.createFromBuffer(source.thumbnail.toPNG());
   const overlay=new BrowserWindow({...display.bounds,show:false,frame:false,thickFrame:false,fullscreen:true,skipTaskbar:true,alwaysOnTop:true,resizable:false,movable:false,backgroundColor:'#000000',title:'试卷工坊 快捷截图',webPreferences:{preload:path.join(__dirname,'screenshot-preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true}});
   overlay.setAlwaysOnTop(true,'screen-saver');overlay.setMenu(null);
   const result=new Promise(resolve=>{state={window:overlay,image,resolve};});
   overlay.on('closed',()=>{if(state?.window===overlay&&!state.copying)finish({canceled:true});});
   overlay.webContents.setWindowOpenHandler(()=>({action:'deny'}));overlay.webContents.on('will-navigate',e=>e.preventDefault());
   try{await overlay.loadFile(path.join(__dirname,'screenshot.html'));if(state?.window===overlay){overlay.show();overlay.focus();}}catch(e){finish({canceled:true});throw e;}
   return await result;
  }finally{starting=false;}
 });
 const current=event=>{if(!state||event.sender!==state.window.webContents)throw new Error('无效截图窗口');return state;};
 ipcMain.handle('screenshot-ready',event=>{const s=current(event);return{image:s.image.toDataURL()};});
 ipcMain.handle('screenshot-cancel',event=>{if(current(event).copying)return false;finish({canceled:true});return true;});
 ipcMain.handle('screenshot-copy',async(event,rect)=>{
  const s=current(event),values=['x','y','width','height','viewportWidth','viewportHeight'];if(!rect||values.some(k=>!Number.isFinite(rect[k])))throw new Error('无效截图区域');
  const {width:iw,height:ih}=s.image.getSize();if(rect.viewportWidth<=0||rect.viewportHeight<=0||rect.width<3||rect.height<3)throw new Error('请选择至少3像素的截图区域');
  const x=Math.max(0,Math.min(iw-1,Math.round(rect.x/rect.viewportWidth*iw))),y=Math.max(0,Math.min(ih-1,Math.round(rect.y/rect.viewportHeight*ih)));
  const width=Math.max(1,Math.min(iw-x,Math.round(rect.width/rect.viewportWidth*iw))),height=Math.max(1,Math.min(ih-y,Math.round(rect.height/rect.viewportHeight*ih)));
  const image=s.image.crop({x,y,width,height});s.copying=true;
  try{
   // Keep the persistent editor as the clipboard owner. On Windows, writing
   // while the temporary overlay owns focus can lose the image on its close.
   s.window.hide();const editor=getEditor();if(editor&&!editor.isDestroyed()){editor.show();editor.focus();editor.webContents.focus();}
   await new Promise(resolve=>setTimeout(resolve,80));
   // Electron 45 exposes the async ClipboardItem API, not writeImage().
   // Wait for the real OS write before reporting success or closing the overlay.
   let written=false,lastError;
   for(let attempt=0;attempt<4&&!written;attempt++){
    try{
     if(typeof ClipboardItem==='function')await clipboard.write([new ClipboardItem({'image/png':new Blob([new Uint8Array(image.toPNG())],{type:'image/png'})})]);
     else if(typeof clipboard.writeImage==='function')await clipboard.writeImage(image);
     else throw new Error('当前运行时不支持图片剪贴板，请重新解压完整便携版');
     written=true;
    }catch(error){lastError=error;if(attempt<3)await new Promise(resolve=>setTimeout(resolve,100*(attempt+1)));}
   }
   if(!written)throw lastError;
   finish({copied:true,width,height});return true;
  }catch(error){s.copying=false;if(s.window.isDestroyed())finish({error:error.message});else{s.window.show();s.window.focus();}throw error;}
 });
 return{close:()=>finish({canceled:true})};
}
module.exports={installScreenshots};
