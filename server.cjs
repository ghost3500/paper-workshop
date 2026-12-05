const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),{spawn}=require('child_process');
const ROOT=__dirname,DATA=process.env.WORKSHOP_TEST_DATA||path.join(ROOT,'data'),PROJECTS=path.join(DATA,'projects'),PORT=Number(process.env.WORKSHOP_TEST_PORT)||18746;
fs.mkdirSync(PROJECTS,{recursive:true});
const settingFile=path.join(DATA,'settings.json');let settings;
try{settings=JSON.parse(fs.readFileSync(settingFile,'utf8'));}catch{settings={pairCode:String(crypto.randomInt(100000,1000000))};fs.writeFileSync(settingFile,JSON.stringify(settings));}
const TOKEN=crypto.randomBytes(24).toString('hex'),jobs=new Map();
const libraryFile=path.join(DATA,'library.json');let library={};try{library=JSON.parse(fs.readFileSync(libraryFile,'utf8'));}catch{}
function writeLibrary(){const temp=libraryFile+'.tmp';fs.writeFileSync(temp,JSON.stringify(library));fs.renameSync(temp,libraryFile);}

const edge=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean).map(p=>path.join(p,'Microsoft','Edge','Application','msedge.exe')).find(p=>fs.existsSync(p));
const cleanName=s=>String(s||'试卷').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,90);
const safeId=s=>/^[a-f0-9-]{36}$/.test(s||'');
function reply(res,status,data,type='application/json; charset=utf-8'){res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(type.startsWith('application/json')?JSON.stringify(data):data);}
async function readBody(req){let n=0,chunks=[];for await(const c of req){n+=c.length;if(n>80*1024*1024)throw new Error('数据超过80MB，请分批导入');chunks.push(c);}return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');}
function saveProject(p){if(!safeId(p.id))p.id=crypto.randomUUID();p.updatedAt=new Date().toISOString();fs.writeFileSync(path.join(PROJECTS,p.id+'.json'),JSON.stringify(p));return p;}
function allProjects(trash=false){return fs.readdirSync(PROJECTS).filter(n=>n.endsWith('.json')).map(n=>{try{const p=JSON.parse(fs.readFileSync(path.join(PROJECTS,n))),meta=library[p.id]||{};return{id:p.id,title:p.settings?.title||p.title||'未命名试卷',count:p.questions?.length||0,updatedAt:p.updatedAt,favorite:!!meta.favorite,pinned:!!meta.pinned,deletedAt:meta.deletedAt||null,pinnedAt:meta.pinnedAt||''};}catch{return null;}}).filter(p=>p&&!!p.deletedAt===trash).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||(a.pinned&&b.pinned?b.pinnedAt.localeCompare(a.pinnedAt):0)||b.updatedAt.localeCompare(a.updatedAt));}
const defaults={title:'高一物理期中考试',subtitle:'2026—2027 学年度第一学期',paper:'A4',width:210,height:297,orientation:'portrait',font:'宋体',fontSize:12,lineHeight:1.6,margin:18,gap:10,imageScale:1,infoPosition:'top',fields:['姓名','班级','考号'],notice:'本试卷分选择题和非选择题两部分。请认真审题，规范作答。\n答题前，请将姓名、班级和考号填写清楚。\n考试结束后，请将试卷和答题纸一并交回。',duration:90,total:100,showNumbers:true,answerMode:false,template:'standard',columns:1};
function flattenTokens(ts){return (ts||[]).flatMap(t=>t.table?flattenTokens(t.table.rows.flatMap(r=>r.flatMap(c=>c.tokens||[]))):[t]);}
async function embedAssets(p){const memo=new Map(),failures=[];for(const q of p.questions||[])for(const key of ['body','answer'])for(const t of flattenTokens(q[key])){if(!t.image||t.image.startsWith('data:'))continue;
 const u=new URL(t.image);if(u.protocol!=='https:'||!/(^|\.)(xkw|zxxk)\.com$/.test(u.hostname)){failures.push(t.image);continue;}
 try{if(!memo.has(t.image)){const r=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error('HTTP '+r.status);const b=Buffer.from(await r.arrayBuffer());if(b.length>12*1024*1024)throw new Error('图片过大');const head=b.subarray(0,2048).toString();let type=r.headers.get('content-type')?.split(';')[0]||'image/png';if(/<svg[\s>]/i.test(head))type='image/svg+xml';if(!type.startsWith('image/')){if(b[0]===137)type='image/png';else if(b[0]===255)type='image/jpeg';else throw new Error('非图片响应');}memo.set(t.image,`data:${type};base64,${b.toString('base64')}`);}t.sourceImage=t.image;t.image=memo.get(t.image);}catch(e){t.assetError=e.message;failures.push(t.image+' '+e.message);}}
 p.importWarnings=failures;return p;
}
async function exportProject(project,format){
 if(!edge)throw new Error('未找到 Microsoft Edge，无法生成 PDF 和定版 Word');
 const {chromium}=require('./runtime/playwright-core');let browser;
 try{browser=await chromium.launch({executablePath:edge,headless:true});const page=await browser.newPage({viewport:{width:1500,height:1000},deviceScaleFactor:2});const id=crypto.randomUUID();jobs.set(id,project);
 try{await page.goto(`http://127.0.0.1:${PORT}/?print=${id}#${TOKEN}`);await page.waitForFunction(()=>window.paperReady===true,{timeout:60000});const errors=await page.evaluate(()=>window.exportErrors||[]);if(errors.length)throw new Error('预览存在问题，请先处理：'+errors.join('；'));const dims=await page.evaluate(()=>window.paperDimensions);
 if(format==='pdf'){const bytes=await page.pdf({width:dims.width+'mm',height:dims.height+'mm',printBackground:true,preferCSSPageSize:true,margin:{top:0,right:0,bottom:0,left:0}});return bytes;}
 const screenshots=[];for(const el of await page.locator('.sheet').all())screenshots.push(await el.screenshot({type:'png'}));
 return await page.evaluate(async({images,dims})=>{const file=await window.makeFixedDocx(images,dims);return Array.from(new Uint8Array(await file.arrayBuffer()));},{images:screenshots.map(b=>b.toString('base64')),dims});
 }finally{jobs.delete(id);}
 }finally{await browser?.close();}
}
const server=http.createServer(async(req,res)=>{try{
 const host=req.headers.host;if(host!==`127.0.0.1:${PORT}`&&host!==`localhost:${PORT}`)return reply(res,403,{error:'无效主机'});
 const url=new URL(req.url,`http://127.0.0.1:${PORT}`),route=url.pathname;
 const origin=req.headers.origin||'';if(origin.startsWith('chrome-extension://')&&route==='/api/import'){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Headers','content-type,x-workshop-code');res.setHeader('Access-Control-Allow-Methods','POST,OPTIONS');if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}}
 if(route==='/api/import'&&req.method==='POST'){
  if(req.headers['x-workshop-code']!==settings.pairCode)return reply(res,403,{error:'连接码不正确，请使用软件右上角的六位连接码'});
  const body=await readBody(req);if(!Array.isArray(body.questions)||!body.questions.length)throw new Error('没有题目可导入');const p=await embedAssets({id:crypto.randomUUID(),settings:{...defaults,title:body.exportTitle||body.title?.replace('智能组卷预览','')||defaults.title},questions:body.questions,source:body.url});saveProject(p);return reply(res,200,{id:p.id,count:p.questions.length,warnings:p.importWarnings});
 }
 if(route.startsWith('/api/')){
  if(req.headers['x-workshop-token']!==TOKEN)return reply(res,403,{error:'请从软件窗口访问'});
  if(route==='/api/status')return reply(res,200,{pairCode:settings.pairCode,projects:allProjects(),trash:allProjects(true),defaults});
  if(route==='/api/library'&&req.method==='POST'){
   const body=await readBody(req);if(!safeId(body.id)||!fs.existsSync(path.join(PROJECTS,body.id+'.json')))throw new Error('试卷不存在');
   const meta=library[body.id]||{};if(meta.deletedAt&&body.action!=='restore')throw new Error('请先从回收站恢复试卷');
   if(body.action==='favorite')meta.favorite=!meta.favorite;else if(body.action==='pin'){meta.pinned=!meta.pinned;meta.pinnedAt=meta.pinned?new Date().toISOString():'';}else if(body.action==='delete')meta.deletedAt=new Date().toISOString();else if(body.action==='restore')delete meta.deletedAt;else throw new Error('不支持的试卷操作');
   library[body.id]=meta;writeLibrary();return reply(res,200,{meta,projects:allProjects(),trash:allProjects(true)});
  }
  if(route==='/api/project'&&req.method==='POST'){const p=await readBody(req);if(!Array.isArray(p.questions))throw new Error('工程格式不正确');return reply(res,200,saveProject(p));}
  if(route==='/api/project'&&req.method==='GET'){if(!safeId(url.searchParams.get('id')))throw new Error('工程编号不正确');return reply(res,200,JSON.parse(fs.readFileSync(path.join(PROJECTS,url.searchParams.get('id')+'.json'))));}
  if(route==='/api/job')return reply(res,200,jobs.get(url.searchParams.get('id'))||null);
  if(route==='/api/assets'&&req.method==='POST'){const p=await readBody(req);return reply(res,200,await embedAssets(p));}
  if(route==='/api/printpack'&&req.method==='POST'){
   const {project:p}=await readBody(req);if(!p.answerCard?.entries||p.answerCard.entries.some(e=>e.kind==='unknown'))throw new Error('请先生成答题卡并确认选择题类型');
   // Card settings belong to the same persisted exam, but exporting must never replace the exam settings.
   const cp={...p,documentKind:'answer-card',settings:{...p.answerCard.settings,answerMode:false,subtitle:'',duration:0,total:0,showNumbers:false}};
   saveProject(p);
   const {PDFDocument}=require('./runtime/pdf-lib.cjs');
   const exam=await PDFDocument.load(await exportProject({...p,documentKind:undefined,settings:{...p.settings,answerMode:false}},'pdf'));
   const card=await PDFDocument.load(await exportProject(cp,'pdf'));
   const a=exam.getPage(0).getSize(),b=card.getPage(0).getSize();if(Math.abs(a.width-b.width)>.5||Math.abs(a.height-b.height)>.5)throw new Error('试卷与答题卡纸张尺寸不同，请调整为相同尺寸后合并，或分别导出打印');
   const combined=await PDFDocument.create();for(const page of await combined.copyPages(exam,exam.getPageIndices()))combined.addPage(page);
   if(combined.getPageCount()%2)combined.addPage([a.width,a.height]);
   for(const page of await combined.copyPages(card,card.getPageIndices()))combined.addPage(page);
   if(combined.getPageCount()%2)combined.addPage([b.width,b.height]);
   res.writeHead(200,{'Content-Type':'application/pdf'});return res.end(Buffer.from(await combined.save()));
  }
  if(route==='/api/export'&&req.method==='POST'){const body=await readBody(req);const format=body.format==='pdf'?'pdf':'docx';const p=body.project;if(p.documentKind!=='answer-card')saveProject(p);else if(!p.answerCard?.entries||p.answerCard.entries.some(e=>e.kind==='unknown'))throw new Error('请先确认答题卡的选择题类型');const bytes=await exportProject(p,format);const name=cleanName(p.settings.title)+(p.settings.answerMode?'_答案':'_试题')+'.'+format;res.writeHead(200,{'Content-Type':format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(name)}`});return res.end(Buffer.from(bytes));}
  return reply(res,404,{error:'功能不存在'});
 }
 const map={'/':'index.html','/app.js':'app.js','/style.css':'style.css','/docx.js':'docx.js','/render.js':'render.js','/layout.js':'layout.js','/desktop-ui.js':'desktop-ui.js','/library-ui.js':'library-ui.js','/support-ui.js':'support-ui.js','/clipboard-ui.js':'clipboard-ui.js','/answer-card.js':'answer-card.js','/answer-card-ui.js':'answer-card-ui.js'};const file=map[route];if(!file)return reply(res,404,'Not found','text/plain');let content=fs.readFileSync(path.join(ROOT,'public',file));if(file==='index.html')content=Buffer.from(content.toString().replace('__TOKEN__',TOKEN));reply(res,200,content,{'html':'text/html; charset=utf-8','js':'text/javascript; charset=utf-8','css':'text/css; charset=utf-8'}[file.split('.').pop()]);
}catch(e){reply(res,500,{error:e.message});}});
server.on('error',e=>{if(require.main!==module)return;if(e.code==='EADDRINUSE'){openWindow();}else fs.writeFileSync(path.join(DATA,'error.log'),e.stack);process.exit(e.code==='EADDRINUSE'?0:1);});
function openWindow(){const url=`http://127.0.0.1:${PORT}/`;if(edge)spawn(edge,[`--app=${url}`,'--window-size=1500,1000'],{detached:true,stdio:'ignore',windowsHide:false}).unref();}
server.listen(PORT,'127.0.0.1',()=>{console.log('试卷工坊 http://127.0.0.1:'+PORT);if(!process.argv.includes('--no-open'))openWindow();});
module.exports={getPairCode:()=>settings.pairCode,server};
