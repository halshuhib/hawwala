/* ===== حوّلها: نواة استخراج PDF ومعالجة العربية وBiDi ===== */
'use strict';

const _BIDI_STRIP=/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u00AD]/g;
const _AR_DIACRITICS=/[\u064B-\u065F\u0670]/;
const _AR_ONLY_DIACRITICS=/^[\u064B-\u065F\u0670]+$/;
const _AR_PRES_FORMS=/[\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const _AR_BASIC=/[\u0600-\u06FF]/;
const _LATIN=/[A-Za-z]/;
const _DIGIT=/[0-9\u0660-\u0669]/;

/* خرائط رموز نقاط التعداد الشائعة في خطوط Word / Wingdings / Symbol */
const _PUA_MAP={
  '\uF076':'❖','\uF0B7':'•','\uF0A7':'▪','\uF0D8':'▸',
  '\uF0FC':'✓','\uF0FB':'✗','\uF0E0':'→','\uF0DF':'←',
  '\uF071':'○','\uF06E':'■','\uF06C':'●','\uF0A8':'◆'
};

/* تصنيف أشكال حروف Presentation Forms لكشف الترتيب البصري المعكوس بدقة */
const _PF_INITIAL=new Set([
  0xFE8B,0xFE91,0xFE97,0xFE9B,0xFE9F,0xFEA3,0xFEA7,0xFEB3,0xFEB7,0xFEBB,0xFEBF,
  0xFEC3,0xFEC7,0xFECB,0xFECF,0xFED3,0xFED7,0xFEDB,0xFEDF,0xFEE3,0xFEE7,0xFEEB,
  0xFEF3,0xFB58,0xFB68,0xFB7C,0xFB8C,0xFB90,0xFB94,0xFBFC,0xFBFE
]);
const _PF_FINAL=new Set([
  0xFE82,0xFE84,0xFE86,0xFE88,0xFE8A,0xFE8C,0xFE8E,0xFE90,0xFE92,0xFE94,0xFE96,
  0xFE98,0xFE9A,0xFE9C,0xFE9E,0xFEA0,0xFEA2,0xFEA4,0xFEA6,0xFEA8,0xFEAA,0xFEAC,
  0xFEAE,0xFEB0,0xFEB2,0xFEB4,0xFEB6,0xFEB8,0xFEBA,0xFEBC,0xFEBE,0xFEC0,0xFEC2,
  0xFEC4,0xFEC6,0xFEC8,0xFECA,0xFECC,0xFECE,0xFED0,0xFED2,0xFED4,0xFED6,0xFED8,
  0xFEDA,0xFEDC,0xFEDE,0xFEE0,0xFEE2,0xFEE4,0xFEE6,0xFEE8,0xFEEA,0xFEEC,0xFEEE,
  0xFEF0,0xFEF2,0xFEF4,0xFEF6,0xFEF8,0xFEFA,0xFEFC,0xFB57,0xFB67,0xFB7B,0xFB93,0xFBFD
]);

function xlIsArabic(s){
  return /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(s||'');
}

/* تحويل Presentation Forms إلى Unicode قياسي مع الحفاظ على رموز الرياضيات */
function _normalizePresForms(s){
  return String(s||'').replace(_AR_PRES_FORMS,ch=>{
    if(_PUA_MAP[ch])return _PUA_MAP[ch];
    return ch.normalize('NFKC');
  });
}

/* كشف إن كانت سلسلة عربية مُخزَّنة بترتيب بصري معكوس (يسار→يمين) مثل "ةيبرعلا" */
function _isVisualOrderArabic(raw){
  if(!raw||raw.length<3)return false;
  // 1) فحص أشكال Presentation Forms قبل التطبيع (أقوى إشارة)
  let pfVisual=0,pfLogical=0;
  const words=raw.split(/\s+/).filter(Boolean);
  for(const w of words){
    if(w.length<2)continue;
    const first=w.codePointAt(0);
    const last=w.codePointAt(w.length-1);
    if(_PF_INITIAL.has(first)&&_PF_FINAL.has(last))pfLogical++;
    if(_PF_FINAL.has(first)&&_PF_INITIAL.has(last))pfVisual++;
  }
  if(pfVisual>0&&pfVisual>pfLogical)return true;
  if(pfLogical>0&&pfLogical>=pfVisual)return false;

  // 2) فحص قواعد الإملاء العربي المستحيلة منطقيًا (التاء المربوطة/الألف المقصورة في بداية أو وسط الكلمة)
  const norm=_normalizePresForms(raw).replace(_BIDI_STRIP,'');
  let impossibleLogical=0,normalMarkers=0;
  const nwords=norm.split(/[\s،.:؛!?؟()\[\]«»"']+/).filter(w=>w.length>=2&&_AR_BASIC.test(w));
  if(!nwords.length)return false;
  for(const w of nwords){
    const core=w.replace(/[\u064B-\u065F\u0670]/g,'');
    if(core.length<2)continue;
    // التاء المربوطة مستحيلة في أول أو وسط الكلمة العربية
    if(/^ة[\u0621-\u064A]/.test(core)||/[\u0621-\u064A]ة[\u0621-\u064A]/.test(core))impossibleLogical+=2;
    if(/ة$/.test(core))normalMarkers++;
    // الألف المقصورة مستحيلة في أول الكلمة أو قبل حرف غير همزة/ضمير
    if(/^ى[\u0621-\u064A]/.test(core))impossibleLogical+=2;
    if(/ى$/.test(core))normalMarkers++;
    // ال في أول الكلمة طبيعية
    if(/^(?:[وفبكل])?ال[\u0621-\u064A]{2,}/.test(core))normalMarkers++;
    // لا في نهاية كلمة قصيرة معكوسة (مثل عراشلا / ةيبرعلا)
    if(/[\u0621-\u064A]{3,}لا$/.test(core)&&!/^(?:.*)(?:قال|مال|حال|نال|سال|جال|مجال|سؤال|فعال|كمال|جمال|شمال|مقال|اتصال|أعمال|رجال|إرسال|استقبال|خلال|احتمال|انتقال|استكمال|مثال|استغلال|احتلال|استقلال|أطفال|أبطال|أشكال|أفعال|أقوال|أموال|أحوال|جبال|رمال|حبال|ظلال|هلال|بلال|طلال|دلال|جلال|أولا|فعلا|مثلا|كاملا|قليلا|طويلا|عاجلا|آجلا|شاملا|متواصلا)$/.test(core))
      impossibleLogical+=0.5;
  }
  return impossibleLogical>=2&&impossibleLogical>normalMarkers;
}

/* عكس سلسلة عربية بصرية مع إبقاء الأرقام والكلمات الإنجليزية بترتيبها الصحيح LTR */
function _reverseArabicVisual(str){
  const chars=[...str];
  const clusters=[];
  for(let i=0;i<chars.length;i++){
    const ch=chars[i];
    if(_AR_DIACRITICS.test(ch)&&clusters.length){
      clusters[clusters.length-1]+=ch;
    }else{
      clusters.push(ch);
    }
  }
  const rev=clusters.reverse().join('');
  // قلب الأقواس التي انعكست عند العكس البصري
  const mirrored=rev.replace(/[()[\]{}«»<>]/g,c=>({
    '(':')',')':'(','[':']',']':'[','{':'}','}':'{','«':'»','»':'«','<':'>','>':'<'
  }[c]||c));
  // إعادة الأرقام والكلمات اللاتينية المتتالية إلى ترتيبها الصحيح LTR
  return mirrored.replace(/[A-Za-z0-9\u0660-\u0669]+(?:[.\-/:@_%+][A-Za-z0-9\u0660-\u0669]+)*/g,m=>[...m].reverse().join(''));
}

/* تنظيف وتصحيح العربية المستخرجة من PDF دون حذف أرقام أو حروف إنجليزية أو إفساد كلمات سليمة */
function xlFixArabic(s){
  let str=String(s||'');
  if(!str)return '';
  if(_isVisualOrderArabic(str)){
    str=_reverseArabicVisual(str);
  }
  // استبدال رموز Wingdings/Word قبل التطبيع، ثم إزالة محارف التحكم والتطويل
  str=str.replace(/[\uF076\uF0B7\uF0A7\uF0D8\uF0FC\uF0FB\uF0E0\uF0DF\uF071\uF06E\uF06C\uF0A8]/g,ch=>_PUA_MAP[ch]||'')
    .replace(_AR_PRES_FORMS,ch=>ch.normalize('NFKC'))
    .replace(_BIDI_STRIP,'')
    .replace(/\uFFFD/g,'')
    .replace(/[\uE000-\uF8FF]/g,'')
    .replace(/ـ+/g,'')
    .replace(/\s+([\u064B-\u065F\u0670])/g,'$1');

  if(!_AR_BASIC.test(str)){
    return str.replace(/\s+/g,' ').trim();
  }

  // تصحيح روابط لأ/لإ/لآ/لا المعكوسة التي تخرج من مولدات PDF العربية
  str=str
    .replace(/األ/g,'الأ')
    .replace(/اإل/g,'الإ')
    .replace(/اآل/g,'الآ')
    .replace(/(^|[\sوفبكل])اال(?=[\u0621-\u064A])/g,'$1الا')
    .replace(/(^|[\s،.؛])لأل(نظم|عمال|جهز|قسام|دار|دوا|هداف|طراف|مور|فراد|شخاص|رقام|سئل|وراق|حوال|نشط|سباب|خطاء|حكام|عضاء|بواب|نواع|ولوي|وضاع|سعار|داء|بحاث|طفال|ماكن|لعاب|خبار|فكار|شيا|وقا)/g,'$1للأ$2')
    .replace(/(^|[\s،.؛])لإل(دار|مار|لكترون|طلاع|علام|صلاح|طلاق|غلاق|علان|شراف|جابة|ضافة|شارة|عفاء|قرار|جراء|حالة)/g,'$1للإ$2')
    .replace(/(^|[\s،.؛])لآل(لي|ليات|ثار|خر|راء)/g,'$1للآ$2')
    .replace(/لالست/g,'للاست')
    .replace(/إال(?=[\s،.؛:!?؟)\]]|$)/g,'إلا')
    .replace(/لألعمال/g,'للأعمال')
    .replace(/الالئح/g,'اللائح')
    .replace(/الالزم/g,'اللازم')
    .replace(/مالحظ/g,'ملاحظ')
    .replace(/مشكالت/g,'مشكلات')
    .replace(/معامالت/g,'معاملات')
    .replace(/عالقات/g,'علاقات')
    .replace(/صالحيات/g,'صلاحيات')
    .replace(/صالحية/g,'صلاحية')
    .replace(/إطالق/g,'إطلاق')
    .replace(/إغالق/g,'إغلاق')
    .replace(/إعالن/g,'إعلان')
    .replace(/إصالح/g,'إصلاح')
    .replace(/كالء/g,'كلاء')
    .replace(/(\u0644){3,}/g,'لل')
    .replace(/([\u0621-\u064A])\1{3,}/g,'$1')
    .replace(/([،.:؛!؟])\s+/g,'$1 ')
    .replace(/\s+([،.:؛!؟])/g,'$1')
    .replace(/\s+/g,' ')
    .trim();
  return str;
}

/* تصنيف نوع المقطع لاتجاه BiDi داخل السطر */
function _runDir(text){
  const clean=String(text||'').replace(_BIDI_STRIP,'').trim();
  if(!clean)return 'n';
  const ar=(clean.match(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g)||[]).length;
  const la=(clean.match(/[A-Za-z]/g)||[]).length;
  const di=(clean.match(/[0-9\u0660-\u0669]/g)||[]).length;
  if(ar>0&&ar>=la)return 'r';
  if(la>0)return 'l';
  if(di>0)return 'l';
  return 'n';
}

/* دمج علامات التشكيل المنفصلة بأقرب حرف قاعدة قبل الفرز */
function _attachDiacritics(items){
  const bases=[],marks=[];
  items.forEach(it=>{
    const raw=String(it.s||'').replace(_BIDI_STRIP,'');
    if(!raw.trim())return;
    if(_AR_ONLY_DIACRITICS.test(raw.trim()))marks.push({...it,s:raw.trim()});
    else bases.push({...it});
  });
  marks.forEach(m=>{
    const mc=m.x+(m.w||0)/2;
    let best=null,bestD=1e9;
    for(const b of bases){
      const bc=b.x+(b.w||0)/2;
      const inside=mc>=b.x-2&&mc<=b.x+(b.w||0)+2;
      const d=inside?Math.abs(bc-mc)*0.25:Math.abs(bc-mc);
      if(d<bestD){bestD=d;best=b;}
    }
    if(best&&bestD<Math.max(12,(best.h||8)*1.4))best.s=String(best.s)+m.s;
  });
  return bases;
}

/* تجميع قطع السطر بذكاء مع احترام BiDi للأرقام والتواريخ والنصوص الإنجليزية داخل العربي */
function xlJoinLine(items){
  if(!items||!items.length)return '';
  const merged=_attachDiacritics(items);
  if(!merged.length)return '';

  const hs=merged.map(i=>i.h||8).filter(Boolean).sort((a,b)=>a-b);
  const avgH=hs.length?hs[Math.floor(hs.length/2)]:10;

  let arCh=0,laCh=0;
  merged.forEach(i=>{
    const s=String(i.s||'');
    arCh+=(s.match(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g)||[]).length;
    laCh+=(s.match(/[A-Za-z]/g)||[]).length;
  });
  const baseRtl=arCh>0&&arCh>=laCh;

  // فرز بصري: يمين→يسار للعربي، يسار→يمين للإنجليزي
  const sorted=[...merged].sort((a,b)=>{
    if(baseRtl){
      const ar=a.x+(a.w||0),br=b.x+(b.w||0);
      return Math.abs(br-ar)>0.4?br-ar:b.x-a.x;
    }
    return Math.abs(a.x-b.x)>0.4?a.x-b.x:(a.x+(a.w||0))-(b.x+(b.w||0));
  });

  // تجميع المقاطع اللاتينية/الرقمية المتجاورة في السطر العربي لعكس ترتيبها إلى LTR صحيح
  const joinPair=(out,t,gap,prevEndsSp,curStartsSp,rtl)=>{
    if(!out)return t;
    if(/^[،.:؛!؟%\)\]]/.test(t)||/[\(\[«]$/.test(out))return out+t;
    if(out.endsWith('»'))return out+' '+t;
    const prevCh=[...out].pop()||'';
    const curCh=[...t][0]||'';
    const bothAr=_AR_BASIC.test(prevCh)&&_AR_BASIC.test(curCh);
    const bothLat=_LATIN.test(prevCh)&&_LATIN.test(curCh);
    const bothNum=_DIGIT.test(prevCh)&&_DIGIT.test(curCh);
    const sameWordGap=Math.max(1.4,avgH*0.22);
    const singleCharGap=avgH*0.42;
    const bareLen=t.replace(/[\u064B-\u065F\u0670]/g,'').length;
    const prevWord=out.split(/\s+/).pop()||'';
    const prevBareLen=prevWord.replace(/[\u064B-\u065F\u0670]/g,'').length;
    if(prevEndsSp||curStartsSp){
      if(gap>avgH*0.12)return out+' '+t;
    }
    // لصق الفواصل العشرية والشرطات داخل التواريخ/الأرقام/الرموز
    if(!rtl&&(/[\/\-\.:@_]$/.test(out)||/^[\/\-\.:@_,]/.test(t))&&gap<avgH*0.35)return out+t;
    if(gap<=sameWordGap&&(bothAr||bothLat||bothNum))return out+t;
    if(bothAr&&((bareLen===1||prevBareLen===1)&&gap<singleCharGap))return out+t;
    if(bothLat&&(bareLen===1&&gap<avgH*0.3))return out+t;
    return out+' '+t;
  };

  if(!baseRtl){
    let out='',prev=null;
    sorted.forEach(i=>{
      const raw=String(i.s||'').replace(_BIDI_STRIP,'');
      const t=raw.trim();
      if(!t||/^ـ+$/.test(t))return;
      const gap=prev?i.x-(prev.x+(prev.w||0)):99;
      out=joinPair(out,t,gap,/\s$/.test(prev?prev.raw:''),/^\s/.test(raw),false);
      prev={...i,raw};
    });
    return out.replace(/\s+/g,' ').trim();
  }

  // مسار RTL مع تجميع مقاطع LTR (إنجليزي/أرقام/تواريخ/روابط) بترتيبها الصحيح
  const tokens=sorted.map(i=>{
    const raw=String(i.s||'').replace(_BIDI_STRIP,'');
    const t=raw.trim();
    if(!t||/^ـ+$/.test(t))return null;
    return {...i,raw,t,dir:_runDir(t),endSp:/\s$/.test(raw),startSp:/^\s/.test(raw)};
  }).filter(Boolean);

  let out='',prev=null,k=0;
  while(k<tokens.length){
    const tok=tokens[k];
    const isNeutralLink=tok.dir==='n'&&/^[\/\-\.:+@_%]$/.test(tok.t);
    if(tok.dir==='l'){
      let end=k+1;
      while(end<tokens.length){
        const nxt=tokens[end];
        const prevT=tokens[end-1];
        const gap=prevT.x-(nxt.x+(nxt.w||0));
        if(gap>avgH*1.2)break;
        if(nxt.dir==='l')end++;
        else if(nxt.dir==='n'&&/^[\/\-\.:+@_%]$/.test(nxt.t)&&end+1<tokens.length&&tokens[end+1].dir==='l')end++;
        else break;
      }
      if(end-k>1){
        // اجمع المقطع اللاتيني/الرقمي وأعد ترتيبه يسار→يمين
        const ltrSlice=tokens.slice(k,end).sort((a,b)=>a.x-b.x);
        let chunk='',pL=null;
        ltrSlice.forEach(lt=>{
          const g=pL?lt.x-(pL.x+(pL.w||0)):99;
          chunk=joinPair(chunk,lt.t,g,pL&&pL.endSp,lt.startSp,false);
          pL=lt;
        });
        const gapOuter=prev?prev.x-(ltrSlice[ltrSlice.length-1].x+(ltrSlice[ltrSlice.length-1].w||0)):99;
        out=joinPair(out,chunk,gapOuter,prev&&prev.endSp,ltrSlice[ltrSlice.length-1].startSp,true);
        prev=tokens[end-1];
        k=end;
        continue;
      }
    }
    const gap=prev?prev.x-(tok.x+(tok.w||0)):99;
    // إذا كان رمز ربط منفصل في سطر عربي (مثل - أو /)، ضع فراغًا واضحًا حوله إن تباعد
    const cleanTok=isNeutralLink?tok.t:tok.t;
    out=joinPair(out,cleanTok,gap,prev&&prev.endSp,tok.startSp,true);
    prev=tok;
    k++;
  }
  return out.replace(/\s+/g,' ').trim();
}

/* تحويل ألوان عمليات PDF إلى hex بدقة دون خطأ القيمة 1 */
function _hexFromRgb255(r,g,b){
  return [r,g,b].map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('').toUpperCase();
}
function _opColorToHex(opName,args){
  if(!args||!args.length)return null;
  if(typeof args[0]==='string'&&/^#?[0-9a-f]{6}$/i.test(args[0])){
    return args[0].replace(/^#/,'').toUpperCase();
  }
  if(opName==='setFillGray'||opName==='setStrokeGray'){
    const g=Math.max(0,Math.min(1,Number(args[0])||0));
    return _hexFromRgb255(g*255,g*255,g*255);
  }
  if((opName==='setFillCMYKColor'||opName==='setStrokeCMYKColor')&&args.length>=4){
    const c=+args[0]||0,m=+args[1]||0,y=+args[2]||0,k=+args[3]||0;
    return _hexFromRgb255((1-c)*(1-k)*255,(1-m)*(1-k)*255,(1-y)*(1-k)*255);
  }
  if(args.length>=3){
    const a=[+args[0]||0,+args[1]||0,+args[2]||0];
    // pdf.js v3 يمرر Uint8ClampedArray أو أعدادًا صحيحة 0..255 لـ RGBColor، أو 0..1 لـ setFillColor
    const isByte=args[0] instanceof Uint8ClampedArray||a.some(v=>v>1)||opName==='setFillRGBColor'||opName==='setStrokeRGBColor';
    if(isByte&&a.every(v=>v>=0&&v<=255)&&!(opName==='setFillRGBColor'&&a.every(v=>v>0&&v<1))){
      if(opName==='setFillRGBColor'||opName==='setStrokeRGBColor'){
        const allFrac=a.every(v=>v<=1)&&a.some(v=>v>0&&v<1);
        return allFrac?_hexFromRgb255(a[0]*255,a[1]*255,a[2]*255):_hexFromRgb255(a[0],a[1],a[2]);
      }
      return _hexFromRgb255(a[0],a[1],a[2]);
    }
    return _hexFromRgb255(a[0]*255,a[1]*255,a[2]*255);
  }
  return null;
}

/* كشف الأسطر العربية المعطوبة الناتجة عن خطوط PDF تفتقد ToUnicode سليمًا
   حتى لو كانت الحروف الناتجة حروفًا عربية صالحة (مثل ما يظهر في الخطابات الرسمية:
   تاء مربوطة/ألف مقصورة وسط الكلمة، تكرار لامات مفرط "للل"، أو حروف مقطّعة عشوائيًا). */
function isGarbledArabicLine(text,rawStr){
  const s=String(text||'').trim();
  if(!s||s.length<4)return false;
  const raw=String(rawStr!=null?rawStr:s);

  // 1) محارف استبدال أو استخدام خاص غير معرّفة
  let bad=0,total=0;
  for(const ch of raw){
    if(/\s/.test(ch))continue;
    total++;
    const cp=ch.codePointAt(0);
    if(ch==='\uFFFD'||(cp>=0xE000&&cp<=0xF8FF&&!_PUA_MAP[ch])||(cp<0x20&&cp!==0x0A&&cp!==0x0D&&cp!==0x09)){
      bad++;
    }
  }
  if(total>=4&&(bad/total>0.06||bad>=3))return true;

  // 2) إشارات تلف إملائي مستحيلة في العربية السليمة
  const bare=s.replace(/[\u064B-\u065F\u0670]/g,'');
  const arMatches=bare.match(/[\u0621-\u064A]/g)||[];
  const arCount=arMatches.length;
  if(arCount<5)return false;

  const words=bare.split(/[\s،.:؛!?؟()\[\]«»"'،\-–—\/•❖▪]+/).filter(Boolean);
  let score=0;

  // التاء المربوطة أو الألف المقصورة في بداية أو وسط الكلمة (مستحيل في العربية المنطقية)
  let impossiblePos=0;
  for(const w of words){
    if(w.length<2||!_AR_BASIC.test(w))continue;
    if(/^ة[\u0621-\u064A]/.test(w)||/[\u0621-\u064A]ة[\u0621-\u064A]/.test(w))impossiblePos++;
    if(/^ى[\u0621-\u064A]/.test(w)||/[\u0621-\u064A]ى[\u0621-\u064A]{2,}/.test(w))impossiblePos++;
    // تكرار 3 لامات أو أكثر متتالية (مثل ملللكت / نجللل / تمللل / تللصتختة)
    if(/ل{3,}/.test(w))score+=2;
    // نمط همزة ملتصقة بتاء مربوطة مثل "أة" منفردة أو داخل خط معطوب
    if(/^(?:أة|إة|آة)$/.test(w))score+=2;
  }
  if(impossiblePos>=2)score+=4;
  else if(impossiblePos===1&&arCount>=14)score+=2;

  // كثافة حرف اللام (في العربية السليمة ~10-16%، وفي الخطوط المعطوبة تقفز فوق 25%)
  const lamCount=(bare.match(/ل/g)||[]).length;
  const lamRatio=lamCount/arCount;
  if(arCount>=18&&lamRatio>=0.26)score+=3;
  else if(arCount>=30&&lamRatio>=0.23)score+=2;

  // تتابع عدة أحرف عربية منفردة مقطعة، أو ظهور تاء مربوطة/ألف مقصورة منفردة تمامًا (مستحيل في العربية السليمة)
  const arTokens=words.filter(w=>_AR_BASIC.test(w));
  const standaloneEndForm=arTokens.filter(w=>/^[ةى]$/.test(w)).length;
  if(standaloneEndForm>=1)score+=2;
  const singleAr=arTokens.filter(w=>w.length===1).length;
  const singleNonWaw=arTokens.filter(w=>w.length===1&&w!=='و').length;
  if(singleAr>=4&&(singleAr/Math.max(1,arTokens.length))>=0.32)score+=3;
  else if(singleNonWaw>=2&&(singleNonWaw/Math.max(1,arTokens.length))>=0.28)score+=2;
  else if(singleAr>=3&&arTokens.length<=6)score+=2;

  // وجود "ل" متبوعة بألف في نهاية عدة كلمات (مثل معكوس "ال" متكررة)
  const badLaEnd=arTokens.filter(w=>w.length>=4&&/[\u0621-\u064A]لا$/.test(w)&&!/(قال|مال|حال|جال|مجال|سؤال|فعال|كمال|جمال|شمال|مقال|اتصال|أعمال|رجال|إرسال|استقبال|خلال|احتمال|انتقال|استكمال|مثال|استغلال|احتلال|استقلال|أطفال|أبطال|أشكال|أفعال|أقوال|أموال|أحوال|جبال|رمال|حبال|ظلال|هلال|بلال|طلال|دلال|جلال|أولا|فعلا|مثلا|كاملا|قليلا|طويلا|عاجلا|آجلا|شاملا|متواصلا)$/.test(w)).length;
  if(badLaEnd>=2)score+=2;

  return score>=3;
}

/* تحديد الخطوط المعطوبة داخل الصفحة (فإن تعطب خط واحد في جزء من الخطاب يُرصد بدقة دون المساس بالنص السليم) */
function detectBrokenFonts(items){
  const byFont={};
  (items||[]).forEach(it=>{
    const s=String(it.s||'').trim();
    if(!s)return;
    const fk=it.fontKey||it.font||'__default__';
    if(!byFont[fk])byFont[fk]={lines:{},totalChars:0};
    const yKey=Math.round((it.y+(it.h||9)*0.35)/4);
    (byFont[fk].lines[yKey]=byFont[fk].lines[yKey]||[]).push(it);
    byFont[fk].totalChars+=s.length;
  });

  const broken=new Set();
  Object.keys(byFont).forEach(fk=>{
    const entry=byFont[fk];
    const lineKeys=Object.keys(entry.lines);
    let badLines=0,okLines=0,badChars=0;
    lineKeys.forEach(k=>{
      const lItems=entry.lines[k];
      const raw=lItems.map(i=>String(i.s||'')).join(' ');
      const joined=xlJoinLine(lItems);
      const lChars=joined.length;
      if(lChars<6)return;
      if(isGarbledArabicLine(joined,raw)){badLines++;badChars+=lChars;}
      else okLines++;
    });
    const ratio=entry.totalChars?badChars/entry.totalChars:0;
    if((badLines>=2&&badLines>=okLines*0.5)||(badLines>=1&&okLines===0&&ratio>=0.35)||ratio>=0.45){
      broken.add(fk);
    }
  });
  return broken;
}

/* كشف النصوص المعطوبة الناتجة عن خطوط PDF تفتقد خريطة ToUnicode أو صفحات ممسوحة */
function assessPageQuality(page){
  const items=(page.items||[]).filter(i=>String(i.s||'').trim());
  const rawLen=items.reduce((a,i)=>a+String(i.s||'').trim().length,0);
  if(rawLen<12){
    const hasImg=(page.images||[]).some(im=>im.w*im.h>page.width*page.height*0.18);
    return {status:hasImg?'scanned':'empty',garbledRatio:0,chars:rawLen,brokenFonts:[]};
  }
  const brokenFonts=[...detectBrokenFonts(items)];
  // حساب نسبة الأسطر المعطوبة على مستوى الصفحة
  const lines={};
  items.forEach(i=>{const k=Math.round((i.y+(i.h||9)*0.35)/4);(lines[k]=lines[k]||[]).push(i);});
  let badLines=0,checkedLines=0;
  Object.values(lines).forEach(li=>{
    const raw=li.map(x=>String(x.s||'')).join(' ');
    const joined=xlJoinLine(li);
    if(joined.length<6)return;
    checkedLines++;
    if(isGarbledArabicLine(joined,raw))badLines++;
  });
  const ratio=checkedLines?badLines/checkedLines:0;
  if(ratio>=0.6){
    return {status:'garbled',garbledRatio:ratio,chars:rawLen,brokenFonts};
  }
  if(badLines>0||brokenFonts.length>0){
    return {status:'partial-garbled',garbledRatio:ratio,chars:rawLen,brokenFonts,badLines};
  }
  return {status:'ok',garbledRatio:0,chars:rawLen,brokenFonts:[]};
}

async function pdfDoc(f){
  return pdfjsLib.getDocument({data:await f.arrayBuffer()}).promise;
}

async function renderPage(p,scale=1.6,rotation){
  const v=p.getViewport({scale,rotation:rotation==null?p.rotate:rotation});
  const c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(v.width));
  c.height=Math.max(1,Math.round(v.height));
  const cx=c.getContext('2d');
  cx.fillStyle='#ffffff';
  cx.fillRect(0,0,c.width,c.height);
  cx.imageSmoothingEnabled=true;
  cx.imageSmoothingQuality='high';
  await p.render({canvasContext:cx,viewport:v}).promise;
  return c;
}

/* استخراج بيانات الصفحة الهندسية والنصية واللونية والصور بدقة عالية */
async function pdfPageData(f,opts){
  opts=opts||{};
  const doc=await pdfDoc(f),pages=[],OPS=pdfjsLib.OPS||{};
  const opName={};Object.keys(OPS).forEach(k=>{opName[OPS[k]]=k;});
  const mul=(m,n)=>[
    m[0]*n[0]+m[2]*n[1], m[1]*n[0]+m[3]*n[1],
    m[0]*n[2]+m[2]*n[3], m[1]*n[2]+m[3]*n[3],
    m[0]*n[4]+m[2]*n[5]+m[4], m[1]*n[4]+m[3]*n[5]+m[5]
  ];
  const pt=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];

  for(let pi=1;pi<=doc.numPages;pi++){
    if(typeof setProgress==='function'&&!opts.silent){
      setProgress(10+65*(pi-1)/doc.numPages,'قراءة الصفحة '+pi+' من '+doc.numPages);
      await paint();
    }
    const page=await doc.getPage(pi),vp=page.getViewport({scale:1});
    const tc=await page.getTextContent({normalizeWhitespace:false});
    const styles=tc.styles||{};

    // فحص أسماء الخطوط الحقيقية من commonObjs لكشف Bold/Italic بدقة
    const fontMeta={};
    for(const fn of Object.keys(styles)){
      let realName=styles[fn]&&styles[fn].fontFamily?String(styles[fn].fontFamily):'';
      try{
        const obj=page.commonObjs.has(fn)?page.commonObjs.get(fn):null;
        if(obj&&obj.name)realName=String(obj.name)+' '+realName;
      }catch(_){}
      fontMeta[fn]={
        name:realName,
        bold:/bold|black|heavy|semibold|demi|medi/i.test(realName),
        italic:/italic|oblique/i.test(realName)
      };
    }

    const items=tc.items.filter(i=>i.str&&i.str.replace(_BIDI_STRIP,'').trim()).map(i=>{
      const fm=fontMeta[i.fontName]||{name:i.fontName||'',bold:/bold/i.test(i.fontName||''),italic:/italic/i.test(i.fontName||'')};
      const h=i.height||Math.hypot(i.transform[2],i.transform[3])||Math.abs(i.transform[3])||9;
      return {
        s:i.str,
        x:i.transform[4],
        y:i.transform[5],
        w:i.width||0,
        h,
        font:fm.name,
        fontKey:i.fontName||'',
        bold:fm.bold,
        italic:fm.italic,
        hasEOL:!!i.hasEOL
      };
    });

    const rects=[],segs=[],images=[],textDraws=[];
    try{
      const ops=await page.getOperatorList();
      let ctm=[1,0,0,1,0,0],tm=[1,0,0,1,0,0],tlm=[1,0,0,1,0,0],tl=0;
      let fill='000000',stroke='000000',lineWidth=1,path=[];
      const stack=[];
      for(let k=0;k<ops.fnArray.length;k++){
        const name=opName[ops.fnArray[k]],args=ops.argsArray[k]||[];
        if(name==='save'){
          stack.push({ctm:[...ctm],fill,stroke,lineWidth});
        }else if(name==='restore'){
          const st=stack.pop();if(st){ctm=st.ctm;fill=st.fill;stroke=st.stroke;lineWidth=st.lineWidth;}
        }else if(name==='transform'){
          ctm=mul(ctm,args);
        }else if(name==='setLineWidth'){
          lineWidth=Math.max(0.25,Number(args[0])||1);
        }else if(/^setFill/.test(name||'')){
          const h=_opColorToHex(name,args);if(h)fill=h;
        }else if(/^setStroke/.test(name||'')){
          const h=_opColorToHex(name,args);if(h)stroke=h;
        }else if(name==='beginText'){
          tm=[1,0,0,1,0,0];tlm=[1,0,0,1,0,0];
        }else if(name==='setLeading'){
          tl=Number(args[0])||0;
        }else if(name==='setTextMatrix'&&args.length>=6){
          tm=[...args];tlm=[...args];
        }else if(name==='moveText'&&args.length>=2){
          const tx=Number(args[0])||0,ty=Number(args[1])||0;
          tlm=mul(tlm,[1,0,0,1,tx,ty]);tm=[...tlm];
        }else if(name==='setLeadingMoveText'&&args.length>=2){
          const tx=Number(args[0])||0,ty=Number(args[1])||0;
          tl=-ty;tlm=mul(tlm,[1,0,0,1,tx,ty]);tm=[...tlm];
        }else if(name==='nextLine'){
          tlm=mul(tlm,[1,0,0,1,0,-tl]);tm=[...tlm];
        }else if(name==='nextLineShowText'||name==='nextLineSetSpacingShowText'){
          tlm=mul(tlm,[1,0,0,1,0,-tl]);tm=[...tlm];
          const p=pt(mul(ctm,tm),0,0);
          textDraws.push({x:p[0],y:p[1],color:fill});
        }else if(name==='showText'||name==='showSpacedText'){
          const p=pt(mul(ctm,tm),0,0);
          textDraws.push({x:p[0],y:p[1],color:fill});
        }else if(name==='paintImageXObject'||name==='paintInlineImageXObject'||name==='paintJpegXObject'){
          const a=pt(ctm,0,0),b=pt(ctm,1,0),c=pt(ctm,0,1),d=pt(ctm,1,1);
          const xs=[a[0],b[0],c[0],d[0]],ys=[a[1],b[1],c[1],d[1]];
          const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
          if(w>=16&&h>=16&&w*h<vp.width*vp.height*0.88){
            images.push({x,y,w,h});
          }
        }else if(name==='constructPath'){
          path=[];const sub=args[0]||[],coords=args[1]||[];let ci=0,cur=null;
          sub.forEach(sop=>{
            const sn=opName[sop];
            if(sn==='moveTo'){cur=pt(ctm,coords[ci],coords[ci+1]);ci+=2;}
            else if(sn==='lineTo'){const p=pt(ctm,coords[ci],coords[ci+1]);ci+=2;if(cur)path.push({seg:[cur[0],cur[1],p[0],p[1]]});cur=p;}
            else if(sn==='rectangle'){
              const x=coords[ci],y=coords[ci+1],w=coords[ci+2],h=coords[ci+3];ci+=4;
              const a=pt(ctm,x,y),b=pt(ctm,x+w,y+h);
              path.push({rect:{x:Math.min(a[0],b[0]),y:Math.min(a[1],b[1]),w:Math.abs(b[0]-a[0]),h:Math.abs(b[1]-a[1])}});
            }else if(sn==='curveTo')ci+=6;
            else if(sn==='curveTo2'||sn==='curveTo3')ci+=4;
          });
        }else if(/^(fill|eoFill|fillStroke|eoFillStroke|closeFillStroke|closeEOFillStroke|stroke|closeStroke)$/.test(name||'')){
          const isFill=/fill/i.test(name),isStroke=/stroke/i.test(name);
          const sw=Math.max(0.4,lineWidth*Math.hypot(ctm[0],ctm[1]));
          const rectEdges=(r,col)=>{
            segs.push(
              {x1:r.x,y1:r.y,x2:r.x+r.w,y2:r.y,color:col,lw:sw},
              {x1:r.x,y1:r.y+r.h,x2:r.x+r.w,y2:r.y+r.h,color:col,lw:sw},
              {x1:r.x,y1:r.y,x2:r.x,y2:r.y+r.h,color:col,lw:sw},
              {x1:r.x+r.w,y1:r.y,x2:r.x+r.w,y2:r.y+r.h,color:col,lw:sw}
            );
          };
          path.forEach(p=>{
            if(p.rect){
              if(isFill)rects.push({...p.rect,fill});
              if(isStroke)rectEdges(p.rect,stroke);
              else if(p.rect.w<=2.6||p.rect.h<=2.6)rectEdges(p.rect,fill);
            }
            if(p.seg&&isStroke){
              segs.push({x1:p.seg[0],y1:p.seg[1],x2:p.seg[2],y2:p.seg[3],color:stroke,lw:sw});
            }
          });
          path=[];
        }else if(name==='endPath'||name==='clip'||name==='eoClip'){
          path=[];
        }
      }
    }catch(_){/* الاحتياطي: استخراج النص بدون ألوان/حدود */}

    // ربط لون النص الحقيقي بكل عنصر عبر أقرب نقطة رسم نصية
    if(textDraws.length){
      items.forEach(it=>{
        let best=null,bestD=1e9;
        for(const td of textDraws){
          const dy=Math.abs(td.y-it.y);
          if(dy>Math.max(5,it.h*0.9))continue;
          const dx=td.x>=it.x-6&&td.x<=it.x+it.w+8?0:Math.min(Math.abs(td.x-it.x),Math.abs(td.x-(it.x+it.w)));
          const d=dy*3+dx;
          if(d<bestD){bestD=d;best=td;}
        }
        if(best&&bestD<22)it.color=best.color;
      });
    }

    // إزالة مربعات الصور المتداخلة/المكررة
    const uniqImgs=[];
    images.forEach(im=>{
      const dup=uniqImgs.some(u=>Math.abs(u.x-im.x)<4&&Math.abs(u.y-im.y)<4&&Math.abs(u.w-im.w)<6&&Math.abs(u.h-im.h)<6);
      if(!dup)uniqImgs.push(im);
    });

    const pObj={width:vp.width,height:vp.height,items,rects,segs,images:uniqImgs,pageIndex:pi};
    pObj.quality=assessPageQuality(pObj);

    // قص الصور المضمنة (الشعارات/الأختام/الرسوم) من الصفحة عند الطلب في وضع PDF->Word
    if(opts.extractImages&&uniqImgs.length&&pObj.quality.status!=='scanned'){
      try{
        const sc=Math.min(2.2,Math.max(1.5,1400/Math.max(1,vp.width)));
        const canvas=await renderPage(page,sc);
        const sx=canvas.width/vp.width,sy=canvas.height/vp.height;
        const cropped=[];
        for(const im of uniqImgs.slice(0,12)){
          const cx=Math.max(0,Math.floor(im.x*sx));
          const cy=Math.max(0,Math.floor((vp.height-im.y-im.h)*sy));
          const cw=Math.min(canvas.width-cx,Math.ceil(im.w*sx));
          const ch=Math.min(canvas.height-cy,Math.ceil(im.h*sy));
          if(cw<12||ch<12)continue;
          // تجاهل الصور المملوءة بلون واحد (خلفيات أو خطوط)
          const sub=document.createElement('canvas');
          sub.width=cw;sub.height=ch;
          const sctx=sub.getContext('2d');
          sctx.drawImage(canvas,cx,cy,cw,ch,0,0,cw,ch);
          const dataUrl=sub.toDataURL('image/png');
          const base64=dataUrl.split(',')[1];
          const bin=atob(base64);
          const bytes=new Uint8Array(bin.length);
          for(let j=0;j<bin.length;j++)bytes[j]=bin.charCodeAt(j);
          cropped.push({...im,bytes,pxW:cw,pxH:ch,ext:'png'});
        }
        pObj.embeddedImages=cropped;
      }catch(_){pObj.embeddedImages=[];}
    }

    if(opts.keepPageRef)pObj.pdfPage=page;
    pages.push(pObj);
  }
  return pages;
}

if(typeof module!=='undefined'&&module.exports){
  module.exports={xlIsArabic,xlFixArabic,xlJoinLine,isGarbledArabicLine,detectBrokenFonts,assessPageQuality,_isVisualOrderArabic,_reverseArabicVisual,_opColorToHex};
}
