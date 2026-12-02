(function(){
const button=document.createElement('button');button.id='quickScreenshot';button.textContent='快捷截图 → 剪贴板';button.title='拖动框选屏幕区域，松开鼠标复制；在答题卡输入区按 Ctrl+V 粘贴';$('builtinBrowser').after(button);
button.onclick=async()=>{if(!window.desktop?.screenshot){status('请从新版试卷工坊桌面程序打开，使用快捷截图');return;}button.disabled=true;try{const result=await desktop.screenshot();if(result.error)throw new Error(result.error);if(result.copied)status('截图已复制到剪贴板。点击答题卡的文字输入区，按 Ctrl+V 粘贴。');else if(result.canceled)status('已取消截图，剪贴板保持原内容');}catch(e){status('截图失败：'+e.message);}finally{button.disabled=false;}};
const supported=target=>target instanceof Element?target.closest('#qBody,#qAnswer,#cardContent,#cardFillEditor,.answer-note,.answer-fill'):null;
document.addEventListener('paste',async event=>{
 const target=supported(event.target);if(!target||target.getAttribute('contenteditable')!=='true')return;
 const item=[...(event.clipboardData?.items||[])].find(x=>x.kind==='file'&&x.type.startsWith('image/')),file=item?.getAsFile()||[...(event.clipboardData?.files||[])].find(f=>f.type.startsWith('image/'));if(!file)return;
 event.preventDefault();event.stopImmediatePropagation();
 const selection=getSelection(),range=selection.rangeCount&&target.contains(selection.getRangeAt(0).commonAncestorContainer)?selection.getRangeAt(0).cloneRange():null;
 try{
  if(file.size>12*1024*1024)throw new Error('图片请小于12MB');
  const src=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
  const image=new Image();image.src=src;await image.decode();if(!target.isConnected)throw new Error('编辑区域已切换，请在目标输入框中重新粘贴');
  const width=Math.min(300,image.naturalWidth),height=width/image.naturalWidth*image.naturalHeight,element=document.createElement('img');element.src=src;element.dataset.width=width;element.dataset.height=height;element.dataset.inline='0';element.alt='粘贴的图片';element.style.cssText=`width:${width}px;max-width:100%;height:auto`;
  const fragment=document.createDocumentFragment(),after=document.createElement('br');fragment.append(document.createElement('br'),element,after);const insertion=range||document.createRange();if(!range){insertion.selectNodeContents(target);insertion.collapse(false);}insertion.deleteContents();insertion.insertNode(fragment);insertion.setStartAfter(after);insertion.collapse(true);target.focus({preventScroll:true});selection.removeAllRanges();selection.addRange(insertion);target.dispatchEvent(new Event('input',{bubbles:true}));status('图片已粘贴到答题区域，离开输入框后会重新排版。');
 }catch(e){status('粘贴图片失败：'+e.message);}
},true);
})();
