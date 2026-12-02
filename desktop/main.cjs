const {app,BrowserWindow,WebContentsView,ipcMain,dialog,Menu,clipboard,shell}=require('electron'),path=require('path'),fs=require('fs');
const installed=fs.existsSync(path.resolve(__dirname,'../../../../server.cjs'));const ROOT=installed?path.resolve(__dirname,'../../../..'):path.resolve(__dirname,'..');
app.setPath('userData',path.join(process.env.WORKSHOP_TEST_DATA||path.join(ROOT,'data'),'browser-profile'));
if(!app.requestSingleInstanceLock())app.quit();else{
let win,view,api,browserVisible=false,activePopup=null;const views=[],popups=[],closingPopups=new WeakSet();
const screenshotService=require('./screenshot.cjs').installScreenshots(()=>win);
process.argv.push('--no-open');
const PORT=Number(process.env.WORKSHOP_TEST_PORT)||18746;
const BASE='http://127.0.0.1:'+PORT;const allow=u=>{try{return new URL(u).protocol==='https:';}catch{return false;}};
function status(data){if(win&&!win.isDestroyed())win.webContents.send('browser-status',data);}
function bounds(){if(!view||!win||!browserVisible)return;const [w,h]=win.getContentSize();view.setBounds({x:215,y:152,width:Math.max(400,w-215),height:Math.max(200,h-152)});}
function activate(next){if(view&&browserVisible&&view!==next)win.contentView.removeChildView(view);view=next;if(!win.contentView.children.includes(view))win.contentView.addChildView(view);browserVisible=true;bounds();status({url:view.webContents.getURL(),browserOpen:true});}
// Returning to the editor must not destroy the generator/opener/sessionStorage.
function close(){if(view&&browserVisible)win.contentView.removeChildView(view);for(const child of popups)if(!child.isDestroyed())child.hide();browserVisible=false;status({closed:true});}
function destroyPopup(child){
 if(!child||child.isDestroyed()||closingPopups.has(child))return;
 closingPopups.add(child);
 // Leave the native close / capture callback before destroying its window.
 setImmediate(()=>{if(!child.isDestroyed())child.destroy();});
}
function finishCapture(data){
 if(view&&browserVisible)win.contentView.removeChildView(view);
 browserVisible=false;
 // Completed previews are disposed, not merely hidden as owned native windows.
 // The generator WebContentsView and its temporary session stay alive.
 const completed=[...popups];activePopup=null;
 status({closed:true,importedId:data.id,count:data.count,warnings:data.warnings});
 win.show();win.focus();
 for(const child of completed)destroyPopup(child);
}
function wirePopupSource(contents){
 contents.setWindowOpenHandler(details=>{
  if(!allow(details.url)&&details.url!=='about:blank')return{action:'deny'};
  // Let Chromium/Electron create the real child window. This preserves all POST,
  // opener and sessionStorage semantics, including synchronous about:blank writes.
  return{action:'allow',overrideBrowserWindowOptions:{width:1250,height:880,autoHideMenuBar:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,partition:'persist:question-browser'}}};
 });
 contents.on('did-create-window',child=>{
  popups.push(child);activePopup=child;wirePopupSource(child.webContents);
  // A website's beforeunload must not trap a teacher in a preview window.
  // The generator remains alive in its separate view; only this child is closed.
  child.on('close',event=>{event.preventDefault();destroyPopup(child);});
  child.setMenu(Menu.buildFromTemplate([{label:'试卷工坊',submenu:[{label:'读取当前试题并返回编辑',accelerator:'Ctrl+Shift+I',click:()=>captureWebContents(child.webContents).catch(e=>{status({error:e.message});if(!child.isDestroyed())dialog.showMessageBox(child,{type:'info',message:'暂未读取到题目',detail:e.message});})},{label:'返回编辑 保留本页',click:()=>{close();win.show();win.focus();}},{type:'separator'},{label:'关闭此预览窗口',accelerator:'Ctrl+W',click:()=>destroyPopup(child)}]}]));
  child.on('focus',()=>activePopup=child);child.webContents.on('did-navigate',(_e,url)=>status({url}));
  child.on('closed',()=>{const index=popups.indexOf(child);if(index>=0)popups.splice(index,1);if(activePopup===child)activePopup=[...popups].reverse().find(p=>!p.isDestroyed())||null;if(win&&!win.isDestroyed()){status({url:activePopup?.webContents.getURL()||view?.webContents.getURL()||'',message:'预览窗口已关闭，生成页面仍然保留'});win.show();win.focus();}});
 });
}
function createView(options={}){
 const next=new WebContentsView({webPreferences:{...options.webPreferences,nodeIntegration:false,contextIsolation:true,sandbox:true,partition:'persist:question-browser'}});views.push(next);activate(next);
 next.webContents.session.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
 const notify=url=>{if(view===next)status({url});};
 next.webContents.on('did-navigate',(_e,url)=>notify(url));next.webContents.on('did-navigate-in-page',(_e,url)=>notify(url));next.webContents.on('did-fail-load',(_e,code,desc)=>{if(code!==-3&&view===next)status({error:'页面加载失败：'+desc});});
 wirePopupSource(next.webContents);
 next.webContents.on('will-navigate',(e,url)=>{if(!allow(url)&&url!=='about:blank')e.preventDefault();});
 return next;
}
ipcMain.handle('browser-open',async(_e,url)=>{if(view&&!view.webContents.isDestroyed()){activate(view);if(activePopup&&!activePopup.isDestroyed()){activePopup.show();activePopup.focus();}return true;}if(!allow(url))throw new Error('请输入 HTTPS 网址');await createView().webContents.loadURL(url);return true;});
ipcMain.handle('browser-close',()=>close());ipcMain.handle('browser-navigate',async(_e,url)=>{if(!allow(url))throw new Error('仅支持 HTTPS 页面');if(activePopup&&!activePopup.isDestroyed())activePopup.hide();activePopup=null;if(!view)createView();activate(view);await view.webContents.loadURL(url);});
ipcMain.handle('browser-back',()=>{if(view?.webContents.navigationHistory.canGoBack())view.webContents.navigationHistory.goBack();else{const i=views.indexOf(view);if(i>0)activate(views[i-1]);}});ipcMain.handle('browser-forward',()=>{if(view?.webContents.navigationHistory.canGoForward())view.webContents.navigationHistory.goForward();else{const i=views.indexOf(view);if(i>=0&&i<views.length-1)activate(views[i+1]);}});
let capturePromise=null;
function captureWebContents(contents){if(capturePromise)return capturePromise;capturePromise=performCapture(contents).finally(()=>{capturePromise=null;});return capturePromise;}
async function performCapture(contents){
 if(!contents||contents.isDestroyed())throw new Error('请先打开试题页面');const url=contents.getURL();if(new URL(url).hostname!=='zujuan.xkw.com')throw new Error('当前仅支持读取组卷网 zujuan.xkw.com 的试题页');
 status({message:'正在读取当前页面，请保持试题已加载…'});const script=fs.readFileSync(path.join(ROOT,'browser-extension','extract.js'),'utf8');const paper=await contents.executeJavaScript('(()=>{'+script+';return extractPaper();})()',true);if(!paper.questions?.length)throw new Error('当前页面没有识别到题目，请先进入组卷预览页');
 status({message:`已读取 ${paper.questions.length} 题，正在下载公式与配图…`});const res=await fetch(BASE+'/api/import',{method:'POST',headers:{'Content-Type':'application/json','X-Workshop-Code':api.getPairCode()},body:JSON.stringify(paper),signal:AbortSignal.timeout(240000)});const data=await res.json();if(!res.ok)throw new Error(data.error||'导入失败');finishCapture(data);return data;
}
ipcMain.handle('browser-capture',()=>captureWebContents(activePopup&&!activePopup.isDestroyed()?activePopup.webContents:view?.webContents));
app.on('second-instance',()=>{win?.show();win?.focus();});
ipcMain.handle('contact-copy-email',async event=>{if(event.sender!==win?.webContents)throw new Error('仅允许软件窗口操作');await clipboard.writeText('moonlight000@163.com');return true;});
ipcMain.handle('contact-open-mail',async event=>{if(event.sender!==win?.webContents)throw new Error('仅允许软件窗口操作');await shell.openExternal('mailto:moonlight000@163.com');return true;});
ipcMain.handle('save-file',async(event,payload)=>{
 if(event.sender!==win?.webContents)throw new Error('仅允许软件编辑窗口保存文件');
 const name=path.basename(String(payload?.name||'试卷.pdf')).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_'),extension=path.extname(name).slice(1).toLowerCase();
 if(!['pdf','docx','json'].includes(extension))throw new Error('不支持的导出格式');
 if(!payload.bytes||payload.bytes.byteLength>256*1024*1024)throw new Error('导出文件过大或为空');
 const result=await dialog.showSaveDialog(win,{title:'选择导出位置',defaultPath:path.join(app.getPath('desktop'),name),filters:[{name:{pdf:'PDF 文档',docx:'Word 文档',json:'试卷工程 JSON'}[extension],extensions:[extension]}]});
 if(result.canceled||!result.filePath)return{canceled:true};
 await fs.promises.writeFile(result.filePath,Buffer.from(payload.bytes));return{canceled:false,filePath:result.filePath};
});
app.whenReady().then(async()=>{
 api=require(path.join(ROOT,'server.cjs'));api.server.once('error',e=>{dialog.showErrorBox('本地服务未能启动',e.code==='EADDRINUSE'?'18746 端口已被占用，请关闭之前的试卷工坊后台进程后重试。':e.message);app.quit();});win=new BrowserWindow({width:1540,height:1020,minWidth:1250,minHeight:780,title:'试卷工坊',icon:path.join(ROOT,'public','icon.png'),autoHideMenuBar:true,backgroundColor:'#f3f5f8',webPreferences:{preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true}});
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',(e,url)=>{if(new URL(url).origin!==BASE)e.preventDefault();});win.on('resize',bounds);let closing=false;win.on('close',e=>{if(closing)return;e.preventDefault();closing=true;win.webContents.executeJavaScript('(async()=>{if(typeof editing!=="undefined"&&editing>=0)applyQuestion(false);if(typeof persist==="function")await persist();})()').catch(()=>{}).finally(()=>win?.destroy());});win.on('closed',()=>{screenshotService.close();for(const v of views)if(!v.webContents.isDestroyed())v.webContents.close();win=null;app.quit();});
 for(let i=0;i<30;i++){try{await fetch(BASE);break;}catch{await new Promise(r=>setTimeout(r,100));}}await win.loadURL(BASE);
}).catch(e=>{dialog.showErrorBox('启动失败',e.message);app.quit();});
app.on('window-all-closed',()=>app.quit());
}
