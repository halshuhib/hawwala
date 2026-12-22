/* ===== حوّلها: محرر PDF بكامل الشاشة ===== */
'use strict';

let editFile=null,editPages=[],editExtraIndices=[],fsPage=null,fsZoom=1,fsTx=0,fsTy=0,fsFitW=0,fsFitH=0;
let fsPointers=new Map(),fsPinch=null,fsPanDrag=null,fsSuppressUntil=0;
let textMode=false,editMode='none',selText=null,textSeq=0,selEl=null,elHistory=[],pendingImg=null,drawing=null;
let previewToken=0;

/* يُستدعى مرة واحدة فقط من addFiles لمنع التكرار المزدوج لحدث change */
async function loadEditPreview(f){
  if(!f){$('previewCard').style.display='none';return;}
  const isPdf=(f.type||'').includes('pdf')||fileExt(f)==='pdf';
  if(!isPdf){$('previewCard').style.display='none';return;}
  const ready=await ensureLibs(['pdfjsLib','PDFLib']);
  if(!ready){status('⚠️ تعذر تحميل محرك معاينة PDF؛ تحقق من الاتصال وحاول مجددًا.');return;}

  const token=++previewToken;
  editFile=f;selText=null;selEl=null;elHistory=[];
  status('جارٍ تجهيز صفحات المستند للمحرر بدقة عالية…');
  let d;
  try{d=await pdfDoc(f);}catch(_){status('⚠️ تعذرت معاينة هذا الملف؛ قد يكون محميًا أو تالفًا.');return;}
  if(token!==previewToken)return;

  const pages=[],total=Math.min(d.numPages,20);
  editPages=pages;editExtraIndices=[];
  for(let k=total;k<d.numPages;k++)editExtraIndices.push(k);

  for(let i=1;i<=total;i++){
    const pg=await d.getPage(i),vp=pg.getViewport({scale:1});
    const scale=Math.max(1.6,Math.min(3,1100/Math.max(1,vp.width)));
    const c=await renderPage(pg,scale);
    if(token!==previewToken)return;
    pages.push({idx:i-1,rot:0,ratio:c.width/Math.max(1,c.height),img:c.toDataURL('image/jpeg',0.92),texts:[],els:[]});
    drawThumbs();
    status('جارٍ تجهيز صفحات المحرر: صفحة '+i+' من '+total+'…');
    await paint();
  }
  if(token!==previewToken)return;
  setFlow(3,'الخطوة ٣ من ٥: ظهرت صفحات ملفك ('+d.numPages+' صفحة'+(d.numPages>20?'، تُعرض أول 20 صفحة للتحرير وتُحفظ بقية الصفحات تلقائيًا في الناتج دون حذف':'')+'). فُتح المحرر الآن: أضف نصًا أو رسمًا، وحرّك أي عنصر بسحبه، وكبّر بأزرار التكبير أو بقرص إصبعين، ثم نزّل PDF المعدّل.');
  if(tool==='edit'&&editPages.length){openFs(0);setEditMode('select',true);}
}

function setEditMode(mode,quiet){
  if(!editPages.length)return status('⚠️ أرفق ملف PDF أولًا لتظهر صفحاته، ثم اختر أداة التعديل.');
  if(mode==='text'&&editMode==='text')mode='none';
  editMode=mode;textMode=(mode==='text');
  document.body.classList.toggle('txtMode',textMode);
  document.body.classList.toggle('drawMode',['pen','arrow','line','rect','ellipse','image'].includes(mode));
  const st=$('fsStage');if(st)st.classList.toggle('panMode',mode==='pan');
  ['Select','Text','Move','Delete','Rotate','Image','Pen','Arrow','Line','Rect','Ellipse'].forEach(k=>{
    const b=$('opt'+k);if(b)b.classList.toggle('on',editMode===k.toLowerCase());
  });
  document.querySelectorAll('[data-fsmode]').forEach(b=>{
    const on=b.dataset.fsmode===editMode;
    b.classList.toggle('on',on);
    b.setAttribute('aria-pressed',on?'true':'false');
  });
  const hints={
    select:'👆 وضع «تحديد وتحريك العناصر» يعمل الآن: اسحب أي نص أو رسم أو صورة لتحريكه، واضغط عليه لتحديده ثم كبّره أو صغّره أو احذفه من شريط العنصر المحدد.',
    text:'👆 وضع «إضافة نص» يعمل: اضغط على الموضع الذي تريد الكتابة فيه على الورقة، وسيظهر مربع نص هناك.',
    move:'↔️ وضع «ترتيب الصفحات»: استخدم زري «تقديم» و«تأخير» أسفل كل صفحة لتبديل ترتيبها.',
    delete:'🗑 وضع «حذف صفحة»: اضغط على الصفحة التي تريد حذفها من الناتج، وسيطلب تأكيدًا قبل الحذف.',
    rotate:'⟳ وضع «تدوير صفحة»: اضغط على الصفحة لتدويرها 90°، وعناصرها تدور معها.',
    pan:'✋ وضع «تحريك العرض»: اسحب الصفحة بإصبعك لتحريك العرض، أو قرّب إصبعين للتكبير وباعدهما للتصغير.',
    image:'🖼 وضع «إضافة صورة»: اضغط على الموضع الذي تريد وضع الصورة فيه على الصفحة، ثم اختر الصورة من جهازك.',
    pen:'✍️ وضع «قلم حر»: ارسم بإصبعك أو الفأرة على الصفحة مباشرة، وبعد الإفلات تستطيع سحب رسمك لتحريكه.',
    arrow:'➡️ وضع «سهم»: اسحب من بداية السهم إلى رأسه، وبعد الإفلات تستطيع سحبه لتحريكه.',
    line:'📏 وضع «خط»: اسحب من بداية الخط إلى نهايته، وبعد الإفلات تستطيع سحبه لتحريكه.',
    rect:'▭ وضع «مستطيل»: اسحب لرسم مستطيل، وبعد الإفلات تستطيع سحبه من داخله لتحريكه.',
    ellipse:'◯ وضع «دائرة»: اسحب لرسم دائرة، وبعد الإفلات تستطيع سحبها من داخلها لتحريكها.',
    none:'اختر أداة: تحديد وتحريك العناصر، إضافة نص، إضافة صورة، قلم حر، سهم، خط، مستطيل، أو دائرة.'
  };
  $('txtHint').textContent=hints[mode];
  const fh=$('fsHint');if(fh)fh.textContent=hints[mode];
  if(!quiet)status(hints[mode]);
  setFsGroup(['pen','arrow','line','rect','ellipse'].includes(mode)?'draw':mode==='pan'?'view':['move','delete','rotate'].includes(mode)?'page':'add');
  const ctx=$('fsCtxRow');if(ctx)ctx.style.display=(['text','pen','arrow','line','rect','ellipse'].includes(mode)||selText||selEl)?'flex':'none';
  if(mode!=='none'&&mode!=='select'&&fsPage===null)$('thumbs').scrollIntoView({behavior:'smooth',block:'start'});
}

function setFsGroup(g){
  document.querySelectorAll('[data-fsgroup]').forEach(b=>b.classList.toggle('on',b.dataset.fsgroup===g));
  document.querySelectorAll('.fsGroup').forEach(d=>d.classList.toggle('open',d.dataset.group===g));
}

function zoomTo(z){if(fsPage===null)return;zoomFs(z/Math.max(0.01,fsZoom));}
function txtDefaults(){return{font:$('txtFont').value,sizeFrac:(+$('txtSize').value||18)/612,color:$('txtColor').value,align:$('txtAlign').value};}

function applyTxtStyle(){
  $('txtSizeVal').textContent=$('txtSize').value;
  if(!selText)return;
  Object.assign(selText.text,txtDefaults());
  document.querySelectorAll('.txtBox[data-id="'+selText.text.id+'"] textarea').forEach(ta=>{
    ta.style.fontFamily=selText.text.font;
    ta.style.color=selText.text.color;
    ta.style.webkitTextFillColor=selText.text.color;
    ta.style.textAlign=selText.text.align;
  });
  fitTextSizes();
}

function applySelStyle(){
  if(!selEl||selEl.el.type==='image')return;
  selEl.el.color=$('elColor').value;
  selEl.el.widthFrac=(+$('elWidth').value||3)/612;
  drawThumbs();
  status('طُبّق اللون والسماكة على العنصر المحدد.');
}

function syncTxtTools(t){
  $('txtFont').value=t.font;
  $('txtSize').value=Math.round(t.sizeFrac*612);
  $('txtSizeVal').textContent=$('txtSize').value;
  $('txtColor').value=t.color;
  $('txtAlign').value=t.align;
  if($('fsTxtFont')){
    $('fsTxtFont').value=t.font;
    $('fsTxtSize').value=$('txtSize').value;
    $('fsTxtColor').value=t.color;
    $('fsTxtAlign').value=t.align;
  }
}

function selectText(page,text,focus){
  const same=selText&&selText.text===text;
  selText={page,text};selEl=null;syncTxtTools(text);
  if(!same)drawThumbs();else renderSelBar();
  if(focus){
    const ta=document.querySelector('#fsEditor .txtBox.sel textarea')||document.querySelector('.txtBox.sel textarea');
    if(ta){ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length);}
  }
}

function createTextAt(i,fx,fy){
  const d=txtDefaults(),w=0.52,h=0.10;
  const t={id:++textSeq,x:clamp01(fx-w/2),y:clamp01(fy-0.035),w,h,text:'',font:d.font,sizeFrac:d.sizeFrac,color:d.color,align:d.align};
  t.x=Math.min(t.x,1-t.w);t.y=Math.min(t.y,1-t.h);
  editPages[i].texts.push(t);
  elHistory.push({page:editPages[i],kind:'text',id:t.id});
  selectText(editPages[i],t,true);
  status('✏️ ظهر مربع النص في الموضع الذي ضغطته على الصفحة '+(editPages[i].idx+1)+'. اكتب نصك داخله، ثم اضغط «✓ تأكيد»، وبعدها اسحبه لتحريكه.');
}

function confirmText(i,id){
  const t=editPages[i].texts.find(x=>x.id===id);if(!t)return;
  if(!t.text.trim()){
    editPages[i].texts=editPages[i].texts.filter(x=>x.id!==id);
    selText=null;drawThumbs();status('حُذف مربع النص الفارغ.');return;
  }
  selText={page:editPages[i],text:t};drawThumbs();setEditMode('select',true);
  status('✅ ثبت النص على الصفحة '+(editPages[i].idx+1)+'. اسحبه الآن لتحريكه، أو اضغط «إضافة نص» لوضع نص آخر.');
}

function deleteText(i,id){
  if(!confirm('حذف مربع النص هذا من الصفحة؟ لن يتأثر ملفك الأصلي.'))return;
  editPages[i].texts=editPages[i].texts.filter(x=>x.id!==id);
  if(selText&&selText.text.id===id)selText=null;
  drawThumbs();status('حُذف مربع النص من الصفحة.');
}

function fitTextSizes(){
  document.querySelectorAll('.txtBox').forEach(box=>{
    const wrap=box.closest('.pageWrap'),ta=box.querySelector('textarea');
    if(wrap&&ta)ta.style.fontSize=Math.max(9,wrap.clientWidth*(+box.dataset.sizefrac))+'px';
  });
}
window.addEventListener('resize',fitTextSizes);

function pageInner(p,i,hi){
  const imgSrc=hi&&p.hiImg&&p.hiRot===p.rot?p.hiImg:p.img;
  const imgBoxes=(p.els||[]).filter(e=>e.type==='image').map(e=>
    `<div class="elBox${selEl&&selEl.el===e?' sel':''}" data-page="${i}" data-id="${e.id}" style="left:${e.x*100}%;top:${e.y*100}%;width:${e.w*100}%;height:${e.h*100}%"><img src="${e.src}" alt="صورة مضافة"><div class="txtResize" title="اسحب لتغيير الحجم"></div></div>`
  ).join('');
  const txtBoxes=(p.texts||[]).map(t=>
    `<div class="txtBox${selText&&selText.text===t?' sel':''}${t.y<0.08?' low':''}" data-page="${i}" data-id="${t.id}" data-sizefrac="${t.sizeFrac}" style="left:${t.x*100}%;top:${t.y*100}%;width:${t.w*100}%;height:${t.h*100}%"><div class="txtBar"><span class="txtDrag">⠿ اسحب لتحريك النص</span><button type="button" class="txtOk" title="تأكيد النص">✓ تأكيد</button><button type="button" class="txtDel" title="حذف النص">🗑 حذف</button></div><textarea dir="rtl" placeholder="اكتب نصك هنا…" style="font-family:${esc(t.font)};color:${esc(t.color)};-webkit-text-fill-color:${esc(t.color)};text-align:${esc(t.align)}">${esc(t.text)}</textarea><div class="txtResize" title="اسحب لتغيير الحجم"></div></div>`
  ).join('');
  return `<img src="${imgSrc}" alt="ورقة ${p.idx+1}">${elsSvg(p)}${imgBoxes}${txtBoxes}`;
}

function drawThumbs(){
  $('previewCard').style.display='block';
  $('thumbs').innerHTML=editPages.map((p,i)=>{
    const count=(p.texts||[]).length+(p.els||[]).length;
    return `<div class="pageCard"><div class="pageWrap" data-page="${i}">${pageInner(p,i)}</div><div style="margin-top:8px;font-weight:800">الصفحة ${p.idx+1} — ${p.rot}°${count?' — '+count+' عنصر تعديل':''}</div><div class="pageBtns"><button class="openFsBtn" onclick="openFs(${i})">⛶ فتح هذه الصفحة وتحريرها</button><button class="ghost" onclick="movePage(${i},-1)">تقديم</button><button class="ghost" onclick="movePage(${i},1)">تأخير</button><button class="ghost" onclick="rotatePage(${i})">تدوير ⟳</button><button class="dangerBtn" onclick="deletePage(${i})">حذف الصفحة</button></div></div>`;
  }).join('')||'<p>لا أوراق متبقية.</p>';
  renderFs();bindPageEvents();renderSelBar();requestAnimationFrame(fitTextSizes);
}

function openFs(i){
  if(!editPages[i])return;
  fsPage=i;fsZoom=1;setScrollLock('fs',true);
  renderFs();bindPageEvents();bindFsStage();
  requestAnimationFrame(()=>{fsLayout(true);fitTextSizes();});
  setFsGroup('add');
  status('⛶ فتحت الصفحة '+(editPages[i].idx+1)+' بكامل الشاشة. اختر مجموعة ثم أداة من الأعلى، وكبّر بزر «+ تكبير» أو بقرص إصبعين، وحرّك أي عنصر بسحبه بعد إضافته.');
}

function closeFs(){
  fsPage=null;const ed=$('fsEditor');if(ed)ed.classList.remove('open');
  setScrollLock('fs',false);drawThumbs();
  status('عدت إلى قائمة الصفحات. تعديلاتك محفوظة، ونزّل PDF المعدّل متى انتهيت.');
  $('previewCard').scrollIntoView({behavior:'smooth'});
}

function fsNav(d){
  if(fsPage===null)return;
  const n=fsPage+d;
  if(n<0||n>=editPages.length){status(d<0?'هذه أول ورقة.':'هذه آخر ورقة.');return;}
  fsPage=n;selText=null;selEl=null;fsZoom=1;
  renderFs();bindPageEvents();
  requestAnimationFrame(()=>{fsLayout(true);fitTextSizes();});
  status('الصفحة '+(n+1)+' من '+editPages.length+' بملاءمة الشاشة 100٪.');
}

function renderFs(){
  const ed=$('fsEditor');if(!ed)return;
  if(fsPage===null||!editPages[fsPage]){ed.classList.remove('open');return;}
  ed.classList.add('open');
  const p=editPages[fsPage];
  $('fsPageLabel').textContent='الصفحة '+(fsPage+1)+' من '+editPages.length;
  $('fsPage').innerHTML=`<div class="pageWrap fsWrap" data-page="${fsPage}" style="--ar:${p.ratio||0.707}">${pageInner(p,fsPage,true)}</div>`;
  document.querySelectorAll('[data-fsmode]').forEach(b=>b.classList.toggle('on',b.dataset.fsmode===editMode));
  const st=$('fsStage');if(st)st.classList.toggle('panMode',editMode==='pan');
  fsLayout(false);ensureFsHiRes(p);
}

function fsClamp(){
  const stage=$('fsStage');if(!stage||!fsFitW)return;
  const sw=stage.clientWidth,sh=stage.clientHeight,w=fsFitW*fsZoom,h=fsFitH*fsZoom;
  fsTx=w<=sw?(sw-w)/2:Math.min(24,Math.max(sw-w-24,fsTx));
  fsTy=h<=sh?(sh-h)/2:Math.min(24,Math.max(sh-h-24,fsTy));
}

function fsApply(){
  const wrap=document.querySelector('#fsEditor .fsWrap');
  if(wrap)wrap.style.transform='translate('+fsTx+'px,'+fsTy+'px) scale('+fsZoom+')';
  const lb=$('fsZoomLabel');if(lb)lb.textContent=Math.round(fsZoom*100)+'٪';
}

function fsLayout(reset){
  const stage=$('fsStage'),wrap=document.querySelector('#fsEditor .fsWrap');
  if(!stage||!wrap||fsPage===null||!editPages[fsPage])return;
  const p=editPages[fsPage],ratio=p.ratio||0.707,sw=stage.clientWidth,sh=stage.clientHeight;
  if(!sw||!sh)return;
  fsFitW=Math.min(sw-12,(sh-12)*ratio,1100);fsFitH=fsFitW/ratio;
  wrap.style.width=fsFitW+'px';
  if(reset){fsZoom=1;fsTx=(sw-fsFitW)/2;fsTy=(sh-fsFitH)/2;}
  fsClamp();fsApply();
}

function zoomFs(factor,cx,cy){
  if(fsPage===null)return status('افتح ورقة بكامل الشاشة أولًا ثم كبّرها.');
  const stage=$('fsStage'),nz=Math.max(1,Math.min(4,fsZoom*factor));
  if(Math.abs(nz-fsZoom)<0.001){
    status(fsZoom>=4?'وصلت لأقصى تكبير 400٪.':'الصفحة بملاءمة الشاشة 100٪.');return;
  }
  if(cx==null){cx=stage.clientWidth/2;cy=stage.clientHeight/2;}
  fsTx=cx-(cx-fsTx)*(nz/fsZoom);fsTy=cy-(cy-fsTy)*(nz/fsZoom);fsZoom=nz;
  fsClamp();fsApply();
  status('🔍 تكبير الصفحة '+Math.round(fsZoom*100)+'٪.');
}

function fitFs(){if(fsPage===null)return;fsLayout(true);status('⛶ عادت الصفحة لملاءمة الشاشة 100٪.');}

async function ensureFsHiRes(p){
  if(!p||!editFile||(p.hiImg&&p.hiRot===p.rot)||p.hiBusy)return;
  p.hiBusy=true;const rot=p.rot;
  try{
    const d=await pdfDoc(editFile),pg=await d.getPage(p.idx+1);
    const vp=pg.getViewport({scale:1,rotation:(pg.rotate+rot)%360});
    const target=Math.min(3200,Math.max(1800,(fsFitW||400)*4*(window.devicePixelRatio||1)));
    const scale=Math.min(5,target/Math.max(1,vp.width));
    const c=await renderPage(pg,scale,(pg.rotate+rot)%360);
    if(p.rot===rot){
      p.hiImg=c.toDataURL('image/jpeg',0.94);p.hiRot=rot;
      const img=document.querySelector('#fsEditor .fsWrap > img');
      if(img&&fsPage!==null&&editPages[fsPage]===p)img.src=p.hiImg;
    }
  }catch(_){}finally{p.hiBusy=false;}
}

function bindFsStage(){
  const stage=$('fsStage');if(!stage||stage.dataset.boundZoom)return;stage.dataset.boundZoom='1';
  stage.addEventListener('pointerdown',e=>{
    if(fsPage===null)return;
    fsPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(fsPointers.size===2){
      if(drawing){const dp=editPages[drawing.page];if(dp)dp.els=dp.els.filter(x=>x.id!==drawing.el.id);drawing=null;drawThumbs();}
      const pts=[...fsPointers.values()],r=stage.getBoundingClientRect();
      fsPinch={d:Math.max(10,Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y)),mx:(pts[0].x+pts[1].x)/2-r.left,my:(pts[0].y+pts[1].y)/2-r.top,z:fsZoom,tx:fsTx,ty:fsTy};
      fsPanDrag=null;e.preventDefault();e.stopPropagation();
    }else if(editMode==='pan'||(editMode==='select'&&fsZoom>1.01&&!e.target.closest('.txtBox,.elBox,.elShape'))){
      fsPanDrag={x:e.clientX,y:e.clientY,tx:fsTx,ty:fsTy,moved:false};
      e.preventDefault();e.stopPropagation();
    }
  },true);
  stage.addEventListener('pointermove',e=>{
    if(!fsPointers.has(e.pointerId))return;
    fsPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(fsPinch&&fsPointers.size>=2){
      const pts=[...fsPointers.values()],r=stage.getBoundingClientRect();
      const d=Math.max(10,Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y));
      const mx=(pts[0].x+pts[1].x)/2-r.left,my=(pts[0].y+pts[1].y)/2-r.top;
      const nz=Math.max(1,Math.min(4,fsPinch.z*d/fsPinch.d));
      fsTx=mx-((fsPinch.mx-fsPinch.tx)/fsPinch.z)*nz;
      fsTy=my-((fsPinch.my-fsPinch.ty)/fsPinch.z)*nz;
      fsZoom=nz;fsClamp();fsApply();e.preventDefault();e.stopPropagation();
    }else if(fsPanDrag){
      const dx=e.clientX-fsPanDrag.x,dy=e.clientY-fsPanDrag.y;
      if(Math.hypot(dx,dy)>3)fsPanDrag.moved=true;
      fsTx=fsPanDrag.tx+dx;fsTy=fsPanDrag.ty+dy;
      fsClamp();fsApply();e.preventDefault();e.stopPropagation();
    }
  },true);
  const end=e=>{
    fsPointers.delete(e.pointerId);
    if(fsPinch&&fsPointers.size<2){fsPinch=null;fsSuppressUntil=Date.now()+450;status('🔍 تكبير الصفحة '+Math.round(fsZoom*100)+'٪.');}
    if(fsPanDrag){if(fsPanDrag.moved)fsSuppressUntil=Date.now()+450;fsPanDrag=null;}
  };
  stage.addEventListener('pointerup',end,true);
  stage.addEventListener('pointercancel',end,true);
  stage.addEventListener('click',e=>{if(Date.now()<fsSuppressUntil||editMode==='pan'){e.preventDefault();e.stopPropagation();}},true);
  stage.addEventListener('wheel',e=>{
    if(!(e.ctrlKey||e.metaKey)||fsPage===null)return;
    e.preventDefault();const r=stage.getBoundingClientRect();
    zoomFs(Math.exp(-e.deltaY*0.0015),e.clientX-r.left,e.clientY-r.top);
  },{passive:false});
  stage.addEventListener('dblclick',e=>{
    if(!['none','pan','select'].includes(editMode))return;
    const r=stage.getBoundingClientRect();
    if(fsZoom>1.05)fitFs();else zoomFs(2,e.clientX-r.left,e.clientY-r.top);
  });
  window.addEventListener('resize',()=>{if(fsPage!==null)fsLayout(false);});
}

document.addEventListener('keydown',e=>{
  if(fsPage===null)return;
  if(e.key==='Escape'){closeFs();return;}
  const tag=(e.target&&e.target.tagName||'').toLowerCase();
  if(tag==='textarea'||tag==='input'||tag==='select')return;
  if((e.key==='Delete'||e.key==='Backspace')&&(selEl||selText)){e.preventDefault();deleteSelEl();}
});

function bindPageEvents(){
  document.querySelectorAll('.pageWrap').forEach(wrap=>{
    if(wrap.dataset.bound)return;wrap.dataset.bound='1';
    const i=+wrap.dataset.page;
    wrap.addEventListener('click',e=>{
      if(['pen','arrow','line','rect','ellipse'].includes(editMode))return;
      if(e.target.closest('.txtBox'))return;
      const r=wrap.getBoundingClientRect(),fx=(e.clientX-r.left)/r.width,fy=(e.clientY-r.top)/r.height;
      if(editMode==='text')createTextAt(i,fx,fy);
      else if(editMode==='image'){pendingImg={page:i,fx,fy};$('imgFile').click();}
      else if(editMode==='delete')deletePage(i);
      else if(editMode==='rotate')rotatePage(i);
      else if(editMode==='move')status('↔️ لترتيب الصفحة '+(editPages[i].idx+1)+' استخدم زري «تقديم» و«تأخير» أسفلها.');
      else if(editMode==='select'){if(selText||selEl){selText=null;selEl=null;drawThumbs();}}
      else if(fsPage===null){openFs(i);setEditMode('select',true);}
      else{selText=null;selEl=null;drawThumbs();}
    });
  });

  document.querySelectorAll('.pageWrap').forEach(wrap=>{
    if(wrap.dataset.boundDraw)return;wrap.dataset.boundDraw='1';
    const i=+wrap.dataset.page;
    wrap.addEventListener('pointerdown',e=>{
      if(!['pen','arrow','line','rect','ellipse'].includes(editMode))return;
      if(e.target.closest('.elBox'))return;
      e.preventDefault();
      const r=wrap.getBoundingClientRect(),fx=clamp01((e.clientX-r.left)/r.width),fy=clamp01((e.clientY-r.top)/r.height);
      const el={id:++textSeq,type:editMode,color:$('elColor').value,widthFrac:(+$('elWidth').value||3)/612,x1:fx,y1:fy,x2:fx,y2:fy,points:editMode==='pen'?[[fx,fy]]:null};
      editPages[i].els.push(el);drawing={page:i,el,wrap};
      try{wrap.setPointerCapture(e.pointerId);}catch(_){}
      const svg=wrap.querySelector('.elSvg');if(svg){svg.outerHTML=elsSvg(editPages[i]);bindShapeEvents();}
    });
    wrap.addEventListener('pointermove',e=>{
      if(!drawing||drawing.page!==i)return;
      const r=wrap.getBoundingClientRect(),fx=clamp01((e.clientX-r.left)/r.width),fy=clamp01((e.clientY-r.top)/r.height),el=drawing.el;
      if(el.type==='pen'){const last=el.points[el.points.length-1];if(Math.hypot(fx-last[0],fy-last[1])>0.003)el.points.push([fx,fy]);}
      else{el.x2=fx;el.y2=fy;}
      const svg=wrap.querySelector('.elSvg');if(svg)svg.outerHTML=elsSvg(editPages[i]);bindShapeEvents();
    });
    wrap.addEventListener('pointerup',()=>{
      if(!drawing||drawing.page!==i)return;
      const el=drawing.el;drawing=null;
      const tiny=el.type==='pen'?el.points.length<2:Math.hypot(el.x2-el.x1,el.y2-el.y1)<0.01;
      if(tiny){editPages[i].els=editPages[i].els.filter(x=>x.id!==el.id);}
      else{
        elHistory.push({page:editPages[i],kind:'el',id:el.id});
        selEl={page:editPages[i],el};selText=null;
        status('✅ رُسم العنصر وهو محدد الآن: اسحبه لتحريكه أو عدّل حجمه.');
      }
      drawThumbs();if(!tiny)setEditMode('select',true);
    });
    wrap.addEventListener('pointercancel',()=>{
      if(!drawing||drawing.page!==i)return;
      editPages[i].els=editPages[i].els.filter(x=>x.id!==drawing.el.id);drawing=null;drawThumbs();
    });
  });

  bindShapeEvents();

  document.querySelectorAll('.elBox').forEach(box=>{
    if(box.dataset.bound)return;box.dataset.bound='1';
    const i=+box.dataset.page,id=+box.dataset.id,el=editPages[i].els.find(x=>x.id===id);
    if(!el)return;const wrap=box.closest('.pageWrap');
    box.addEventListener('pointerdown',e=>{
      if(e.target.closest('.txtResize')||!['select','none','image'].includes(editMode))return;
      e.preventDefault();e.stopPropagation();
      const r=wrap.getBoundingClientRect();
      selEl={page:editPages[i],el};selText=null;
      document.querySelectorAll('.elBox.sel,.txtBox.sel,.elShape.sel').forEach(x=>x.classList.remove('sel'));
      box.classList.add('sel');renderSelBar();
      const sx=e.clientX,sy=e.clientY,ox=el.x,oy=el.y;
      const mv=ev=>{
        el.x=Math.max(0,Math.min(1-el.w,ox+(ev.clientX-sx)/r.width));
        el.y=Math.max(0,Math.min(1-el.h,oy+(ev.clientY-sy)/r.height));
        box.style.left=(el.x*100)+'%';box.style.top=(el.y*100)+'%';
      };
      const up=()=>{window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);drawThumbs();};
      window.addEventListener('pointermove',mv);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
    });
    const rz=box.querySelector('.txtResize');
    rz.addEventListener('pointerdown',e=>{
      e.preventDefault();e.stopPropagation();
      const r=wrap.getBoundingClientRect(),sx=e.clientX,ow=el.w,asp=el.h/Math.max(0.01,el.w);
      try{rz.setPointerCapture(e.pointerId);}catch(_){}
      const mv=ev=>{
        el.w=Math.max(0.06,Math.min(1-el.x,ow+(ev.clientX-sx)/r.width));
        el.h=Math.min(1-el.y,el.w*asp);
        box.style.width=(el.w*100)+'%';box.style.height=(el.h*100)+'%';
      };
      const up=()=>{rz.removeEventListener('pointermove',mv);rz.removeEventListener('pointerup',up);drawThumbs();};
      rz.addEventListener('pointermove',mv);rz.addEventListener('pointerup',up);
    });
  });

  document.querySelectorAll('.txtBox').forEach(box=>{
    if(box.dataset.bound)return;box.dataset.bound='1';
    const i=+box.dataset.page,id=+box.dataset.id,t=editPages[i].texts.find(x=>x.id===id);
    if(!t)return;const wrap=box.closest('.pageWrap'),ta=box.querySelector('textarea');
    ta.addEventListener('input',()=>{t.text=ta.value;});
    ta.addEventListener('focus',()=>{if(!selText||selText.text!==t)selectText(editPages[i],t,false);});
    box.querySelector('.txtOk').addEventListener('click',e=>{e.stopPropagation();t.text=ta.value;confirmText(i,id);});
    box.querySelector('.txtDel').addEventListener('click',e=>{e.stopPropagation();deleteText(i,id);});
    const drag=box.querySelector('.txtDrag');
    drag.addEventListener('pointerdown',e=>{
      e.preventDefault();e.stopPropagation();
      const r=wrap.getBoundingClientRect();
      selText={page:editPages[i],text:t};selEl=null;syncTxtTools(t);
      document.querySelectorAll('.elBox.sel,.txtBox.sel,.elShape.sel').forEach(x=>x.classList.remove('sel'));
      box.classList.add('sel');renderSelBar();
      const sx=e.clientX,sy=e.clientY,ox=t.x,oy=t.y;
      const mv=ev=>{
        t.x=Math.max(0,Math.min(1-t.w,ox+(ev.clientX-sx)/r.width));
        t.y=Math.max(0,Math.min(1-t.h,oy+(ev.clientY-sy)/r.height));
        box.style.left=(t.x*100)+'%';box.style.top=(t.y*100)+'%';
      };
      const up=()=>{window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);drawThumbs();};
      window.addEventListener('pointermove',mv);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
    });
    const rz=box.querySelector('.txtResize');
    rz.addEventListener('pointerdown',e=>{
      e.preventDefault();e.stopPropagation();
      const r=wrap.getBoundingClientRect(),sx=e.clientX,sy=e.clientY,ow=t.w,oh=t.h;
      try{rz.setPointerCapture(e.pointerId);}catch(_){}
      const mv=ev=>{
        t.w=Math.max(0.15,Math.min(1-t.x,ow+(ev.clientX-sx)/r.width));
        t.h=Math.max(0.05,Math.min(1-t.y,oh+(ev.clientY-sy)/r.height));
        box.style.width=(t.w*100)+'%';box.style.height=(t.h*100)+'%';
      };
      const up=()=>{rz.removeEventListener('pointermove',mv);rz.removeEventListener('pointerup',up);drawThumbs();};
      rz.addEventListener('pointermove',mv);rz.addEventListener('pointerup',up);
    });
  });
}

function elsSvg(p){
  const shapes=(p.els||[]).filter(e=>e.type!=='image').map(e=>{
    const sw=Math.max(1.5,e.widthFrac*1000),sel=selEl&&selEl.el===e?' sel':'';
    const common=`class="elShape${sel}" data-id="${e.id}" stroke="${esc(e.color)}" stroke-width="${sw}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
    const hit=`class="elShape hit" data-id="${e.id}" stroke-width="${Math.max(36,sw*6)}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
    if(e.type==='pen'){const pts=e.points.map(pt=>(pt[0]*1000)+','+(pt[1]*1000)).join(' ');return `<polyline ${hit} points="${pts}"/><polyline ${common} points="${pts}"/>`;}
    if(e.type==='line')return `<line ${hit} x1="${e.x1*1000}" y1="${e.y1*1000}" x2="${e.x2*1000}" y2="${e.y2*1000}"/><line ${common} x1="${e.x1*1000}" y1="${e.y1*1000}" x2="${e.x2*1000}" y2="${e.y2*1000}"/>`;
    if(e.type==='arrow'){const ang=Math.atan2(e.y2-e.y1,e.x2-e.x1),hl=0.045,a1=ang+2.65,a2=ang-2.65;return `<g ${common}><line x1="${e.x1*1000}" y1="${e.y1*1000}" x2="${e.x2*1000}" y2="${e.y2*1000}"/><polyline points="${(e.x2+hl*Math.cos(a1))*1000},${(e.y2+hl*Math.sin(a1))*1000} ${e.x2*1000},${e.y2*1000} ${(e.x2+hl*Math.cos(a2))*1000},${(e.y2+hl*Math.sin(a2))*1000}"/></g>`;}
    if(e.type==='rect')return `<rect ${hit} x="${Math.min(e.x1,e.x2)*1000}" y="${Math.min(e.y1,e.y2)*1000}" width="${Math.abs(e.x2-e.x1)*1000}" height="${Math.abs(e.y2-e.y1)*1000}"/><rect ${common} x="${Math.min(e.x1,e.x2)*1000}" y="${Math.min(e.y1,e.y2)*1000}" width="${Math.abs(e.x2-e.x1)*1000}" height="${Math.abs(e.y2-e.y1)*1000}"/>`;
    if(e.type==='ellipse')return `<ellipse ${hit} cx="${(e.x1+e.x2)/2*1000}" cy="${(e.y1+e.y2)/2*1000}" rx="${Math.abs(e.x2-e.x1)/2*1000}" ry="${Math.abs(e.y2-e.y1)/2*1000}"/><ellipse ${common} cx="${(e.x1+e.x2)/2*1000}" cy="${(e.y1+e.y2)/2*1000}" rx="${Math.abs(e.x2-e.x1)/2*1000}" ry="${Math.abs(e.y2-e.y1)/2*1000}"/>`;
    return '';
  }).join('');
  return `<svg class="elSvg" viewBox="0 0 1000 1000" preserveAspectRatio="none">${shapes}</svg>`;
}

function bindShapeEvents(){
  document.querySelectorAll('.elShape').forEach(sh=>{
    if(sh.dataset.bound)return;sh.dataset.bound='1';
    sh.addEventListener('pointerdown',e=>{
      if(!['select','none'].includes(editMode))return;
      const wrap=sh.closest('.pageWrap'),i=+wrap.dataset.page,id=+sh.dataset.id,el=editPages[i].els.find(x=>x.id===id);
      if(!el)return;e.preventDefault();e.stopPropagation();
      const r=wrap.getBoundingClientRect();
      selEl={page:editPages[i],el};selText=null;
      document.querySelectorAll('.elBox.sel,.txtBox.sel,.elShape.sel').forEach(x=>x.classList.remove('sel'));
      sh.classList.add('sel');renderSelBar();
      const sx=e.clientX,sy=e.clientY,snap=JSON.parse(JSON.stringify(el)),bb=elBBox(snap);
      const mv=ev=>{
        const dx=Math.max(-bb.x1,Math.min(1-bb.x2,(ev.clientX-sx)/r.width));
        const dy=Math.max(-bb.y1,Math.min(1-bb.y2,(ev.clientY-sy)/r.height));
        if(el.type==='pen')el.points=snap.points.map(pt=>[pt[0]+dx,pt[1]+dy]);
        else{el.x1=snap.x1+dx;el.y1=snap.y1+dy;el.x2=snap.x2+dx;el.y2=snap.y2+dy;}
        const svg=wrap.querySelector('.elSvg');if(svg)svg.outerHTML=elsSvg(editPages[i]);
      };
      const up=()=>{window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);drawThumbs();};
      window.addEventListener('pointermove',mv);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
    });
  });
}

function elBBox(el){
  if(el.type==='pen'){const xs=el.points.map(p=>p[0]),ys=el.points.map(p=>p[1]);return{x1:Math.min(...xs),y1:Math.min(...ys),x2:Math.max(...xs),y2:Math.max(...ys)};}
  if(el.type==='image')return{x1:el.x,y1:el.y,x2:el.x+el.w,y2:el.y+el.h};
  return{x1:Math.min(el.x1,el.x2),y1:Math.min(el.y1,el.y2),x2:Math.max(el.x1,el.x2),y2:Math.max(el.y1,el.y2)};
}

function renderSelBar(){
  let html='';
  if(selText)html='<b>مربع نص محدد:</b>';
  else if(selEl)html='<b>'+({pen:'رسم بالقلم',arrow:'سهم',line:'خط',rect:'مستطيل',ellipse:'دائرة',image:'صورة'}[selEl.el.type]||'عنصر')+' محدد:</b>';
  if(html)html+='<button onclick="nudgeSel(0,-1)">▲ أعلى</button><button onclick="nudgeSel(0,1)">▼ أسفل</button><button onclick="nudgeSel(1,0)">▶ يمين</button><button onclick="nudgeSel(-1,0)">◀ يسار</button><button onclick="resizeSel(1.15)">+ تكبير</button><button onclick="resizeSel(0.87)">− تصغير</button><button onclick="duplicateSel()">نسخ</button><button class="danger" onclick="deleteSelEl()">🗑 حذف</button>';
  ['selRow','fsSelRow'].forEach(id=>{const d=$(id);if(d){d.innerHTML=html;d.classList.toggle('open',!!html);}});
  const ctx=$('fsCtxRow');if(ctx&&(selText||selEl))ctx.style.display='flex';
}

function nudgeSel(dx,dy){
  const st=0.01;
  if(selText){const t=selText.text;t.x=Math.max(0,Math.min(1-t.w,t.x+dx*st));t.y=Math.max(0,Math.min(1-t.h,t.y+dy*st));}
  else if(selEl){
    const el=selEl.el,bb=elBBox(el);
    dx=Math.max(-bb.x1,Math.min(1-bb.x2,dx*st));
    dy=Math.max(-bb.y1,Math.min(1-bb.y2,dy*st));
    if(el.type==='pen')el.points=el.points.map(p=>[p[0]+dx,p[1]+dy]);
    else if(el.type==='image'){el.x+=dx;el.y+=dy;}
    else{el.x1+=dx;el.x2+=dx;el.y1+=dy;el.y2+=dy;}
  }else return status('⚠️ حدّد عنصرًا أولًا بالضغط عليه.');
  drawThumbs();
}

function resizeSel(f){
  if(selText){const t=selText.text;t.w=Math.max(0.12,Math.min(1-t.x,t.w*f));t.h=Math.max(0.04,Math.min(1-t.y,t.h*f));t.sizeFrac=Math.max(0.012,Math.min(0.09,t.sizeFrac*f));}
  else if(selEl){
    const el=selEl.el,bb=elBBox(el),cx=(bb.x1+bb.x2)/2,cy=(bb.y1+bb.y2)/2;
    if(el.type==='image'){el.w=Math.max(0.05,Math.min(1,el.w*f));el.h=Math.max(0.03,Math.min(1,el.h*f));el.x=Math.max(0,Math.min(1-el.w,cx-el.w/2));el.y=Math.max(0,Math.min(1-el.h,cy-el.h/2));}
    else if(el.type==='pen')el.points=el.points.map(p=>[clamp01(cx+(p[0]-cx)*f),clamp01(cy+(p[1]-cy)*f)]);
    else{el.x1=clamp01(cx+(el.x1-cx)*f);el.x2=clamp01(cx+(el.x2-cx)*f);el.y1=clamp01(cy+(el.y1-cy)*f);el.y2=clamp01(cy+(el.y2-cy)*f);}
  }else return status('⚠️ حدّد عنصرًا أولًا.');
  drawThumbs();
}

function duplicateSel(){
  if(selText){const t=JSON.parse(JSON.stringify(selText.text));t.id=++textSeq;t.x=Math.min(1-t.w,t.x+0.03);t.y=Math.min(1-t.h,t.y+0.03);selText.page.texts.push(t);elHistory.push({page:selText.page,kind:'text',id:t.id});selText={page:selText.page,text:t};}
  else if(selEl){
    const el=JSON.parse(JSON.stringify(selEl.el));el.id=++textSeq;
    if(el.type==='pen')el.points=el.points.map(p=>[clamp01(p[0]+0.03),clamp01(p[1]+0.03)]);
    else if(el.type==='image'){el.x=Math.min(1-el.w,el.x+0.03);el.y=Math.min(1-el.h,el.y+0.03);}
    else{el.x1=clamp01(el.x1+0.03);el.x2=clamp01(el.x2+0.03);el.y1=clamp01(el.y1+0.03);el.y2=clamp01(el.y2+0.03);}
    selEl.page.els.push(el);elHistory.push({page:selEl.page,kind:'el',id:el.id});selEl={page:selEl.page,el};
  }else return status('⚠️ حدّد عنصرًا أولًا.');
  drawThumbs();status('نُسخ العنصر؛ اسحب النسخة الجديدة إلى موضعها.');
}

function deleteSelEl(){
  if(selText){deleteText(editPages.indexOf(selText.page),selText.text.id);return;}
  if(!selEl)return status('⚠️ حدّد عنصرًا أولًا.');
  if(!confirm('حذف العنصر المحدد من الصفحة؟'))return;
  selEl.page.els=selEl.page.els.filter(x=>x.id!==selEl.el.id);selEl=null;drawThumbs();
}

function undoEl(){
  const last=elHistory.pop();if(!last)return status('لا شيء للتراجع عنه.');
  if(last.kind==='text')last.page.texts=last.page.texts.filter(x=>x.id!==last.id);
  else last.page.els=last.page.els.filter(x=>x.id!==last.id);
  selEl=null;selText=null;drawThumbs();status('↩ تم التراجع عن آخر إضافة.');
}

function initEditorImgPicker(){
  const imgInp=$('imgFile');if(!imgInp)return;
  imgInp.addEventListener('change',()=>{
    const f=imgInp.files[0];imgInp.value='';
    if(!f||!pendingImg)return;
    const pos=pendingImg;pendingImg=null;
    const rd=new FileReader();
    rd.onload=()=>{
      const img=new Image();
      img.onload=()=>{
        const asp=img.naturalHeight/Math.max(1,img.naturalWidth);
        let w=0.38,h=w*asp;if(h>0.6){h=0.6;w=h/asp;}
        const el={id:++textSeq,type:'image',src:rd.result,x:Math.max(0,Math.min(1-w,pos.fx-w/2)),y:Math.max(0,Math.min(1-h,pos.fy-h/2)),w,h};
        editPages[pos.page].els.push(el);
        elHistory.push({page:editPages[pos.page],kind:'el',id:el.id});
        selEl={page:editPages[pos.page],el};drawThumbs();setEditMode('select',true);
      };
      img.onerror=()=>status('⚠️ تعذر قراءة هذه الصورة.');
      img.src=rd.result;
    };
    rd.onerror=()=>status('⚠️ تعذر قراءة ملف الصورة.');
    rd.readAsDataURL(f);
  });
}

async function rotatePage(i){
  if(i==null||!editPages[i])return;
  const p=editPages[i];p.rot=(p.rot+90)%360;
  try{
    const d=await pdfDoc(editFile),pg=await d.getPage(p.idx+1);
    const vp=pg.getViewport({scale:1,rotation:(pg.rotate+p.rot)%360});
    const sc=Math.max(1.6,Math.min(3,1100/Math.max(1,vp.width)));
    const c=await renderPage(pg,sc,(pg.rotate+p.rot)%360);
    p.img=c.toDataURL('image/jpeg',0.92);p.ratio=c.width/Math.max(1,c.height);p.hiImg=null;p.hiRot=null;
  }catch(_){}
  if(fsPage!==null)fsZoom=1;
  drawThumbs();
  if(fsPage!==null)requestAnimationFrame(()=>fsLayout(true));
  status('دُوّرت الصفحة '+(p.idx+1)+' إلى '+p.rot+'°.');
}

function deletePage(i){
  if(i==null||!editPages[i])return;
  if(!confirm('حذف الصفحة '+(editPages[i].idx+1)+' من الناتج؟ لن يتأثر ملفك الأصلي.'))return;
  editPages.splice(i,1);selText=null;selEl=null;
  if(fsPage!==null){
    if(!editPages.length){fsPage=null;setScrollLock('fs',false);}
    else fsPage=Math.min(fsPage,editPages.length-1);
  }
  drawThumbs();status('حُذفت الصفحة من الناتج.');
}

function movePage(i,d){
  if(i==null)return;
  const j=i+d;
  if(j<0||j>=editPages.length){status(d<0?'هذه أول صفحة.':'هذه آخر صفحة.');return;}
  [editPages[i],editPages[j]]=[editPages[j],editPages[i]];
  if(fsPage===i)fsPage=j;else if(fsPage===j)fsPage=i;
  drawThumbs();status('تغيّر ترتيب الصفحة، وعناصرها معها.');
}

function wrapLines(x,text,maxW){
  const out=[];
  String(text).split('\n').forEach(par=>{
    const words=par.split(/\s+/).filter(Boolean);
    if(!words.length){out.push('');return;}
    let line='';
    words.forEach(w=>{
      const trial=line?line+' '+w:w;
      if(x.measureText(trial).width>maxW&&line){out.push(line);line=w;}
      else line=trial;
    });
    out.push(line);
  });
  return out;
}

/* تصدير PDF المعدّل مع مطابقة دقيقة لاتجاه دوران PDF (باتجاه عقارب الساعة) */
async function downloadEdited(ev){
  if(!gateCheck())return;
  if(!editFile||!editPages.length)return status('⚠️ لا أوراق للتنزيل.');
  const btn=(ev&&ev.currentTarget)||(ev&&ev.target)||null;
  const done=busy(btn,'جارٍ تجهيز PDF…');
  status('جارٍ تجهيز PDF المعدّل…');
  try{
    await ensureLibs(['PDFLib']);
    if(document.fonts&&document.fonts.ready)await document.fonts.ready;
    const src=await PDFLib.PDFDocument.load(await editFile.arrayBuffer());
    const out=await PDFLib.PDFDocument.create();
    const copied=await out.copyPages(src,editPages.map(p=>p.idx));
    copied.forEach((pg,i)=>{
      pg.setRotation(PDFLib.degrees(safeAngle(safeAngle(pg.getRotation()&&pg.getRotation().angle)+safeAngle(editPages[i].rot))));
      out.addPage(pg);
    });
    for(let i=0;i<editPages.length;i++){
      const texts=(editPages[i].texts||[]).filter(t=>t.text.trim()),els=editPages[i].els||[];
      if(!texts.length&&!els.length)continue;
      const pg=out.getPages()[i],{width,height}=pg.getSize();
      const rot=safeAngle(editPages[i].rot),swap=(rot===90||rot===270);
      const scale=2;
      const Wd=(swap?height:width)*scale,Hd=(swap?width:height)*scale;
      const c=document.createElement('canvas');c.width=width*scale;c.height=height*scale;
      const x=c.getContext('2d');
      // تحويل Canvas ليتطابق مع دوران PDF عند زيادة زاوية الدوران باتجاه عقارب الساعة
      if(rot===90)x.transform(0,-1,1,0,0,c.height);
      else if(rot===180)x.transform(-1,0,0,-1,c.width,c.height);
      else if(rot===270)x.transform(0,1,-1,0,c.width,0);
      for(const e of els){
        if(e.type==='image'){
          const im=await new Promise((res,rej)=>{const m=new Image();m.onload=()=>res(m);m.onerror=rej;m.src=e.src;});
          x.drawImage(im,e.x*Wd,e.y*Hd,e.w*Wd,e.h*Hd);continue;
        }
        x.strokeStyle=e.color;x.lineWidth=Math.max(1,e.widthFrac*Wd);x.lineCap='round';x.lineJoin='round';x.beginPath();
        if(e.type==='pen'){e.points.forEach((pt,k)=>k?x.lineTo(pt[0]*Wd,pt[1]*Hd):x.moveTo(pt[0]*Wd,pt[1]*Hd));x.stroke();}
        else if(e.type==='line'){x.moveTo(e.x1*Wd,e.y1*Hd);x.lineTo(e.x2*Wd,e.y2*Hd);x.stroke();}
        else if(e.type==='arrow'){
          x.moveTo(e.x1*Wd,e.y1*Hd);x.lineTo(e.x2*Wd,e.y2*Hd);
          const ang=Math.atan2((e.y2-e.y1)*Hd,(e.x2-e.x1)*Wd),hl=0.045*Wd;
          x.moveTo(e.x2*Wd,e.y2*Hd);x.lineTo(e.x2*Wd+hl*Math.cos(ang+2.65),e.y2*Hd+hl*Math.sin(ang+2.65));
          x.moveTo(e.x2*Wd,e.y2*Hd);x.lineTo(e.x2*Wd+hl*Math.cos(ang-2.65),e.y2*Hd+hl*Math.sin(ang-2.65));
          x.stroke();
        }
        else if(e.type==='rect'){x.strokeRect(Math.min(e.x1,e.x2)*Wd,Math.min(e.y1,e.y2)*Hd,Math.abs(e.x2-e.x1)*Wd,Math.abs(e.y2-e.y1)*Hd);}
        else if(e.type==='ellipse'){x.ellipse((e.x1+e.x2)/2*Wd,(e.y1+e.y2)/2*Hd,Math.abs(e.x2-e.x1)/2*Wd,Math.abs(e.y2-e.y1)/2*Hd,0,0,Math.PI*2);x.stroke();}
      }
      for(const t of texts){
        const sizePx=t.sizeFrac*Wd;
        x.font='700 '+sizePx+'px '+t.font+', Cairo, Tahoma, sans-serif';
        x.fillStyle=t.color;x.direction='rtl';x.textAlign=t.align;x.textBaseline='top';
        const pad=0.012*Wd,boxX=t.x*Wd,boxW=t.w*Wd;
        const tx=t.align==='right'?boxX+boxW-pad:t.align==='left'?boxX+pad:boxX+boxW/2;
        wrapLines(x,t.text,boxW-2*pad).forEach((ln,k)=>x.fillText(ln,tx,t.y*Hd+pad+k*sizePx*1.35));
      }
      const img=await out.embedPng(await (await fetch(c.toDataURL('image/png'))).arrayBuffer());
      pg.drawImage(img,{x:0,y:0,width,height});
    }
    if(editExtraIndices&&editExtraIndices.length){
      const extra=await out.copyPages(src,editExtraIndices);
      extra.forEach(pg=>out.addPage(pg));
    }
    download(new Blob([await out.save()],{type:'application/pdf'}),baseName(editFile)+'-معدّل.pdf');
    setFlow(5,'الخطوة ٥ من ٥: انتهى التعديل وملفك جاهز، والعناصر في المواضع نفسها التي رأيتها على الصفحات.');
  }catch(e){
    status('⚠️ '+arabicError(e)+' جرّب تحديث الصفحة ثم حاول مجددًا.');
  }finally{done();}
}
