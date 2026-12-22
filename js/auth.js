/* ===== حوّلها: الحسابات والاشتراك الشهري (Firebase Spark) ===== */
'use strict';

const ADMIN_EMAIL='halshuhiyb@gmail.com';
const FB_CONFIG={
  apiKey:'AIzaSyB6Bqj3V_7oSvULSUlZlsolyDDYH126xkc',
  authDomain:'netpro-a4814.firebaseapp.com',
  projectId:'netpro-a4814',
  storageBucket:'netpro-a4814.firebasestorage.app',
  messagingSenderId:'80379275640',
  appId:'1:80379275640:web:a6b519b6ecac9bf179c08d'
};

let fbReady=false,curUser=null,curProfile=null;
let settings={freeMonthly:5,monthlyPrice:5,accepting:false};
let authMode='login',pendingUnsub=null,knownPending=null,consumedThisRun=false;

function _initFirebaseApp(){
  try{
    if(window.firebase&&!firebase.apps.length)firebase.initializeApp(FB_CONFIG);
    fbReady=!!window.firebase;
  }catch(_){fbReady=false;}
}
function db(){return firebase.firestore();}
function ts(){return firebase.firestore.FieldValue.serverTimestamp();}
function isAdmin(){return !!curUser&&(curUser.email||'').toLowerCase()===ADMIN_EMAIL;}
/* UTC متوافق مع request.time في Firestore Security Rules */
function monthKey(){return new Date().toISOString().slice(0,7);}
function subActive(){
  return !!(curProfile&&curProfile.subscriptionUntil&&curProfile.subscriptionUntil.toDate&&curProfile.subscriptionUntil.toDate()>new Date());
}
function freeLeft(){
  if(!curProfile)return 0;
  const used=curProfile.freeUsedMonth===monthKey()?(curProfile.freeUsed||0):0;
  return Math.max(0,(settings.freeMonthly??5)-used);
}

function errAr(e){
  const c=(e&&e.code)||'';
  if(c==='auth/email-already-in-use')return 'هذا البريد مسجل أصلًا؛ سجّل دخولك بدل إنشاء حساب جديد.';
  if(c==='auth/invalid-credential'||c==='auth/wrong-password'||c==='auth/user-not-found')return 'البريد أو كلمة المرور غير صحيحة؛ تحقق منهما أو استخدم «نسيت كلمة المرور».';
  if(c==='auth/weak-password')return 'كلمة المرور ضعيفة؛ اجعلها 8 أحرف على الأقل.';
  if(c==='auth/invalid-email')return 'البريد الإلكتروني غير صحيح.';
  if(c==='auth/too-many-requests')return 'محاولات كثيرة؛ انتظر قليلًا ثم أعد المحاولة.';
  if(c==='permission-denied')return 'رفضت خدمة الحسابات العملية؛ تحقق من تسجيل دخولك أو من قواعد Firestore.';
  return 'حدث خطأ غير متوقع؛ حدّث الصفحة وحاول مجددًا.';
}

function authTab(m){
  authMode=m;
  $('tabLogin').className='tab'+(m==='login'?' on':'');
  $('tabSignup').className='tab'+(m==='signup'?' on':'');
  $('signupFields').style.display=m==='signup'?'block':'none';
  $('authBtn').textContent=m==='signup'?'إنشاء حسابي':'دخول';
  $('password').autocomplete=m==='signup'?'new-password':'current-password';
}

function togglePass(btn){
  const i=$('password');
  i.type=i.type==='password'?'text':'password';
  btn.textContent=i.type==='password'?'👁️':'🙈';
}

async function doAuth(){
  if(!fbReady)return status('⚠️ تعذّر الاتصال بخدمة الحسابات. تحقق من الإنترنت ثم حدّث الصفحة.');
  const email=$('email').value.trim().toLowerCase(),pw=$('password').value;
  if(!/^\S+@\S+\.\S+$/.test(email))return status('⚠️ أدخل بريدًا إلكترونيًا صحيحًا.');
  if(pw.length<8)return status('⚠️ كلمة المرور 8 أحرف على الأقل.');
  const done=busy($('authBtn'),authMode==='signup'?'جارٍ إنشاء الحساب…':'جارٍ الدخول…');
  try{
    if(authMode==='signup'){
      const n=$('name').value.trim(),m=$('mobile').value.replace(/\s/g,'');
      if(!n)return status('⚠️ أدخل اسمك.');
      if(!/^(\+966|0)?5\d{8}$/.test(m))return status('⚠️ أدخل رقم جوال سعودي صحيح يبدأ بـ 05.');
      if(email===ADMIN_EMAIL)return status('⚠️ هذا بريد مسؤول البوابة؛ سجّل دخولك به بدل إنشاء حساب مشترك.');
      const r=await firebase.auth().createUserWithEmailAndPassword(email,pw);
      await db().doc('converterUsers/'+r.user.uid).set({
        name:n,mobile:m,email,freeUsed:0,freeUsedMonth:monthKey(),subscriptionUntil:null,createdAt:ts(),updatedAt:ts()
      });
      status('✅ تم إنشاء حسابك يا '+n+'. لديك '+(settings.freeMonthly??5)+' ملفات مجانية هذا الشهر، والاشتراك الشهري '+(settings.monthlyPrice??5)+' ريالات لاستخدام بلا حد.');
    }else{
      await firebase.auth().signInWithEmailAndPassword(email,pw);
      status('✅ مرحبًا بعودتك.');
    }
  }catch(e){status('⚠️ '+errAr(e));}finally{done();}
}

async function forgotPass(){
  const email=$('email').value.trim().toLowerCase();
  if(!/^\S+@\S+\.\S+$/.test(email))return status('⚠️ اكتب بريدك أولًا ثم اضغط «نسيت كلمة المرور».');
  if(!confirm('إرسال رابط استعادة كلمة المرور إلى '+email+'؟'))return;
  try{
    await firebase.auth().sendPasswordResetEmail(email);
    status('✅ أُرسل رابط الاستعادة إلى '+email+'؛ قد يصل في البريد غير المرغوب.');
  }catch(e){status('⚠️ '+errAr(e));}
}

async function doSignOut(){
  if(!confirm('تسجيل الخروج من حسابك؟'))return;
  try{await firebase.auth().signOut();status('تم تسجيل الخروج.');}
  catch(e){status('⚠️ '+errAr(e));}
}

function paymentConfigured(){
  return !!((settings.walletName&&settings.walletNumber)||(settings.iban&&settings.beneficiary));
}

function renderSettings(){
  const free=settings.freeMonthly??5,price=settings.monthlyPrice??5;
  $('planInfo').textContent='الخطة: '+free+' ملفات مجانية شهريًا، ثم اشتراك شهري '+price+' ريالات لاستخدام بلا حد طوال شهر الاشتراك. ملفاتك تُعالج في متصفحك ولا تُرفع لخادم.';
  $('payInfo').textContent='حوّل '+price+' ريالات لإحدى وسيلتي الدفع التاليتين، ثم اضغط «أكدت التحويل». يُفعَّل اشتراكك شهرًا كاملًا من اعتماد مسؤول البوابة.';
  if(!settings.accepting){
    $('payDetails').innerHTML='<div class="warn">استقبال طلبات الاشتراك متوقف حاليًا من الإدارة. يمكنك استخدام ملفاتك المجانية، وعد لاحقًا للاشتراك.</div>';
  }else if(!paymentConfigured()){
    $('payDetails').innerHTML='<div class="warn">بيانات الدفع لم تُضبط بعد من الإدارة، فلا تحوّل لأي حساب. عد لاحقًا بعد ضبطها.</div>';
  }else{
    let h='';
    if(settings.walletName&&settings.walletNumber){
      h+='<div class="req">📱 <b>المحفظة الرقمية:</b> '+esc(settings.walletName)+' — <b dir="ltr">'+esc(settings.walletNumber)+'</b></div>';
    }
    if(settings.iban){
      h+='<div class="req">🏦 <b>الآيبان:</b> <b dir="ltr">'+esc(settings.iban)+'</b>'+(settings.bankName?' — '+esc(settings.bankName):'')+(settings.beneficiary?' — المستفيد: '+esc(settings.beneficiary):'')+'</div>';
    }
    $('payDetails').innerHTML=h;
  }
  $('confirmPayBtn').disabled=!(settings.accepting&&paymentConfigured());
  if(isAdmin()){
    $('setWalletName').value=settings.walletName||'';
    $('setWalletNumber').value=settings.walletNumber||'';
    $('setBankName').value=settings.bankName||'';
    $('setIban').value=settings.iban||'';
    $('setBeneficiary').value=settings.beneficiary||'';
    $('setFree').value=free;
    $('setPrice').value=price;
    $('setAccepting').checked=!!settings.accepting;
  }
}

function renderUser(){
  if(!curUser){
    $('quota').textContent='زائر: سجّل دخولك للمعالجة';
    $('authBox').style.display='block';
    $('userBox').style.display='none';
    $('adminBox').style.display='none';
    $('pendingBadge').style.display='none';
    return;
  }
  $('authBox').style.display='none';
  $('userBox').style.display='block';
  if(isAdmin()){
    $('quota').textContent='مسؤول البوابة: استخدام كامل بلا حد ✅';
    $('userLine').textContent='مرحبًا مسؤول البوابة — '+curUser.email;
    $('subLine').textContent='حسابك بلا اشتراك وبلا حد، وإعدادات الدفع وطلبات التحويل أسفل.';
    $('payBox').style.display='none';
    $('adminBox').style.display='block';
    $('notifyBtn').style.display=('Notification' in window&&Notification.permission!=='granted')?'inline-block':'none';
  }else{
    $('adminBox').style.display='none';
    $('payBox').style.display='block';
    $('notifyBtn').style.display='none';
    const name=curProfile?curProfile.name:'';
    $('userLine').textContent='مرحبًا '+(name||curUser.email);
    if(subActive()){
      const until=curProfile.subscriptionUntil.toDate();
      $('quota').textContent='اشتراكك فعّال بلا حد حتى '+until.toLocaleDateString('ar-SA');
      $('subLine').innerHTML='<span class="ok">✅ اشتراكك الشهري فعّال، استخدام بلا حد حتى '+esc(until.toLocaleString('ar-SA'))+'. التحويل الجديد يمدد شهرًا إضافيًا.</span>';
    }else{
      const left=freeLeft();
      $('quota').textContent='ملفات مجانية متبقية هذا الشهر: '+left+' من '+(settings.freeMonthly??5);
      $('subLine').textContent=left>0?'لديك '+left+' ملفات مجانية متبقية هذا الشهر.':'انتهت ملفاتك المجانية هذا الشهر؛ اشترك شهريًا لاستخدام بلا حد.';
    }
  }
  renderSettings();
}

async function loadProfile(){
  if(!curUser||isAdmin()){curProfile=null;renderUser();return;}
  try{
    const d=await db().doc('converterUsers/'+curUser.uid).get();
    curProfile=d.exists?d.data():null;
    if(!curProfile){
      const init={name:'',mobile:'',email:curUser.email,freeUsed:0,freeUsedMonth:monthKey(),subscriptionUntil:null};
      await db().doc('converterUsers/'+curUser.uid).set(Object.assign({},init,{createdAt:ts(),updatedAt:ts()}));
      curProfile=init;
    }
  }catch(e){status('⚠️ تعذر تحميل ملف اشتراكك: '+errAr(e));}
  renderUser();loadMyPayments();
}

async function loadMyPayments(){
  if(!curUser||isAdmin()){$('myPayments').innerHTML='<p class="small">طلبات المشتركين تظهر في لوحة مسؤول البوابة أسفل.</p>';return;}
  try{
    const snap=await db().collection('converterPayments').where('uid','==',curUser.uid).get();
    const rows=[];snap.forEach(d=>rows.push(Object.assign({id:d.id},d.data())));
    rows.sort((a,b)=>((b.createdAt&&b.createdAt.seconds)||0)-((a.createdAt&&a.createdAt.seconds)||0));
    $('myPayments').innerHTML=rows.length?rows.map(r=>
      '<div class="req">'+esc(r.amount)+' ريال — '+(r.method==='wallet'?'محفظة رقمية':'آيبان بنكي')+' — '+
      (r.status==='pending'?'⏳ بانتظار اعتماد مسؤول البوابة، والتفعيل خلال نصف ساعة من تأكيد التحويل':
       r.status==='approved'?'✅ تم التفعيل':'❌ مرفوض'+(r.note?' — '+esc(r.note):''))+'</div>'
    ).join(''):'<p class="small">لا طلبات بعد.</p>';
  }catch(e){$('myPayments').innerHTML='<p class="small">تعذر تحميل طلباتك: '+esc(errAr(e))+'</p>';}
}

async function confirmPayment(){
  if(!curUser)return status('⚠️ سجّل دخولك أولًا.');
  if(!settings.accepting||!paymentConfigured())return status('⚠️ بيانات الدفع لم تُضبط بعد من الإدارة أو الاستقبال متوقف؛ لا تحوّل الآن.');
  const price=settings.monthlyPrice??5,method=$('payMethod').value;
  if(method==='wallet'&&!(settings.walletName&&settings.walletNumber))return status('⚠️ المحفظة الرقمية غير مضبوطة؛ اختر الآيبان.');
  if(method==='iban'&&!settings.iban)return status('⚠️ الآيبان غير مضبوط؛ اختر المحفظة.');
  if(!confirm('تأكيد أنك حوّلت '+price+' ريالات عبر '+(method==='wallet'?'المحفظة الرقمية':'الآيبان البنكي')+'؟'))return;
  const done=busy($('confirmPayBtn'),'جارٍ إرسال تأكيد التحويل…');
  try{
    await db().collection('converterPayments').add({
      uid:curUser.uid,name:(curProfile&&curProfile.name)||'',mobile:(curProfile&&curProfile.mobile)||'',
      email:curUser.email,amount:price,method,reference:$('payRef').value.trim(),status:'pending',createdAt:ts()
    });
    status('✅ تم استلام تأكيد التحويل، وسيتم تفعيل اشتراكك خلال نصف ساعة.');
    $('payRef').value='';loadMyPayments();
  }catch(e){status('⚠️ تعذر إرسال تأكيد التحويل: '+errAr(e));}finally{done();}
}

async function saveSettings(){
  if(!isAdmin())return;
  const ibanCheck=validateSaudiIban($('setIban').value);
  if(!ibanCheck.valid)return status('⚠️ '+ibanCheck.error);
  const data={
    walletName:$('setWalletName').value.trim(),
    walletNumber:$('setWalletNumber').value.trim(),
    bankName:$('setBankName').value.trim(),
    iban:ibanCheck.iban,
    beneficiary:$('setBeneficiary').value.trim(),
    freeMonthly:Math.max(0,parseInt($('setFree').value,10)||0),
    monthlyPrice:Math.max(0,parseFloat($('setPrice').value)||0),
    accepting:$('setAccepting').checked
  };
  if(data.accepting&&!((data.walletName&&data.walletNumber)||(data.iban&&data.beneficiary))){
    return status('⚠️ لا يمكن تفعيل استقبال الطلبات قبل ضبط المحفظة الرقمية أو الآيبان واسم المستفيد.');
  }
  if(!confirm('حفظ إعدادات الدفع والاشتراك كما هي ظاهرة الآن؟'))return;
  try{
    await db().doc('converterSettings/public').set(Object.assign({},data,{updatedAt:ts()}));
    settings=Object.assign({},settings,data);renderSettings();
    status('✅ حُفظت الإعدادات وظهرت للمشتركين.');
  }catch(e){status('⚠️ تعذر حفظ الإعدادات: '+errAr(e));}
}

function enableNotify(){
  if(!('Notification' in window))return status('⚠️ هذا المتصفح لا يدعم الإشعارات.');
  Notification.requestPermission().then(p=>{
    status(p==='granted'?'✅ فُعّلت إشعارات تأكيد التحويل.':'⚠️ لم يُسمح بالإشعارات.');
    renderUser();
  });
}

function watchPending(){
  if(pendingUnsub){pendingUnsub();pendingUnsub=null;}
  if(!isAdmin())return;
  knownPending=null;
  pendingUnsub=db().collection('converterPayments').where('status','==','pending').onSnapshot(snap=>{
    const rows=[];snap.forEach(d=>rows.push(Object.assign({id:d.id},d.data())));
    rows.sort((a,b)=>((a.createdAt&&a.createdAt.seconds)||0)-((b.createdAt&&b.createdAt.seconds)||0));
    $('pendingCount').textContent=rows.length?'('+rows.length+')':'';
    const badge=$('pendingBadge');
    badge.style.display=rows.length?'inline-block':'none';
    badge.textContent=rows.length?'🔔 '+rows.length+' تأكيد تحويل بانتظارك':'';
    if(knownPending!==null&&rows.length>knownPending){
      const r=rows[rows.length-1];
      status('🔔 وصل تأكيد تحويل جديد من '+(r.name||r.email)+' بمبلغ '+r.amount+' ريال.');
      if('Notification' in window&&Notification.permission==='granted'){
        try{new Notification('حوّلها: تأكيد تحويل جديد',{body:(r.name||r.email)+' أكد تحويل '+r.amount+' ريال.',icon:'icons/icon-192.png'});}catch(_){}
      }
    }
    knownPending=rows.length;
    const list=$('pendingList');
    list.innerHTML=rows.length?rows.map(r=>
      '<div class="req"><b>'+esc(r.name||'مشترك')+'</b> — '+esc(r.mobile||'--')+' — '+esc(r.email)+
      '<br>المبلغ: <b>'+esc(r.amount)+' ريال</b> — '+(r.method==='wallet'?'محفظة رقمية':'آيبان بنكي')+
      (r.reference?' — مرجع: '+esc(r.reference):'')+
      '<br><span class="small">'+(r.createdAt&&r.createdAt.toDate?esc(r.createdAt.toDate().toLocaleString('ar-SA')):'الآن')+'</span><br>'+
      '<button type="button" class="okBtn" data-action="approve" data-id="'+esc(r.id)+'">✅ اعتماد وتفعيل شهر</button> '+
      '<button type="button" class="dangerBtn" data-action="reject" data-id="'+esc(r.id)+'">رفض</button></div>'
    ).join(''):'<p class="small">لا طلبات معلّقة.</p>';
  },e=>{status('⚠️ تعذر متابعة طلبات التحويل: '+errAr(e));});
}

async function approvePayment(id){
  if(!confirm('اعتماد هذا التحويل وتفعيل اشتراك المشترك شهرًا كاملًا؟'))return;
  try{
    await db().runTransaction(async tx=>{
      const pref=db().doc('converterPayments/'+id),p=await tx.get(pref);
      if(!p.exists||p.data().status!=='pending')throw new Error('هذا الطلب لم يعد معلّقًا.');
      const uref=db().doc('converterUsers/'+p.data().uid),u=await tx.get(uref);
      const now=new Date();
      let base=now;
      if(u.exists&&u.data().subscriptionUntil&&u.data().subscriptionUntil.toDate()>now){
        base=u.data().subscriptionUntil.toDate();
      }
      const until=new Date(base);until.setMonth(until.getMonth()+1);
      tx.set(uref,{name:p.data().name||'',mobile:p.data().mobile||'',email:p.data().email,subscriptionUntil:firebase.firestore.Timestamp.fromDate(until),updatedAt:ts()},{merge:true});
      tx.update(pref,{status:'approved',decidedAt:ts(),subscriptionUntil:firebase.firestore.Timestamp.fromDate(until)});
    });
    status('✅ اعتُمد التحويل وفُعّل الاشتراك شهرًا كاملًا.');
  }catch(e){status('⚠️ تعذر الاعتماد: '+errAr(e));}
}

async function rejectPayment(id){
  const note=prompt('سبب الرفض الذي يراه المشترك (اختياري):','');
  if(note===null)return;
  if(!confirm('رفض طلب تأكيد التحويل هذا؟'))return;
  try{
    await db().doc('converterPayments/'+id).update({status:'rejected',note:note.trim(),decidedAt:ts()});
    status('تم رفض الطلب وإظهار الملاحظة للمشترك.');
  }catch(e){status('⚠️ تعذر الرفض: '+errAr(e));}
}

function gateCheck(){
  consumedThisRun=false;
  if(!curUser){
    status('⚠️ المعالجة تتطلب تسجيلًا أو دخولًا أولًا. أنشئ حسابك من «حسابي والاشتراك» أسفل، ولديك '+(settings.freeMonthly??5)+' ملفات مجانية شهريًا.');
    $('accountCard').scrollIntoView({behavior:'smooth'});
    return false;
  }
  if(isAdmin()||subActive()||freeLeft()>0)return true;
  status('⚠️ انتهت ملفاتك المجانية هذا الشهر. اشترك بـ '+(settings.monthlyPrice??5)+' ريالات شهريًا لاستخدام بلا حد.');
  $('accountCard').scrollIntoView({behavior:'smooth'});
  return false;
}

async function consumeFile(){
  if(consumedThisRun||!curUser||isAdmin()||subActive())return;
  consumedThisRun=true;
  try{
    const ref=db().doc('converterUsers/'+curUser.uid);
    await db().runTransaction(async tx=>{
      const d=await tx.get(ref);if(!d.exists)return;
      const data=d.data();
      if(data.subscriptionUntil&&data.subscriptionUntil.toDate&&data.subscriptionUntil.toDate()>new Date())return;
      const used=data.freeUsedMonth===monthKey()?(data.freeUsed||0):0;
      tx.update(ref,{freeUsed:used+1,freeUsedMonth:monthKey(),updatedAt:ts()});
    });
    if(curProfile){
      curProfile.freeUsed=(curProfile.freeUsedMonth===monthKey()?(curProfile.freeUsed||0):0)+1;
      curProfile.freeUsedMonth=monthKey();
    }
    renderUser();
  }catch(e){
    status('⚠️ انتهت المعالجة وملفك جاهز، لكن تعذر خصم الملف من رصيدك المجاني: '+errAr(e));
  }
}

function initAuth(){
  // تفويض أحداث أزرار اعتماد/رفض التحويل بدل onclick المدمج
  const pendingList=$('pendingList');
  if(pendingList){
    pendingList.addEventListener('click',e=>{
      const btn=e.target.closest('button[data-action][data-id]');
      if(!btn)return;
      const action=btn.dataset.action,id=btn.dataset.id;
      if(action==='approve')approvePayment(id);
      else if(action==='reject')rejectPayment(id);
    });
  }

  if(isIOS()&&!window.navigator.standalone){
    $('iosHint').style.display='block';
    $('installBtn').style.display='inline-block';
  }
  if('serviceWorker' in navigator){
    navigator.serviceWorker.register('sw.js').then(reg=>reg.update()).catch(()=>{});
  }
  let deferred=null;
  window.addEventListener('beforeinstallprompt',e=>{
    e.preventDefault();deferred=e;$('installBtn').style.display='inline-block';
  });
  $('installBtn').onclick=async()=>{
    if(deferred){deferred.prompt();await deferred.userChoice;deferred=null;$('installBtn').style.display='none';}
    else if(isIOS()){$('iosHint').style.display='block';$('iosHint').scrollIntoView({behavior:'smooth'});status('📱 من سفاري: زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».');}
  };

  _initFirebaseApp();
  if(!fbReady){
    $('quota').textContent='تعذر تحميل الحسابات؛ تحقق من الإنترنت';
    status('⚠️ تعذّر الاتصال بخدمة الحسابات. تحقق من الإنترنت ثم حدّث الصفحة.');
    return;
  }
  db().doc('converterSettings/public').onSnapshot(d=>{
    if(d.exists)settings=Object.assign({},settings,d.data());
    renderSettings();renderUser();
  },()=>{renderSettings();});
  firebase.auth().onAuthStateChanged(u=>{
    curUser=u;
    if(pendingUnsub){pendingUnsub();pendingUnsub=null;}
    loadProfile();watchPending();
  });
}
