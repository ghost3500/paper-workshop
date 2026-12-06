(function(scope){
'use strict';
const R=scope.WorkshopRender,L=scope.WorkshopLayout,esc=R.esc;
const labels={single:'单选题',multiple:'多选题',unknown:'选择题 待确认',fill:'填空题',experiment:'实验题',essay:'解答题',composition:'作文',draw:'作图题',skip:'不在答题卡作答',text:'自定义内容'};
const cleanText=html=>{const e=document.createElement('div');e.innerHTML=R.sanitize(html||'');return e.textContent;};
function infer(q){
 const explicit=[q.kind,q.questionType,q.type].filter(Boolean).join(' ');
 const named=value=>{
  const text=String(value).trim().replace(/^[一二三四五六七八九十百\dⅠⅡⅢIVX]+[、.．:：\s]+/u,'').replace(/^(?:题型|类型)\s*[:：]\s*/, '').replace(/[（(].*?[)）]/g,'').trim();
  if(['single','multiple','fill','experiment','essay','composition','draw'].includes(text))return text;
  // Composition requires a dedicated type label, never a word in the stem or a broad mixed section.
  if(/^(?:作文(?:题|写作)?|写作(?:题)?|习作(?:题)?|材料作文|命题作文|半命题作文|话题作文|应用文写作|书面表达|读后续写|概要写作|Writing|Composition|Essay writing)$/i.test(text))return 'composition';
  if(/多项选择|多选|不定项|multiple[ -]?choice.*multiple/i.test(text))return 'multiple';
  if(/单项选择|单选|完形填空|七选五|六选五|听力选择|阅读选择|阅读理解|cloze|reading comprehension|single[ -]?choice/i.test(text))return 'single';
  if(/语法填空|短文填空|选词填空|单词拼写|词汇运用|适当形式|语篇填空|填空|gap[ -]?fill|fill in|spelling/i.test(text))return 'fill';
  if(/实验/.test(text))return 'experiment';if(/作图|绘图/.test(text))return 'draw';
  if(/解答|计算|证明|综合|阅读|翻译|改错|任务型|简答|补全|匹配|排序|听力|语法|词汇|reading|translation|listening|matching/i.test(text))return 'essay';
  return null;
 };
 const kind=[q.kind,q.questionType,q.type].filter(Boolean).map(named).find(Boolean);if(kind&&!(kind==='single'&&/阅读理解|reading comprehension/i.test(explicit)&&!L.splitOptions(R.bodyTokens(q))))return{kind,source:'网页题型：'+explicit};
 const body=R.bodyTokens(q),text=body.map(t=>t.text||'').join(''),parts=L.splitOptions(body);

 if((/选择题/.test(explicit)&&!parts)||(parts&&!parts.tail.length&&!/[（(][1１][）)]/.test(parts.stem.map(t=>t.text||'').join('')))){
  // Only use the explicit answer prefix, never letters appearing in an explanation.
  const ans=(q.answerHtml?cleanText(q.answerHtml):(q.answer||[]).map(t=>t.text||'').join('')).trim();
  const match=ans.match(/^(?:【?答案】?\s*[:：]?\s*)?([A-H]{1,8})(?=$|[。．、\s])/);
  return{kind:match?(new Set(match[1]).size>1?'multiple':'single'):'unknown',source:match?'由答案辅助识别，请核对':'网页未读到明确的单选或多选标签'};
 }
 if(/画出|作图|绘出/.test(text))return{kind:'draw',source:'由题干辅助识别，请核对'};
 if(/实验|测量|测定/.test(text))return{kind:'experiment',source:'由题干辅助识别，请核对'};
 if(/_{2,}|＿{2,}|﹍|（\s{1,}）/.test(text)&&!parts)return{kind:'fill',source:'由题干辅助识别，请核对'};
 return{kind:'essay',source:'未读取到明确题型，暂按解答题预留空间'};
}
function sync(p){
 if(!p.answerCard)p.answerCard={settings:{paper:'A4',orientation:'portrait',width:210,height:297,margin:16,font:'宋体',fontSize:12,lineHeight:1.6,title:p.settings.title+' 答题卡',fields:['姓名','班级','考号'],notice:'请将选择题答案填写在对应题号下方。多选题请写全所有选项字母。\n请在各题指定区域内作答，保持书写清楚。',columns:1,infoPosition:'top',imageScale:1},entries:[]};
 const c=p.answerCard;c.settings.columns??=1;c.settings.columnGap??=10;c.settings.columnLine??=true;c.settings.infoPosition??='top';const old=new Map(c.entries.filter(e=>e.questionId).map(e=>[e.questionId,e])),seen=new Set();
 const entries=p.questions.map((q,i)=>{if(!q.cardId||seen.has(q.cardId))q.cardId=crypto.randomUUID();seen.add(q.cardId);const found=old.get(q.cardId),inferred=infer(q);const text=R.bodyTokens(q).map(t=>t.text||'').join('');const e=found||{id:crypto.randomUUID(),questionId:q.cardId,blankCount:Math.max(1,(text.match(/_{2,}|＿{2,}/g)||[]).length),heightMM:inferred.kind==='fill'?18:60,contentHtml:''};if(!e.manualKind){e.kind=inferred.kind;e.source=inferred.source;}e.number=p.settings.showNumbers===false?(q.number||i+1):i+1;e.score=q.score||0;return e;});
 c.entries=[...entries,...c.entries.filter(e=>!e.questionId)];return c;
}
function asProject(p){const c=sync(p);return{...structuredClone(p),documentKind:'answer-card',exportTitle:c.settings.title,settings:{...structuredClone(c.settings),answerMode:false,subtitle:'',duration:0,total:0,showNumbers:false,template:'simple'},answerCard:structuredClone(c)};}
function fillHtml(e){return e.fillCustom?R.sanitize(e.fillHtml??''):Array.from({length:Math.min(50,Math.max(0,e.blankCount??1))},(_,i)=>`<span>（${i+1}）__________</span>`).join(' ');}
function gridMetrics(e,widthMM){const cols=Math.min(40,Math.max(5,Math.round(+e.gridColumns||20))),rows=Math.min(200,Math.max(1,Math.round(+e.gridRows||40))),cell=Math.min(Math.max(4,+e.gridCellMM||8),widthMM/cols),gap=Math.min(5,Math.max(0,e.gridGapMM??1));return{cols,rows,cell,gap,color:e.gridColor==='red'?'#b34545':'#777777',valid:cell>=4};}
function choiceGroups(entries){const groups=[];for(const e of entries){if(!['single','multiple','unknown'].includes(e.kind))continue;let g=groups.at(-1);if(!g||g.kind!==e.kind||g.entries.length===5){g={kind:e.kind,entries:[]};groups.push(g);}g.entries.push(e);}return groups;}
function tableHtml(g){const cells=g.entries.map(e=>esc(e.number));while(cells.length<5)cells.push('');return'<table class="answer-choice"><tbody><tr><th>题号</th>'+cells.map(n=>'<td>'+n+'</td>').join('')+'</tr><tr><th>答案</th>'+cells.map((_,i)=>'<td'+(i>=g.entries.length?' class="unused"':'')+'></td>').join('')+'</tr></tbody></table>';}
function layoutMetrics(s){const m=L.contentMetrics(s);m.top=m.margin+(s.infoPosition==='top'?22:0);m.contentHeight-=s.infoPosition==='top'?22:0;return m;}
async function render(p,container,{zoom=1,print=false}={}){
 const s=p.settings,c=p.answerCard,mm=96/25.4,d=L.dimensions(s),metrics=layoutMetrics(s),w=metrics.columnWidth*mm,h=metrics.contentHeight*mm,errors=[];
 scope.paperReady=false;scope.exportErrors=[];scope.paperDimensions=d;container.replaceChildren();
 const style=document.getElementById('paperPageRule')||Object.assign(document.createElement('style'),{id:'paperPageRule'});style.textContent=`@page{size:${d.width}mm ${d.height}mm;margin:0}`;if(!style.parentNode)document.head.append(style);
 const seal=s.infoPosition==='left'?await R.createSealPng(s):s.infoPosition==='top'?await R.createTopSealPng(s):null,sealSrc=seal?'data:image/png;base64,'+btoa(Array.from(seal.bytes,b=>String.fromCharCode(b)).join('')):'';
 let sheets=[],content,columns=[],column=0;
 function page(){const wrap=document.createElement('div');wrap.className='page-wrap';wrap.style.cssText=`width:${d.width*mm*zoom}px;height:${d.height*mm*zoom}px`;const sheet=document.createElement('div');sheet.className='sheet answer-sheet';sheet.style.cssText=`width:${d.width}mm;height:${d.height}mm;font-family:'${String(s.font||'宋体').replace(/['<>]/g,'')}';font-size:${+s.fontSize||12}pt;line-height:${+s.lineHeight||1.6};transform:scale(${zoom});transform-origin:top left`;columns=[];column=0;
  for(let i=0;i<metrics.columns;i++){const body=document.createElement('div');body.className='sheet-content';body.dataset.column=i+1;body.style.cssText=`left:${metrics.left+i*(metrics.columnWidth+metrics.gap)}mm;top:${metrics.top}mm;width:${w}px;height:${h}px`;sheet.append(body);columns.push(body);}content=columns[0];
  if(metrics.columns===2&&s.columnLine!==false){const line=document.createElement('div');line.className='column-separator';line.style.cssText=`position:absolute;left:${metrics.left+metrics.columnWidth+metrics.gap/2}mm;top:${metrics.top}mm;height:${metrics.contentHeight}mm;border-left:.6px solid #999`;sheet.append(line);}
  if(seal){const img=document.createElement('img');img.className='seal seal-image';img.alt='考生信息与密封线';img.src=sealSrc;img.style.cssText=`left:${seal.xMM}mm;top:${seal.yMM}mm;width:${seal.widthMM}mm;height:${seal.heightMM}mm`;sheet.append(img);}
  const footer=document.createElement('div');footer.className='paper-footer';sheet.append(footer);wrap.append(sheet);container.append(wrap);sheets.push(sheet);
 }
 function next(){if(column+1<columns.length)content=columns[++column];else page();}
 function fits(){return content.scrollHeight<=h+1;}
 function available(){const last=content.lastElementChild;return h-(last?last.offsetTop+last.offsetHeight:0);}
 async function add(el){content.append(el);await Promise.all([...el.querySelectorAll('img')].map(i=>i.decode().catch(()=>{errors.push('答题卡有图片未能加载');})));await document.fonts.ready;if(!fits()&&content.children.length>1){el.remove();next();content.append(el);}if(!fits()){errors.push('答题卡某段文字或图片超过一栏，请拆分内容或缩小图片');el.style.outline='2px solid #c15335';}return el;}
 const titleOf=e=>!e.questionId?(e.title||labels[e.kind]||'补充内容'):`第 ${e.number} 题　${labels[e.kind]}${e.score?'（'+e.score+'分）':''}`;
 async function continuation(title){const el=document.createElement('div');el.className='answer-block-title';el.textContent=title+'（续）';await add(el);}
 page();const head=document.createElement('div');head.className='paper-header';head.innerHTML=`<div class="paper-title">${esc(s.title)}</div><div class="paper-notice">${esc(s.notice||'')}</div>`;await add(head);
 let last='';for(const g of choiceGroups(c.entries)){const block=document.createElement('div');block.className='answer-choice-group';block.innerHTML=(last!==g.kind?'<h3>'+esc(labels[g.kind])+'（填写字母）</h3>':'')+tableHtml(g);last=g.kind;await add(block);}
 for(const e of c.entries){if(['single','multiple','unknown','skip'].includes(e.kind))continue;
  const title=titleOf(e),block=document.createElement('div');block.className='answer-block';block.dataset.cardEntry=e.id;
  block.innerHTML='<div class="answer-block-title">'+esc(title)+'</div>'+(e.kind==='fill'?`<div class="answer-fill" data-entry="${esc(e.id)}" ${print?'':'contenteditable="true"'}>${fillHtml(e)}</div>`:'')+`<div class="answer-note" data-entry="${esc(e.id)}" ${print?'':'contenteditable="true"'}>${R.sanitize(e.contentHtml||'')}</div>`;
  for(const img of block.querySelectorAll('img')){img.style.width=Math.min(+img.dataset.width||180,w*.9)+'px';img.style.maxWidth='100%';img.style.height='auto';}
  await add(block);
  if(e.kind==='composition'){
   const g=gridMetrics(e,metrics.columnWidth);if(!g.valid){errors.push(`第${e.number}题作文格每格不足4mm，请减少每行格数或增加栏宽`);continue;}
   if(available()<(g.cell+g.gap+5)*mm&&content.children.length>1){block.remove();next();await add(block);}
   for(let row=0;row<g.rows;row++){
    const chunk=document.createElement('div');chunk.className='composition-row';chunk.dataset.gridRow=row+1;chunk.dataset.cardEntry=e.id;chunk.innerHTML=`<table class="composition-grid" style="width:${g.cols*g.cell}mm;--grid-color:${g.color};--grid-cell:${g.cell}mm"><tbody><tr>${Array(g.cols).fill('<td></td>').join('')}</tr></tbody></table>`;chunk.style.marginBottom=g.gap+'mm';
    if(row%5===4){const count=document.createElement('div');count.className='composition-count';count.textContent=(row+1)*g.cols+' 字';chunk.append(count);}
    content.append(chunk);if(!fits()){chunk.remove();next();await continuation(title);content.append(chunk);if(!fits())errors.push('作文格行高超过可用栏高，请调整纸张或格子大小');}
   }
   continue;
  }
  const requested=(+e.heightMM||0)*mm;if(requested<=h-8*mm&&requested>h-block.offsetTop&&content.children.length>1){block.remove();next();await add(block);}let remaining=Math.max(0,requested-block.offsetHeight);
  while(remaining>1){let avail=available();if(avail<8*mm){next();await continuation(title);avail=available();}const take=Math.min(remaining,Math.max(1,avail-2));const blank=document.createElement('div');blank.className='answer-writing-space';blank.dataset.cardEntry=e.id;blank.style.height=take+'px';content.append(blank);remaining-=take;if(remaining>1){next();await continuation(title);}}
 }
 R.numberPages(sheets,metrics,'答题卡　');container.style.width=d.width*mm*zoom+'px';scope.exportErrors=[...new Set(errors)];scope.paperReady=true;return{sheets:sheets.length,errors:scope.exportErrors};
}
async function wordBody(p,{paragraphs,heading}){
 let body='',last='';const twips=n=>Math.round(n/25.4*1440),d=L.dimensions(p.settings),width=twips(L.contentMetrics(p.settings).columnWidth),cw=Math.floor(width/6);
 for(const g of choiceGroups(p.answerCard.entries)){if(last!==g.kind)body+=heading(labels[g.kind]+' 填写字母');last=g.kind;const nums=g.entries.map(e=>String(e.number));while(nums.length<5)nums.push('');let rows='';for(const values of [['题号',...nums],['答案','','','','','']])rows+='<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="500" w:hRule="atLeast"/></w:trPr>'+values.map(v=>`<w:tc><w:tcPr><w:tcW w:w="${cw}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>${esc(v)}</w:t></w:r></w:p></w:tc>`).join('')+'</w:tr>';
 body+=`<w:tbl><w:tblPr><w:tblW w:w="${cw*6}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>${['top','left','bottom','right','insideH','insideV'].map(b=>`<w:${b} w:val="single" w:sz="4" w:color="777777"/>`).join('')}</w:tblBorders><w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${Array(6).fill(`<w:gridCol w:w="${cw}"/>`).join('')}</w:tblGrid>${rows}</w:tbl><w:p/>`;
 }
 for(const e of p.answerCard.entries){
  if(['single','multiple','unknown','skip'].includes(e.kind))continue;
  body+=heading(!e.questionId?(e.title||labels[e.kind]||'补充内容'):`第 ${e.number} 题 ${labels[e.kind]}${e.score?'（'+e.score+'分）':''}`);
  if(e.kind==='fill')body+=await paragraphs(R.htmlTokens(fillHtml(e)));
  if(e.contentHtml)body+=await paragraphs(R.htmlTokens(e.contentHtml));
  if(e.kind==='composition'){
   const g=gridMetrics(e,L.contentMetrics(p.settings).columnWidth);if(!g.valid)throw new Error('作文格每格不足4mm，请减少每行格数或增加栏宽');const cell=twips(g.cell),color=g.color.slice(1);
   for(let row=0;row<g.rows;row++){
    body+=`<w:tbl><w:tblPr><w:tblW w:w="${cell*g.cols}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>${['top','left','bottom','right','insideH','insideV'].map(b=>`<w:${b} w:val="single" w:sz="4" w:color="${color}"/>`).join('')}</w:tblBorders><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${Array(g.cols).fill(`<w:gridCol w:w="${cell}"/>`).join('')}</w:tblGrid><w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="${cell}" w:hRule="atLeast"/></w:trPr>${Array(g.cols).fill(`<w:tc><w:tcPr><w:tcW w:w="${cell}" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="1" w:lineRule="exact"/></w:pPr></w:p></w:tc>`).join('')}</w:tr></w:tbl>`;
    body+=row%5===4?`<w:p><w:pPr><w:jc w:val="right"/><w:spacing w:after="${twips(g.gap)}"/></w:pPr><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t>${(row+1)*g.cols} 字</w:t></w:r></w:p>`:`<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${Math.max(1,twips(g.gap))}" w:lineRule="exact"/></w:pPr></w:p>`;
   }
   continue;
  }
  let left=Math.max(0,+e.heightMM||0);while(left>0){const n=Math.min(10,left);body+=`<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${twips(n)}" w:lineRule="atLeast"/></w:pPr></w:p>`;left-=n;}
 }
 return body;
}
const original=R.renderPaper;R.renderPaper=(p,c,o)=>p.documentKind==='answer-card'?render(p,c,o):original(p,c,o);
scope.AnswerCard={labels,infer,sync,asProject,render,wordBody,fillHtml,gridMetrics,layoutMetrics};
})(window);
