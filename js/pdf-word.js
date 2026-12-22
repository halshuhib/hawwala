/* ===== حوّلها: محرك PDF إلى Word المتقدم (قابل للتعديل / تطابق تام / OCR) ===== */
'use strict';

function _wdFontName(pdfFont,isArabic){
  const f=String(pdfFont||'').toLowerCase();
  if(/cairo/.test(f))return 'Cairo';
  if(/amiri|traditional|scheherazade|times|serif|georgia/.test(f))return isArabic?'Tahoma':'Times New Roman';
  if(/arial|helvetica|calibri|segoe|noto/.test(f))return isArabic?'Arial':'Calibri';
  return isArabic?'Tahoma':'Calibri';
}

function wdRun(text,opt){
  opt=opt||{};
  const sz=Math.round((opt.size||11)*2);
  const ar=xlIsArabic(text);
  const csFont=opt.font||_wdFontName(opt.pdfFont,true);
  const asciiFont=ar?csFont:(opt.font||_wdFontName(opt.pdfFont,false));
  const rtlTag=ar||opt.rtl!==false?'<w:rtl/><w:lang w:val="en-US" w:bidi="ar-SA"/>':'<w:lang w:val="en-US"/>';
  return '<w:r><w:rPr>'+
    '<w:rFonts w:ascii="'+xmlEsc(asciiFont)+'" w:hAnsi="'+xmlEsc(asciiFont)+'" w:cs="'+xmlEsc(csFont)+'"/>'+
    rtlTag+
    (opt.bold?'<w:b/><w:bCs/>':'')+
    (opt.italic?'<w:i/><w:iCs/>':'')+
    (opt.color?'<w:color w:val="'+xmlEsc(opt.color.replace(/^#/,''))+'"/>':'')+
    '<w:sz w:val="'+sz+'"/><w:szCs w:val="'+sz+'"/>'+
    '</w:rPr><w:t xml:space="preserve">'+xmlEsc(text)+'</w:t></w:r>';
}

function wdPara(text,opt){
  opt=opt||{};
  const jc=opt.align||'right';
  const before=opt.before==null?0:Math.round(opt.before);
  const after=opt.after==null?60:Math.round(opt.after);
  const line=opt.line==null?276:Math.round(opt.line);
  const pStyle=opt.style?'<w:pStyle w:val="'+xmlEsc(opt.style)+'"/>':'';
  const shd=opt.fill?'<w:shd w:val="clear" w:color="auto" w:fill="'+xmlEsc(opt.fill)+'"/>':'';
  const ind=opt.indent?'<w:ind w:left="'+Math.round(opt.indent)+'"/>':'';
  const bidi=opt.rtl===false?'':'<w:bidi/>';
  const keepNext=opt.keepNext?'<w:keepNext/>':'';
  return '<w:p><w:pPr>'+pStyle+bidi+keepNext+shd+ind+
    '<w:jc w:val="'+jc+'"/>'+
    '<w:spacing w:before="'+before+'" w:after="'+after+'" w:line="'+line+'" w:lineRule="auto"/>'+
    '</w:pPr>'+(text?wdRun(text,opt):'')+'</w:p>';
}

/* صورة مضمنة داخل Word (wp:inline) بدقة أبعاد EMU صحيحة */
function wdImagePara(rId,docPrId,widthPt,heightPt,align){
  const cx=Math.max(12700,Math.round(widthPt*12700));
  const cy=Math.max(12700,Math.round(heightPt*12700));
  const jc=align||'center';
  return '<w:p><w:pPr><w:bidi/><w:jc w:val="'+jc+'"/><w:spacing w:before="0" w:after="60"/></w:pPr>'+
    '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" '+
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">'+
    '<wp:extent cx="'+cx+'" cy="'+cy+'"/>'+
    '<wp:docPr id="'+docPrId+'" name="Picture '+docPrId+'"/>'+
    '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'+
    '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'+
    '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'+
    '<pic:nvPicPr><pic:cNvPr id="'+docPrId+'" name="image'+docPrId+'"/><pic:cNvPicPr/></pic:nvPicPr>'+
    '<pic:blipFill><a:blip r:embed="'+rId+'" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/>'+
    '<a:stretch><a:fillRect/></a:stretch></pic:blipFill>'+
    '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm>'+
    '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>'+
    '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
}

/* جدول Word حقيقي RTL بألوانه وحدوده الفعلية والدمج الأفقي والرأسي */
function wdTable(grid,usableTwips){
  const cols=grid.colWidths.length;
  const rawW=(grid.colPts&&grid.colPts.length===cols)?grid.colPts:grid.colWidths;
  const totalW=rawW.reduce((a,b)=>a+b,0)||1;
  const widths=rawW.map(w=>Math.max(420,Math.round(usableTwips*w/totalW)));
  const diff=usableTwips-widths.reduce((a,b)=>a+b,0);
  if(widths.length&&Math.abs(diff)<120)widths[widths.length-1]+=diff;

  const gridXml=widths.map(w=>'<w:gridCol w:w="'+w+'"/>').join('');
  const bd=grid.borders||{color:'B6C2D2',sz:6,hasVertical:true,hasHorizontal:true};
  const sideVal=(on)=>on?'single':'none';
  const bordersXml=
    '<w:top w:val="'+sideVal(bd.hasHorizontal)+'" w:sz="'+bd.sz+'" w:space="0" w:color="'+bd.color+'"/>'+
    '<w:bottom w:val="'+sideVal(bd.hasHorizontal)+'" w:sz="'+bd.sz+'" w:space="0" w:color="'+bd.color+'"/>'+
    '<w:left w:val="'+sideVal(bd.hasVertical)+'" w:sz="'+bd.sz+'" w:space="0" w:color="'+bd.color+'"/>'+
    '<w:right w:val="'+sideVal(bd.hasVertical)+'" w:sz="'+bd.sz+'" w:space="0" w:color="'+bd.color+'"/>'+
    '<w:insideH w:val="'+sideVal(bd.hasHorizontal)+'" w:sz="'+bd.sz+'" w:space="0" w:color="'+bd.color+'"/>'+
    '<w:insideV w:val="'+sideVal(bd.hasVertical)+'" w:sz="'+bd.sz+'" w:space="0" w:color="'+bd.color+'"/>';

  const rowsXml=grid.rows.map((row,ri)=>{
    let cellsXml='';
    const isHeader=ri===0&&row.cells.filter(Boolean).some(c=>c.bold||(c.fill&&xlLum(c.fill)<0.65));
    row.cells.forEach((cell,ci)=>{
      if(!cell)return;
      const span=cell.span||1;
      const w=widths.slice(ci,ci+span).reduce((a,b)=>a+b,0);
      const vMergeXml=cell.vMerge==='restart'?'<w:vMerge w:val="restart"/>':(cell.vMerge==='continue'?'<w:vMerge/>':'');
      const txt=cell.vMerge==='continue'?'':String(cell.v==null?'':cell.v);
      cellsXml+='<w:tc><w:tcPr><w:tcW w:w="'+w+'" w:type="dxa"/>'+
        (span>1?'<w:gridSpan w:val="'+span+'"/>':'')+
        vMergeXml+
        (cell.fill?'<w:shd w:val="clear" w:color="auto" w:fill="'+xmlEsc(cell.fill)+'"/>':'')+
        '<w:vAlign w:val="center"/>'+
        '<w:tcMar><w:top w:w="40" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tcMar>'+
        '</w:tcPr>'+
        wdPara(txt,{
          align:cell.align||'right',
          bold:!!cell.bold,
          italic:!!cell.italic,
          color:cell.color||null,
          size:Math.max(8.5,Math.min(13,cell.size||10.5)),
          after:0,
          line:240
        })+'</w:tc>';
    });
    const hTwips=Math.max(240,Math.round((row.ptHeight||18)*18));
    return '<w:tr><w:trPr><w:cantSplit/>'+(isHeader?'<w:tblHeader/>':'')+
      '<w:trHeight w:val="'+hTwips+'" w:hRule="atLeast"/></w:trPr>'+cellsXml+'</w:tr>';
  }).join('');

  return '<w:tbl><w:tblPr><w:tblW w:w="'+usableTwips+'" w:type="dxa"/><w:bidiVisual/>'+
    '<w:tblBorders>'+bordersXml+'</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr>'+
    '<w:tblGrid>'+gridXml+'</w:tblGrid>'+rowsXml+'</w:tbl>'+wdPara('',{after:80,line:120});
}

/* جدول تخطيط غير مرئي لتنسيق الترويسات والأعمدة المتقابلة (يمين/وسط/يسار) */
function wdLayoutRow(columns,usableTwips){
  const total=columns.reduce((s,c)=>s+(c.weight||1),0)||1;
  const widths=columns.map(c=>Math.max(400,Math.round(usableTwips*(c.weight||1)/total)));
  const gridXml=widths.map(w=>'<w:gridCol w:w="'+w+'"/>').join('');
  const noBorders=['top','left','bottom','right','insideH','insideV']
    .map(b=>'<w:'+b+' w:val="none" w:sz="0" w:space="0" w:color="auto"/>').join('');
  const cells=columns.map((c,i)=>
    '<w:tc><w:tcPr><w:tcW w:w="'+widths[i]+'" w:type="dxa"/><w:vAlign w:val="center"/>'+
    '<w:tcMar><w:top w:w="10" w:type="dxa"/><w:bottom w:w="10" w:type="dxa"/><w:left w:w="40" w:type="dxa"/><w:right w:w="40" w:type="dxa"/></w:tcMar></w:tcPr>'+
    c.xml+'</w:tc>'
  ).join('');
  return '<w:tbl><w:tblPr><w:tblW w:w="'+usableTwips+'" w:type="dxa"/><w:bidiVisual/>'+
    '<w:tblBorders>'+noBorders+'</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr>'+
    '<w:tblGrid>'+gridXml+'</w:tblGrid><w:tr>'+cells+'</w:tr></w:tbl>';
}

function wdGroupLines(items){
  const its=(items||[]).filter(i=>String(i.s||'').trim()).map(i=>({
    ...i,cx:i.x+(i.w||0)/2,cy:i.y+(i.h||9)*0.35
  }));
  const lines=[];
  its.slice().sort((a,b)=>b.cy-a.cy).forEach(i=>{
    const L=lines.find(l=>Math.abs(l.y-i.cy)<=Math.max(3,(i.h||9)*0.65));
    if(L)L.items.push(i);else lines.push({y:i.cy,items:[i]});
  });
  lines.sort((a,b)=>b.y-a.y);
  return lines.map(l=>{
    const sorted=l.items.slice().sort((a,b)=>a.x-b.x);
    const h=Math.max(...l.items.map(i=>i.h||10));
    const bold=l.items.some(i=>i.bold||/bold/i.test(i.font||''));
    const italic=l.items.some(i=>i.italic||/italic/i.test(i.font||''));
    const color=(l.items.find(i=>i.color&&!/^(000000|111111|FFFFFF)$/i.test(i.color))||{}).color||null;
    const pdfFont=(l.items.find(i=>i.font)||{}).font||'';
    return {
      text:xlCellText(l.items),
      items:sorted,
      y:l.y,
      h,
      bold,
      italic,
      color,
      pdfFont,
      x:Math.min(...l.items.map(i=>i.x)),
      x2:Math.max(...l.items.map(i=>i.x+(i.w||0)))
    };
  }).filter(l=>l.text);
}

/* كشف عمودين أو أكثر في نفس السطر (مثل ترويسة شعار/تاريخ/رقم معاملة) */
function _splitColumnsInLine(line,pageW){
  const its=line.items;
  if(its.length<2)return null;
  const gaps=[];
  for(let i=1;i<its.length;i++){
    const gap=its[i].x-(its[i-1].x+(its[i-1].w||0));
    if(gap>Math.max(42,pageW*0.09))gaps.push(i);
  }
  if(!gaps.length||gaps.length>3)return null;
  const groups=[];let start=0;
  gaps.forEach(idx=>{groups.push(its.slice(start,idx));start=idx;});
  groups.push(its.slice(start));
  // ترتيب RTL للعمود الأيمن أولًا
  return groups.reverse().map(gr=>{
    const text=xlCellText(gr);
    const cx=(Math.min(...gr.map(i=>i.x))+Math.max(...gr.map(i=>i.x+(i.w||0))))/2;
    const align=cx>pageW*0.6?'right':(cx<pageW*0.4?'left':'center');
    return {
      text,
      align,
      h:Math.max(...gr.map(i=>i.h||10)),
      bold:gr.some(i=>i.bold),
      italic:gr.some(i=>i.italic),
      color:(gr.find(i=>i.color&&!/^(000000|111111|FFFFFF)$/i.test(i.color))||{}).color||null,
      pdfFont:(gr.find(i=>i.font)||{}).font||''
    };
  }).filter(g=>g.text);
}

function _sectPrXml(pageWpt,pageHpt,marginTwips){
  const wTw=Math.max(2000,Math.round(pageWpt*20));
  const hTw=Math.max(2000,Math.round(pageHpt*20));
  const land=pageWpt>pageHpt;
  return '<w:sectPr><w:pgSz w:w="'+wTw+'" w:h="'+hTw+'"'+(land?' w:orient="landscape"':'')+'/>'+
    '<w:pgMar w:top="'+marginTwips+'" w:right="'+marginTwips+'" w:bottom="'+marginTwips+'" w:left="'+marginTwips+'" w:header="280" w:footer="280" w:gutter="0"/>'+
    '<w:bidi/></w:sectPr>';
}

function _baseDocxParts(documentXml,mediaFiles,imageRels,hasPng,hasJpg){
  const parts={
    '[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
      '<Default Extension="xml" ContentType="application/xml"/>'+
      (hasPng?'<Default Extension="png" ContentType="image/png"/>':'')+
      (hasJpg?'<Default Extension="jpeg" ContentType="image/jpeg"/>':'')+
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'+
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'+
      '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>'+
      '<Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/>'+
      '</Types>',
    '_rels/.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'+
      '</Relationships>',
    'word/_rels/document.xml.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
      '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'+
      '<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>'+
      '<Relationship Id="rIdFonts" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable" Target="fontTable.xml"/>'+
      imageRels.join('')+'</Relationships>',
    'word/document.xml':documentXml,
    'word/styles.xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'+
      '<w:docDefaults><w:rPrDefault><w:rPr>'+
      '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Tahoma"/>'+
      '<w:sz w:val="22"/><w:szCs w:val="22"/><w:rtl/><w:lang w:val="en-US" w:bidi="ar-SA"/>'+
      '</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:bidi/><w:jc w:val="right"/>'+
      '<w:spacing w:after="60" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'+
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'+
      '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/>'+
      '<w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="140" w:after="80"/></w:pPr>'+
      '<w:rPr><w:b/><w:bCs/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style>'+
      '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/>'+
      '<w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="100" w:after="60"/></w:pPr>'+
      '<w:rPr><w:b/><w:bCs/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>'+
      '</w:styles>',
    'word/settings.xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'+
      '<w:autoHyphenation w:val="0"/><w:defaultTabStop w:val="720"/>'+
      '<w:themeFontLang w:val="en-US" w:bidi="ar-SA"/></w:settings>',
    'word/fontTable.xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'+
      ['Cairo','Tahoma','Arial','Calibri','Times New Roman'].map(f=>
        '<w:font w:name="'+f+'"><w:charset w:val="B2"/><w:family w:val="swiss"/></w:font>'
      ).join('')+'</w:fonts>'
  };
  Object.keys(mediaFiles).forEach(k=>{parts[k]=mediaFiles[k];});
  return parts;
}

/* بناء ملف Word ذكي متعدد المناطق (جداول منفصلة + شعارات/صور + ترويسات + فقرات RTL) */
function buildDocxFiles(pages){
  const mediaFiles={},imageRels=[];
  let imgSeq=0,hasPng=false,hasJpg=false;
  const stats={pages:pages.length,scannedPages:0,garbledPages:0,tables:0,images:0};

  const marginTwips=540; // ~0.95 سم — مناسب للحفاظ على التصميم داخل صفحة واحدة قدر الإمكان
  let body='';

  pages.forEach((page,pi)=>{
    const pgW=page.width||595.28,pgH=page.height||841.89;
    const usableTwips=Math.max(3000,Math.round(pgW*20)-marginTwips*2);
    const prev=pi>0?pages[pi-1]:null;
    const dimChanged=prev&&(Math.abs((prev.width||595)-pgW)>15||Math.abs((prev.height||842)-pgH)>15);

    if(pi>0){
      if(dimChanged){
        body+='<w:p><w:pPr>'+_sectPrXml(prev.width||595.28,prev.height||841.89,marginTwips)+'</w:pPr></w:p>';
      }else{
        body+='<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      }
    }

    if(page.quality&&page.quality.status==='scanned')stats.scannedPages++;
    if(page.quality&&page.quality.status==='garbled')stats.garbledPages++;

    // 1) كشف عدة مناطق جدول منفصلة في الصفحة
    const regions=[];
    const tableRegs=findTableRegions(page);
    const usedItems=new Set();

    tableRegs.forEach(tr=>{
      const grid=xlExtractGridFromRegion(page,tr);
      if(!grid||grid.rows.length<2||grid.colWidths.length<2)return;
      if(!grid.rows.some(r=>r.cells.filter(c=>c&&String(c.v).trim()).length>=2))return;
      stats.tables++;
      tr.items.forEach(it=>usedItems.add(it));
      regions.push({type:'table',yTop:tr.yTop,yBottom:tr.yBottom,grid});
    });

    // 2) إضافة الصور المضمنة (الشعارات/الأختام/الرسوم) كـ regions مستقلة
    (page.embeddedImages||[]).forEach(im=>{
      // تجاهل الصور التي تقع كليًا داخل جدول (ما عدا شرائح الإنقاذ البصرية)
      const insideTable=!im._rescuedBand&&regions.some(rg=>rg.type==='table'&&im.y>=rg.yBottom-2&&im.y+im.h<=rg.yTop+2);
      if(insideTable)return;
      regions.push({type:'image',yTop:im.y+im.h,yBottom:im.y,im});
    });

    // 3) العناصر النصية خارج الجداول → شرائط/عناوين/أعمدة ترويسة/فقرات متدفقة
    const freeItems=(page.items||[]).filter(it=>!usedItems.has(it));
    const lines=wdGroupLines(freeItems);
    const bodyHs=lines.filter(l=>l.text.length>=25).map(l=>l.h).sort((a,b)=>a-b);
    const allHs=lines.map(l=>l.h).filter(Boolean).sort((a,b)=>a-b);
    const medianH=bodyHs.length?bodyHs[Math.floor(bodyHs.length/2)]:(allHs.length?allHs[Math.floor(allHs.length/2)]:11);

    // تجميع الأسطر في فقرات أو لافتات ملونة
    lines.forEach(l=>{
      const midY=l.y,midX=(l.x+l.x2)/2;
      const bg=xlFillAt(page,midX,midY);
      const isBanner=!!(bg&&bg!=='FFFFFF'&&xlLum(bg)<0.92&&l.text.length<=160);
      regions.push({type:'line',yTop:l.y+l.h*0.7,yBottom:l.y-l.h*0.4,line:l,bannerBg:isBanner?bg:null});
    });

    // ترتيب كل مناطق الصفحة من الأعلى إلى الأسفل
    regions.sort((a,b)=>b.yTop-a.yTop);

    // دمج الأسطر المتتالية في فقرات سلسة داخل Word
    let pendingPara=null;
    const flushPara=()=>{
      if(!pendingPara)return;
      const p=pendingPara;pendingPara=null;
      const isH=p.isHeading;
      const basePt=Math.max(9.5,Math.min(12.5,p.h*0.86));
      body+=wdPara(p.text,{
        style:isH?(p.h>=medianH*1.45?'Heading1':'Heading2'):null,
        size:isH?Math.min(16.5,Math.max(12.5,p.h*0.92)):basePt,
        bold:isH||p.bold,
        italic:p.italic,
        color:p.color,
        fill:p.fill,
        align:p.align,
        pdfFont:p.pdfFont,
        indent:/^[-•❖▪▸✓]\s*/.test(p.text)?240:0,
        before:isH?100:0,
        after:isH?70:(p.fill?60:45),
        line:276
      });
    };

    regions.forEach(rg=>{
      if(rg.type==='table'){
        flushPara();
        body+=wdTable(rg.grid,usableTwips);
      }else if(rg.type==='image'){
        flushPara();
        const im=rg.im;
        const ext=im.ext==='jpeg'?'jpeg':'png';
        if(ext==='png')hasPng=true;else hasJpg=true;
        imgSeq++;stats.images++;
        const rId='rIdImg'+imgSeq;
        mediaFiles['word/media/img'+imgSeq+'.'+ext]=im.bytes;
        imageRels.push('<Relationship Id="'+rId+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/img'+imgSeq+'.'+ext+'"/>');
        const maxWpt=Math.min(im.w,pgW-54);
        const sc=maxWpt/Math.max(1,im.w);
        const cx=im.x+im.w/2;
        const align=cx>pgW*0.62?'right':(cx<pgW*0.38?'left':'center');
        body+=wdImagePara(rId,imgSeq,im.w*sc,im.h*sc,align);
      }else{
        const l=rg.line;
        const darkBg=rg.bannerBg&&xlLum(rg.bannerBg)<0.45;
        const textCol=darkBg?'FFFFFF':l.color;
        const cols=rg.bannerBg?null:_splitColumnsInLine(l,pgW);
        if(cols){
          flushPara();
          const layoutCols=cols.map(c=>({
            weight:1,
            xml:wdPara(c.text,{
              align:c.align,size:Math.max(9.5,Math.min(12.5,c.h*0.86)),
              bold:c.bold,italic:c.italic,color:c.color,pdfFont:c.pdfFont,after:20
            })
          }));
          body+=wdLayoutRow(layoutCols,usableTwips);
          return;
        }
        const isBullet=/^([-•❖▪▸✓]|[٠-٩\d]+[.\-\)])\s*/.test(l.text);
        const isRescued=!!(l.items&&l.items.some(it=>it._rescued));
        // لا نعتبر سطر التتمّة (continuation) لفقرة سابقة عنوانًا عريضًا حتى لو كان قصيرًا!
        const isContinuation=!!(pendingPara&&
          !pendingPara.isHeading&&!isBullet&&
          !rg.bannerBg&&!pendingPara.fill&&
          !pendingPara.rescued&&!isRescued&&
          Math.abs(pendingPara.lastY-l.y)<=Math.max(20,l.h*2.15)&&
          Math.abs(pendingPara.h-l.h)<=Math.max(2.0,medianH*0.18)&&
          !/[.؟!:]$/.test(pendingPara.text)&&
          pendingPara.text.length<1200);
        const isHeading=!isContinuation&&!isRescued&&!rg.bannerBg&&!isBullet&&
          l.text.length<=75&&!/\d{5,}/.test(l.text)&&
          (l.h>=medianH*1.22||(l.bold&&!/[.،؛]$/.test(l.text)&&l.text.length<=55&&l.h>=medianH*1.06));
        const centered=(isHeading||!!rg.bannerBg)&&l.x>pgW*0.12&&l.x2<pgW*0.88;
        const align=centered?'center':(xlIsArabic(l.text)?'right':'left');

        if(isContinuation&&pendingPara.align===align){
          pendingPara.text+=' '+l.text;
          pendingPara.lastY=l.y;
          return;
        }
        flushPara();
        pendingPara={
          text:l.text,
          h:l.h,
          bold:l.bold||!!rg.bannerBg,
          italic:l.italic,
          color:textCol,
          fill:rg.bannerBg||null,
          align,
          pdfFont:l.pdfFont,
          isHeading,
          rescued:isRescued,
          lastY:l.y
        };
      }
    });
    flushPara();

    if(!regions.length){
      body+=wdPara(
        page.quality&&page.quality.status==='scanned'
          ?'هذه الصفحة عبارة عن صورة ممسوحة بدون طبقة نص. استخدم وضع «OCR» أو «تطابق تام للتصميم».'
          :'لا نص قابل للاستخراج في هذه الصفحة.',
        {align:'center',size:11,color:'64748B'}
      );
    }
  });

  const lastPg=pages[pages.length-1]||{width:595.28,height:841.89};
  const documentXml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'+
    '<w:body>'+body+_sectPrXml(lastPg.width||595.28,lastPg.height||841.89,marginTwips)+
    '</w:body></w:document>';

  return {files:_baseDocxParts(documentXml,mediaFiles,imageRels,hasPng,hasJpg),stats};
}

/* وضع «تطابق تام للتصميم»: كل صفحة PDF كصورة عالية الدقة داخل صفحة Word بنفس المقاس 100% */
async function pdfToWordExactBlob(f){
  const doc=await pdfDoc(f);
  const mediaFiles={},imageRels=[];
  let body='';
  let prevW=595.28,prevH=841.89;

  for(let i=1;i<=doc.numPages;i++){
    setProgress(10+78*(i-1)/doc.numPages,'تصيير الصفحة '+i+' من '+doc.numPages+' بدقة عالية');
    await paint();
    const pg=await doc.getPage(i),vp=pg.getViewport({scale:1});
    const wPt=vp.width,hPt=vp.height;
    if(i>1){
      if(Math.abs(prevW-wPt)>15||Math.abs(prevH-hPt)>15){
        body+='<w:p><w:pPr>'+_sectPrXml(prevW,prevH,0)+'</w:pPr></w:p>';
      }else{
        body+='<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      }
    }
    const scale=Math.max(1.8,Math.min(2.8,1900/Math.max(1,wPt)));
    const canvas=await renderPage(pg,scale);
    const dataUrl=canvas.toDataURL('image/jpeg',0.92);
    const bin=atob(dataUrl.split(',')[1]);
    const bytes=new Uint8Array(bin.length);
    for(let j=0;j<bin.length;j++)bytes[j]=bin.charCodeAt(j);
    const rId='rIdPg'+i;
    mediaFiles['word/media/page'+i+'.jpeg']=bytes;
    imageRels.push('<Relationship Id="'+rId+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page'+i+'.jpeg"/>');
    body+=wdImagePara(rId,i,wPt-2,hPt-2,'center');
    prevW=wPt;prevH=hPt;
  }

  const documentXml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'+
    '<w:body>'+body+_sectPrXml(prevW,prevH,0)+'</w:body></w:document>';
  const parts=_baseDocxParts(documentXml,mediaFiles,imageRels,false,true);
  const zip=new JSZip();
  Object.keys(parts).forEach(k=>zip.file(k,parts[k]));
  setProgress(96,'تجهيز ملف Word المطابق للتصميم');await paint();
  return zip.generateAsync({
    type:'blob',compression:'DEFLATE',
    mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  });
}

/* وضع «OCR»: استخراج النص العربي/الإنجليزي لكل صفحة إلى Word RTL قابل للتعديل */
async function pdfToWordOcrBlob(f){
  await ensureLibs(['Tesseract']);
  if(!window.Tesseract)throw new Error('تعذر تحميل محرك OCR؛ تحقق من الاتصال وحاول مجددًا.');
  const doc=await pdfDoc(f);
  const total=doc.numPages;
  let body='';
  for(let i=1;i<=total;i++){
    if(i>1)body+='<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
    setProgress(5+85*(i-1)/total,'استخراج النص (OCR) من الصفحة '+i+' من '+total);
    await paint();
    const pg=await doc.getPage(i);
    const canvas=await renderPage(pg,2.0);
    const blob=await new Promise(res=>canvas.toBlob(res,'image/png'));
    const r=await Tesseract.recognize(blob,'ara+eng');
    const lines=String(r&&r.data&&r.data.text||'').split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
    if(!lines.length){
      body+=wdPara('لم يُعثر على نص واضح في الصفحة '+i+'.',{align:'center',color:'64748B'});
    }else{
      lines.forEach(ln=>{
        body+=wdPara(ln,{size:11.5,align:xlIsArabic(ln)?'right':'left',after:70});
      });
    }
  }
  const documentXml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'+
    '<w:body>'+body+_sectPrXml(595.28,841.89,720)+'</w:body></w:document>';
  const parts=_baseDocxParts(documentXml,{},[],false,false);
  const zip=new JSZip();
  Object.keys(parts).forEach(k=>zip.file(k,parts[k]));
  setProgress(96,'تجهيز مستند Word المستخرج بـ OCR');await paint();
  return zip.generateAsync({
    type:'blob',compression:'DEFLATE',
    mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  });
}

/* تجميع الأسطر المعطوبة فقط داخل شرائح رأسية متجاورة مع تجنّب لمس الأسطر السليمة */
function _findGarbledBands(page){
  const items=(page.items||[]).filter(i=>String(i.s||'').trim());
  if(!items.length)return [];
  const brokenFonts=new Set((page.quality&&page.quality.brokenFonts)||[]);
  const rawLines={};
  items.forEach(it=>{
    const cy=it.y+(it.h||9)*0.35;
    const k=Math.round(cy/4);
    (rawLines[k]=rawLines[k]||[]).push({...it,cy});
  });

  const lineInfos=Object.values(rawLines).map(li=>{
    const raw=li.map(x=>String(x.s||'')).join(' ');
    const joined=xlJoinLine(li);
    const totalLen=li.reduce((a,x)=>a+String(x.s||'').trim().length,0)||1;
    const brokenLen=li.reduce((a,x)=>a+(brokenFonts.has(x.fontKey||x.font||'__default__')?String(x.s||'').trim().length:0),0);
    const fromBrokenFont=(brokenLen/totalLen)>=0.4;
    const h=Math.max(...li.map(x=>x.h||10));
    const yTop=Math.max(...li.map(x=>x.y+(x.h||10)*0.95));
    const yBottom=Math.min(...li.map(x=>x.y-(x.h||10)*0.25));
    const bad=fromBrokenFont||isGarbledArabicLine(joined,raw);
    return {items:li,yTop,yBottom,cy:li[0].cy,h,bad,joined};
  }).sort((a,b)=>b.cy-a.cy);

  const bands=[];
  let cur=null;
  lineInfos.forEach((li,idx)=>{
    if(!li.bad){
      if(cur){
        // ضبط حد الشريحة السفلي عند منتصف المسافة مع السطر السليم التالي لتفادي التكرار أو القص
        cur.nextCleanTop=li.yTop;
        bands.push(cur);cur=null;
      }
      return;
    }
    if(!cur){
      const prevClean=idx>0&&!lineInfos[idx-1].bad?lineInfos[idx-1]:null;
      cur={yTop:li.yTop,yBottom:li.yBottom,prevCleanBottom:prevClean?prevClean.yBottom:null,nextCleanTop:null,lines:[li],items:[...li.items]};
    }else if(cur.yBottom-li.yTop<=Math.max(46,li.h*3.8)){
      cur.yBottom=Math.min(cur.yBottom,li.yBottom);
      cur.lines.push(li);
      cur.items.push(...li.items);
    }else{
      bands.push(cur);
      cur={yTop:li.yTop,yBottom:li.yBottom,prevCleanBottom:null,nextCleanTop:null,lines:[li],items:[...li.items]};
    }
  });
  if(cur)bands.push(cur);
  return bands;
}

/* إنقاذ الأجزاء المعطوبة تلقائيًا بـ OCR (أو صورة عالية الدقة إن تعذر OCR) مع بقاء الأجزاء السليمة نصًا أصليًا */
async function _rescueGarbledPages(pages){
  let rescuedOcrBands=0,rescuedImgBands=0;
  const targets=pages.filter(p=>p.pdfPage&&p.quality&&(p.quality.status==='partial-garbled'||p.quality.status==='garbled'||p.quality.status==='scanned'));
  if(!targets.length)return {rescuedOcrBands,rescuedImgBands};

  // تحميل Tesseract مرة واحدة فقط عند اكتشاف خط معطوب فعلًا
  let ocrReady=false;
  try{ocrReady=await ensureLibs(['Tesseract']);}catch(_){ocrReady=false;}

  for(let ti=0;ti<targets.length;ti++){
    const page=targets[ti];
    const vp=page.pdfPage.getViewport({scale:1});
    const bands=page.quality.status==='scanned'
      ?[{yTop:vp.height-8,yBottom:8,prevCleanBottom:null,nextCleanTop:null,lines:[],items:[...page.items]}]
      :_findGarbledBands(page);
    if(!bands.length)continue;

    const scale=Math.min(2.6,Math.max(2.0,1900/Math.max(1,vp.width)));
    let canvas=null;
    try{canvas=await renderPage(page.pdfPage,scale);}catch(_){continue;}
    const sx=canvas.width/vp.width,sy=canvas.height/vp.height;
    const removedSet=new Set();
    const newItems=[];
    page.embeddedImages=page.embeddedImages||[];

    for(let bi=0;bi<bands.length;bi++){
      const b=bands[bi];
      const padTop=b.prevCleanBottom!=null?Math.max(1,Math.min(10,(b.prevCleanBottom-b.yTop)/2)):10;
      const padBot=b.nextCleanTop!=null?Math.max(1,Math.min(10,(b.yBottom-b.nextCleanTop)/2)):10;
      const yTopPt=Math.min(vp.height,b.yTop+padTop);
      const yBotPt=Math.max(0,b.yBottom-padBot);
      const cy=Math.max(0,Math.floor((vp.height-yTopPt)*sy));
      const ch=Math.min(canvas.height-cy,Math.ceil((yTopPt-yBotPt)*sy));
      if(ch<14)continue;

      const crop=document.createElement('canvas');
      crop.width=canvas.width;crop.height=ch;
      const cctx=crop.getContext('2d');
      cctx.fillStyle='#ffffff';cctx.fillRect(0,0,crop.width,crop.height);
      cctx.drawImage(canvas,0,cy,canvas.width,ch,0,0,canvas.width,ch);

      setProgress(70+16*(ti+bi/Math.max(1,bands.length))/targets.length,'تصحيح مقطع بخط عربي غير قياسي (OCR)…');
      await paint();

      let ocrLines=[];
      if(ocrReady&&window.Tesseract){
        try{
          const blob=await new Promise(res=>crop.toBlob(res,'image/png'));
          const r=await Tesseract.recognize(blob,'ara+eng');
          ocrLines=String(r&&r.data&&r.data.text||'').split(/\r?\n/).map(l=>l.replace(/\s+/g,' ').trim()).filter(l=>l.length>=2);
        }catch(_){ocrLines=[];}
      }

      // حذف العناصر المعطوبة فقط من هذا الشريط (دون المساس بالنص السليم)
      b.items.forEach(it=>removedSet.add(it));

      if(ocrLines.length){
        rescuedOcrBands++;
        const step=(yTopPt-yBotPt)/Math.max(1,ocrLines.length);
        const avgH=b.lines.length?Math.max(9.5,Math.min(13,b.lines[0].h*0.92)):11;
        ocrLines.forEach((txt,idx)=>{
          const y=yTopPt-step*(idx+0.6);
          newItems.push({
            s:txt,x:48,y,w:Math.max(80,vp.width-96),h:avgH,
            font:'Tahoma',fontKey:'__ocr__',bold:false,italic:false,_rescued:true
          });
        });
      }else{
        // احتياط فوري: تضمين الشريحة كصورة عالية الدقة بدل عرض حروف مكسورة
        rescuedImgBands++;
        const dataUrl=crop.toDataURL('image/png');
        const bin=atob(dataUrl.split(',')[1]);
        const bytes=new Uint8Array(bin.length);
        for(let j=0;j<bin.length;j++)bytes[j]=bin.charCodeAt(j);
        page.embeddedImages.push({
          x:0,y:yBotPt,w:vp.width,h:(yTopPt-yBotPt),
          bytes,pxW:crop.width,pxH:crop.height,ext:'png',_rescuedBand:true
        });
      }
    }

    if(removedSet.size){
      page.items=page.items.filter(it=>!removedSet.has(it)).concat(newItems);
      page.quality.status='rescued';
    }
  }

  // تحرير مراجع PDF لتخفيف الذاكرة على الجوال
  pages.forEach(p=>{delete p.pdfPage;});
  return {rescuedOcrBands,rescuedImgBands};
}

async function pdfToWordBlob(f,mode){
  mode=mode||'smart';
  if(mode==='exact')return {blob:await pdfToWordExactBlob(f),note:''};
  if(mode==='ocr')return {blob:await pdfToWordOcrBlob(f),note:'أُنشئ ملف Word عبر استخراج النص (OCR)؛ يُنصح بمراجعة الإملاء والأرقام.'};

  const pages=await pdfPageData(f,{extractImages:true,keepPageRef:true});
  const rescue=await _rescueGarbledPages(pages);
  setProgress(88,'بناء مستند Word بجداوله وصوره وألوانه');await paint();
  const {files,stats}=buildDocxFiles(pages);
  const zip=new JSZip();
  Object.keys(files).forEach(k=>zip.file(k,files[k]));
  setProgress(96,'تجهيز ملف Word للتنزيل');await paint();
  const blob=await zip.generateAsync({
    type:'blob',compression:'DEFLATE',
    mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  });

  const notes=[];
  if(rescue.rescuedOcrBands>0){
    notes.push('رُصد خط عربي غير قياسي في '+rescue.rescuedOcrBands+' مقطع (أو صفحة ممسوحة)، فتمّت قراءته تلقائيًا عبر OCR لحماية النص من التقطّع مع بقاء الأجزاء السليمة كما هي — راجع الإملاء والأرقام.');
  }
  if(rescue.rescuedImgBands>0){
    notes.push('تعذّر تحميل محرك OCR لإنقاذ '+rescue.rescuedImgBands+' مقطع معطوب، فأُدرجت تلك المقاطع كصور عالية الدقة بدل الحروف المقطّعة.');
  }
  if(!rescue.rescuedOcrBands&&!rescue.rescuedImgBands&&stats.scannedPages>0){
    notes.push('تحتوي '+stats.scannedPages+' صفحة على صور ممسوحة بدون نص قابل للاستخراج — جرّب وضع «تطابق تام للتصميم» أو «OCR».');
  }
  return {blob,note:notes.join(' '),stats};
}

if(typeof module!=='undefined'&&module.exports){
  module.exports={wdRun,wdPara,wdTable,wdGroupLines,buildDocxFiles,_findGarbledBands};
}
