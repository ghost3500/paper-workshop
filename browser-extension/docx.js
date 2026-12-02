/* Minimal OOXML writer, stored ZIP entries, no remote runtime dependencies. */
(function(scope){
const enc=new TextEncoder();
const xml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'');
const crcTable=Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc(data){let c=0xffffffff;for(const b of data)c=crcTable[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0;}
function zip(files){const parts=[],central=[];let offset=0;const u16=(v,o,n)=>v.setUint16(o,n,true),u32=(v,o,n)=>v.setUint32(o,n,true);
 for(const [name,raw] of Object.entries(files)){const n=enc.encode(name),d=typeof raw==='string'?enc.encode(raw):raw,c=crc(d);const h=new Uint8Array(30+n.length),v=new DataView(h.buffer);u32(v,0,0x04034b50);u16(v,4,20);u16(v,6,0x800);u32(v,14,c);u32(v,18,d.length);u32(v,22,d.length);u16(v,26,n.length);h.set(n,30);parts.push(h,d);
 const ch=new Uint8Array(46+n.length),cv=new DataView(ch.buffer);u32(cv,0,0x02014b50);u16(cv,4,20);u16(cv,6,20);u16(cv,8,0x800);u32(cv,16,c);u32(cv,20,d.length);u32(cv,24,d.length);u16(cv,28,n.length);u32(cv,42,offset);ch.set(n,46);central.push(ch);offset+=h.length+d.length;}
 const cs=central.reduce((n,a)=>n+a.length,0),end=new Uint8Array(22),ev=new DataView(end.buffer);u32(ev,0,0x06054b50);u16(ev,8,central.length);u16(ev,10,central.length);u32(ev,12,cs);u32(ev,16,offset);return new Blob([...parts,...central,end],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
}
async function buildDocx(paper,mode,resolveImage){
 const files={},rels=[],warnings=[],cache=new Map();let imgId=0;
 async function imageRun(t){
  let entry=cache.get(t.image);if(!entry){try{const img=await resolveImage(t);entry={...img,id:++imgId};cache.set(t.image,entry);files['word/media/image'+entry.id+'.png']=entry.bytes;rels.push(`<Relationship Id="img${entry.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${entry.id}.png"/>`);}catch(e){warnings.push('图片获取失败：'+t.image+' '+e.message);return `<w:r><w:t>${xml('[图片未能获取 '+(t.alt||'请核对原题')+']')}</w:t></w:r>`;}}
  const width=Math.max(1,Number(t.width)||entry.width),height=Math.max(1,Number(t.height)||entry.height);
  const fontScale=t.sourceFontSize?Math.min(2,16/t.sourceFontSize):1;
  const scale=Math.min(fontScale,600/width,650/height);const cx=Math.round(width*scale*9525),cy=Math.round(height*scale*9525);
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${++imgId}" name="题目配图" descr="${xml(t.alt||'题目配图或公式')}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="image.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="img${entry.id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
 }
 async function paragraphs(tokens){let out='',row=[];
  const flush=async()=>{
   while(row.length&&row[0].text!==undefined){row[0]={...row[0],text:row[0].text.replace(/^[\s\u200b\ufeff]+/u,'')};if(row[0].text)break;row.shift();}
   while(row.length&&row[row.length-1].text!==undefined){const i=row.length-1;row[i]={...row[i],text:row[i].text.replace(/[\s\u200b\ufeff]+$/u,'')};if(row[i].text)break;row.pop();}
   if(!row.length)return;let runs='';
   for(const t of row){if(t.image){runs+=await imageRun(t);continue;}
    const rpr=t.sup||t.sub?`<w:rPr><w:vertAlign w:val="${t.sup?'superscript':'subscript'}"/></w:rPr>`:'';
    runs+=`<w:r>${rpr}`+(t.text||'').split('\t').map(s=>`<w:t xml:space="preserve">${xml(s)}</w:t>`).join('<w:tab/>')+'</w:r>';
   }
   out+=`<w:p><w:pPr><w:widowControl/><w:ind w:left="0" w:right="0" w:firstLine="0"/><w:tabs><w:tab w:val="left" w:pos="2400"/><w:tab w:val="left" w:pos="4800"/><w:tab w:val="left" w:pos="7200"/></w:tabs><w:spacing w:after="80" w:line="300" w:lineRule="auto"/></w:pPr>${runs}</w:p>`;row=[];
  };
  for(const t of tokens){if(t.image){row.push(t);continue;}const chunks=(t.text||'').split('\n');for(let i=0;i<chunks.length;i++){if(chunks[i])row.push({...t,text:chunks[i]});if(i<chunks.length-1)await flush();}}await flush();return out;}
 const heading=s=>`<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:keepNext/></w:pPr><w:r><w:t>${xml(s)}</w:t></w:r></w:p>`;
 let body=`<w:p><w:pPr><w:pStyle w:val="Title"/><w:jc w:val="center"/></w:pPr><w:r><w:t>${xml(paper.exportTitle+(mode==='answers'?' 答案与解析':''))}</w:t></w:r></w:p>`;
 if(mode==='questions')body+=await paragraphs([{text:'班级____________  姓名____________  考号____________\n'}]);
 let lastType='';for(const q of paper.questions){if(mode==='questions'){if(q.type&&q.type!==lastType){body+=heading(q.type);lastType=q.type;}body+=await paragraphs(q.body);}else{body+=heading('第 '+q.number+' 题');body+=await paragraphs(q.answer.length?q.answer:[{text:'答案尚未读取 请在网页展开答案后重新采集'}]);}}
 files['[Content_Types].xml']=`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`;
 files['_rels/.rels']='<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="main" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
 files['word/_rels/document.xml.rels']=`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="styles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${rels.join('')}</Relationships>`;
 files['word/document.xml']=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`;
 files['word/styles.xml']='<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="宋体"/><w:sz w:val="24"/><w:color w:val="000000"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:spacing w:before="180" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style></w:styles>';
 return {blob:zip(files),warnings};
}
scope.PaperDocx={buildDocx,zip};if(typeof module!=='undefined')module.exports=scope.PaperDocx;
})(typeof window!=='undefined'?window:globalThis);
