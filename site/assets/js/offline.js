/* الحفظ التلقائي داخل التطبيق كما هو، وزر الحفظ ينزّل على الجهاز
   ملف HTML واحداً كاملاً يفتح ويشتغل بدون نت.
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
    btn.textContent='نزّل الموقع على جهازك (ملف واحد بدون نت)';
  }else{
    status.textContent='ما انحفظت نسخة بعد؛ أول ما يتوفر نت تنحفظ تلقائياً داخل التطبيق.'+
      (latest&&latest.sizeMB?' الحفظ يشمل الدروس والاختبارات والنماذج (نحو '+latest.sizeMB+' ميجا).':'');
    btn.textContent='نزّل الموقع على جهازك (ملف واحد بدون نت)';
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
        showStatus('انحفظ أغلب الموقع داخل التطبيق وتعذّر '+d.failed+' ملف'+
          (d.failedUrls&&d.failedUrls.length?' ('+d.failedUrls[0]+')':'')+
          '. بيكمل تلقائياً مع النت، وحسابك ومحفوظاتك ما انمسحت.');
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
      btn.textContent='نزّل الموقع على جهازك (ملف واحد بدون نت)';
      if(pageVersion&&manifest.version&&pageVersion!==manifest.version){
        /* الصفحة المفتوحة أقدم من المحفوظ الآن: شغّل الجديد بإعادة تحميل */
        showBanner('وصل آخر تحديث ('+manifest.version+') وانحفظ داخل التطبيق بالخلفية.','reload');
      }else hideBanner();
      return d;
    });
  }).catch(function(err){
    var why=err&&err.message==='no caches'
      ? 'متصفحك ما يدعم الحفظ داخل التطبيق هنا. جرّب من رابط الموقع في كروم أو سفاري.'
      : 'ما اكتمل الحفظ داخل التطبيق. تأكد من النت وحاول مرة ثانية، حسابك ومحفوظاتك ما انمسحت.';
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
      showStatus('تعذّر التحقق من آخر تحديث. تأكد من النت، أو اضغط زر تنزيل الموقع على جهازك.');
  });
}

/* ---------- تنزيل ملف واحد كامل على الجهاز ----------
   ضغط الزر يبني من ملفات القائمة الحية (وكل ملف مرتبط بالصفحة
   غير موجود فيها، مثل الصور الأصلية) ملف HTML واحداً: CSS وJS
   مضمّنة، وبقية الملفات بيانات داخل الملف نفسه، ثم ينزّله على
   الجهاز ليفتح ويشتغل بدون نت. الحفظ التلقائي داخل التطبيق
   يبقى كما هو ولا يمس الحساب أو المحفوظات. */
var downloading=null;
function mimeOf(u){
  var ext=(u.split('?')[0].split('.').pop()||'').toLowerCase();
  return {html:'text/html',css:'text/css',js:'text/javascript',
    json:'application/json',txt:'text/plain;charset=utf-8',
    webp:'image/webp',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',
    svg:'image/svg+xml',pdf:'application/pdf'}[ext]||'application/octet-stream';
}
function toBase64(buf){
  var bytes=new Uint8Array(buf),out='',CH=32768;
  for(var i=0;i<bytes.length;i+=CH)
    out+=btoa(String.fromCharCode.apply(null,bytes.subarray(i,i+CH)));
  return out;
}
function escScript(t){return t.replace(/<\/script/gi,'<\\/script');}
/* هذه الدالة لا تُستدعى في الموقع الحي أبداً؛ تُكتب نصاً داخل
   الملف المنزّل فقط، فتوجّه كل طلب ملف نسبي (سكربت ديناميكي،
   صورة، رابط تنزيل، fetch لملف نصي) إلى النسخة المضمّنة. */
function singleBootstrap(){
  window.__OFFLINE_SINGLE__=true;
  var F=window.__OFFLINE_FILES__||{};
  function norm(u){
    if(!u||typeof u!=='string')return null;
    if(/^(data:|blob:|#|mailto:|tel:|javascript:)/i.test(u))return null;
    var s=u.split('#')[0].split('?')[0];
    var i=s.indexOf('assets/');
    if(i>=0)s=s.slice(i);
    else if(s.indexOf('://')>=0||s.indexOf('//')===0)return null;
    s=s.replace(/^\.\//,'').replace(/^\//,'');
    try{s=decodeURIComponent(s);}catch(e){}
    return F[s]?s:null;
  }
  function dataUrl(u){
    var k=norm(u);if(!k)return u;
    var f=F[k];
    if(!f.d)f.d='data:'+f.m+';base64,'+f.b;
    return f.d;
  }
  function mapSrcset(v){
    return String(v).split(',').map(function(p){
      var t=p.trim().split(/\s+/);if(t[0])t[0]=dataUrl(t[0]);
      return t.join(' ');
    }).join(', ');
  }
  var origSet=Element.prototype.setAttribute;
  Element.prototype.setAttribute=function(name,value){
    var n=String(name).toLowerCase();
    if(n==='src'||n==='href')value=dataUrl(String(value));
    else if(n==='srcset')value=mapSrcset(value);
    return origSet.call(this,name,value);
  };
  function patchProp(proto,prop,map){
    var d=Object.getOwnPropertyDescriptor(proto,prop);
    if(!d||!d.set||!d.configurable)return;
    Object.defineProperty(proto,prop,{
      configurable:true,enumerable:d.enumerable,get:d.get,
      set:function(v){d.set.call(this,map(String(v)));}
    });
  }
  if(window.HTMLImageElement){
    patchProp(HTMLImageElement.prototype,'src',dataUrl);
    patchProp(HTMLImageElement.prototype,'srcset',mapSrcset);
  }
  if(window.HTMLScriptElement)patchProp(HTMLScriptElement.prototype,'src',dataUrl);
  if(window.HTMLAnchorElement)patchProp(HTMLAnchorElement.prototype,'href',dataUrl);
  if(window.HTMLLinkElement)patchProp(HTMLLinkElement.prototype,'href',dataUrl);
  var origFetch=window.fetch?window.fetch.bind(window):null;
  if(origFetch){
    window.fetch=function(input,init){
      var url=typeof input==='string'?input:(input&&input.url);
      var k=norm(url);
      if(k){
        var f=F[k],bin=atob(f.b),bytes=new Uint8Array(bin.length);
        for(var i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
        return Promise.resolve(new Response(bytes,{
          status:200,headers:{'Content-Type':f.m}
        }));
      }
      return origFetch(input,init);
    };
  }
}
function collectExtraRefs(known){
  var extra={},els=document.querySelectorAll('[src],[href],[data-src],[data-full],[data-srcset]');
  els.forEach(function(el){
    ['src','href','data-src','data-full'].forEach(function(a){
      var v=el.getAttribute(a);
      if(!v)return;
      var u=v.split('?')[0].split('#')[0];
      if(u.indexOf('assets/')===0&&!known[u])extra[u]=true;
    });
    var ss=el.getAttribute('data-srcset');
    if(ss)ss.split(',').forEach(function(p){
      var u=p.trim().split(/\s+/)[0].split('?')[0];
      if(u.indexOf('assets/')===0&&!known[u])extra[u]=true;
    });
  });
  return Object.keys(extra);
}
function downloadSingle(){
  if(window.__OFFLINE_SINGLE__){showStatus();return Promise.resolve(null);}
  if(downloading)return downloading;
  if(!navigator.onLine){
    showStatus('أنت بدون نت الآن؛ تنزيل الملف الكامل يحتاج نت مرة واحدة، وبعدها يفتح الملف بدون نت.');
    return Promise.resolve(null);
  }
  setBusy(true);
  showStatus('جارٍ تجهيز ملف الموقع الكامل للتنزيل على جهازك…');
  downloading=fetchJson('offline-manifest.json').then(function(manifest){
    var known={},paths=[];
    (manifest.files||[]).forEach(function(f){
      var u=typeof f==='string'?f:f.u;
      if(u&&!known[u]){known[u]=true;paths.push(u);}
    });
    collectExtraRefs(known).forEach(function(u){paths.push(u);});
    if(paths.indexOf('index.html')<0)paths.push('index.html');
    var store={},done=0,i=0;
    function fetchOne(u){
      return fetch(u,{cache:'reload'}).then(function(r){
        if(!r.ok)throw new Error(u);
        return r.arrayBuffer();
      }).then(function(buf){
        store[u]={m:mimeOf(u),b:toBase64(buf)};
        done++;
        if(done%10===0||done===paths.length)
          showStatus('جارٍ تجهيز ملف الموقع الكامل… '+Math.round(done/paths.length*100)+'٪ ('+done+' من '+paths.length+' ملف)');
      });
    }
    function next(){
      if(i>=paths.length)return Promise.resolve();
      var batch=paths.slice(i,i+8);i+=8;
      return Promise.all(batch.map(fetchOne)).then(next);
    }
    return next().then(function(){
      function textOf(u){
        var bin=atob(store[u].b),bytes=new Uint8Array(bin.length);
        for(var j=0;j<bin.length;j++)bytes[j]=bin.charCodeAt(j);
        return new TextDecoder('utf-8').decode(bytes);
      }
      var html=textOf('index.html');
      var css=textOf('assets/css/site.css');
      var main=textOf('assets/js/main.js');
      var off=textOf('assets/js/offline.js');
      var files={};
      Object.keys(store).forEach(function(u){
        if(u==='index.html'||u==='assets/css/site.css'||
           u==='assets/js/main.js'||u==='assets/js/offline.js'||
           u==='assets/offline-manifest.json'||u==='offline-manifest.json'||
           u==='assets/version.json'||u==='version.json')return;
        files[u]=store[u];
      });
      html=html.replace(/<link[^>]+fonts\.(googleapis|gstatic)\.com[^>]*>/g,'');
      html=html.replace(/<link[^>]+rel="(?:icon|apple-touch-icon)"[^>]*>/g,function(tag){
        var m=tag.match(/href="([^"]+)"/);
        var u=m?m[1].split('?')[0]:'';
        return files[u]?tag.replace(m[1],'data:'+files[u].m+';base64,'+files[u].b):'';
      });
      html=html.replace(/<link[^>]+assets\/css\/site\.css[^>]*>/,
        '<style>'+css.replace(/<\/style/gi,'<\\/style')+'</style>');
      var boot='<script>window.__OFFLINE_FILES__='+
        JSON.stringify(files).replace(/</g,'\\u003c')+';\n('+
        singleBootstrap.toString()+')();<\/script>';
      html=html.replace(/<script[^>]+assets\/js\/main\.js[^>]*><\/script>/,
        boot+'\n<script>'+escScript(main)+'<\/script>');
      html=html.replace(/<script[^>]+assets\/js\/offline\.js[^>]*><\/script>/,
        '<script>'+escScript(off)+'<\/script>');
      if(html.indexOf('__OFFLINE_FILES__')<0||/<script[^>]+assets\/js\/(main|offline)\.js/.test(html))
        throw new Error('build');
      var blob=new Blob([html],{type:'text/html;charset=utf-8'});
      var a=document.createElement('a');
      a.href=URL.createObjectURL(blob);
      a.download='الاختبار-النهائي-بدون-نت.html';
      document.body.appendChild(a);a.click();
      setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},4000);
      var mb=(blob.size/1048576).toFixed(1);
      showStatus('نزّل ملف الموقع الكامل على جهازك ✓ ('+mb+' ميجا، النسخة '+manifest.version+'). افتحه من التنزيلات ويشتغل بدون نت: دروس واختبارات ونماذج. المساعد والحساب يحتاجان نت.');
      return {size:blob.size,files:paths.length,version:manifest.version};
    });
  }).catch(function(err){
    showStatus('ما اكتمل تنزيل الملف الكامل'+(err&&err.message&&err.message!=='build'?' (تعذّر ملف: '+err.message+')':'')+'. تأكد من النت واضغط زر التنزيل مرة ثانية؛ ما نزّل ملف ناقص، وحسابك ومحفوظاتك ما انمسحت.');
    return null;
  }).then(function(d){
    downloading=null;setBusy(false);
    return d;
  });
  return downloading;
}

btn.addEventListener('click',function(){downloadSingle();});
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
