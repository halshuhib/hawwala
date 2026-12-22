/* ===== حوّلها: استخراج جداول PDF وبناء ملف Excel RTL ===== */
'use strict';

function xlCluster(pairs,tol){
  const out=[];
  pairs.slice().sort((a,b)=>a[0]-b[0]).forEach(([v,len])=>{
    const c=out[out.length-1];
    if(c&&Math.abs(v-c.anchor)<=tol){
      c.v=(c.v*c.n+v)/(c.n+1);
      c.n++;
      c.max=Math.max(c.max,len);
      c.total+=len;
    }else{
      out.push({v,anchor:v,n:1,max:len,total:len});
    }
  });
  return out;
}

function xlBounds(page){
  const vx=[],hy=[];
  (page.segs||[]).forEach(s=>{
    const dx=Math.abs(s.x1-s.x2),dy=Math.abs(s.y1-s.y2);
    if(dx<=1.0&&dy>=8)vx.push([(s.x1+s.x2)/2,dy]);
    else if(dy<=1.0&&dx>=8)hy.push([(s.y1+s.y2)/2,dx]);
  });
  (page.rects||[]).forEach(r=>{
    if(r.w>=8&&r.h<=2.6)hy.push([r.y+r.h/2,r.w]);
    else if(r.h>=8&&r.w<=2.6)vx.push([r.x+r.w/2,r.h]);
  });
  const pick=(arr,minLen)=>{
    if(!arr.length)return[];
    const cl=xlCluster(arr,1.8),mx=Math.max(...cl.map(c=>c.total));
    return cl.filter(c=>c.max>=minLen||c.total>=mx*0.42).map(c=>c.v);
  };
  let xs=xlCluster(vx,1.8).filter(c=>c.max>=22||c.total>=65).map(c=>c.v).sort((a,b)=>a-b);
  let ys=pick(hy,48).sort((a,b)=>b-a);
  if(xs.length<3||ys.length<3){
    const ex=[],ey=[];
    (page.rects||[]).forEach(r=>{
      if(r.w>15&&r.h>4&&r.w<page.width*0.98){
        ex.push([r.x,r.h],[r.x+r.w,r.h]);
        ey.push([r.y,r.w],[r.y+r.h,r.w]);
      }
    });
    const rx=xlCluster(ex,1.8).filter(c=>c.n>=3).map(c=>c.v).sort((a,b)=>a-b);
    const ry=xlCluster(ey,1.8).filter(c=>c.n>=3).map(c=>c.v).sort((a,b)=>b-a);
    if(rx.length>xs.length)xs=rx;
    if(ry.length>ys.length)ys=ry;
  }
  const kx=[];xs.forEach(v=>{if(!kx.length||v-kx[kx.length-1]>=8)kx.push(v);});
  const ky=[];ys.forEach(v=>{if(!ky.length||ky[ky.length-1]-v>=7)ky.push(v);});
  return {xs:kx,ys:ky};
}

function xlCellText(items){
  if(!items||!items.length)return '';
  const lines=[];
  items.slice().sort((a,b)=>b.cy-a.cy).forEach(i=>{
    const L=lines.find(l=>Math.abs(l.y-i.cy)<=Math.max(3,(i.h||8)*0.68));
    if(L)L.items.push(i);else lines.push({y:i.cy,items:[i]});
  });
  lines.sort((a,b)=>b.y-a.y);
  return xlFixArabic(lines.map(l=>xlJoinLine(l.items)).filter(Boolean).join(' ').replace(/\s+/g,' ').trim());
}

function xlFillAt(page,cx,cy){
  let best=null,bestArea=1e18;
  (page.rects||[]).forEach(r=>{
    if(r.w<=2.6||r.h<=2.6)return;
    if(cx>=r.x-1&&cx<=r.x+r.w+1&&cy>=r.y-1&&cy<=r.y+r.h+1){
      const a=r.w*r.h;
      if(a<bestArea&&a<page.width*page.height*0.85){bestArea=a;best=r;}
    }
  });
  return best?best.fill:null;
}

function xlLum(hex){
  if(!hex)return 1;
  let h=String(hex).replace(/^#/,'').trim();
  if(h.length===3)h=h.split('').map(c=>c+c).join('');
  if(!/^[0-9A-Fa-f]{6}$/.test(h))return 1;
  const n=parseInt(h,16),r=(n>>16)&255,g=(n>>8)&255,b=n&255;
  return (0.299*r+0.587*g+0.114*b)/255;
}

function _parseNumber(v){
  if(typeof v!=='string')return null;
  const clean=v.trim().replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  if(/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(clean))return Number(clean.replace(/,/g,''));
  if(/^-?\d+(\.\d+)?$/.test(clean)&&clean.length<=15&&!/^0\d+/.test(clean))return Number(clean);
  return null;
}

function xlMakeCell(v,fill,items){
  const dark=!!(fill&&xlLum(fill)<0.45);
  const h=items.length?Math.max(...items.map(i=>i.h||9)):9;
  const bold=dark||items.some(i=>i.bold||/bold/i.test(i.font||''));
  const italic=items.some(i=>i.italic||/italic/i.test(i.font||''));
  const num=_parseNumber(v);
  const textCol=(items.find(i=>i.color&&!/^(000000|111111)$/i.test(i.color)&&(!fill||i.color!==fill))||{}).color||null;
  const color=dark?'FFFFFF':(textCol||'000000');
  const align=(v.length<=18||num!==null)?'center':(xlIsArabic(v)?'right':'left');
  return {
    v:num!==null?num:v,
    fill:fill&&fill!=='FFFFFF'?fill:null,
    color:color==='000000'?null:color,
    bold,
    italic,
    size:Math.max(8.5,Math.min(13.5,Math.round(h*1.02*2)/2)),
    align
  };
}

/* كشف لون وسماكة حدود الجدول الفعلية من الخطوط المرسومة */
function _detectTableBorders(segs,rects){
  const colorCounts={};
  let lwSum=0,lwN=0,hasV=0,hasH=0;
  (segs||[]).forEach(s=>{
    const dx=Math.abs(s.x1-s.x2),dy=Math.abs(s.y1-s.y2);
    if(dx<=1.0&&dy>=8)hasV++;
    else if(dy<=1.0&&dx>=8)hasH++;
    else return;
    const c=(s.color||'94A3B8').toUpperCase();
    if(c==='FFFFFF')return;
    colorCounts[c]=(colorCounts[c]||0)+1;
    lwSum+=Number(s.lw)||0.75;lwN++;
  });
  (rects||[]).forEach(r=>{
    if(r.w<=2.6&&r.h>=8){hasV++;const c=(r.fill||'94A3B8').toUpperCase();if(c!=='FFFFFF')colorCounts[c]=(colorCounts[c]||0)+1;}
    else if(r.h<=2.6&&r.w>=8){hasH++;const c=(r.fill||'94A3B8').toUpperCase();if(c!=='FFFFFF')colorCounts[c]=(colorCounts[c]||0)+1;}
  });
  let borderColor='B6C2D2',bestN=0;
  Object.keys(colorCounts).forEach(c=>{if(colorCounts[c]>bestN){bestN=colorCounts[c];borderColor=c;}});
  return {
    color:borderColor,
    sz:Math.max(4,Math.min(12,Math.round((lwN?lwSum/lwN:0.75)*6))),
    hasVertical:hasV>=2,
    hasHorizontal:hasH>=2
  };
}

/* استخراج عدة مناطق جدول منفصلة رأسيًا في الصفحة الواحدة (يمنع خلط الجداول معًا!) */
function findTableRegions(page){
  const segs=page.segs||[];
  const thinRects=(page.rects||[]).filter(r=>(r.w>=8&&r.h<=2.6)||(r.h>=8&&r.w<=2.6));
  const items=[];
  segs.forEach(s=>{
    const dx=Math.abs(s.x1-s.x2),dy=Math.abs(s.y1-s.y2);
    if((dx<=1.0&&dy>=8)||(dy<=1.0&&dx>=8)){
      items.push({x0:Math.min(s.x1,s.x2),x1:Math.max(s.x1,s.x2),y0:Math.min(s.y1,s.y2),y1:Math.max(s.y1,s.y2)});
    }
  });
  thinRects.forEach(r=>{
    items.push({x0:r.x,x1:r.x+r.w,y0:r.y,y1:r.y+r.h});
  });

  if(!items.length)return [];

  // تجميع الخطوط المتصلة/القريبة (Union-Find) لتكوين كل جدول على حدة
  const n=items.length,parent=Array.from({length:n},(_,i)=>i);
  const find=x=>{while(parent[x]!==x){parent[x]=parent[parent[x]];x=parent[x];}return x;};
  const union=(a,b)=>{a=find(a);b=find(b);if(a!==b)parent[a]=b;};

  const tol=4;
  for(let i=0;i<n;i++){
    const a=items[i];
    for(let j=i+1;j<n;j++){
      const b=items[j];
      if(a.x0-tol<=b.x1&&b.x0-tol<=a.x1&&a.y0-tol<=b.y1&&b.y0-tol<=a.y1){
        union(i,j);
      }
    }
  }

  const groups={};
  for(let i=0;i<n;i++){
    const r=find(i);
    (groups[r]=groups[r]||[]).push(items[i]);
  }

  const regions=[];
  Object.values(groups).forEach(g=>{
    const x0=Math.min(...g.map(e=>e.x0));
    const x1=Math.max(...g.map(e=>e.x1));
    const yBottom=Math.min(...g.map(e=>e.y0));
    const yTop=Math.max(...g.map(e=>e.y1));
    if(x1-x0<60||yTop-yBottom<26)return;
    const gSegs=segs.filter(s=>
      Math.max(s.x1,s.x2)>=x0-3&&Math.min(s.x1,s.x2)<=x1+3&&
      Math.max(s.y1,s.y2)>=yBottom-3&&Math.min(s.y1,s.y2)<=yTop+3
    );
    const gRects=(page.rects||[]).filter(r=>
      r.x+r.w>=x0-3&&r.x<=x1+3&&r.y+r.h>=yBottom-3&&r.y<=yTop+3
    );
    const gItems=(page.items||[]).filter(it=>{
      const cx=it.x+(it.w||0)/2,cy=it.y+(it.h||8)*0.35;
      return cx>=x0-3&&cx<=x1+3&&cy>=yBottom-3&&cy<=yTop+3;
    });
    if(gItems.length<2)return;
    const subPage={width:page.width,height:page.height,items:gItems,segs:gSegs,rects:gRects};
    const bounds=xlBounds(subPage);
    if(bounds.xs.length>=3&&bounds.ys.length>=3){
      regions.push({x0,x1,yBottom,yTop,segs:gSegs,rects:gRects,items:gItems,bounds});
    }
  });

  // إذا فشل التجميع في كشف جدول واحد متقطع الخطوط الأفقية (بلا خطوط رأسية خارجية)
  if(!regions.length){
    const bounds=xlBounds(page);
    if(bounds.xs.length>=3&&bounds.ys.length>=3){
      regions.push({
        x0:bounds.xs[0],x1:bounds.xs[bounds.xs.length-1],
        yBottom:bounds.ys[bounds.ys.length-1],yTop:bounds.ys[0],
        segs:page.segs||[],rects:page.rects||[],items:page.items||[],bounds
      });
    }
  }

  return regions.sort((a,b)=>b.yTop-a.yTop);
}

function xlExtractGridFromRegion(page,region){
  const {xs,ys}=region?region.bounds:xlBounds(page);
  if(xs.length<3||ys.length<3)return null;
  const segs=region?region.segs:(page.segs||[]);
  const rects=region?region.rects:(page.rects||[]);
  const sourceItems=region?region.items:(page.items||[]);

  const cols=xs.length-1,rowsN=ys.length-1;
  const items=sourceItems.filter(i=>String(i.s).trim()).map(i=>({...i,cx:i.x+(i.w||0)/2,cy:i.y+(i.h||8)*0.35}));
  const cellItems=Array.from({length:rowsN},()=>Array.from({length:cols},()=>[]));
  const outside=[];

  items.forEach(i=>{
    const c=xs.findIndex((x,k)=>k<cols&&i.cx>=x-2.5&&i.cx<=xs[k+1]+2.5);
    const r=ys.findIndex((y,k)=>k<rowsN&&i.cy<=y+2.5&&i.cy>=ys[k+1]-2.5);
    if(c>=0&&r>=0)cellItems[r][c].push(i);
    else outside.push(i);
  });

  const hasVerticalDivider=(r,c)=>{
    const x=xs[c],yTop=ys[r],yBot=ys[r+1],need=(yTop-yBot)*0.6;
    return segs.some(sg=>Math.abs(sg.x1-sg.x2)<=1.0&&Math.abs((sg.x1+sg.x2)/2-x)<=2.8&&
      Math.min(Math.max(sg.y1,sg.y2),yTop)-Math.max(Math.min(sg.y1,sg.y2),yBot)>=need)||
      rects.some(rc=>rc.w<=2.6&&rc.h>=8&&Math.abs(rc.x+rc.w/2-x)<=2.8&&
      Math.min(rc.y+rc.h,yTop)-Math.max(rc.y,yBot)>=need);
  };

  const hasHorizontalDivider=(r,c)=>{
    const y=ys[r],xL=xs[c],xR=xs[c+1],need=(xR-xL)*0.6;
    return segs.some(sg=>Math.abs(sg.y1-sg.y2)<=1.0&&Math.abs((sg.y1+sg.y2)/2-y)<=2.8&&
      Math.min(Math.max(sg.x1,sg.x2),xR)-Math.max(Math.min(sg.x1,sg.x2),xL)>=need)||
      rects.some(rc=>rc.h<=2.6&&rc.w>=8&&Math.abs(rc.y+rc.h/2-y)<=2.8&&
      Math.min(rc.x+rc.w,xR)-Math.max(rc.x,xL)>=need);
  };

  // بناء صفوف LTR ثم كشف الدمج الأفقي والرأسي ثم التحويل إلى RTL
  const rows=[];
  const rowMerges=[];
  for(let r=0;r<rowsN;r++){
    const texts=cellItems[r].map(xlCellText);
    const cells=[];
    for(let c=0;c<cols;c++){
      const cx=(xs[c]+xs[c+1])/2,cy=(ys[r]+ys[r+1])/2;
      cells.push(xlMakeCell(texts[c],xlFillAt({width:page.width,height:page.height,rects},cx,cy),cellItems[r][c]));
    }
    // الدمج الأفقي
    let merges=[],runStart=0;
    for(let c=1;c<=cols;c++){
      const hasDiv=c<cols?hasVerticalDivider(r,c):true;
      if(hasDiv){
        if(c-1>runStart)merges.push([runStart,c-1]);
        runStart=c;
      }
    }
    if(cols>8){
      merges=merges.filter(m=>texts.slice(m[0],m[1]+1).filter(Boolean).length<=1);
    }else{
      merges=merges.filter(m=>texts.slice(m[0],m[1]+1).some(Boolean));
    }
    merges.sort((a,b)=>a[0]-b[0]);
    const used=new Set(),ltrCells=[];
    for(let c=0;c<cols;c++){
      if(used.has(c)){ltrCells.push(null);continue;}
      const m=merges.find(x=>x[0]===c);
      if(m){
        const flat=[];
        for(let k=m[0];k<=m[1];k++){used.add(k);flat.push(...cellItems[r][k]);}
        const mergedText=flat.length?xlCellText(flat):'';
        const src=cells.slice(m[0],m[1]+1).find(x=>x.fill)||cells[m[0]];
        const cell=xlMakeCell(mergedText,src.fill,flat);
        cell.span=m[1]-m[0]+1;
        cell.align='center';
        ltrCells.push(cell);
        for(let k=m[0]+1;k<=m[1];k++)ltrCells.push(null);
        c=m[1];
      }else{
        ltrCells.push(cells[c]);
      }
    }
    rowMerges.push({ltrCells,texts});
    rows.push({
      height:Math.max(18,(ys[r]-ys[r+1])*1.08),
      ptHeight:Math.max(14,ys[r]-ys[r+1]),
      yTop:ys[r],yBottom:ys[r+1],
      ltrCells
    });
  }

  // كشف الدمج الرأسي (vMerge) لخلايا بنفس عرض الـ span ولا يفصلها خط أفقي
  for(let r=1;r<rowsN;r++){
    for(let c=0;c<cols;c++){
      const cur=rows[r].ltrCells[c];
      if(!cur||cur.vMerge==='continue')continue;
      const prev=rows[r-1].ltrCells[c];
      if(!prev)continue;
      const curSpan=cur.span||1,prevSpan=prev.span||1;
      if(curSpan!==prevSpan)continue;
      let divided=false;
      for(let k=c;k<c+curSpan;k++){
        if(hasHorizontalDivider(r,k)){divided=true;break;}
      }
      if(!divided&&String(cur.v).trim()===''){
        if(!prev.vMerge)prev.vMerge='restart';
        cur.vMerge='continue';
      }
    }
  }

  // تحويل كل صف إلى ترتيب RTL (العمود الأيمن أولًا)
  const finalRows=rows.map(r=>{
    const segsRtl=[];
    for(let c=0;c<cols;c++){
      const cell=r.ltrCells[c];
      if(cell)segsRtl.push(cell);
    }
    const rtlCells=[];
    segsRtl.reverse().forEach(cell=>{
      rtlCells.push(cell);
      for(let k=1;k<(cell.span||1);k++)rtlCells.push(null);
    });
    return {height:r.height,ptHeight:r.ptHeight,yTop:r.yTop,yBottom:r.yBottom,cells:rtlCells};
  });

  const colPts=[];for(let c=cols-1;c>=0;c--)colPts.push(xs[c+1]-xs[c]);
  const colWidths=colPts.map(w=>Math.max(6,Math.min(50,w/5.5)));
  const borders=_detectTableBorders(segs,rects);
  const nonEmptyRows=finalRows.filter(r=>r.cells.some(c=>c&&(String(c.v).trim()!==''||c.vMerge==='continue')));
  if(!nonEmptyRows.length)return null;

  return {
    colWidths,
    colPts,
    rows:nonEmptyRows,
    outside,
    borders,
    bounds:{xs,ys},
    x0:xs[0],x1:xs[xs.length-1],
    yTop:ys[0],yBottom:ys[ys.length-1],
    gridRows:rowsN
  };
}

function xlExtractGrid(page){
  const g=xlExtractGridFromRegion(page,null);
  if(!g)return null;
  // نص فوق الجدول أو تحته ضمن عرضه (لاستخدام Excel)
  const titleRows=[],footRows=[],sideItems=[];
  const outLines={};
  (g.outside||[]).forEach(i=>{const k=Math.round(i.cy/4);(outLines[k]=outLines[k]||[]).push(i);});
  Object.values(outLines).sort((a,b)=>b[0].cy-a[0].cy).forEach(line=>{
    const cx=line.reduce((s,i)=>s+i.cx,0)/line.length,cy=line[0].cy;
    if(cx>=g.x0-15&&cx<=g.x1+15){
      const txt=xlCellText(line);if(!txt)return;
      const cell=xlMakeCell(txt,xlFillAt(page,cx,cy),line);
      cell.span=g.colWidths.length;cell.align='center';cell.bold=true;
      const row={height:24,cells:[cell,...Array(g.colWidths.length-1).fill(null)],yTop:cy+10,yBottom:cy-10};
      if(cy>g.yTop)titleRows.push(row);else footRows.push(row);
    }else sideItems.push(...line);
  });
  return {colWidths:g.colWidths,colPts:g.colPts,rows:[...titleRows,...g.rows,...footRows],sideItems,borders:g.borders,gridRows:g.gridRows};
}

function xlFallback(page){
  const items=(page.items||[]).filter(i=>String(i.s).trim()).map(i=>({...i,cx:i.x+(i.w||0)/2,cy:i.y+(i.h||8)*0.35}));
  if(!items.length)return null;
  const ar=items.filter(i=>xlIsArabic(i.s)).length>=items.length/2;
  let edges=xlCluster(items.map(i=>[ar?i.x+(i.w||0):i.x,1]),7).filter(c=>c.n>=2).map(c=>c.v).sort((a,b)=>ar?b-a:a-b);
  if(edges.length<2)edges=[ar?Math.max(...items.map(i=>i.x+i.w)):Math.min(...items.map(i=>i.x))];
  if(edges.length>14)edges=edges.slice(0,14);
  const lines=[];
  items.slice().sort((a,b)=>b.cy-a.cy).forEach(i=>{
    const L=lines.find(l=>Math.abs(l.y-i.cy)<=Math.max(3,(i.h||8)*0.7));
    if(L)L.items.push(i);else lines.push({y:i.cy,items:[i]});
  });
  lines.sort((a,b)=>b.y-a.y);
  const rows=lines.map((l,ri)=>{
    const cells=edges.map(()=>[]);
    l.items.forEach(i=>{
      const e=ar?i.x+(i.w||0):i.x;
      let best=0,bd=1e9;
      edges.forEach((x,k)=>{const d=Math.abs(x-e);if(d<bd){bd=d;best=k;}});
      cells[best].push(i);
    });
    return {height:20,cells:cells.map(ci=>{
      const cell=xlMakeCell(xlCellText(ci),ri===0?'0B63CE':(ri%2?'F1F5F9':null),ci);
      if(ri===0){cell.color='FFFFFF';cell.bold=true;}
      return cell;
    })};
  });
  const colWidths=edges.map((_,c)=>Math.min(48,Math.max(8,...rows.map(r=>String(r.cells[c].v).length))+2));
  return {colWidths,rows,sideItems:[]};
}

function xlRowSig(row){return row.cells.map(c=>c?String(c.v):'').join('|');}

function pagesToSheets(pages){
  const sheets=[],sideAll=[];
  pages.forEach(page=>{
    const g=xlExtractGrid(page)||xlFallback(page);
    if(!g)return;
    sideAll.push(...(g.sideItems||[]));
    const last=sheets[sheets.length-1];
    const same=last&&last.colWidths.length===g.colWidths.length&&
      last.colWidths.every((w,i)=>Math.abs(w-g.colWidths[i])<=Math.max(2,w*0.3));
    if(same){
      const headSigs=new Set(last.rows.slice(0,4).map(xlRowSig));
      const add=g.rows.filter((r,i)=>!(i<4&&headSigs.has(xlRowSig(r))&&xlRowSig(r).replace(/\|/g,'')));
      last.rows.push(...add);
    }else{
      sheets.push({name:'جدول '+(sheets.length+1),colWidths:g.colWidths,rows:g.rows});
    }
  });
  sheets.forEach(s=>{
    const title=s.rows.find(r=>r.cells[0]&&r.cells[0].span>=s.colWidths.length-1&&String(r.cells[0].v).length>3);
    if(title){
      const t=String(title.cells[0].v).split('(')[0].trim();
      s.name=(t.length>=4?t:String(title.cells[0].v)).slice(0,31);
    }
    s.rows.forEach(r=>{
      let need=r.height||20;
      r.cells.forEach((c,ci)=>{
        if(!c||typeof c.v!=='string')return;
        const w=s.colWidths.slice(ci,ci+(c.span||1)).reduce((a,b)=>a+b,0);
        const lines=Math.ceil(c.v.length/Math.max(6,w*0.95));
        need=Math.max(need,Math.min(90,lines*15+4));
      });
      r.height=need;
    });
  });
  if(sideAll.length>4){
    const lines={};
    sideAll.forEach(i=>{const k=Math.round(i.cy/4);(lines[k]=lines[k]||[]).push(i);});
    const rows=Object.values(lines).sort((a,b)=>b[0].cy-a[0].cy)
      .map(l=>({height:20,cells:[xlMakeCell(xlCellText(l),null,l)]}))
      .filter(r=>r.cells[0].v);
    if(rows.length)sheets.push({name:'نص خارج الجدول',colWidths:[90],rows});
  }
  if(!sheets.length){
    sheets.push({name:'النص',colWidths:[90],rows:[{height:20,cells:[xlMakeCell('لا نص قابل للاستخراج في هذا الملف',null,[])]}]});
  }
  return sheets;
}

function xlColName(n){
  let s='';n++;
  while(n>0){const m=(n-1)%26;s=String.fromCharCode(65+m)+s;n=(n-m-1)/26;}
  return s;
}

function buildXlsxFiles(sheets){
  const fonts=[{name:'Calibri',size:11}],fills=[null,null],xfs=[{font:0,fill:0,border:0,align:'right'}];
  const fontId=f=>{
    let k=fonts.findIndex(x=>x.size===f.size&&!!x.bold===!!f.bold&&!!x.italic===!!f.italic&&x.color===f.color);
    if(k<0){fonts.push(f);k=fonts.length-1;}
    return k;
  };
  const fillId=hex=>{
    if(!hex)return 0;
    let k=fills.indexOf(hex);
    if(k<0){fills.push(hex);k=fills.length-1;}
    return k;
  };
  const xfId=cell=>{
    const f=fontId({name:'Calibri',size:cell.size||11,bold:!!cell.bold,italic:!!cell.italic,color:cell.color||null});
    const fl=fillId(cell.fill),al=cell.align||'right';
    let k=xfs.findIndex(x=>x.font===f&&x.fill===fl&&x.align===al);
    if(k<0){xfs.push({font:f,fill:fl,border:1,align:al});k=xfs.length-1;}
    return k;
  };
  const usedNames=new Set();
  sheets.forEach(s=>{
    let n=(s.name||'جدول').replace(/[\\\/\?\*\[\]:]/g,' ').trim().slice(0,31)||'جدول';
    const base=n;let i=2;
    while(usedNames.has(n))n=(base.slice(0,28)+' '+(i++));
    usedNames.add(n);s.name=n;
  });
  const files={};
  files['[Content_Types].xml']='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+
    sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')+
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
  files['_rels/.rels']='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  files['xl/workbook.xml']='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+
    sheets.map((s,i)=>`<sheet name="${xmlEsc(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')+'</sheets></workbook>';
  files['xl/_rels/workbook.xml.rels']='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
    sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')+
    `<Relationship Id="rId${sheets.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  sheets.forEach((s,si)=>{
    const merges=[];let rowsXml='';
    let freeze=0;
    for(let r=0;r<Math.min(4,s.rows.length);r++){
      const cs=s.rows[r].cells.filter(Boolean);
      const dk=cs.filter(c=>c.bold||(c.fill&&xlLum(c.fill)<0.45)).length;
      if(cs.length&&(dk>=cs.length/2||cs[0].span>=s.colWidths.length-1))freeze=r+1;
      else break;
    }
    s.rows.forEach((row,ri)=>{
      let cells='';
      row.cells.forEach((cell,ci)=>{
        if(!cell)return;
        if(cell.span>1)merges.push(xlColName(ci)+(ri+1)+':'+xlColName(ci+cell.span-1)+(ri+1));
        const ref=xlColName(ci)+(ri+1),st=xfId(cell);
        if(typeof cell.v==='number')cells+=`<c r="${ref}" s="${st}"><v>${cell.v}</v></c>`;
        else if(cell.v!=='')cells+=`<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(cell.v)}</t></is></c>`;
        else cells+=`<c r="${ref}" s="${st}"/>`;
      });
      rowsXml+=`<row r="${ri+1}" ht="${(row.height||20).toFixed(1)}" customHeight="1">${cells}</row>`;
    });
    const cols=s.colWidths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w.toFixed(1)}" customWidth="1"/>`).join('');
    const filter=freeze>0&&s.colWidths.length>2?`<autoFilter ref="A${freeze}:${xlColName(s.colWidths.length-1)}${s.rows.length}"/>`:'';
    files[`xl/worksheets/sheet${si+1}.xml`]='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
      '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'+
      `<sheetViews><sheetView workbookViewId="0" rightToLeft="1">${freeze?`<pane ySplit="${freeze}" topLeftCell="A${freeze+1}" activePane="bottomLeft" state="frozen"/>`:''}</sheetView></sheetViews>`+
      `<sheetFormatPr defaultRowHeight="18"/><cols>${cols}</cols><sheetData>${rowsXml}</sheetData>`+
      (merges.length?`<mergeCells count="${merges.length}">`+merges.map(m=>`<mergeCell ref="${m}"/>`).join('')+'</mergeCells>':'')+
      filter+'<pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/></worksheet>';
  });
  files['xl/styles.xml']='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
    `<fonts count="${fonts.length}">`+fonts.map(f=>`<font>${f.bold?'<b/>':''}${f.italic?'<i/>':''}<sz val="${f.size}"/>${f.color?`<color rgb="FF${f.color}"/>`:''}<name val="Calibri"/></font>`).join('')+'</fonts>'+
    `<fills count="${fills.length}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>`+
    fills.slice(2).map(h=>`<fill><patternFill patternType="solid"><fgColor rgb="FF${h}"/><bgColor rgb="FF${h}"/></patternFill></fill>`).join('')+'</fills>'+
    '<borders count="2"><border/><border><left style="thin"><color rgb="FFB6C2D2"/></left><right style="thin"><color rgb="FFB6C2D2"/></right><top style="thin"><color rgb="FFB6C2D2"/></top><bottom style="thin"><color rgb="FFB6C2D2"/></bottom></border></borders>'+
    `<cellXfs count="${xfs.length}">`+xfs.map(x=>`<xf numFmtId="0" fontId="${x.font}" fillId="${x.fill}" borderId="${x.border}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${x.align}" vertical="center" wrapText="1" readingOrder="2"/></xf>`).join('')+'</cellXfs></styleSheet>';
  return files;
}

async function pdfToExcelBlob(f){
  const pages=await pdfPageData(f);
  setProgress(88,'بناء جدول Excel المنسق');await paint();
  const sheets=pagesToSheets(pages);
  setProgress(96,'تجهيز ملف Excel للتنزيل');await paint();
  const files=buildXlsxFiles(sheets),zip=new JSZip();
  Object.keys(files).forEach(k=>zip.file(k,files[k]));
  return zip.generateAsync({
    type:'blob',compression:'DEFLATE',
    mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
}

if(typeof module!=='undefined'&&module.exports){
  module.exports={findTableRegions,xlExtractGridFromRegion,xlExtractGrid,pagesToSheets,buildXlsxFiles,xlLum};
}
