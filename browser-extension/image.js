/* Decode by content, not filename. SVG must use HTMLImageElement in Chromium. */
(function(scope){
async function imageToPng(source,t={}){
 if(source.size>12*1024*1024)throw new Error('资源超过12MB');
 const head=await source.slice(0,2048).text();
 const svg=/<svg(?:\s|>)/i.test(head);
 const bytes=new Uint8Array(await source.slice(0,16).arrayBuffer());
 let mime=svg?'image/svg+xml':source.type;
 if(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71)mime='image/png';
 else if(bytes[0]===255&&bytes[1]===216)mime='image/jpeg';
 else if(bytes[0]===71&&bytes[1]===73&&bytes[2]===70)mime='image/gif';
 else if(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')mime='image/webp';
 if(!svg&&/^\s*(?:<!doctype\s+html|<html)/i.test(head))throw new Error('服务器返回网页而不是图片，请检查登录状态或资源地址');
 const normalized=new Blob([source],{type:mime||'application/octet-stream'});
 const url=URL.createObjectURL(normalized);let img;
 try{
  img=await new Promise((resolve,reject)=>{const el=new Image();const timer=setTimeout(()=>{el.src='';reject(new Error('公式解码超时'));},15000);el.onload=()=>{clearTimeout(timer);resolve(el);};el.onerror=()=>{clearTimeout(timer);reject(new Error(`资源无法解码（识别类型 ${mime||'未知'}）`));};el.src=url;});
  const w=img.naturalWidth||Number(t.width),h=img.naturalHeight||Number(t.height);
  if(!(w>0&&h>0))throw new Error('图片尺寸无效');
  // Rasterize vector formulas at 3x; physical size remains in the token, not PNG pixels.
  const scale=Math.min(svg?3:1,8192/w,8192/h,Math.sqrt(32*1024*1024/(w*h)));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  const png=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('PNG转换失败')),'image/png'));
  return {bytes:new Uint8Array(await png.arrayBuffer()),width:Number(t.width)||w,height:Number(t.height)||h};
 }finally{URL.revokeObjectURL(url);}
}
scope.PaperImages={imageToPng};
})(typeof window!=='undefined'?window:globalThis);
