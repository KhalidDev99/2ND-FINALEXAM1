/* حفظ آخر تحديث داخل التطبيق/الموقع نفسه، لا تنزيل على الجهاز.
   أول ما يُفتح الموقع يُسجَّل عامل الخدمة تلقائياً (لا انتظار الزر):
   الفتح يبدأ فوراً من النسخة المحفوظة إن وجدت، وإذا فيه نت يُتحقق من
   آخر تحديث ويُحفظ بالخلفية، ثم يُنبَّه لإعادة التحميل إن كانت الصفحة
   المفتوحة أقدم. الزر للحفظ اليدوي وإعادة المحاولة فقط.
   إن تعذّر تسجيل عامل الخدمة في هذا المكان (مثلاً مساحة Muse لا
   تخدم sw.js من جذرها) تُحفظ الملفات مباشرة في Cache API حيث يمكن،
   مع رسالة واضحة أن الفتح بدون نت يحتاج عامل الخدمة من رابط الموقع.
   الحفظ والتحديث لا يمسان الحساب أو المحفوظات إطلاقاً. */
(function(){
'use strict';
var KEY='finalExamOfflineMeta';
var CACHE='final-exam-offline-v1';
var btn=document.getElementById('offlineSaveBtn');
var status=document.getElementById('offlineStatus');
var banner=document.getElementById('offlineBanner');
if(!btn||!status)return;
var bannerBtn=banner?banner.querySelector('button'):null;
var latest=null;          /* آخر نسخة معروفة من version.json */
var saving=null;          /* وعد الحفظ الجاري، حتى لا يتكرر */
var swPromise=null;       /* وعد تسجيل عامل الخدمة */
var bannerMode='save';    /* save: حفظ/إعادة محاولة، reload: تشغيل التحديث */
var lastCheck=0;
var pageVersion='';
try{
  var cs=document.currentScript;
  var m=cs&&cs.src.match(/[?&]v=([^&]+)/);
  if(m)pageVersion=decodeURIComponent(m[1]);
}catch(e){}
function meta(){try{return JSON.parse(localStorage.getItem(KEY)||'null');}catch(e){return null;}}
function fmtDate(ts){
  try{return new Date(ts).toLocaleDateString('ar-SA',{day:'numeric',month:'long',year:'numeric'});}
  catch(e){return '';}
}
function ageDays(m){return m&&m.savedAt?Math.floor((Date.now()-m.savedAt)/86400000):0;}
function savedText(m){
  return 'النسخة المحفوظة داخل التطبيق: '+m.version+' · حُفظت '+fmtDate(m.savedAt)+
    (ageDays(m)>=7?' · نسخة قديمة':'')+
    ' · تفتح مباشرة ولو بدون نت، والتحديث لا يمس حسابك ومحفوظاتك.';
}
function showStatus(extra){
  if(window.__OFFLINE_SINGLE__){
    status.textContent='هذا الملف محفوظ أصلاً ويشتغل بدون نت.';
    btn.textContent='محفوظ بدون نت ✓';
    btn.disabled=true;
    return;
  }
  var m=meta();
  if(m&&m.version){
    status.textContent=savedText(m);
    btn.textContent='حدّث النسخة المحفوظة';
  }else{
    status.textContent='ما انحفظت نسخة بعد؛ أول ما يتوفر نت تنحفظ تلقائياً داخل التطبيق.'+
      (latest&&latest.sizeMB?' الحفظ يشمل الدروس والاختبارات والنماذج (نحو '+latest.sizeMB+' ميجا).':'');
    btn.textContent='احفظ آخر تحديث داخل التطبيق';
  }
  if(extra)status.textContent=extra;
}
function showBanner(text,mode,btnText){
  if(!banner)return;
  bannerMode=mode||'save';
  banner.querySelector('span').textContent=text;
  if(bannerBtn)bannerBtn.textContent=btnText||(bannerMode==='reload'?'شغّل التحديث':'حدّث الآن');
  banner.hidden=false;
}
function hideBanner(){if(banner)banner.hidden=true;}
/* ملفات النسخة داخل assets/ حتى تصلها المساحة والموقع معاً،
   وجذر الموقع احتياط. */
function fetchJson(name){
  return fetch('assets/'+name,{cache:'no-store'}).then(function(r){
    if(!r.ok)throw new Error(name);
    return r.json();
  }).catch(function(){
    return fetch(name,{cache:'no-store'}).then(function(r){
      if(!r.ok)throw new Error(name);
      return r.json();
    });
  });
}
function setBusy(busy){
  btn.disabled=busy||!!window.__OFFLINE_SINGLE__;
  if(bannerBtn)bannerBtn.disabled=busy;
}
/* تسجيل عامل الخدمة تلقائياً. إن كان يتحكم بالصفحة أصلاً فهو معروف
   ويُحدَّث؛ وإلا يُفحص وجود sw.js أولاً حتى لا يُسجَّل ملف غائب
   (مساحة Muse مثلاً) فيفشل بصمت، بل يذهب الحفظ لبديل Cache API. */
function registerSW(){
  if(swPromise)return swPromise;
  swPromise=(function(){
    if(window.__OFFLINE_SINGLE__||location.protocol==='file:')
      return Promise.reject(new Error('single'));
    if(!('serviceWorker' in navigator))
      return Promise.reject(new Error('unsupported'));
    function doRegister(){
      return navigator.serviceWorker.register('sw.js',{scope:'./',updateViaCache:'none'})
        .then(function(reg){
          if(reg.update)reg.update().catch(function(){});
          return reg;
        });
    }
    if(navigator.serviceWorker.controller)return doRegister();
    return fetch('sw.js',{cache:'no-cache'}).then(function(r){
      if(!r.ok)throw new Error('sw-missing');
      return r.text();
    }).then(function(t){
      if(t.indexOf('final-exam-offline')<0)throw new Error('sw-missing');
      return doRegister();
    });
  })();
  /* الفشل يُحبس لهذه الجلسة حتى لا يتكرر فحص sw.js الغائب كل مرة؛
     عودة النت تصفّره لمحاولة جديدة. */
  swPromise.catch(function(){});
  return swPromise;
}
function waitWorker(reg){
  var worker=reg.active||reg.waiting||reg.installing;
  if(reg.active)return Promise.resolve(reg.active);
  return new Promise(function(resolve,reject){
    var settled=false;
    function finish(w){
      if(settled)return;settled=true;
      if(w)resolve(w);else reject(new Error('no worker'));
    }
    function watch(w){
      if(!w)return;
      w.addEventListener('statechange',function(){
        if(w.state==='activated'||w.state==='redundant')
          finish(reg.active||(w.state==='activated'?w:null));
      });
    }
    watch(worker);
    reg.addEventListener('updatefound',function(){watch(reg.installing);});
    if(navigator.serviceWorker.ready)
      navigator.serviceWorker.ready.then(function(r){finish(r.active);});
    setTimeout(function(){finish(reg.active||reg.waiting||reg.installing);},20000);
  });
}
function saveViaSW(manifest,onProgress){
  return registerSW().then(waitWorker).then(function(worker){
    return new Promise(function(resolve,reject){
      var settled=false;
      var ch=new MessageChannel();
      ch.port1.onmessage=function(e){
        var d=e.data||{};
        if(d.type==='progress'&&d.total)onProgress(d);
        if(d.type==='done'&&!settled){settled=true;d.mode='sw';resolve(d);}
      };
      worker.postMessage({type:'SAVE_OFFLINE',files:manifest.files},[ch.port2]);
      setTimeout(function(){
        if(!settled){settled=true;reject(new Error('timeout'));}
      },300000);
    });
  });
}
/* بديل مباشر في Cache API إن فشل عامل الخدمة حيث يمكن: نفس القائمة
   ونفس الكاش، فإذا عمل عامل الخدمة لاحقاً وجد المحفوظ جاهزاً. */
function alwaysFresh(u){return /\.(html|js|css|json)$/.test(u.split('?')[0]);}
function pruneOld(cache,keepUrl){
  var keep=new URL(keepUrl,location.href);
  return cache.keys().then(function(keys){
    return Promise.all(keys.map(function(k){
      var ku=new URL(k.url);
      return (ku.pathname===keep.pathname&&k.url!==keep.href)?cache.delete(k):null;
    }));
  }).catch(function(){});
}
function saveDirect(manifest,onProgress){
  if(!('caches' in window))return Promise.reject(new Error('no caches'));
  var files=manifest.files||[],done=0,failed=0,failedUrls=[];
  return caches.open(CACHE).then(function(cache){
    var i=0;
    function saveOne(item){
      var u=typeof item==='string'?item:item.u;
      var size=typeof item==='string'?0:(item.s||0);
      var check=(!alwaysFresh(u)&&size)?cache.match(u):Promise.resolve(null);
      return check.then(function(hit){
        var hitSize=hit?Number(hit.headers.get('x-offline-size')||hit.headers.get('content-length')):0;
        if(hit&&hitSize===size)return pruneOld(cache,u).then(function(){done++;});
        return fetch(u,{cache:'reload'}).then(function(r){
          if(!r.ok)throw new Error(u);
          var headers=new Headers(r.headers);
          if(size)headers.set('x-offline-size',String(size));
          var body=r.clone().body;
          return pruneOld(cache,u).then(function(){
            return cache.put(u,new Response(body,{status:r.status,statusText:r.statusText,headers:headers}));
          }).then(function(){done++;});
        });
      }).catch(function(){failed++;if(failedUrls.length<5)failedUrls.push(u);});
    }
    function next(){
      if(i>=files.length){
        return cache.match('index.html').then(function(m){
          return m?cache.put('./',m):null;
        }).then(function(){
          return {done:done,failed:failed,total:files.length,failedUrls:failedUrls,mode:'cache'};
        });
      }
      var batch=files.slice(i,i+8);i+=8;
      return Promise.all(batch.map(saveOne)).then(function(){
        onProgress({done:done,failed:failed,total:files.length});
        return next();
      });
    }
    return next();
  });
}
function save(auto){
  if(window.__OFFLINE_SINGLE__){showStatus();return Promise.resolve(null);}
  if(saving)return saving;
  if(!navigator.onLine){
    var m=meta();
    showStatus(m&&m.version
      ? 'أنت بدون نت الآن وتشتغل على النسخة المحفوظة '+m.version+'. أول ما يرجع النت يُحدَّث الحفظ بالخلفية.'
      : 'أنت بدون نت الآن وما فيه نسخة محفوظة بعد. وصّل النت مرة واحدة وتنحفظ تلقائياً داخل التطبيق.');
    return Promise.resolve(null);
  }
  setBusy(true);
  showStatus(auto?'جارٍ حفظ آخر تحديث داخل التطبيق بالخلفية…':'جارٍ حفظ آخر تحديث داخل التطبيق…');
  saving=fetchJson('offline-manifest.json').then(function(manifest){
    latest={version:manifest.version,sizeMB:manifest.sizeMB};
    function progress(d){
      if(d.total)showStatus('جارٍ الحفظ داخل التطبيق… '+Math.round((d.done+d.failed)/d.total*100)+'٪');
    }
    return saveViaSW(manifest,progress).catch(function(swErr){
      /* عامل الخدمة غير متاح هنا: احفظ مباشرة في Cache API */
      return saveDirect(manifest,progress).then(function(d){
        d.swError=String(swErr&&swErr.message||swErr||'');
        return d;
      });
    }).then(function(d){
      if(d.failed){
        /* لا تُسجَّل النسخة محفوظة وهي ناقصة؛ المحاولة التالية تكمل
           الناقص فقط لأن المحفوظ بحجمه لا يُعاد تنزيله. */
        showStatus('انحفظ أغلب الموقع وتعذّر '+d.failed+' ملف'+
          (d.failedUrls&&d.failedUrls.length?' ('+d.failedUrls[0]+')':'')+
          '. اضغط «حدّث النسخة المحفوظة» لإكماله، وحسابك ومحفوظاتك ما انمسحت.');
        showBanner('حفظ آخر تحديث ما اكتمل ('+d.failed+' ملف ناقص).','save','أكمل الحفظ');
        return d;
      }
      try{
        localStorage.setItem(KEY,JSON.stringify({
          version:manifest.version,savedAt:Date.now(),files:d.done,mode:d.mode
        }));
      }catch(e){}
      if(navigator.storage&&navigator.storage.persist)
        navigator.storage.persist().catch(function(){});
      var note=d.mode==='cache'
        ? 'انحفظت ملفات آخر تحديث داخل التطبيق ✓ النسخة '+manifest.version+
          '، لكن هذا المكان ما يسمح بعامل الخدمة، فالفتح بدون نت من هنا قد لا يعمل؛ افتح رابط الموقع نفسه مرة بالنت لينحفظ ويفتح بعدها بدون نت. حسابك ومحفوظاتك كما هي.'
        : 'انحفظ آخر تحديث داخل التطبيق ✓ النسخة '+manifest.version+' · '+fmtDate(Date.now())+
          ' · يفتح مباشرة ولو بدون نت، وحسابك ومحفوظاتك كما هي.';
      showStatus(note);
      btn.textContent='حدّث النسخة المحفوظة';
      if(pageVersion&&manifest.version&&pageVersion!==manifest.version){
        /* الصفحة المفتوحة أقدم من المحفوظ الآن: شغّل الجديد بإعادة تحميل */
        showBanner('وصل آخر تحديث ('+manifest.version+') وانحفظ داخل التطبيق بالخلفية.','reload');
      }else hideBanner();
      return d;
    });
  }).catch(function(err){
    var why=err&&err.message==='no caches'
      ? 'متصفحك ما يدعم الحفظ داخل التطبيق هنا. جرّب من رابط الموقع في كروم أو سفاري.'
      : 'ما اكتمل الحفظ. تأكد من النت واضغط «احفظ آخر تحديث داخل التطبيق» مرة ثانية، حسابك ومحفوظاتك ما انمسحت.';
    showStatus(why);
    showBanner('ما اكتمل حفظ آخر تحديث داخل التطبيق.','save','حاول مرة ثانية');
    return null;
  }).then(function(d){
    saving=null;setBusy(false);
    return d;
  });
  return saving;
}
function cacheHasIndex(){
  if(!('caches' in window))return Promise.resolve(false);
  return caches.match('index.html').then(function(m){return !!m;}).catch(function(){return false;});
}
/* عند الفتح وعودة النت والرجوع للصفحة: سجّل عامل الخدمة فوراً،
   وإن فيه نت قارن آخر نسخة بالمحفوظة وحدّث الحفظ بالخلفية. */
function checkAndUpdate(force){
  if(window.__OFFLINE_SINGLE__)return;
  var now=Date.now();
  if(!force&&now-lastCheck<60000)return;
  lastCheck=now;
  registerSW().catch(function(){});
  var m=meta();
  if(!navigator.onLine){
    if(m&&m.version)
      showStatus('بدون نت: تشتغل على النسخة المحفوظة داخل التطبيق '+m.version+' · حُفظت '+fmtDate(m.savedAt)+'.');
    else showStatus();
    return;
  }
  fetchJson('version.json').then(function(v){
    latest=v;
    var cur=meta();
    if(cur&&v.version&&cur.version===v.version){
      return cacheHasIndex().then(function(has){
        if(has){
          hideBanner();
          if(pageVersion&&pageVersion!==v.version)
            showBanner('آخر تحديث ('+v.version+') محفوظ داخل التطبيق.','reload');
          else showStatus();
        }else save(true); /* الكاش انمسح: أعد الحفظ بالخلفية */
      });
    }
    /* نسخة أحدث أو لا محفوظة: احفظ بالخلفية، إلا بوضع توفير البيانات */
    var conn=navigator.connection;
    if(conn&&conn.saveData){
      showStatus();
      showBanner(cur&&cur.version
        ? 'في تحديث جديد ('+v.version+') ونسختك المحفوظة '+cur.version+'. وضع توفير البيانات شغال، فالحفظ بضغطة منك.'
        : 'احفظ آخر تحديث ('+v.version+') داخل التطبيق ليشتغل بدون نت. وضع توفير البيانات شغال، فالحفظ بضغطة منك.',
        'save','احفظ الآن');
      return;
    }
    return save(true);
  }).catch(function(){
    var cur=meta();
    if(cur&&cur.version)
      showStatus('تشتغل على النسخة المحفوظة داخل التطبيق '+cur.version+'، وتعذّر التحقق من آخر تحديث الآن.');
    else
      showStatus('تعذّر التحقق من آخر تحديث. تأكد من النت، أو اضغط «احفظ آخر تحديث داخل التطبيق».');
  });
}
btn.addEventListener('click',function(){save(false);});
if(bannerBtn)bannerBtn.addEventListener('click',function(){
  if(bannerMode==='reload'){location.reload();return;}
  save(false);
});
showStatus();
if(window.__OFFLINE_SINGLE__)return;
/* تسجيل فوري عند الفتح، والتحقق والحفظ بعد أول رسم حتى لا يعطّل البدء */
registerSW().catch(function(){});
function start(){checkAndUpdate(true);}
if(document.readyState==='complete')setTimeout(start,800);
else window.addEventListener('load',function(){setTimeout(start,800);});
window.addEventListener('online',function(){swPromise=null;checkAndUpdate(true);});
window.addEventListener('offline',function(){checkAndUpdate(true);});
document.addEventListener('visibilitychange',function(){
  if(document.visibilityState==='visible')checkAndUpdate(false);
});
})();
