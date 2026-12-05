(function(scope){
const catalog=[
 ['A4','A4',210,297,'常用试卷'],['A3','A3',297,420,'常用试卷'],
 ['8K','8开 常用',270,390,'常用试卷'],['16K','16开 常用',195,270,'常用试卷'],
 ['8K-zheng','8开 正度裁切',260,370,'开本变体'],['16K-zheng','16开 正度裁切',185,260,'开本变体'],
 ['8K-da','8开 大度裁切',285,420,'开本变体'],['16K-da','16开 大度裁切',210,285,'开本变体'],
 ['4K','4开 常用',390,540,'开本变体'],['4K-zheng','4开 正度裁切',370,520,'开本变体'],['4K-da','4开 大度裁切',420,570,'开本变体'],
 ['A5','A5',148,210,'ISO 纸张'],['A6','A6',105,148,'ISO 纸张'],['B3','B3 ISO',353,500,'ISO 纸张'],['B4','B4 ISO',250,353,'ISO 纸张'],['B5','B5 ISO',176,250,'ISO 纸张'],
 ['JIS-B4','B4 JIS',257,364,'JIS 纸张'],['JIS-B5','B5 JIS',182,257,'JIS 纸张'],
 ['Letter','Letter',215.9,279.4,'其他纸张'],['Legal','Legal',215.9,355.6,'其他纸张'],['Tabloid','Tabloid',279.4,431.8,'其他纸张'],['Executive','Executive',184.15,266.7,'其他纸张'],['Folio','Folio',215.9,330.2,'其他纸张']
].map(([id,name,width,height,group])=>({id,name,width,height,group}));
function dimensions(s={}){const p=catalog.find(p=>p.id===s.paper)||catalog[0];let width=s.paper==='custom'?Number(s.width):p.width,height=s.paper==='custom'?Number(s.height):p.height;if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw new Error('纸张尺寸必须为正数');if(s.orientation==='landscape')[width,height]=[Math.max(width,height),Math.min(width,height)];else [width,height]=[Math.min(width,height),Math.max(width,height)];return{width,height};}
function trimTokens(ts){const out=ts.map(t=>({...t}));while(out.length&&out[0].text!==undefined){out[0].text=out[0].text.replace(/^[\s\u200b\ufeff]+/u,'');if(out[0].text)break;out.shift();}while(out.length&&out.at(-1).text!==undefined){out.at(-1).text=out.at(-1).text.replace(/[\s\u200b\ufeff]+$/u,'');if(out.at(-1).text)break;out.pop();}return out;}
// Keep images and superscripts as tokens; never flatten and reconstruct formulas.
function splitOptions(tokens=[]){let flat='',positions=[];for(const t of tokens){const text=(t.image||t.table)?'\ufffc':t.text||'';positions.push({start:flat.length,end:flat.length+text.length,t});flat+=text;}
 const labels=[...flat.matchAll(/([A-HＡ-Ｈ])[．.、﹒]/g)].map(m=>({index:m.index,label:String.fromCharCode(m[1].charCodeAt(0)>127?m[1].charCodeAt(0)-0xfee0:m[1].charCodeAt(0))}));
 const slice=(a,b)=>trimTokens(positions.filter(p=>p.end>a&&p.start<b).map(p=>(p.t.image||p.t.table)?{...p.t}:{...p.t,text:(p.t.text||'').slice(Math.max(0,a-p.start),Math.min(p.end,b)-p.start)}));
 let group=null;for(let i=0;i<labels.length;i++){if(labels[i].label!=='A')continue;let j=i+1;while(j<labels.length&&labels[j].label===String.fromCharCode(65+j-i))j++;const n=j-i;if(n<2||n>8)continue;const candidate=labels.slice(i,j);const valid=candidate.slice(0,-1).every((g,k)=>{const ts=slice(g.index,candidate[k+1].index);return ts.some(t=>t.image)||ts.map(t=>t.text||'').join('').replace(/^[A-HＡ-Ｈ][．.、﹒]/,'').trim().length>0;});if(valid){group=candidate;break;}}
 if(!group)return null;
 const last=group.at(-1).index,following=flat.slice(last),tailMatch=/\n[ \t\u3000]*(?:[（(]\s*\d+\s*[)）]|[①②③④⑤⑥⑦⑧⑨⑩]|【(?:答案|解析)】)/.exec(following),end=tailMatch?last+tailMatch.index:flat.length;
 return{stem:slice(0,group[0].index),options:group.map((g,i)=>({label:g.label,tokens:slice(g.index,group[i+1]?.index??end)})),tail:slice(end,flat.length)};
}
function effectiveOptionLayout(q,s){return q.optionLayout&&q.optionLayout!=='inherit'?q.optionLayout:s.optionLayout||'auto';}
function contentMetrics(s={}){const dim=dimensions(s),margin=+s.margin||18,left=margin+(s.infoPosition==='left'?15:0),columns=+s.columns===2?2:1,gap=columns===2?Math.min(30,Math.max(2,+s.columnGap||10)):0,width=(dim.width-left-margin-gap*(columns-1))/columns;if(width<20)throw new Error('可用栏宽不足20毫米，请减小页边距或选择横向和更宽纸张');return{...dim,margin,left,columns,gap,columnWidth:width,contentHeight:dim.height-margin*2};}
scope.WorkshopLayout={catalog,dimensions,contentMetrics,splitOptions,trimTokens,effectiveOptionLayout};if(typeof module!=='undefined')module.exports=scope.WorkshopLayout;
})(typeof window!=='undefined'?window:globalThis);
