// رابط Cloudflare Worker الوسيط لمساعد الذكاء الاصطناعي.
// سيُملأ هذا الثابت برابط الـ Worker بعد نشره، وبدونه يعرض المساعد رسالة «قيد التجهيز» دون أي طلب شبكة.
// لا يوضع أي مفتاح API أو سر في الموقع إطلاقاً؛ المفتاح يعيش في الـ Worker فقط.
const AI_WORKER_URL = "https://final-exam-ai.oojigamer763.workers.dev";

// لا تُسحب أي صورة في الموقع سحباً أصلياً: شبح السحب كان يسرق
// حركة الماوس فيمنع تحريك الصورة المكبّرة في العارض ونماذج
// اختبار جاهز وصور الدروس. الضغط والتحريك بالمؤشر فقط.
document.querySelectorAll('img').forEach(function(img){img.draggable=false;});
document.addEventListener('dragstart',function(e){
  if(e.target&&e.target.closest&&
     e.target.closest('img,.image-lightbox,.ready-viewport,[data-zoom-image]'))
    e.preventDefault();
});

// جدول الاختبارات هو القسم الوحيد المنبثق داخل الصفحة الرئيسية:
// الضغط يمدّه لأسفل ويدفع بقية الأقسام، والضغط مرة ثانية يطويه.
document.querySelectorAll('.acc-head').forEach(function(head){
  head.addEventListener('click',function(){
    var item=head.closest('.acc');
    var panel=item.querySelector('.acc-panel');
    var open=item.classList.toggle('open');
    head.setAttribute('aria-expanded',open?'true':'false');
    panel.setAttribute('aria-hidden',open?'false':'true');
    panel.inert=!open;
  });
});

// التنقّل بين الصفحات داخل الموقع نفسه:
// الرئيسية، صفحة لكل مادة وأقسامها الفرعية، صفحة الاختبارات، وصفحة لاختبار كل مادة.
var pendingScroll=null; // موضع داخل الصفحة الهدف، مثل معادلات درس بعينه

// تحميل الصور كسولاً حتى تفتح الرئيسية فوراً دون أي طلب صورة:
// الصورة بلا src أصلاً (data-src فقط)، فلا تُطلب إلا بعد فتح صفحتها
// وقرب ظهورها على الشاشة، ونسخة الجوال الأصغر تأتي من srcset.
// خطافات تُستدعى عند عرض صفحة (مثل تحميل اختبارها وبنكه).
var viewShownHooks=[];
function loadLessonImage(img,priority){
  var src=img.getAttribute('data-src');
  if(!src)return;
  img.removeAttribute('data-src');
  if(priority&&'fetchPriority' in img)img.fetchPriority=priority;
  var srcset=img.getAttribute('data-srcset');
  if(srcset){img.srcset=srcset;img.removeAttribute('data-srcset');}
  img.src=src;
}
var lessonImageObserver=('IntersectionObserver' in window)
  ?new IntersectionObserver(function(entries){
      entries.forEach(function(entry){
        if(entry.isIntersecting){
          lessonImageObserver.unobserve(entry.target);
          loadLessonImage(entry.target);
        }
      });
    },{rootMargin:'350px 0px'})
  :null;
function loadViewImages(view){
  if(!view)return;
  var imgs=view.querySelectorAll('img[data-src]');
  if(imgs.length)loadLessonImage(imgs[0],'high');
  if(lessonImageObserver){
    lessonImageObserver.disconnect();
    imgs.forEach(function(img){lessonImageObserver.observe(img);});
  }else{
    imgs.forEach(loadLessonImage);
  }
}
function warmView(name){
  var view=document.getElementById('view-'+name);
  if(view){
    var first=view.querySelector('img[data-src]');
    if(first)loadLessonImage(first);
  }
}
function showView(name,moveFocus){
  var target=document.getElementById('view-'+name)||document.getElementById('view-home');
  document.querySelectorAll('.view').forEach(function(view){
    view.classList.toggle('active',view===target);
  });
  if(target.dataset.title)document.title=target.dataset.title;
  window.scrollTo(0,0);
  if(pendingScroll){
    var dest=document.getElementById(pendingScroll);
    pendingScroll=null;
    if(dest)window.scrollTo(0,Math.max(0,dest.getBoundingClientRect().top+window.scrollY-16));
  }
  if(moveFocus){
    var heading=target.querySelector('h1');
    if(heading)heading.focus({preventScroll:true});
  }
  loadViewImages(target);
  viewShownHooks.forEach(function(hook){hook(target.id);});
}
document.querySelectorAll('[data-go]').forEach(function(btn){
  // أول صورة في الصفحة الهدف تُجهّز من تمرير الفأرة فوق الزر فقط،
  // حتى لا يستهلك لمس التمرير على الجوال أي بيانات قبل الدخول فعلاً
  btn.addEventListener('pointerenter',function(e){
    if(e.pointerType==='mouse')warmView(btn.getAttribute('data-go'));
  });
  btn.addEventListener('click',function(){
    var name=btn.getAttribute('data-go');
    pendingScroll=btn.getAttribute('data-scroll-to')||null;
    if(location.hash==='#'+name){
      showView(name,true);
    }else{
      location.hash=name; // يفعّل hashchange فيعرض الصفحة ويحفظ خطوة للرجوع
    }
  });
});
window.addEventListener('hashchange',function(){
  showView(location.hash.replace('#','')||'home',true);
});
showView(location.hash.replace('#','')||'home',false);

function toggleTheme(){
  var light=document.documentElement.classList.toggle('light');
  document.documentElement.style.background=light?'#eef2e6':'#070e1a';
  try{localStorage.setItem('finalExamTheme',light?'light':'dark')}catch(e){}
  var tb=document.getElementById('themeBtn');tb.textContent=light?'☾':'☀';tb.setAttribute('aria-label',light?'الوضع الداكن':'الوضع الفاتح');tb.title=light?'الوضع الداكن':'الوضع الفاتح';
}
try{
  if(localStorage.getItem('finalExamTheme')==='light'){
    document.documentElement.classList.add('light');
    var tb=document.getElementById('themeBtn');tb.textContent='☾';tb.setAttribute('aria-label','الوضع الداكن');tb.title='الوضع الداكن';
  }
}catch(e){}

// ---------- تحميل كسول للمساعد ومحرك الاختبارات وبنوكها ----------
// الرئيسية والمواد تحتاج كود التنقل والصور فقط؛ المساعد ومحرك الاختبارات
// ملفات مستقلة بأسمائها الكاملة هنا، تُطلب عند الحاجة فقط فتفتح الصفحة
// الأولى بأقل وزن ممكن حتى على نت ضعيف، وكل جزء يصل شوي شوي عند طلبه.
var scriptPromises={};
function loadScript(src){
  if(!scriptPromises[src]){
    scriptPromises[src]=new Promise(function(resolve,reject){
      var script=document.createElement('script');
      script.src=src;
      script.async=true;
      script.onload=function(){resolve();};
      script.onerror=function(){
        delete scriptPromises[src];
        script.remove();
        reject(new Error(src));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromises[src];
}
window.__loadScript=loadScript;

// بنك كل اختبار باسمه الحرفي الكامل، ويُحمّل مع محرك الاختبارات
// بالتوازي عند دخول صفحة الاختبار فقط، لا قبلها ولا عند لمس زرها.
var TEST_BANKS={
  'view-test-qudrat':'assets/banks/kifayat.js?v=20261228-kifayat-answers1',
  'view-test-biology':'assets/banks/ahyaa.js?v=20261228-ahyaa1',
  'view-test-physics':'assets/banks/physics.js?v=20261230-physterm3',
  'view-subject-physics-laws':'assets/banks/physics.js?v=20261230-physterm3',
  'view-test-math':'assets/banks/math.js',
  'view-test-chemistry':'assets/banks/chemistry.js?v=20261229-define1'
};
var TEST_AVAIL={
  'view-test-qudrat':'quizAvail',
  'view-test-biology':'bioQuizAvail',
  'view-test-physics':'physQuizAvail',
  'view-test-math':'mathQuizAvail',
  'view-test-chemistry':'chemQuizAvail'
};
function loadQuizFor(viewId){
  var bank=TEST_BANKS[viewId];
  if(!bank)return;
  loadScript(bank).catch(function(){});
  loadScript('assets/js/quiz.js?v=20261230-phylawsai1').catch(function(){
    var avail=document.getElementById(TEST_AVAIL[viewId]);
    if(avail)avail.textContent=
      'ما قدرنا نحمّل الاختبار، تأكد من النت وارجع ادخل الصفحة مرة ثانية.';
  });
}
// زر الرجوع ومسار التنقل في صفحة كل اختبار يتبعان من أين دخل الطالب:
// من صفحة المادة أو من قسم اختبارات الخارجي. هذا الكود في الصفحة نفسها
// لا في محرك الاختبارات الكسول، حتى يصح من أول دخول قبل تحميل المحرك.
document.querySelectorAll('[data-quiz-origin]').forEach(function(el){
  el.addEventListener('click',function(){
    var p=el.getAttribute('data-quiz-for');
    var backBtn=document.getElementById(p+'BackBtn');
    var crumbMid=document.getElementById(p+'CrumbMid');
    if(!backBtn||!crumbMid)return;
    backBtn.setAttribute('data-go',el.getAttribute('data-quiz-origin'));
    backBtn.lastChild.textContent=el.getAttribute('data-quiz-back-label');
    crumbMid.setAttribute('data-go',el.getAttribute('data-quiz-origin'));
    crumbMid.textContent=el.getAttribute('data-quiz-origin-label');
  });
});
viewShownHooks.push(loadQuizFor);
// اختبار جاهز: كود الحل بالقلم والمقارنة يُطلب فقط عند دخول قائمة
// النماذج أو صفحة حلّها، وصور الإجابات لا تُطلب إلا بعد إظهارها.
function loadReadyFor(viewId){
  if(viewId==='view-subject-chemistry-ready-all'||viewId==='view-subject-chemistry-ready-choice'||viewId==='view-subject-chemistry-ready-solve'){
    loadScript('assets/js/ready.js?v=20261231-imgmarkog1').catch(function(){});
  }
}
viewShownHooks.push(loadReadyFor);
document.addEventListener('click',function(e){
  if(window.__readyExamInit||!e.target.closest)return;
  var btn=e.target.closest('[data-ready-model]');
  if(!btn)return;
  e.preventDefault();e.stopPropagation();
  btn.setAttribute('aria-busy','true');
  loadScript('assets/js/ready.js?v=20261231-imgmarkog1').then(function(){
    btn.removeAttribute('aria-busy');btn.click();
  }).catch(function(){btn.removeAttribute('aria-busy');});
},true);
var initialView=document.querySelector('.view.active');
if(initialView){loadQuizFor(initialView.id);loadReadyFor(initialView.id);}

// المساعد: لا يُحمّل أبداً من نفسه حتى يبقى الموقع خفيفاً على كل
// اتصال؛ يُطلب فقط عند أول ضغطة فعلية على زر المساعد أو زر سؤال
// صورة أو تكبيرها، ثم تُعاد الضغطة نفسها بعد وصوله.
var aiLoaded=false;
function ensureAI(){
  return loadScript('assets/js/ai.js?v=20261231-imgmarkog1').then(function(){aiLoaded=true;});
}
document.addEventListener('click',function(e){
  if(aiLoaded||!e.target.closest)return;
  var target=e.target.closest('#aiFab,#readyAskAi,[data-ask-lesson],[data-zoom-image]');
  if(!target)return;
  e.preventDefault();
  e.stopPropagation();
  target.setAttribute('aria-busy','true');
  ensureAI().then(function(){
    target.removeAttribute('aria-busy');
    target.click();
  }).catch(function(){
    target.removeAttribute('aria-busy');
    var fab=document.getElementById('aiFab');
    if(fab&&!fab.dataset.busyLabel){
      fab.dataset.busyLabel='1';
      var label=fab.querySelector('.ai-fab-label');
      var original=label?label.textContent:'';
      if(label)label.textContent='تأكد من النت وحاول مرة ثانية';
      fab.classList.add('ai-fab-error');
      setTimeout(function(){
        if(label)label.textContent=original;
        fab.classList.remove('ai-fab-error');
        delete fab.dataset.busyLabel;
      },2600);
    }
  });
},true);
document.getElementById('themeBtn').addEventListener('click',toggleTheme);


// قائمة الهامبرجر بكل مكان (جوال وكمبيوتر): أيقونة أعلى اليمين
// تفتح درج المواد، وكل مادة تنقّل مباشرة بصفتها زر data-go مثل بقية الموقع.
var menuBtn=document.getElementById('menuBtn');
var menuDrawer=document.getElementById('menuDrawer');
var menuOverlay=document.getElementById('menuOverlay');
var menuClose=document.getElementById('menuClose');
function setMenu(open,returnFocus){
  if(!menuBtn||!menuDrawer||!menuOverlay)return;
  menuDrawer.classList.toggle('open',open);
  menuDrawer.setAttribute('aria-hidden',open?'false':'true');
  menuDrawer.inert=!open;
  menuOverlay.hidden=!open;
  // إظهار الخلفية في الإطار التالي حتى تعمل حركة الانزلاق
  if(open)requestAnimationFrame(function(){menuOverlay.classList.add('open');});
  else menuOverlay.classList.remove('open');
  menuBtn.setAttribute('aria-expanded',open?'true':'false');
  menuBtn.setAttribute('aria-label',open?'إغلاق قائمة المواد':'فتح قائمة المواد');
  if(open&&menuClose)menuClose.focus({preventScroll:true});
  if(!open&&returnFocus)menuBtn.focus({preventScroll:true});
}
function closeMenu(){setMenu(false,false);}
if(menuBtn&&menuDrawer){
  menuBtn.addEventListener('click',function(){
    setMenu(menuBtn.getAttribute('aria-expanded')!=='true',false);
  });
  if(menuClose)menuClose.addEventListener('click',function(){setMenu(false,true);});
  if(menuOverlay)menuOverlay.addEventListener('click',function(){setMenu(false,true);});
  menuDrawer.querySelectorAll('.menu-link').forEach(function(link){
    link.addEventListener('click',closeMenu);
  });
  document.addEventListener('keydown',function(e){
    if(e.key==='Escape'&&menuBtn.getAttribute('aria-expanded')==='true')setMenu(false,true);
  });
}

// التصميم الأول هو تصميم الموقع المعتمد دائماً: يفتح عليه الموقع
// كل مرة، ولا يوجد اختيار تصميم. أي اختيار قديم محفوظ على الجهاز
// يُمسح حتى لا يرجع شكل آخر عند الفتح.
document.documentElement.setAttribute('data-design','1');
try{localStorage.removeItem('finalExamDesignV4')}catch(e){}

// زر المساعد دائرة ثابتة تحت: إذا ارتفع كيبورد الجوال ينزلق الزر
// لتحت ويختفي تحته، ولا يصعد فوق الكيبورد أبداً. الكشف خفيف:
// فقط أثناء التركيز على خانة كتابة، ومن انكماش الشاشة المرئية
// (visualViewport) أو نافذة العرض نفسها، حتى لا يختفي مع التكبير
// بإصبعين ولا مع شريط المتصفح. يرجع مكانه أول ما ينزل الكيبورد.
(function(){
  var fab=document.getElementById('aiFab');
  if(!fab)return;
  var vv=window.visualViewport||null;
  var fullH=window.innerHeight,lastW=window.innerWidth;
  function editable(el){
    return !!el&&(el.tagName==='INPUT'||el.tagName==='TEXTAREA'||el.isContentEditable);
  }
  function sync(){
    if(window.innerWidth!==lastW){lastW=window.innerWidth;fullH=window.innerHeight;}
    if(!editable(document.activeElement)){
      fullH=Math.max(fullH,window.innerHeight);
      fab.classList.remove('ai-fab-under-kb');
      return;
    }
    var shrunk=fullH-window.innerHeight;
    if(vv)shrunk=Math.max(shrunk,window.innerHeight-vv.height-vv.offsetTop);
    fab.classList.toggle('ai-fab-under-kb',shrunk>100);
  }
  if(vv){
    vv.addEventListener('resize',sync,{passive:true});
    vv.addEventListener('scroll',sync,{passive:true});
  }
  window.addEventListener('resize',sync,{passive:true});
  document.addEventListener('focusin',sync);
  document.addEventListener('focusout',function(){setTimeout(sync,60);});
})();


// ---------- الحساب والمهمة: كود كسول لا يُطلب إلا عند الحاجة ----------
// زر الحساب وصورة الحساب و«الحساب» في الدرج وصح «المهمة» على كل
// صورة تحديد/ملخص. بدون جلسة محفوظة لا يُطلب كود الحساب أبداً.
(function(){
  var accountPromise=null;
  window.__ensureAccount=function(){
    if(!accountPromise){
      accountPromise=loadScript('assets/js/account.js?v=20261231-imgmarkog1')
        .catch(function(e){accountPromise=null;throw e;});
    }
    return accountPromise;
  };
  function openAccount(){
    window.__ensureAccount().then(function(){
      if(window.__accountOpen)window.__accountOpen();
    }).catch(function(){});
  }
  // آخر صفحة كل مادة: «الملاحظات المسجلة» بمحفوظات المادة نفسها.
  [['view-subject-chemistry','كيمياء'],['view-subject-physics','فيزياء'],
   ['view-subject-math','رياضيات'],['view-subject-biology','أحياء'],
   ['view-subject-qudrat','الكفايات اللغوية'],['view-subject-english','إنجليزي']]
  .forEach(function(pair){
    var view=document.getElementById(pair[0]);
    if(!view||view.querySelector('.subject-saved-entry'))return;
    var btn=document.createElement('button');
    btn.type='button';btn.className='subject-saved-entry';
    btn.innerHTML='<strong>الملاحظات المسجلة</strong><span>علاماتك ومراجعاتك ومجموعات '+pair[1]+'</span>';
    btn.addEventListener('click',function(){
      window.__ensureAccount().then(function(){
        if(window.__openSubjectSaved)window.__openSubjectSaved(pair[1]);
      }).catch(function(){});
    });
    view.appendChild(btn);
  });
  ['accountBtn','readyAccountBtn'].forEach(function(id){
    var el=document.getElementById(id);
    if(el)el.addEventListener('click',openAccount);
  });
  var menuAccountBtn=document.getElementById('menuAccountBtn');
  if(menuAccountBtn)menuAccountBtn.addEventListener('click',function(){
    if(location.hash==='#account')showView('account',true);else location.hash='account';
    window.__ensureAccount().then(function(){
      if(window.__renderAccountPage)window.__renderAccountPage();
    }).catch(function(){});
  });
  // صح صغيرة على كل صورة: إضافتها إلى «المهمة» أو إزالتها منها
  document.querySelectorAll('.lesson-image[data-lesson-id]').forEach(function(fig){
    if(fig.querySelector('.fav-check'))return;
    var btn=document.createElement('button');
    btn.type='button';btn.className='fav-check';
    btn.textContent='✓';
    btn.setAttribute('aria-pressed','false');
    btn.setAttribute('aria-label','أضف هذه الصورة إلى المهمة');
    btn.title='المهمة';
    btn.addEventListener('click',function(e){
      e.preventDefault();e.stopPropagation();
      window.__ensureAccount().then(function(){
        if(window.__toggleFavorite)window.__toggleFavorite(fig,btn);
      }).catch(function(){});
    });
    fig.appendChild(btn);
    var actions=fig.querySelector('.lesson-actions');
    if(!actions){
      // صور الكفايات بلا حاوية أزرار: أنشئها وانقل زر المساعد إليها
      // حتى يظهر «احفظ لمجموعة» عليها مثل بقية المواد.
      actions=document.createElement('div');
      actions.className='lesson-actions';
      var ask=fig.querySelector('[data-ask-lesson]');
      if(ask)actions.appendChild(ask);
      fig.appendChild(actions);
    }
    if(!actions.querySelector('.lesson-download')){
      // صور الكفايات ما كان لها زر تنزيل: أنشئه من صورتها الكاملة
      // حتى تُنزّل كصورة مثل بقية الملخصات، وبعلامتها إن عُلّمت.
      var fullImg=fig.querySelector('img[data-full]');
      if(fullImg){
        var dl=document.createElement('a');
        dl.className='lesson-download';
        dl.href=fullImg.getAttribute('data-full');
        var ext=(dl.href.split('?')[0].match(/\.[A-Za-z0-9]+$/)||['.png'])[0];
        dl.download=(fig.getAttribute('data-lesson-title')||'صورة')+ext;
        dl.innerHTML='<svg class="ic" aria-hidden="true"><use href="#i-download"/></svg>تنزيل الصورة';
        actions.insertBefore(dl,actions.firstChild);
      }
    }
    if(!actions.querySelector('.lesson-save-group')){
      var saveBtn=document.createElement('button');
      saveBtn.type='button';saveBtn.className='lesson-ask lesson-save-group';
      saveBtn.textContent='احفظ لمجموعة';
      saveBtn.addEventListener('click',function(e){
        e.preventDefault();e.stopPropagation();
        window.__ensureAccount().then(function(){
          if(window.__saveToListChooser)window.__saveToListChooser({
            key:'lesson:'+fig.getAttribute('data-lesson-id'),kind:'saved',
            title:fig.getAttribute('data-lesson-title')||'صورة',
            place:fig.getAttribute('data-lesson-subject')||'',
            subject:fig.getAttribute('data-lesson-subject')||'',
            lessonId:fig.getAttribute('data-lesson-id'),
            status:'todo',at:Date.now()},saveBtn);
        }).catch(function(){});
      });
      actions.appendChild(saveBtn);
    }
  });
  function accountViewHook(viewId){
    if(viewId==='view-important'||viewId==='view-account'){
      window.__ensureAccount().then(function(){
        if(viewId==='view-important'&&window.__renderImportant)window.__renderImportant();
        if(viewId==='view-account'&&window.__renderAccountPage)window.__renderAccountPage();
      }).catch(function(){});
    }
  }
  viewShownHooks.push(accountViewHook);
  var hasSession=false;
  try{hasSession=!!localStorage.getItem('finalExamAccountToken');}catch(e){}
  if(hasSession){
    // جلسة محفوظة: حمّل الحساب فوراً حتى تظهر صورة الزاوية والصحات
    // بعد تحديث الصفحة دون انتظار ضغط زر الحساب.
    window.__ensureAccount().catch(function(){});
  }
  // رابط مشاركة مجموعة (?share=TOKEN): حمّل الحساب حتى بلا جلسة
  // وافتح المجموعة المشتركة مباشرة.
  var shareToken=null;
  try{shareToken=new URLSearchParams(location.search).get('share');}catch(e){}
  if(shareToken){
    window.__ensureAccount().then(function(){
      if(window.__openShare)window.__openShare(shareToken);
    }).catch(function(){});
  }
  if(initialView)accountViewHook(initialView.id);
})();

// ---------- تنزيل بعلامات الطالب ----------
// ضغطة تنزيل صورة أو PDF مع وجود حساب تمرّ بوحدة كسولة تقرر:
// إن كانت الصورة معلّمة بصح نزلت صورة والعلامة عليها، وإن كان
// في الـPDF دروس معلّمة نزل PDF والعلامات مختومة على صفحاتها،
// وإن ما فيه علامة نزل الأصل كما هو. بدون حساب لا علامات أصلاً
// فيبقى التنزيل الأصلي مباشرة دون تحميل أي كود إضافي.
document.addEventListener('click',function(e){
  if(!e.target.closest||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  var anchor=e.target.closest(
    'a.lesson-download,a[download][href*=".pdf"]');
  if(!anchor||anchor.dataset.markNative)return;
  var hasSession=false;
  try{hasSession=!!localStorage.getItem('finalExamAccountToken');}catch(err){}
  if(!hasSession)return;
  e.preventDefault();
  if(anchor.getAttribute('aria-busy')==='true')return;
  loadScript('assets/js/mark-download.js?v=20261230-physfix1')
    .then(function(){
      if(window.__markDownload)return window.__markDownload(anchor);
    })
    .catch(function(){
      var original=anchor.innerHTML;
      anchor.textContent='ما ضبط التنزيل بعلاماتك، حاول مرة ثانية';
      setTimeout(function(){anchor.innerHTML=original;},2800);
    });
});
