/* حفظ آخر تحديث داخل التطبيق/الموقع نفسه (لا تنزيل على الجهاز).
   ملفات الكود (html/js/css/json) شبكة أولاً دائماً حتى يصل آخر
   تحديث من أول فتحة ولا تُفتح نسخة قديمة محفوظة، والمحفوظ يُقدَّم
   عند انقطاع النت فقط. الصور والنماذج والنصوص محفوظة أولاً لخفتها
   وتُحدَّث بالخلفية من قائمة الحفظ. الحساب والمحفوظات في
   localStorage/IndexedDB خارج نطاق عامل الخدمة ولا تُمس أبداً. */
var CACHE='final-exam-offline-v2';
self.addEventListener('install',function(e){self.skipWaiting();});
self.addEventListener('activate',function(e){
  e.waitUntil(caches.keys().then(function(names){
    /* كاشات هذا الموقع القديمة فقط؛ كاشات غيره على نفس النطاق لا تُمس.
       يُرحَّل محفوظها (صور ونماذج) للكاش الجديد قبل حذفها حتى لا
       ينكسر الفتح بدون نت ولا يُعاد تنزيل كل شيء، وملفات الكود
       تُستبدل من الشبكة أولاً عند أول طلب لها. */
    var old=names.filter(function(n){
      return n!==CACHE&&n.indexOf('final-exam-offline-')===0;
    });
    if(!old.length)return null;
    return caches.open(CACHE).then(function(cache){
      return Promise.all(old.map(function(name){
        return caches.open(name).then(function(oldCache){
          return oldCache.keys().then(function(keys){
            return Promise.all(keys.map(function(k){
              return cache.match(k).then(function(hit){
                if(hit)return null;
                return oldCache.match(k).then(function(r){
                  return r?cache.put(k,r):null;
                });
              }).catch(function(){});
            }));
          });
        }).then(function(){return caches.delete(name);});
      }));
    });
  }).then(function(){return self.clients.claim();}));
});
/* ملفات تتغير مع كل تحديث وتُعاد دائماً عند الحفظ؛ الصور والنماذج إن
   طابق حجمها المحفوظ حجم القائمة بقيت كما هي، فلا يُعاد تنزيل نحو
   ١٩ ميجا عند كل تحديث. */
function alwaysFresh(u){return /\.(html|js|css|json)$/.test(u.split('?')[0]);}
/* حذف نسخ ?v= القديمة لنفس الملف حتى لا ترجع عند تجاهل رقم النسخة بدون نت */
function pruneOld(cache,keepUrl){
  var keep=new URL(keepUrl,self.location.href);
  return cache.keys().then(function(keys){
    return Promise.all(keys.map(function(k){
      var ku=new URL(k.url);
      return (ku.pathname===keep.pathname&&k.url!==keep.href)?cache.delete(k):null;
    }));
  }).catch(function(){});
}
/* ختم الحجم في ترويسة حتى يُعرف المحفوظ ولو غاب content-length (ضغط) */
function putSized(cache,u,r,size){
  var headers=new Headers(r.headers);
  if(size)headers.set('x-offline-size',String(size));
  var body=r.clone().body;
  return cache.put(u,new Response(body,{
    status:r.status,statusText:r.statusText,headers:headers
  }));
}
function hitSize(hit){
  var n=Number(hit.headers.get('x-offline-size')||hit.headers.get('content-length'));
  return n||0;
}
self.addEventListener('message',function(e){
  if(!e.data||e.data.type!=='SAVE_OFFLINE')return;
  var port=e.ports&&e.ports[0],files=e.data.files||[],done=0,failed=0,failedUrls=[];
  function report(type){
    if(port)port.postMessage({type:type,done:done,failed:failed,total:files.length,failedUrls:failedUrls.slice(0,5)});
  }
  caches.open(CACHE).then(function(cache){
    var i=0;
    function saveOne(item){
      var u=typeof item==='string'?item:item.u;
      var size=typeof item==='string'?0:(item.s||0);
      var check=(!alwaysFresh(u)&&size)?cache.match(u):Promise.resolve(null);
      return check.then(function(hit){
        if(hit&&hitSize(hit)===size)return pruneOld(cache,u).then(function(){done++;});
        return fetch(u,{cache:'reload'}).then(function(r){
          if(!r.ok)throw new Error(u);
          return pruneOld(cache,u).then(function(){return putSized(cache,u,r,size);}).then(function(){done++;});
        });
      }).catch(function(){failed++;if(failedUrls.length<5)failedUrls.push(u);});
    }
    function next(){
      if(i>=files.length){
        /* الصفحة نفسها تحت عنوانيها: index.html وجذر الموقع */
        cache.match('index.html').then(function(m){
          return m?cache.put('./',m):null;
        }).then(function(){report('done');},function(){report('done');});
        return;
      }
      var batch=files.slice(i,i+8);i+=8;
      Promise.all(batch.map(saveOne)).then(function(){report('progress');next();});
    }
    next();
  }).catch(function(){failed=files.length;report('done');});
});
/* بدائل عند غياب ملف من الكاش وعدم وجود نت:
   صورة جوال صغيرة -sm تقابلها الكبيرة، والأصلية PNG تقابلها نسخة العرض. */
function fallbacks(url){
  var p=url.pathname,out=[];
  if(/-sm\.webp$/.test(p))out.push(p.replace(/-sm\.webp$/,'.webp'));
  var m=p.match(/^(.*\/assets\/[^/]+)\/([^/]+)\.png$/);
  if(m)out.push(m[1]+'/display/'+m[2]+'.webp');
  return out;
}
function cachePut(req,r){
  var c=r.clone();
  return caches.open(CACHE).then(function(cache){
    return pruneOld(cache,req.url||req).then(function(){return cache.put(req,c);});
  }).catch(function(){});
}
self.addEventListener('fetch',function(e){
  var req=e.request;
  if(req.method!=='GET')return;
  var url=new URL(req.url);
  if(url.origin!==self.location.origin)return;

  /* ملفات الكود (html/js/css/json ومنها ملفا النسخة والقائمة):
     الشبكة أولاً دائماً حتى لا تُفتح نسخة قديمة أبداً، والجديد
     يُحفظ مكانه، والمحفوظ يُقدَّم عند انقطاع النت فقط (ولو اختلف
     رقم ?v=). فتح الصفحة نفسه من هذه القاعدة: index من الشبكة
     أولاً ويُحفظ تحت عنوانيه index.html وجذر الموقع. */
  var scopePath=new URL(self.registration.scope).pathname;
  var isNavigate=req.mode==='navigate'&&
    (url.pathname===scopePath||url.pathname===scopePath+'index.html');
  if(isNavigate||alwaysFresh(url.pathname)){
    var netUrl=isNavigate?self.registration.scope+'index.html':req.url;
    e.respondWith(fetch(netUrl,{cache:'no-store',credentials:'same-origin'})
    .then(function(r){
      if(r.ok){
        e.waitUntil(cachePut(isNavigate?'index.html':req,r).then(function(){
          if(!isNavigate)return null;
          return caches.open(CACHE).then(function(cache){
            return cache.match('index.html').then(function(m){
              return m?cache.put('./',m):null;
            });
          });
        }));
        return r;
      }
      return caches.match(req,{ignoreSearch:true}).then(function(m){
        return m||r;
      });
    }).catch(function(){
      return caches.match(isNavigate?'index.html':req,{ignoreSearch:true})
      .then(function(m){
        if(m)return m;
        return caches.match('./').then(function(root){
          return (isNavigate&&root)||Response.error();
        });
      });
    }));
    return;
  }

  /* بقية ملفات النسخة (صور/نماذج/PDF/نصوص): المحفوظ
     بمطابقة دقيقة أولاً حتى يبدأ كل شيء فوراً، وما غاب يُجلب ويُحفظ،
     وبدون نت يُقبل المحفوظ ولو اختلف رقم ?v=. تحديث هذه الملفات
     عند وصول نسخة جديدة تتكفله صفحة الموقع بالخلفية من القائمة. */
  e.respondWith(caches.match(req).then(function(m){
    if(m)return m;
    return fetch(req).then(function(r){
      if(r.ok)e.waitUntil(cachePut(req,r));
      return r;
    }).catch(function(){
      return caches.match(req,{ignoreSearch:true}).then(function(hit){
        if(hit)return hit;
        var cands=fallbacks(url),j=0;
        function tryNext(){
          if(j>=cands.length)return Response.error();
          return caches.match(cands[j++],{ignoreSearch:true}).then(function(h){
            return h||tryNext();
          });
        }
        return tryNext();
      });
    });
  }));
});
