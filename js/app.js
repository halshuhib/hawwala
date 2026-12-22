/* ===== حوّلها: التطبيق الرئيسي، الأدوات الـ 15، وقائمة الملفات ===== */
'use strict';

const CATS=[
  ['all','الكل'],
  ['organize','تنظيم الصفحات'],
  ['from','تحويل من PDF'],
  ['to','تحويل إلى PDF'],
  ['improve','تحسين PDF'],
  ['edit','تحرير PDF'],
  ['protect','حماية PDF']
];

const TOOLS=[
  ['merge','دمج PDF','organize','🧩','اجمع عدة ملفات PDF في ملف واحد بالترتيب الذي تختاره.'],
  ['split','استخراج صفحات من PDF','organize','✂️','استخرج الصفحات التي تحددها في ملف PDF واحد.'],
  ['rotate','تدوير PDF','organize','🔄','دوّر صفحات المستند 90 أو 180 أو 270 درجة.'],
  ['pdf-word','PDF إلى Word','from','📝','حوّل PDF إلى Word عربي RTL بجداوله وألوانه وصوره، أو بوضع تطابق تام للتصميم أو OCR.'],
  ['pdf-excel','PDF إلى Excel','from','📊','حوّل جداول PDF إلى Excel RTL مع الحفاظ على الأعمدة والصفوف والألوان والدمج.'],
  ['pdf-ppt','PDF إلى PowerPoint','from','📽️','حوّل كل صفحة إلى شريحة عرض تقديمي.'],
  ['pdf-images','PDF إلى صور','from','🖼️','حوّل صفحات PDF إلى صور PNG داخل ملف مضغوط.'],
  ['word-pdf','Word إلى PDF','to','📄','حوّل مستند Word (.docx) إلى PDF مع محاولة حفظ التنسيق.'],
  ['excel-pdf','Excel إلى PDF','to','📈','حوّل جداول Excel العربية إلى PDF مرتب الصفحات.'],
  ['ppt-pdf','PowerPoint إلى PDF','to','🎞️','حوّل نصوص شرائح العرض (.pptx) إلى مستند PDF.'],
  ['images-pdf','صور إلى PDF','to','🌄','اجمع صور PNG وJPG وWebP وGIF وBMP في ملف PDF واحد.'],
  ['compress','ضغط PDF','improve','🗜️','صغّر حجم الملف بثلاث درجات مع الحفاظ على الجودة قدر المستطاع.'],
  ['ocr','استخراج النص (OCR)','improve','🔍','استخرج النص من الصور وجميع صفحات ملفات PDF الممسوحة عربيًا وإنجليزيًا.'],
  ['edit','التعديل على ملف PDF','edit','✏️','أضف نصًا أو صورة أو رسمًا على صفحات PDF، وحرّك العناصر ورتّب الصفحات أو احذفها أو دوّرها.'],
  ['protect','حماية PDF','protect','🔒','احمِ مستندك بكلمة مرور فتح وتشفير AES-256 داخل متصفحك.']
];

const TOOL_DEPS={
  'merge':['PDFLib'],
  'split':['PDFLib'],
  'rotate':['PDFLib'],
  'protect':['PDFLib'],
  'compress':['PDFLib','pdfjsLib'],
  'images-pdf':['PDFLib'],
  'edit':['PDFLib','pdfjsLib'],
  'pdf-word':['pdfjsLib','JSZip'],
  'pdf-excel':['pdfjsLib','JSZip'],
  'pdf-ppt':['pdfjsLib','PptxGenJS'],
  'pdf-images':['pdfjsLib','JSZip'],
  'word-pdf':['mammoth','jspdf','html2canvas'],
  'excel-pdf':['XLSX','jspdf','html2canvas'],
  'ppt-pdf':['JSZip','jspdf','html2canvas'],
  'ocr':['pdfjsLib','Tesseract']
};

const ACCEPT={
  'merge':['.pdf','ملفات PDF (يمكن اختيار أكثر من ملف للدمج)'],
  'split':['.pdf','ملف PDF واحد'],
  'rotate':['.pdf','ملف PDF واحد'],
  'pdf-word':['.pdf','ملف PDF واحد'],
  'pdf-excel':['.pdf','ملف PDF واحد'],
  'pdf-ppt':['.pdf','ملف PDF واحد'],
  'pdf-images':['.pdf','ملف PDF واحد'],
  'word-pdf':['.docx','ملف Word الحديث (.docx)'],
  'excel-pdf':['.xlsx,.xls,.csv','ملف Excel أو CSV'],
  'ppt-pdf':['.pptx','ملف PowerPoint الحديث (.pptx)'],
  'images-pdf':['image/*,.png,.jpg,.jpeg,.webp,.gif,.bmp','صور PNG أو JPG أو WebP أو GIF أو BMP'],
  'compress':['.pdf','ملف PDF واحد'],
  'ocr':['.pdf,image/*','ملف PDF أو صورة'],
  'edit':['.pdf','ملف PDF واحد'],
  'protect':['.pdf','ملف PDF واحد']
};

const PALETTE=['#fef2f2','#eff6ff','#f0fdf4','#fff7ed','#faf5ff','#ecfeff','#fdf2f8','#fefce8'];

let cat='all',tool='pdf-word',resultBlob=null,resultName='';
let selectedFiles=[],syncingFiles=false,fileDrag=null;

function renderTools(){
  $('cats').innerHTML=CATS.map(c=>
    `<span class="cat${c[0]===cat?' on':''}" data-cat="${c[0]}">${esc(c[1])}</span>`
  ).join('');
  $('tools').innerHTML=TOOLS.filter(t=>cat==='all'||t[2]===cat).map(t=>
    `<div class="card tool${t[0]===tool?' sel':''}" data-tool="${t[0]}" tabindex="0" role="button"><span class="ic" style="--cbg:${PALETTE[TOOLS.indexOf(t)%PALETTE.length]}">${t[3]}</span><h3>${esc(t[1])}</h3><p>${esc(t[4])}</p></div>`
  ).join('');
}

function setStep(n){
  [...document.querySelectorAll('#steps .step')].forEach((e,i)=>{
    e.className='step'+(i+1<n?' done':i+1===n?' on':'');
    if(i+1===n)e.setAttribute('aria-current','step');else e.removeAttribute('aria-current');
  });
}

function setFlow(n,msg){
  setStep(n);
  const nx=$('nextStep');if(nx&&msg)nx.textContent=msg;
  if(msg)status(msg);
}

function isMulti(){return ['merge','images-pdf'].includes(tool);}

function pick(t,el){
  const meta=TOOLS.find(x=>x[0]===t);if(!meta)return;
  tool=t;
  const n=meta[1];
  if(t==='rotate'&&!['90','180','270'].includes($('opt').value))$('opt').value='90';
  if(t==='compress'&&!['normal','medium','max'].includes($('opt').value))$('opt').value='normal';
  document.querySelectorAll('.tool').forEach(e=>e.classList.remove('sel'));
  if(el)el.classList.add('sel');
  $('wsTitle').textContent=n;
  $('wsDesc').textContent=meta[4]||'';
  $('wsIc').textContent=meta[3]||'📄';
  $('wsIc').style.setProperty('--cbg',PALETTE[TOOLS.indexOf(meta)%PALETTE.length]);
  const ac=ACCEPT[t]||['',''];
  $('file').accept=ac[0];
  $('acceptHint').textContent='نوع الملف المطلوب: '+ac[1]+' — ملفاتك تُعالج في متصفحك ولا تُرفع إلى خادم.';
  $('chosenTool').textContent='الأداة المختارة: '+n;
  $('toolTitle').textContent='٢ — أرفق ملفك لأداة: '+n;
  document.body.classList.add('ws');
  $('file').multiple=isMulti();
  $('optRow').classList.toggle('show',['compress','rotate'].includes(t));
  $('optLabel').textContent=t==='rotate'?'زاوية التدوير':'درجة الضغط';
  [...$('opt').options].forEach(o=>{
    o.hidden=t==='rotate'?!['90','180','270'].includes(o.value):!['normal','medium','max'].includes(o.value);
  });
  $('pdfWordModeRow').classList.toggle('show',t==='pdf-word');
  $('pagesRow').classList.toggle('show',t==='split'||t==='ocr');
  $('pagesLabel').textContent=t==='ocr'
    ?'صفحات PDF المطلوبة للاستخراج (اختياري — فارغ يعني كل الصفحات)'
    :'الصفحات المطلوبة (اختياري — فارغ يعني كل الصفحات)';
  $('passRow').classList.toggle('show',t==='protect');
  if(selectedFiles.length)clearFiles(true);
  const dz=$('dropZone');dz.classList.remove('compact');
  dz.querySelector('h3').textContent=isMulti()?'اضغط هنا لاختيار ملفاتك من جهازك':'اضغط هنا لاختيار ملفك من جهازك';
  dz.querySelector('.dzBtn').textContent=isMulti()?'📎 اختيار الملفات من الجهاز':'📎 اختيار الملف من الجهاز';
  updateRunState();
  // تحميل مسبق هادئ لمكتبات الأداة المختارة
  ensureLibs(TOOL_DEPS[t]||[]).catch(()=>{});
  setFlow(2,'الخطوة ٢ من ٥: أرفق '+(t==='merge'?'ملفي PDF أو أكثر':t==='images-pdf'?'صورك':'ملفك')+' لأداة «'+n+'». لن يُرفع الملف إلى خادم.'+(typeof curUser!=='undefined'&&!curUser?' تنبيه: المعالجة تتطلب حسابًا مجانيًا من «حسابي والاشتراك» أسفل (٥ ملفات مجانية شهريًا).':''));
  $('fileCard').scrollIntoView({behavior:'smooth',block:'start'});
}

function backToTools(){
  document.body.classList.remove('ws');setStep(1);
  status('الخطوة ١ من ٥: اختر الأداة التي تريدها للبدء.');
  window.scrollTo({top:0,behavior:'smooth'});
}

function resetFlow(){
  resultBlob=null;hideSuccess();$('doneBar').classList.remove('show');
  $('resultCard').style.display='none';clearFiles(true);backToTools();
}

function hideSuccess(){
  const m=$('successModal');m.classList.remove('show');m.style.display='none';
  setScrollLock('modal',false);
}

async function doDownload(){
  if(!resultBlob){status('⚠️ لا ملف جاهز بعد.');return;}
  if(isIOS()&&navigator.share){
    try{
      const file=new File([resultBlob],resultName,{type:resultBlob.type||'application/octet-stream'});
      if(!navigator.canShare||navigator.canShare({files:[file]})){
        await navigator.share({files:[file],title:resultName});
        status('✅ انتهى التحويل وفتحت مشاركة الملف — اختر «حفظ في الملفات».');
        return;
      }
    }catch(e){
      if(e&&e.name==='AbortError'){status('✅ ملفك جاهز — اضغط زر الحفظ مرة أخرى واختر «حفظ في الملفات».');return;}
    }
  }
  const url=URL.createObjectURL(resultBlob);
  const a=document.createElement('a');a.href=url;a.download=resultName;a.rel='noopener';
  document.body.appendChild(a);a.click();a.remove();
  status(isIOS()?'✅ انتهى التحويل — من زر المشاركة اختر «حفظ في الملفات».':'✅ انتهى التحويل وبدأ التنزيل — تحقق من مجلد التنزيلات.');
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

function download(blob,name){
  consumeFile();resultBlob=blob;resultName=name;clearTimeout(window._watch);
  $('processCard').style.display='none';$('resultCard').style.display='block';
  const label=name+' — '+fmtSize(blob.size);
  $('resultName').textContent=label;$('modalName').textContent=label;
  const note=window._fallbackNote||'';window._fallbackNote='';
  const mn=$('modalNote');if(mn){mn.textContent=note?'⚠️ '+note:'';mn.style.display=note?'block':'none';}
  const dlLabel=isIOS()?'📤 حفظ الملف في الملفات / مشاركته':'⬇️ تنزيل الملف بعد المعالجة';
  $('modalDl').textContent=dlLabel;$('dlBtn').textContent=dlLabel;
  $('doneBar').textContent='✅ انتهت المعالجة: '+name+' — اضغط لحفظ الملف';
  setFlow(5,'الخطوة ٥ من ٥: انتهت المعالجة — ملفك جاهز: '+label+(note?'\n⚠️ '+note:''));
  const m=$('successModal');m.style.display='flex';m.classList.add('show');setScrollLock('modal',true);
  $('ocrCopy').style.display=tool==='ocr'?'inline-block':'none';
  if(/\.xlsx$/i.test(name))previewExcel(blob);else $('xlPreview').style.display='none';
  toast('انتهت المعالجة وملفك جاهز ✅','ok');window.scrollTo(0,0);
  if(navigator.vibrate)navigator.vibrate(120);
}

function fallbackNote(msg){window._fallbackNote=msg;status('⚠️ '+msg);}

function findCleanBreakY(ctx,w,startY,targetY,maxH){
  const endY=Math.min(maxH,targetY);
  if(endY>=maxH)return maxH;
  const win=Math.min(Math.floor((endY-startY)*0.14),160);
  let bestY=endY,bestScore=1e18;
  for(let y=endY;y>=Math.max(startY+40,endY-win);y-=2){
    const data=ctx.getImageData(0,y,w,1).data;
    let nonWhite=0;
    for(let i=0;i<data.length;i+=12){if(data[i]<242||data[i+1]<242||data[i+2]<242)nonWhite++;}
    if(nonWhite===0)return y;
    if(nonWhite<bestScore){bestScore=nonWhite;bestY=y;}
  }
  return bestY;
}

async function canvasToPdfBlob(c){
  const pdf=new jspdf.jsPDF('p','mm','a4'),pageH=Math.floor(c.width*297/210);
  let y=0,first=true;
  const cx=c.getContext('2d',{willReadFrequently:true});
  while(y<c.height){
    const nextY=findCleanBreakY(cx,c.width,y,y+pageH,c.height);
    const sh=Math.max(1,nextY-y);
    const slice=document.createElement('canvas');slice.width=c.width;slice.height=sh;
    const sc=slice.getContext('2d');sc.fillStyle='#ffffff';sc.fillRect(0,0,slice.width,slice.height);
    sc.drawImage(c,0,y,c.width,sh,0,0,c.width,sh);
    if(!first)pdf.addPage();first=false;
    pdf.addImage(slice.toDataURL('image/jpeg',0.94),'JPEG',0,0,210,sh*210/c.width);
    y=nextY;
  }
  return pdf.output('blob');
}

async function htmlToPdf(html,name,extraCss){
  if(document.fonts&&document.fonts.ready)await document.fonts.ready;
  const d=document.createElement('div');d.dir='rtl';
  d.style.cssText="position:fixed;top:0;left:-10000px;width:794px;padding:32px;background:#ffffff;color:#111111;font-family:'Cairo',Tahoma,Arial,sans-serif;font-size:14px;line-height:1.7;direction:rtl;opacity:1;pointer-events:none;box-sizing:border-box";
  d.innerHTML="<style>*{box-sizing:border-box}table{border-collapse:collapse;width:100%;margin-bottom:14px;font-size:12px}td,th{border:1px solid #cbd5e1;padding:6px 8px;text-align:right;vertical-align:middle}h2{color:#0b63ce;margin:14px 0 8px}p{margin:0 0 8px}img{max-width:100%;height:auto}"+(extraCss||'')+"</style>"+html;
  document.body.appendChild(d);
  await new Promise(r=>setTimeout(r,120));
  const c=await html2canvas(d,{scale:2,backgroundColor:'#ffffff',useCORS:true,logging:false});
  d.remove();
  download(await canvasToPdfBlob(c),name);
}

async function wordToPdfWithFormat(f){
  const buf=await f.arrayBuffer();
  status('جارٍ تجهيز محرك تنسيق Word (يُحمّل مرة واحدة عند الحاجة)…');
  if(await loadLib('docx')&&window.docx&&typeof window.docx.renderAsync==='function'){
    let host=null;
    try{
      if(document.fonts&&document.fonts.ready)await document.fonts.ready;
      host=document.createElement('div');
      host.style.cssText="position:fixed;top:0;left:-10000px;width:820px;background:#ffffff;color:#111111;opacity:1;pointer-events:none;font-family:'Cairo',Tahoma,Arial,sans-serif";
      document.body.appendChild(host);
      await window.docx.renderAsync(buf,host,null,{inWrapper:false,ignoreWidth:false,ignoreHeight:false,useBase64URL:true});
      await new Promise(r=>setTimeout(r,180));
      const sections=[...host.querySelectorAll('section.docx')];
      let pdf=new jspdf.jsPDF('p','mm','a4'),first=true;
      if(sections.length){
        for(let s=0;s<sections.length;s++){
          setProgress(20+70*s/sections.length,'تحويل صفحة Word '+(s+1)+' من '+sections.length);await paint();
          const c=await html2canvas(sections[s],{scale:2,backgroundColor:'#ffffff',useCORS:true,logging:false});
          const land=c.width>c.height;
          if(!first)pdf.addPage('a4',land?'l':'p');
          else if(land)pdf=new jspdf.jsPDF('l','mm','a4');
          first=false;
          const pw=land?297:210,ph=land?210:297,ih=c.height*pw/c.width;
          if(ih<=ph)pdf.addImage(c.toDataURL('image/jpeg',0.94),'JPEG',0,0,pw,ih);
          else{const sc=ph/ih;pdf.addImage(c.toDataURL('image/jpeg',0.94),'JPEG',(pw-pw*sc)/2,0,pw*sc,ph);}
        }
        host.remove();download(pdf.output('blob'),baseName(f)+'.pdf');return;
      }
      host.remove();
    }catch(_){if(host)host.remove();}
  }
  fallbackNote('تعذّر التحويل المنسّق الكامل لملف Word، فأكملت بالتحويل الأساسي الأقل تنسيقًا.');
  const r=await mammoth.convertToHtml({arrayBuffer:buf});
  await htmlToPdf(r.value,baseName(f)+'.pdf');
}

/* تحويل Excel -> PDF مع حماية كاملة من XSS في مسار الاحتياط (بدون sheet_to_html غير المنقّى) */
function _sheetToSafeHtml(ws,sheetName){
  const rows=XLSX.utils.sheet_to_json(ws,{header:1,defval:''});
  if(!rows.length)return '';
  const merges=ws['!merges']||[];
  const covered=new Set(),mergeMap={};
  merges.forEach(m=>{
    mergeMap[m.s.r+','+m.s.c]={cs:m.e.c-m.s.c+1,rs:m.e.r-m.s.r+1};
    for(let r=m.s.r;r<=m.e.r;r++)for(let c=m.s.c;c<=m.e.c;c++)if(r!==m.s.r||c!==m.s.c)covered.add(r+','+c);
  });
  const cols=Math.max(...rows.map(r=>r.length),0);
  const body=rows.map((r,ri)=>{
    let tds='';
    for(let c=0;c<cols;c++){
      if(covered.has(ri+','+c))continue;
      const mg=mergeMap[ri+','+c];
      const attrs=(mg&&mg.cs>1?' colspan="'+mg.cs+'"':'')+(mg&&mg.rs>1?' rowspan="'+mg.rs+'"':'');
      tds+='<td'+attrs+'>'+esc(r[c]==null?'':r[c])+'</td>';
    }
    return '<tr>'+tds+'</tr>';
  }).join('');
  return '<div dir="rtl"><h2>'+esc(sheetName)+'</h2><table>'+body+'</table></div>';
}

async function excelToPdfWithFormat(f){
  const buf=await f.arrayBuffer(),ext=fileExt(f);
  if(ext==='xlsx')status('جارٍ تجهيز محرك تنسيق Excel (يُحمّل مرة واحدة عند الحاجة)…');
  if(ext==='xlsx'&&await loadLib('ExcelJS')&&window.ExcelJS){
    try{
      const wb=new ExcelJS.Workbook();await wb.xlsx.load(buf);
      const argbToCss=a=>{if(!a||typeof a!=='string')return '';const h=a.length===8?a.slice(2):a;return /^[0-9A-Fa-f]{6}$/.test(h)?'#'+h:'';};
      const parts=[];
      wb.eachSheet(ws=>{
        const rtl=!(ws.views&&ws.views[0]&&ws.views[0].rightToLeft===false);
        const maxR=ws.actualRowCount||ws.rowCount||0,maxC=ws.actualColumnCount||ws.columnCount||0;
        if(!maxR||!maxC)return;
        const covered=new Set(),mergeMap={};
        (ws.model&&ws.model.merges||[]).forEach(ref=>{
          const m=ref.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);if(!m)return;
          const colIdx=s=>s.split('').reduce((a,ch)=>a*26+(ch.charCodeAt(0)-64),0);
          const c1=colIdx(m[1]),r1=+m[2],c2=colIdx(m[3]),r2=+m[4];
          mergeMap[r1+','+c1]={cs:c2-c1+1,rs:r2-r1+1};
          for(let r=r1;r<=r2;r++)for(let c=c1;c<=c2;c++)if(r!==r1||c!==c1)covered.add(r+','+c);
        });
        let rowsHtml='';
        for(let r=1;r<=maxR;r++){
          const row=ws.getRow(r);let tds='';
          for(let c=1;c<=maxC;c++){
            if(covered.has(r+','+c))continue;
            const cell=row.getCell(c);
            const val=cell.text!=null?cell.text:(cell.value==null?'':String(cell.value));
            const st=[];
            if(cell.fill&&cell.fill.type==='pattern'&&cell.fill.fgColor&&cell.fill.fgColor.argb){const bg=argbToCss(cell.fill.fgColor.argb);if(bg)st.push('background:'+bg);}
            if(cell.font){
              if(cell.font.bold)st.push('font-weight:700');
              if(cell.font.italic)st.push('font-style:italic');
              if(cell.font.size)st.push('font-size:'+Math.max(9,Math.min(20,cell.font.size))+'px');
              if(cell.font.color&&cell.font.color.argb){const fg=argbToCss(cell.font.color.argb);if(fg)st.push('color:'+fg);}
            }
            if(cell.alignment&&cell.alignment.horizontal&&/^(left|right|center|justify)$/.test(cell.alignment.horizontal)){
              st.push('text-align:'+cell.alignment.horizontal);
            }
            const mg=mergeMap[r+','+c];
            const attrs=(mg&&mg.cs>1?' colspan="'+mg.cs+'"':'')+(mg&&mg.rs>1?' rowspan="'+mg.rs+'"':'')+(st.length?' style="'+st.join(';')+'"':'');
            tds+='<td'+attrs+'>'+esc(val)+'</td>';
          }
          rowsHtml+='<tr>'+tds+'</tr>';
        }
        parts.push('<div dir="'+(rtl?'rtl':'ltr')+'"><h2>'+esc(ws.name)+'</h2><table>'+rowsHtml+'</table></div>');
      });
      if(parts.length){await htmlToPdf(parts.join('<hr>'),baseName(f)+'.pdf');return;}
    }catch(_){}
  }
  if(ext==='xlsx')fallbackNote('تعذّر التحويل المنسّق الكامل لملف Excel، فأكملت بالتحويل الأساسي الآمن (قد لا تظهر الألوان كما هي).');
  const wb=XLSX.read(buf);
  const html=wb.SheetNames.map(n=>_sheetToSafeHtml(wb.Sheets[n],n)).filter(Boolean).join('<hr>');
  await htmlToPdf(html||'<p>لا بيانات في الملف.</p>',baseName(f)+'.pdf');
}

function fileFitsTool(f){
  const ext=fileExt(f);
  const need={
    'excel-pdf':['xlsx','xls','csv'],
    'word-pdf':['docx'],
    'ppt-pdf':['pptx'],
    'images-pdf':['png','jpg','jpeg','webp','gif','bmp'],
    'ocr':['pdf','png','jpg','jpeg','webp','gif','bmp']
  }[tool];
  if(need)return need.includes(ext)?'':need.join(' أو ');
  if(tool.startsWith('pdf-')||['compress','merge','split','rotate','protect','edit'].includes(tool)){
    return ext==='pdf'?'':'PDF';
  }
  return '';
}

async function run(){
  if(!gateCheck())return;
  const fs=selectedFiles.length?[...selectedFiles]:[...$('file').files];
  if(!fs.length){status('⚠️ اختر ملفًا أولًا من الخطوة ٢.');$('dropZone').scrollIntoView({behavior:'smooth',block:'center'});return;}

  // التحقق من جميع الملفات المرفقة (ليس أول ملف فقط!)
  for(const f of fs){
    const bad=fileFitsTool(f);
    if(bad){status('⚠️ الملف «'+f.name+'» لا يناسب هذه الأداة. المطلوب: '+bad+'.');return;}
  }

  $('run').disabled=true;
  $('run').innerHTML='<span class="spin"></span>'+(tool==='edit'?'جارٍ فتح المحرر…':'جارٍ المعالجة…');
  $('resultCard').style.display='none';
  if(tool!=='edit'){
    $('processCard').style.display='block';
    setFlow(4,'الخطوة ٤ من ٥: جارٍ تجهيز المكتبات ومعالجة ملفك محليًا في متصفحك…');
    $('processCard').scrollIntoView({behavior:'smooth',block:'center'});
    setProgress(4,'تجهيز أدوات المعالجة');
  }

  const libsOk=await ensureLibs(TOOL_DEPS[tool]||[]);
  if(!libsOk){
    $('processCard').style.display='none';
    setFlow(3,'تعذر تحميل المكتبات اللازمة. تحقق من الإنترنت وحاول مجددًا.');
    updateRunState();
    return;
  }

  window._watch=setTimeout(()=>status('⏳ ما زالت المعالجة تعمل على جهازك. انتظر قليلًا، وإن طالت جدًا جرّب ملفًا أصغر.'),45000);
  try{
    window._fallbackNote='';
    const f=fs[0];
    if(tool==='merge'){
      if(fs.length<2)throw new Error('اختر ملفي PDF أو أكثر للدمج.');
      const out=await PDFLib.PDFDocument.create();
      for(let k=0;k<fs.length;k++){
        setProgress(10+80*k/fs.length,'دمج '+(k+1)+' من '+fs.length+': '+fs[k].name);await paint();
        const d=await PDFLib.PDFDocument.load(await fs[k].arrayBuffer());
        (await out.copyPages(d,d.getPageIndices())).forEach(p=>out.addPage(p));
      }
      download(new Blob([await out.save()],{type:'application/pdf'}),'ملفات-مدمجة.pdf');
    }else if(tool==='split'||tool==='rotate'||tool==='protect'){
      const d=await PDFLib.PDFDocument.load(await f.arrayBuffer());
      if(tool==='rotate'){
        const deg=[90,180,270].includes(Number($('opt').value))?Number($('opt').value):90;
        d.getPages().forEach(p=>p.setRotation(PDFLib.degrees(safeAngle(safeAngle(p.getRotation()&&p.getRotation().angle)+deg))));
        download(new Blob([await d.save()],{type:'application/pdf'}),baseName(f)+'-مدوّر.pdf');
      }else if(tool==='split'){
        const parsed=parsePageRanges($('pages').value,d.getPageCount());
        if(parsed.error)throw new Error(parsed.error);
        const out=await PDFLib.PDFDocument.create();
        (await out.copyPages(d,parsed.indices)).forEach(p=>out.addPage(p));
        download(new Blob([await out.save()],{type:'application/pdf'}),baseName(f)+'-صفحات-مستخرجة.pdf');
      }else{
        const pw=$('pass').value;
        if(!pw)throw new Error('أدخل كلمة مرور الحماية أولًا.');
        if(typeof d.encrypt!=='function')throw new Error('محرك التشفير غير متاح حاليًا؛ حدّث الصفحة وحاول مجددًا.');
        setProgress(40,'تشفير المستند بـ AES-256 داخل متصفحك');await paint();
        await d.encrypt({userPassword:pw,ownerPassword:pw});
        download(new Blob([await d.save()],{type:'application/pdf'}),baseName(f)+'-محمي.pdf');
      }
    }else if(tool==='compress'){
      const level=['normal','medium','max'].includes($('opt').value)?$('opt').value:'normal';
      if(level==='normal'){
        const d=await PDFLib.PDFDocument.load(await f.arrayBuffer());
        download(new Blob([await d.save({useObjectStreams:true})],{type:'application/pdf'}),baseName(f)+'-مضغوط.pdf');
      }else{
        const src=await pdfDoc(f),out=await PDFLib.PDFDocument.create();
        const scale=level==='max'?1.05:1.55,q=level==='max'?0.45:0.7;
        for(let i=1;i<=src.numPages;i++){
          setProgress(10+82*(i-1)/src.numPages,'ضغط الصفحة '+i+' من '+src.numPages);await paint();
          const pg=await src.getPage(i),vp=pg.getViewport({scale:1});
          const c=await renderPage(pg,scale);
          const jpg=await out.embedJpg(await (await fetch(c.toDataURL('image/jpeg',q))).arrayBuffer());
          const p=out.addPage([vp.width,vp.height]);
          p.drawImage(jpg,{x:0,y:0,width:vp.width,height:vp.height});
        }
        download(new Blob([await out.save()],{type:'application/pdf'}),baseName(f)+'-مضغوط.pdf');
      }
    }else if(tool==='pdf-images'){
      const d=await pdfDoc(f),z=new JSZip();
      for(let i=1;i<=d.numPages;i++){
        setProgress(10+80*(i-1)/d.numPages,'تصيير الصفحة '+i+' من '+d.numPages);await paint();
        const c=await renderPage(await d.getPage(i),2);
        z.file('صفحة-'+i+'.png',await (await fetch(c.toDataURL('image/png'))).blob());
      }
      download(await z.generateAsync({type:'blob'}),baseName(f)+'-صور.zip');
    }else if(tool==='images-pdf'){
      const out=await PDFLib.PDFDocument.create();
      for(let k=0;k<fs.length;k++){
        setProgress(10+80*k/fs.length,'إدراج الصورة '+(k+1)+' من '+fs.length);await paint();
        const norm=await normalizeImageForPdf(fs[k]);
        const img=norm.kind==='png'?await out.embedPng(norm.bytes):await out.embedJpg(norm.bytes);
        const land=img.width>img.height;
        const pw=land?842:595,ph=land?595:842,pad=20;
        const p=out.addPage([pw,ph]);
        const s=Math.min((pw-pad*2)/img.width,(ph-pad*2)/img.height);
        p.drawImage(img,{x:(pw-img.width*s)/2,y:(ph-img.height*s)/2,width:img.width*s,height:img.height*s});
      }
      download(new Blob([await out.save()],{type:'application/pdf'}),'صور-مجموعة.pdf');
    }else if(tool==='pdf-word'){
      const mode=$('pdfWordMode')?$('pdfWordMode').value:'smart';
      status(mode==='exact'?'جارٍ تحويل الصفحات بتطابق تصميم كامل…':mode==='ocr'?'جارٍ استخراج النص (OCR) إلى Word…':'جارٍ تحليل العربية والجداول والألوان والصور لبناء Word قابل للتعديل…');
      const res=await pdfToWordBlob(f,mode);
      if(res.note)window._fallbackNote=res.note;
      download(res.blob,baseName(f)+'.docx');
    }else if(tool==='pdf-excel'){
      status('جارٍ كشف أعمدة الجدول وصفوفه وألوانه من حدود PDF…');
      download(await pdfToExcelBlob(f),baseName(f)+'.xlsx');
    }else if(tool==='pdf-ppt'){
      const d=await pdfDoc(f),ppt=new PptxGenJS();ppt.rtlMode=true;
      for(let i=1;i<=d.numPages;i++){
        setProgress(10+80*(i-1)/d.numPages,'بناء الشريحة '+i+' من '+d.numPages);await paint();
        const c=await renderPage(await d.getPage(i),1.5),s=ppt.addSlide();
        s.addImage({data:c.toDataURL('image/jpeg',0.88),x:0,y:0,w:10,h:5.63});
      }
      download(await ppt.write({outputType:'blob'}),baseName(f)+'.pptx');
    }else if(tool==='word-pdf'){
      await wordToPdfWithFormat(f);
    }else if(tool==='excel-pdf'){
      await excelToPdfWithFormat(f);
    }else if(tool==='ppt-pdf'){
      const z=await JSZip.loadAsync(f);
      const slides=Object.keys(z.files).filter(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n))
        .sort((a,b)=>(+a.match(/\d+/)[0])-(+b.match(/\d+/)[0]));
      let html='';
      for(let idx=0;idx<slides.length;idx++){
        const x=await z.file(slides[idx]).async('string');
        const paras=[...x.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)].map(pm=>{
          const body=pm[1].replace(/<a:br\s*\/?>/g,'\n');
          return [...body.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>|\n/g)]
            .map(m=>m[0]==='\n'?'\n':xmlDecode(m[1])).join('').trim();
        }).filter(Boolean);
        if(paras.length){
          html+='<section style="border:1px solid #cbd5e1;border-radius:10px;padding:18px;margin-bottom:16px;background:#ffffff"><h2 style="margin-top:0">الشريحة '+(idx+1)+'</h2>'+
            paras.map(p=>'<p dir="'+(xlIsArabic(p)?'rtl':'ltr')+'">'+esc(p).replace(/\n/g,'<br>')+'</p>').join('')+'</section>';
        }
      }
      await htmlToPdf(html||'<p>لا نص في العرض التقديمي.</p>',baseName(f)+'.pdf');
    }else if(tool==='edit'){
      clearTimeout(window._watch);$('processCard').style.display='none';
      if(editPages.length){setFlow(3,'الخطوة ٣ من ٥: حرّر الصفحة الآن ثم نزّل PDF المعدّل.');openFs(0);setEditMode('select',true);}
      else{status('جارٍ تجهيز صفحات الملف للمحرر…');$('previewCard').scrollIntoView({behavior:'smooth'});}
    }else if(tool==='ocr'){
      const isPdf=(f.type||'').includes('pdf')||fileExt(f)==='pdf';
      if(isPdf){
        const d=await pdfDoc(f);
        const parsed=parsePageRanges($('pages').value,d.numPages);
        if(parsed.error)throw new Error(parsed.error);
        const parts=[];
        for(let k=0;k<parsed.indices.length;k++){
          const pno=parsed.indices[k]+1;
          setProgress(5+88*k/parsed.indices.length,'استخراج النص من الصفحة '+pno+' ('+(k+1)+'/'+parsed.indices.length+')');await paint();
          const c=await renderPage(await d.getPage(pno),2);
          const blob=await new Promise(res=>c.toBlob(res,'image/png'));
          const r=await Tesseract.recognize(blob,'ara+eng');
          parts.push('=== الصفحة '+pno+' ===\n'+String(r.data.text||'').trim());
        }
        download(new Blob([parts.join('\n\n')],{type:'text/plain;charset=utf-8'}),baseName(f)+'-النص-المستخرج.txt');
      }else{
        setProgress(25,'استخراج النص العربي والإنجليزي من الصورة…');
        const r=await Tesseract.recognize(f,'ara+eng');
        download(new Blob([r.data.text||''],{type:'text/plain;charset=utf-8'}),baseName(f)+'-النص-المستخرج.txt');
      }
    }
    setProgress(100,'اكتملت العملية');
  }catch(e){
    clearTimeout(window._watch);$('processCard').style.display='none';hideSuccess();
    setFlow(3,'الخطوة ٣ من ٥: توقفت المعالجة، وملفاتك باقية كما هي للمراجعة.');
    status('⚠️ '+arabicError(e));
  }finally{
    clearTimeout(window._watch);
    updateRunState();
  }
}

/* ===== قائمة الملفات والسحب والترتيب ===== */
function syncFileInput(){
  syncingFiles=true;
  try{const dt=new DataTransfer();selectedFiles.forEach(f=>dt.items.add(f));$('file').files=dt.files;}catch(_){}
  syncingFiles=false;
  renderFileList();
}

function updateRunState(){
  const b=$('run');if(!b)return;
  const n=selectedFiles.length;
  const why=$('runWhy'),sum=$('reviewSummary'),rh=$('reviewHead');
  if(rh)rh.style.display=n?'block':'none';
  if(sum){
    sum.style.display=n?'block':'none';
    if(n){
      const tn=$('wsTitle').textContent||'الأداة';
      sum.textContent=tool==='merge'?'سيتم: دمج '+n+' ملفات بالترتيب الظاهر من ١ إلى '+n+' في ملف PDF واحد.'
        :tool==='edit'?'سيتم: تحرير صفحات «'+selectedFiles[0].name+'» في المحرر، ثم تنزيل PDF المعدّل.'
        :'سيتم: معالجة '+(n===1?'الملف «'+selectedFiles[0].name+'»':n+' ملفات بالترتيب الظاهر')+' بأداة «'+tn+'».';
    }
  }
  if(tool==='merge'&&n<2){
    b.disabled=true;b.textContent=n?'➕ أضف ملفًا ثانيًا على الأقل للدمج':'٤ — بدء المعالجة';
    if(why)why.textContent=n?'الدمج يحتاج ملفًا ثانيًا على الأقل.':'أرفق ملفي PDF أو أكثر أولًا لتفعيل الدمج.';
  }else if(!n){
    b.disabled=true;b.textContent='٤ — بدء المعالجة';
    if(why)why.textContent='أرفق ملفًا أولًا من الخطوة ٢ لتفعيل بدء المعالجة.';
  }else{
    b.disabled=false;
    b.textContent=tool==='edit'?'٣ — افتح المحرر وحرّر الصفحات':'٤ — بدء المعالجة'+(n>1?' ('+n+' ملفات بالترتيب الظاهر)':'');
    if(why)why.textContent=tool==='edit'?'بعد التحرير نزّل PDF المعدّل من داخل المحرر.':'راجعت ملفاتك؟ اضغط بدء المعالجة.';
  }
}

function moveFile(i,d){
  const j=i+d;if(j<0||j>=selectedFiles.length)return;
  [selectedFiles[i],selectedFiles[j]]=[selectedFiles[j],selectedFiles[i]];
  syncFileInput();setStep(3);
  status('🔀 صار «'+selectedFiles[j].name+'» في الترتيب '+(j+1)+' من '+selectedFiles.length+'.');
}

function renderFileList(){
  const box=$('fileList'),act=$('fileActions');updateRunState();
  const dz=$('dropZone');
  if(dz){
    dz.classList.toggle('compact',!!selectedFiles.length);
    if(selectedFiles.length){
      dz.querySelector('h3').textContent=isMulti()?'إضافة ملفات أخرى':'استبدال الملف بملف آخر';
      dz.querySelector('.dzBtn').textContent=isMulti()?'➕ إضافة ملفات':'اختيار ملف آخر';
    }
  }
  if(!selectedFiles.length){box.style.display='none';box.innerHTML='';act.style.display='none';return;}
  box.style.display='block';act.style.display='flex';
  const hint=isMulti()?'<p class="mergeHint">'+(tool==='merge'?'🧩 ترتيب الدمج:':'🖼 ترتيب الصور في PDF:')+' اسحب أي ملف من مقبض ⠿، أو استخدم زري «⬆ قبل» و«⬇ بعد».</p>':'';
  box.innerHTML='<p class="small" style="font-weight:800">الملفات المرفقة ('+selectedFiles.length+'):</p>'+hint+
    selectedFiles.map((f,i)=>
      '<div class="fileRow" data-fi="'+i+'">'+(isMulti()?'<span class="dragH" data-drag="'+i+'" title="اسحب للترتيب">⠿</span><span class="ord">'+(i+1)+'</span>':'<span>📎</span>')+
      '<span class="fn">'+esc(f.name)+'</span><span class="fs">'+fmtSize(f.size)+'</span>'+
      (isMulti()?'<button type="button" class="mv" data-mv="-1" data-i="'+i+'" '+(i===0?'disabled':'')+'>⬆ قبل</button><button type="button" class="mv" data-mv="1" data-i="'+i+'" '+(i===selectedFiles.length-1?'disabled':'')+'>⬇ بعد</button>':'')+
      '<button type="button" data-rm="'+i+'">إزالة</button></div>'
    ).join('');
  bindFileDrag();
}

function bindFileDrag(){
  document.querySelectorAll('[data-drag]').forEach(h=>{
    h.addEventListener('pointerdown',e=>{
      e.preventDefault();const row=h.closest('.fileRow');if(!row)return;
      fileDrag={from:+h.dataset.drag,row};row.classList.add('dragging');
      try{h.setPointerCapture(e.pointerId);}catch(_){}
    });
    h.addEventListener('pointermove',e=>{
      if(!fileDrag)return;
      const rows=[...document.querySelectorAll('#fileList .fileRow')];
      const target=rows.findIndex(r=>{const b=r.getBoundingClientRect();return e.clientY>=b.top&&e.clientY<=b.bottom;});
      if(target<0||target===fileDrag.from)return;
      const moved=selectedFiles.splice(fileDrag.from,1)[0];
      selectedFiles.splice(target,0,moved);fileDrag.from=target;syncFileInput();
      const nr=document.querySelector('#fileList .fileRow[data-fi="'+target+'"]');if(nr)nr.classList.add('dragging');
      const nh=document.querySelector('[data-drag="'+target+'"]');if(nh){try{nh.setPointerCapture(e.pointerId);}catch(_){}}
    });
    const end=()=>{if(!fileDrag)return;fileDrag=null;renderFileList();setStep(3);};
    h.addEventListener('pointerup',end);h.addEventListener('pointercancel',end);
  });
}

function addFiles(list){
  let incoming=[...list];if(!incoming.length)return;
  const bad=incoming.map(f=>[f,fileFitsTool(f)]).filter(x=>x[1]);
  if(bad.length){
    setFlow(2,'الخطوة ٢ من ٥: «'+bad[0][0].name+'» لا يناسب هذه الأداة. المطلوب: '+bad[0][1]+'.');
    toast('ملف غير مناسب للأداة','err');
    incoming=incoming.filter(f=>!fileFitsTool(f));if(!incoming.length)return;
  }
  let added=0,dup=0;
  if(isMulti()){
    incoming.forEach(f=>{if(selectedFiles.some(x=>x.name===f.name&&x.size===f.size))dup++;else{selectedFiles.push(f);added++;}});
  }else{selectedFiles=[incoming[0]];added=1;}
  syncFileInput();
  const msg=tool==='merge'
    ?(selectedFiles.length<2?'أُرفق «'+selectedFiles[0].name+'». أضف ملفًا ثانيًا على الأقل.':'عندك '+selectedFiles.length+' ملفات للدمج. رتّبها ثم اضغط بدء المعالجة.')
    :tool==='edit'?'أُرفق «'+selectedFiles[0].name+'» وجارٍ تجهيز صفحاته في المحرر…'
    :'أُرفق '+(selectedFiles.length===1?'«'+selectedFiles[0].name+'»':selectedFiles.length+' ملفات')+'. راجع ثم اضغط بدء المعالجة.';
  setFlow(3,'الخطوة ٣ من ٥: '+msg+(dup?' (تجاهلت '+dup+' مكرر.)':''));
  toast(added?'أُرفق بنجاح ✅':'الملف موجود أصلًا',added?'ok':'err');
  // تشغيل المحرر مرة واحدة فقط عند اختيار ملف في أداة التعديل
  if(tool==='edit'&&selectedFiles.length){
    loadEditPreview(selectedFiles[0]);
  }else{
    $('previewCard').style.display='none';
  }
  setTimeout(()=>{const t=$('fileList');if(t&&t.style.display!=='none')t.scrollIntoView({behavior:'smooth',block:'start'});},60);
}

function removeFile(i){
  const n=selectedFiles[i]?selectedFiles[i].name:'';
  selectedFiles.splice(i,1);syncFileInput();
  if(!selectedFiles.length){$('previewCard').style.display='none';setFlow(2,'أُزيل «'+n+'» من القائمة. أرفق ملفًا آخر للمتابعة.');}
  else setFlow(3,'أُزيل «'+n+'» من القائمة.');
}

function clearFiles(silent){
  if(!silent&&selectedFiles.length&&!confirm('إزالة كل الملفات من القائمة؟ لن تُحذف من جهازك.'))return;
  selectedFiles=[];syncFileInput();$('previewCard').style.display='none';
  const dz=$('dropZone');
  if(dz){dz.querySelector('h3').textContent='اضغط هنا لاختيار ملفك من جهازك';dz.querySelector('.dzBtn').textContent=isMulti()?'اختيار الملفات':'اختيار الملف';}
  if(!silent)setFlow(2,'أُزيلت كل الملفات من القائمة.');
}

function addMoreFiles(){$('file').click();}

async function copyOcr(){
  if(!resultBlob)return toast('لا نص مستخرج بعد.','err');
  try{await navigator.clipboard.writeText(await resultBlob.text());toast('نُسخ النص المستخرج ✅','ok');}
  catch(_){toast('تعذر النسخ التلقائي؛ نزّل الملف النصي.','err');}
}

async function previewExcel(blob){
  const box=$('xlPreview');box.style.display='none';box.innerHTML='';
  try{
    if(!(await loadLib('XLSX')))return;
    const wb=XLSX.read(await blob.arrayBuffer());
    const ws=wb.Sheets[wb.SheetNames[0]];
    const rows=XLSX.utils.sheet_to_json(ws,{header:1}).slice(0,30);
    if(!rows.length)return;
    box.innerHTML='<p class="small" style="font-weight:800;padding:10px 12px 0">معاينة أول ورقة ('+esc(wb.SheetNames[0])+'):</p><table>'+
      rows.map(r=>'<tr>'+r.slice(0,12).map(c=>'<td>'+esc(c==null?'':c)+'</td>').join('')+'</tr>').join('')+'</table>';
    box.style.display='block';
  }catch(_){box.style.display='none';}
}

function initApp(){
  $('dlBtn').onclick=doDownload;
  $('modalDl').onclick=doDownload;
  $('doneBar').onclick=doDownload;
  $('modalClose').onclick=()=>{hideSuccess();$('resultCard').scrollIntoView({behavior:'smooth'});};

  // تفويض أحداث الفئات والأدوات وقائمة الملفات (بدل onclick المدمج)
  $('cats').addEventListener('click',e=>{
    const c=e.target.closest('[data-cat]');if(!c)return;
    cat=c.dataset.cat;renderTools();status('عرض أدوات فئة: '+c.textContent);
  });
  $('tools').addEventListener('click',e=>{
    const card=e.target.closest('[data-tool]');if(!card)return;
    pick(card.dataset.tool,card);
  });
  $('tools').addEventListener('keydown',e=>{
    if(e.key!=='Enter'&&e.key!==' ')return;
    const card=e.target.closest('[data-tool]');if(!card)return;
    e.preventDefault();pick(card.dataset.tool,card);
  });
  $('fileList').addEventListener('click',e=>{
    const mv=e.target.closest('button[data-mv][data-i]');
    if(mv){moveFile(+mv.dataset.i,+mv.dataset.mv);return;}
    const rm=e.target.closest('button[data-rm]');
    if(rm)removeFile(+rm.dataset.rm);
  });

  const dz=$('dropZone'),inp=$('file');
  dz.addEventListener('click',()=>inp.click());
  dz.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();inp.click();}});
  ['dragenter','dragover'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.add('over');}));
  ['dragleave','drop'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.remove('over');}));
  dz.addEventListener('drop',e=>{if(e.dataTransfer&&e.dataTransfer.files.length)addFiles(e.dataTransfer.files);});
  inp.addEventListener('change',()=>{if(syncingFiles)return;if(inp.files.length)addFiles(inp.files);});

  initEditorImgPicker();
  initAuth();
  renderTools();
  setStep(1);
  setFsGroup('add');
}

document.addEventListener('DOMContentLoaded',initApp);
