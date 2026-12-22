/* ===== حوّلها: أدوات مساعدة مشتركة ===== */
'use strict';

const $=id=>document.getElementById(id);

function esc(x){
  return String(x==null?'':x).replace(/[&<>"']/g,c=>({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));
}

function xmlEsc(s){
  return String(s==null?'':s)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g,'')
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;');
}

function xmlDecode(s){
  return String(s==null?'':s)
    .replace(/&#x([0-9a-fA-F]+);/g,(_,h)=>String.fromCodePoint(parseInt(h,16)))
    .replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(parseInt(d,10)))
    .replace(/&apos;/g,"'")
    .replace(/&quot;/g,'"')
    .replace(/&gt;/g,'>')
    .replace(/&lt;/g,'<')
    .replace(/&amp;/g,'&');
}

function clamp01(v){return Math.max(0,Math.min(1,v));}
function safeAngle(v){const n=Number(v);return Number.isFinite(n)?((Math.round(n)%360)+360)%360:0;}
function baseName(f){return (f&&f.name?f.name:'file').replace(/\.[^.]+$/,'');}
function fileExt(f){return (f&&f.name&&f.name.includes('.')?f.name.split('.').pop():'').toLowerCase();}
function fmtSize(b){
  if(b<1024)return b+' بايت';
  if(b<1048576)return (b/1024).toFixed(1)+' كيلوبايت';
  return (b/1048576).toFixed(2)+' ميغابايت';
}

function isIOS(){
  return /iPad|iPhone|iPod/.test(navigator.userAgent)||
    (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
}

/* قفل/فتح تمرير الصفحة بطريقة مركزية لتجنب تعليق التمرير عند فتح أكثر من نافذة */
const _scrollLocks=new Set();
function setScrollLock(key,on){
  if(on)_scrollLocks.add(key);else _scrollLocks.delete(key);
  document.body.style.overflow=_scrollLocks.size?'hidden':'';
}

function paint(){return new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));}

function status(s){const el=$('status');if(el)el.textContent=s;}

function toast(msg,kind){
  const box=$('toasts');if(!box)return;
  const d=document.createElement('div');
  d.className='toast'+(kind?' '+kind:'');
  d.textContent=msg;
  box.appendChild(d);
  setTimeout(()=>{d.style.opacity='0';setTimeout(()=>d.remove(),300);},3600);
}

function busy(btn,label){
  if(!btn)return()=>{};
  const old=btn.innerHTML;
  btn.disabled=true;
  btn.innerHTML='<span class="spin"></span>'+esc(label);
  return()=>{btn.disabled=false;btn.innerHTML=old;};
}

function setProgress(pct,msg){
  const bar=$('bar'),txt=$('barTxt');
  if(bar)bar.style.width=Math.max(0,Math.min(100,pct))+'%';
  if(txt)txt.textContent=Math.round(pct)+'%'+(msg?' — '+msg:'');
  if(msg)status('جارٍ المعالجة: '+msg);
}

function arabicError(e){
  const m=String((e&&e.message)||e||'');
  if(/[\u0600-\u06FF]/.test(m))return m;
  if(/password|encrypt/i.test(m))return 'تعذرت قراءة الملف المحمي أو تشفيره؛ تحقق من كلمة المرور أو جرّب ملفًا آخر.';
  if(/invalid|corrupt|parse|header|xref|trailer/i.test(m))return 'تعذرت قراءة الملف؛ قد يكون تالفًا أو محميًا بكلمة مرور.';
  if(/memory|allocation|too large/i.test(m))return 'الملف كبير على ذاكرة المتصفح؛ جرّب ملفًا أصغر أو عدد صفحات أقل.';
  if(/network|fetch|failed to load/i.test(m))return 'تعذر تحميل إحدى مكتبات المعالجة؛ تحقق من اتصال الإنترنت وحاول مجددًا.';
  return 'تعذر إتمام العملية على هذا الملف.';
}

/* تحليل نطاقات الصفحات (مثل "1-3, 5") مع التحقق الصارم */
function parsePageRanges(spec,maxPages){
  const clean=String(spec||'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\s+/g,'').replace(/،/g,',');
  if(!clean){
    return {indices:Array.from({length:maxPages},(_,i)=>i),error:''};
  }
  const indices=[],parts=clean.split(',').filter(Boolean);
  if(!parts.length)return {indices:[],error:'أدخل أرقام صفحات صحيحة مثل: 1-3,5'};
  for(const part of parts){
    const m=part.match(/^(\d+)(?:-(\d+))?$/);
    if(!m)return {indices:[],error:'صيغة الصفحات غير صحيحة: «'+part+'». استخدم مثل: 1-3,5'};
    const a=parseInt(m[1],10),b=m[2]?parseInt(m[2],10):a;
    if(a<1||b<1)return {indices:[],error:'أرقام الصفحات تبدأ من 1.'};
    const step=a<=b?1:-1;
    for(let i=a;step>0?i<=b:i>=b;i+=step){
      if(i<=maxPages)indices.push(i-1);
    }
  }
  if(!indices.length){
    return {indices:[],error:'الصفحات المطلوبة خارج نطاق المستند (عدد الصفحات: '+maxPages+').'};
  }
  return {indices,error:''};
}

/* التحقق من صحة الآيبان السعودي (SA + 22 رقمًا + تدقيق mod-97 القياسي) */
function validateSaudiIban(raw){
  const iban=String(raw||'').replace(/\s+/g,'').toUpperCase();
  if(!iban)return {valid:true,iban:'',error:''};
  if(!/^SA\d{22}$/.test(iban)){
    return {valid:false,iban,error:'الآيبان السعودي يبدأ بـ SA ثم 22 رقمًا؛ تحقق منه قبل الحفظ.'};
  }
  const rearranged=iban.slice(4)+iban.slice(0,4);
  const numeric=rearranged.replace(/[A-Z]/g,ch=>String(ch.charCodeAt(0)-55));
  let rem=0;
  for(let i=0;i<numeric.length;i++){
    rem=(rem*10+Number(numeric[i]))%97;
  }
  if(rem!==1){
    return {valid:false,iban,error:'رقم التحقق للآيبان السعودي غير صحيح؛ راجع جميع الأرقام.'};
  }
  return {valid:true,iban,error:''};
}

/* ===== التحميل عند الحاجة لجميع المكتبات الثقيلة لتسريع فتح الصفحة ===== */
const CDN_LIBS={
  PDFLib:{
    url:'https://cdn.jsdelivr.net/npm/@cantoo/pdf-lib@2.11.1/dist/pdf-lib.min.js',
    check:()=>!!window.PDFLib
  },
  pdfjsLib:{
    url:'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
    worker:'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
    check:()=>!!window.pdfjsLib,
    after:()=>{try{window.pdfjsLib.GlobalWorkerOptions.workerSrc=CDN_LIBS.pdfjsLib.worker;}catch(_){}}
  },
  JSZip:{
    url:'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
    check:()=>!!window.JSZip
  },
  XLSX:{
    url:'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
    check:()=>!!window.XLSX
  },
  ExcelJS:{
    url:'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js',
    check:()=>!!window.ExcelJS
  },
  PptxGenJS:{
    url:'https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js',
    check:()=>!!window.PptxGenJS
  },
  mammoth:{
    url:'https://cdn.jsdelivr.net/npm/mammoth@1.6.0/mammoth.browser.min.js',
    check:()=>!!window.mammoth
  },
  docx:{
    url:'https://cdn.jsdelivr.net/npm/docx-preview@0.3.3/dist/docx-preview.min.js',
    check:()=>!!(window.docx&&typeof window.docx.renderAsync==='function')
  },
  html2canvas:{
    url:'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js',
    check:()=>!!window.html2canvas
  },
  jspdf:{
    url:'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
    check:()=>!!window.jspdf
  },
  Tesseract:{
    url:'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js',
    check:()=>!!window.Tesseract
  }
};

const _libPromises={};
function loadLib(name){
  const spec=CDN_LIBS[name];
  if(!spec)return Promise.resolve(false);
  if(spec.check()){if(spec.after)spec.after();return Promise.resolve(true);}
  if(_libPromises[name])return _libPromises[name];
  _libPromises[name]=new Promise(resolve=>{
    const sc=document.createElement('script');
    sc.src=spec.url;
    sc.async=true;
    sc.crossOrigin='anonymous';
    sc.onload=()=>{
      if(spec.check()){if(spec.after)spec.after();resolve(true);}
      else{delete _libPromises[name];resolve(false);}
    };
    sc.onerror=()=>{delete _libPromises[name];resolve(false);};
    document.head.appendChild(sc);
  });
  return _libPromises[name];
}

async function ensureLibs(names){
  const list=[...new Set(names||[])];
  if(!list.length)return true;
  const results=await Promise.all(list.map(loadLib));
  return results.every(Boolean);
}

/* تحويل صورة (WebP/GIF/BMP/SVG/PNG/JPG) إلى PNG أو JPEG متوافق مع PDF-lib */
async function normalizeImageForPdf(file){
  const buf=await file.arrayBuffer();
  const bytes=new Uint8Array(buf);
  const isPng=bytes.length>=8&&bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4E&&bytes[3]===0x47;
  const isJpg=bytes.length>=3&&bytes[0]===0xFF&&bytes[1]===0xD8&&bytes[2]===0xFF;
  if(isPng)return {bytes:buf,kind:'png'};
  if(isJpg)return {bytes:buf,kind:'jpg'};
  const url=URL.createObjectURL(file);
  try{
    const img=await new Promise((res,rej)=>{
      const im=new Image();
      im.onload=()=>res(im);
      im.onerror=()=>rej(new Error('تعذرت قراءة الصورة: '+file.name));
      im.src=url;
    });
    const c=document.createElement('canvas');
    c.width=Math.max(1,img.naturalWidth||img.width);
    c.height=Math.max(1,img.naturalHeight||img.height);
    const cx=c.getContext('2d');
    cx.fillStyle='#ffffff';
    cx.fillRect(0,0,c.width,c.height);
    cx.drawImage(img,0,0,c.width,c.height);
    const blob=await new Promise(res=>c.toBlob(res,'image/jpeg',0.92));
    if(!blob)throw new Error('تعذر تحويل الصورة: '+file.name);
    return {bytes:await blob.arrayBuffer(),kind:'jpg'};
  }finally{
    URL.revokeObjectURL(url);
  }
}

/* تصدير الأدوات لاختبارات Node.js عند الحاجة */
if(typeof module!=='undefined'&&module.exports){
  module.exports={esc,xmlEsc,xmlDecode,clamp01,safeAngle,baseName,fileExt,fmtSize,parsePageRanges,validateSaudiIban};
}
