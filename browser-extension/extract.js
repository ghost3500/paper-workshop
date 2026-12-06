/* Runs only after the user clicks Read; no hidden API or account access. */
function extractPaper() {
  if (!/(^|\.)zujuan\.xkw\.com$/.test(location.hostname)) throw new Error('请在组卷网 zujuan.xkw.com 的试题页面使用。');
  const visible = el => !!(el.getClientRects().length) && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none';
  const warnings = [];
  function tokens(root, skipAnswers=false) {
    const out=[];
    function walk(n,format={}) {
      if(n.nodeType===3){if(n.nodeValue){const text=n.nodeValue.replace(/[\t\r\n ]+/g,' ');out.push({text,...format});}return;}
      if(n.nodeType!==1 || !visible(n) || /^(SCRIPT|STYLE|BUTTON|INPUT|IFRAME)$/.test(n.tagName))return;
      if(skipAnswers && /answer|analysis|explain/i.test(String(n.className)))return;
      if(n.tagName==='TABLE'){
        const cells=[...n.rows].flatMap(row=>[...row.cells]).filter(visible),labels=cells.map(c=>(c.innerText||'').trim().match(/^([A-HＡ-Ｈ])[．.、﹒]/)?.[1]).map(x=>x&&String.fromCharCode(x.charCodeAt(0)>127?x.charCodeAt(0)-0xfee0:x.charCodeAt(0)));
        if(cells.length>=2&&labels.every((x,i)=>x===String.fromCharCode(65+i))){for(const c of cells)out.push(...tokens(c,skipAnswers),{text:'\n'});return;}

        out.push({table:{rows:[...n.rows].filter(visible).map(row=>[...row.cells].filter(visible).map(cell=>({colSpan:cell.colSpan||1,rowSpan:cell.rowSpan||1,tokens:tokens(cell,skipAnswers)})))}});return;
      }
      if(n.tagName==='IMG'){
        const raw=n.currentSrc || n.getAttribute('data-src') || n.getAttribute('data-original') || n.src;
        const rect=n.getBoundingClientRect(),css=getComputedStyle(n),font=parseFloat(css.fontSize)||16;
        // Physical size follows the rendered page, never the high-DPI source bitmap.
        if(raw)out.push({image:new URL(raw,location.href).href,width:rect.width||n.width||120,height:rect.height||n.height||40,sourceFontSize:font,inline:rect.height<=font*3,alt:n.alt||''});
        return;
      }
      if(n.tagName==='BR'){out.push({text:'\n'});return;}
      if(n.tagName==='SVG'||n.tagName==='CANVAS'){warnings.push('存在 SVG 或 Canvas，需核对是否缺图');return;}
      const f={...format}; if(n.tagName==='SUP')f.sup=true;if(n.tagName==='SUB')f.sub=true;
      for(const child of n.childNodes)walk(child,f);
      if(/^(P|DIV|TR|LI)$/.test(n.tagName)){
        const next=n.nextElementSibling,rect=n.getBoundingClientRect(),nr=next?.getBoundingClientRect();
        // Options placed side by side on the webpage stay on the same output row.
        const sameRow=next&&visible(next)&&rect.width>0&&Math.abs(rect.top-nr.top)<3&&nr.left>=rect.right-2;
        out.push({text:sameRow?'\t':'\n'});
      }
    }
    walk(root);return out;
  }
  const roots=[...document.querySelectorAll('[id^="quesdiv"]')];
  // Legacy questions may omit quesdiv but retain the unique collect button.
  for(const button of document.querySelectorAll('[id^="coll_"]')){
    const id=button.id.slice(5);if(roots.some(r=>r.id==='quesdiv'+id))continue;
    let box=button.parentElement;
    for(let i=0;box&&i<5;i++,box=box.parentElement){
      if(box.querySelectorAll('[id^="coll_"]').length===1 && /^\s*\d+[.．、]/m.test(box.innerText)){
        const candidates=[...box.children].filter(e=>!e.querySelector('[id^="coll_"]')&&/^\s*\d+[.．、]/.test(e.innerText||''));
        if(candidates.length){roots.push(candidates[0]);break;}
      }
    }
  }
  roots.sort((a,b)=>a===b?0:(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1));
  // Read displayed type labels before trying to infer a type from question text.
  // Numeric site IDs are deliberately not translated into types without a displayed label.
  const typePattern=/(?:题型\s*[:：]\s*)?(完形填空|语法填空|短文填空|选词填空|单词拼写|词汇运用|阅读理解|阅读选择|七选五|六选五|任务型阅读|阅读表达|书面表达|读后续写|概要写作|应用文写作|材料作文|命题作文|半命题作文|话题作文|短文改错|句子翻译|听力选择|多项选择题|不定项选择题|单项选择题|多选题|单选题|选择题|填空题|实验题|实验探究题|作图题|绘图题|计算题|解答题|综合题|证明题|作文题|写作题|作文|写作|习作)/;
  const labelSelector='[data-question-type],[data-ques-type],[data-type-name],.question-type,.ques-type,.questype,.type-name,.ques-info,.question-info';
  function labelText(el){if(!visible(el))return '';return [el.getAttribute('data-question-type'),el.getAttribute('data-ques-type'),el.getAttribute('data-type-name'),el.innerText].filter(Boolean).map(t=>String(t).trim()).filter(t=>t.length<120).find(t=>typePattern.test(t))||'';}
  const groupLabels=[...document.querySelectorAll('h1,h2,h3,h4,h5,h6,.type-title,.part-title,.part-name,.ques-type-title,.question-type-title')].filter(el=>visible(el)&&(el.innerText||'').trim().length<100&&typePattern.test(el.innerText||'')&&!roots.some(r=>r.contains(el)));
  function readType(root){
    for(let box=root,level=0;box&&level<4;box=box.parentElement,level++){
      if(box!==root&&box.querySelectorAll('[id^="quesdiv"]').length>1)break;
      const candidates=[...(box.matches(labelSelector)?[box]:[]),...box.querySelectorAll(labelSelector),...[...box.querySelectorAll('span,small,label,div,p')].filter(el=>!root.contains(el)&&!el.contains(root)&&!el.closest('[class*=answer],[class*=analysis]')&&/^题型\s*[:：]/.test((el.innerText||'').trim())&&(el.innerText||'').length<120)];
      for(const el of candidates){if(root.contains(el)&&!el.matches('[data-question-type],[data-ques-type],[data-type-name],.question-type,.ques-type,.questype,.type-name'))continue;const text=labelText(el);if(text)return{kind:text.match(typePattern)[1],typeLabel:text,typeSource:'question-label'};}
    }
    const preceding=groupLabels.filter(el=>el.compareDocumentPosition(root)&Node.DOCUMENT_POSITION_FOLLOWING).at(-1);
    if(preceding){const text=preceding.innerText.trim();return{kind:text.match(typePattern)[1],typeLabel:text,typeSource:'section-heading'};}
    return{kind:'',typeLabel:'',typeSource:''};
  }
  const questions=[],seen=new Set();
  for(const root of roots){
    const m=(root.innerText||'').trim().match(/^(\d+)[.．、]/);if(!m){warnings.push('一个题目区域没有识别到题号');continue;}
    const number=Number(m[1]);if(seen.has(number)){warnings.push('重复题号 '+number);continue;}seen.add(number);
    const box=root.parentElement;
    const answerCandidates=[...box.querySelectorAll('[class*="answer"],[class*="analysis"],[class*="explain"],[class*="解析"]')].filter(e=>visible(e)&&e!==root&&!e.matches('a,button')&&(e.innerText.trim()||e.querySelector('img')));
    const topAnswers=answerCandidates.filter(e=>!answerCandidates.some(p=>p!==e&&p.contains(e)));
    const answer=topAnswers.flatMap(el=>tokens(el));
    let type='';let prev=box;while(prev&&!type){if(prev.matches('h1,h2,h3,h4,h5'))type=prev.innerText;prev=prev.previousElementSibling;}
    const metadata=readType(root);if(!type&&metadata.typeSource==='section-heading')type=metadata.typeLabel;
    questions.push({number,id:root.id||'',type,...metadata,body:tokens(root,true),answer});
  }
  return {version:2,title:document.title,url:location.href,capturedAt:new Date().toISOString(),questions,warnings:[...new Set(warnings)]};
}
if(typeof module!=='undefined')module.exports={extractPaper};
