const $=id=>document.getElementById(id);let paper=null;
const status=s=>$('status').textContent=s;
const save=(blob,name)=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);};
const filename=s=>s.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100)||'试卷';
$('expand').onclick=async()=>{try{status('正在查找明确标注的答案按钮…');const [tab]=await chrome.tabs.query({active:true,currentWindow:true});const [r]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:async()=>{
 if(location.hostname!=='zujuan.xkw.com')throw new Error('请在组卷网试题页面使用');let clicked=0;
 const buttons=[...document.querySelectorAll('a,button,[role="button"]')].filter(e=>/^(查看答案|显示答案|展开答案|查看解析|答案解析|查看答案与解析)$/.test(e.innerText.trim())&&e.getClientRects().length);
 for(const button of buttons){if(!button.isConnected)continue;button.click();clicked++;await new Promise(resolve=>setTimeout(resolve,350));if(document.querySelector('[role="dialog"],.layui-layer'))break;}
 return clicked;
 }});status(r.result?`已点击 ${r.result} 个答案按钮。请确认页面答案已加载，再点击“读取当前页面”。`:'页面没有识别到明确标注的答案按钮。请在网页中手动点击题目展开答案，再读取；本版不会盲点题干。');}catch(e){status('展开失败：'+e.message);}};
$('read').onclick=async()=>{try{
 status('正在读取当前页面…');const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 const results=await chrome.scripting.executeScript({target:{tabId:tab.id},func:extractPaper});const next=results[0]?.result;
 if(!next?.questions?.length)throw new Error('未识别到题目。请确认打开的是组卷预览页；本版暂不支持所有题库页面。');
 // Preserve already collected answers only for the identical question content.
 if(paper?.version===next.version&&paper?.url===next.url)for(const q of next.questions){const old=paper.questions.find(p=>p.number===q.number&&JSON.stringify(p.body)===JSON.stringify(q.body));if(!q.answer.length&&old?.answer.length)q.answer=old.answer;}
 paper=next;await chrome.storage.local.set({paper});show();
 }catch(e){status('读取失败：'+e.message);}};
function show(){const n=paper.questions.length,answered=paper.questions.filter(q=>q.answer.some(t=>t.image||t.text?.trim())).length,expected=Number($('expected').value);const nums=paper.questions.map(q=>q.number),missing=Array.from({length:expected||Math.max(...nums)},(_,i)=>i+1).filter(i=>!nums.includes(i));
 status(`已读取 ${n} 题，含答案 ${answered} 题`+(expected&&n!==expected?`\n注意：预计 ${expected} 题，数量不一致。`:'')+(missing.length?'\n缺少题号：'+missing.join('、'):''));
 $('summary').textContent=paper.warnings.join('\n')+'\n'+paper.questions.map(q=>`第${q.number}题  ${q.body.filter(t=>t.image).length}张图片  ${q.answer.length?'已采集答案':'未采集答案'}`).join('\n');
 for(const id of ['questions','answers','backup'])$(id).disabled=false;
}
$('expected').onchange=()=>paper&&show();
$('images').onclick=async()=>{try{const ok=await chrome.permissions.request({origins:['https://*.xkw.com/*','https://*.zxxk.com/*']});status(ok?'已允许读取学科网图片，可继续导出。':'未授权图片访问；无法获取的图片会被标记。');}catch(e){status(e.message);}};
async function resolveImage(t){
 const url=new URL(t.image);if(url.protocol!=='data:'&&!(url.protocol==='https:'&&/(^|\.)(xkw|zxxk)\.com$/.test(url.hostname)))throw new Error('图片域名暂不支持');
 const response=await fetch(t.image,{credentials:'omit',signal:AbortSignal.timeout(15000)});if(!response.ok)throw new Error('HTTP '+response.status);
 return PaperImages.imageToPng(await response.blob(),t);
}
async function exportWord(mode){if(!paper)return;for(const id of ['read','questions','answers'])$(id).disabled=true;try{status('正在制作 Word，下载图片期间请保持窗口打开…');const result=await PaperDocx.buildDocx({...paper,exportTitle:$('title').value.trim()||'期中考试'},mode,resolveImage);const base=filename($('title').value)+(mode==='answers'?'_答案解析':'_试题');save(result.blob,base+'.docx');status('已生成 Word。'+(result.warnings.length?`\n有 ${result.warnings.length} 处图片未获取，已在文档中标记，详见检查报告。`:'\n图片处理完成。')+'\n请在 Word 或 WPS 中检查排版。');save(new Blob([JSON.stringify({questionCount:paper.questions.length,missingAnswers:paper.questions.filter(q=>!q.answer.length).map(q=>q.number),warnings:[...paper.warnings,...result.warnings]},null,2)],{type:'application/json'}),base+'_检查报告.json');}catch(e){status('导出失败：'+e.message);}finally{for(const id of ['read','questions','answers'])$(id).disabled=false;}}
$('questions').onclick=()=>exportWord('questions');$('answers').onclick=()=>exportWord('answers');$('backup').onclick=()=>paper&&save(new Blob([JSON.stringify(paper,null,2)],{type:'application/json'}),'试题采集备份.json');
chrome.storage.local.get('paper').then(data=>{if(data.paper){paper=data.paper;show();status('已恢复上次采集。请点击读取，核对当前页面。');}});
chrome.storage.local.get('workshopCode').then(data=>{$('workshopCode').value=data.workshopCode||'';});
$('sendWorkshop').onclick=async()=>{
 const code=$('workshopCode').value.trim();if(!paper){status('请先读取当前页面');return;}if(!/^\d{6}$/.test(code)){status('请填写软件右上角的六位连接码');return;}
 try{const ok=await chrome.permissions.request({origins:['http://127.0.0.1/*']});if(!ok){status('需要允许连接本机试卷工坊');return;}await chrome.storage.local.set({workshopCode:code});$('sendWorkshop').disabled=true;status('正在发送并下载公式配图，请保持窗口打开…');
 const r=await fetch('http://127.0.0.1:18746/api/import',{method:'POST',headers:{'Content-Type':'application/json','X-Workshop-Code':code},body:JSON.stringify({...paper,exportTitle:$('title').value}),signal:AbortSignal.timeout(180000)});const data=await r.json();if(!r.ok)throw new Error(data.error||'发送失败');status(`已导入 ${data.count} 题。请到软件左侧“我的试卷”打开。`+(data.warnings?.length?`\n${data.warnings.length} 个资源未成功获取，请在软件中核对。`:''));
 }catch(e){status('发送失败：'+e.message+'。请先启动试卷工坊并核对连接码。');}finally{$('sendWorkshop').disabled=false;}
};
