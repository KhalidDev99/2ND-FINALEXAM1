// رابط Cloudflare Worker الوسيط لمساعد الذكاء الاصطناعي.
// سيُملأ هذا الثابت برابط الـ Worker بعد نشره، وبدونه يعرض المساعد رسالة «قيد التجهيز» دون أي طلب شبكة.
// لا يوضع أي مفتاح API أو سر في الموقع إطلاقاً؛ المفتاح يعيش في الـ Worker فقط.
const AI_WORKER_URL = "https://final-exam-ai.oojigamer763.workers.dev";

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
  document.getElementById('themeBtn').textContent=light?'☾ الوضع الداكن':'☀ الوضع الفاتح';
}
try{
  if(localStorage.getItem('finalExamTheme')==='light'){
    document.documentElement.classList.add('light');
    document.getElementById('themeBtn').textContent='☾ الوضع الداكن';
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
  'view-test-qudrat':'assets/banks/kifayat.js',
  'view-test-biology':'assets/banks/ahyaa.js',
  'view-test-physics':'assets/banks/physics.js',
  'view-test-math':'assets/banks/math.js'
};
var TEST_AVAIL={
  'view-test-qudrat':'quizAvail',
  'view-test-biology':'bioQuizAvail',
  'view-test-physics':'physQuizAvail',
  'view-test-math':'mathQuizAvail'
};
function loadQuizFor(viewId){
  var bank=TEST_BANKS[viewId];
  if(!bank)return;
  loadScript(bank).catch(function(){});
  loadScript('assets/js/quiz.js?v=20261226-flower2').catch(function(){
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
var initialView=document.querySelector('.view.active');
if(initialView)loadQuizFor(initialView.id);

// المساعد: يُجهّز بهدوء وقت خمول الصفحة على اتصال جيد حتى تكون أول
// ضغطة فورية، وعلى وضع توفير البيانات أو نت بطيء ينتظر أول ضغطة فعلية
// على زر المساعد أو زر سؤال صورة أو تكبيرها، ثم تُعاد الضغطة نفسها.
var aiLoaded=false;
function ensureAI(){
  return loadScript('assets/js/ai.js?v=20261226-design4').then(function(){aiLoaded=true;});
}
document.addEventListener('click',function(e){
  if(aiLoaded||!e.target.closest)return;
  var target=e.target.closest('#aiFab,[data-ask-lesson],[data-zoom-image]');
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
      var label=fab.lastChild;
      var original=label.textContent;
      label.textContent='تأكد من النت وحاول مرة ثانية';
      setTimeout(function(){
        label.textContent=original;
        delete fab.dataset.busyLabel;
      },2600);
    }
  });
},true);
function prefetchAIWhenIdle(){
  var conn=navigator.connection;
  if(conn&&(conn.saveData||/(^|-)2g$/.test(conn.effectiveType||'')))return;
  if(document.hidden)return;
  ensureAI().catch(function(){});
}
if('requestIdleCallback' in window){
  requestIdleCallback(prefetchAIWhenIdle,{timeout:3500});
}else{
  setTimeout(prefetchAIWhenIdle,1800);
}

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

// ---------- اختبارات الكيمياء من تحضيري (النموذج الرسمي) ----------
// بالنموذج الرسمي الأصفر/الرمادي: ٨ شاملة (نوع أول/ثانٍ، بصور/بدون
// صور) والوحدات السبع كلها بصور وبدون صور، لكل وحدة ٦ نماذج جديدة
// على الأقل بكل قسم (٨٤ نموذج وحدات) زائد النماذج الإضافية الأولى،
// ولكل نموذج ملف أسئلة وملف إجابات. التقسيمة مثل الهيكل الأول:
// نطاق شامل أو الوحدات، ثم بصور أو بدون صور. أفضل ٤ شاملة ظاهرة
// وبقية الشاملة بالخلفية يصلها العشوائي الشامل من قسمه، وأزرار
// الوحدات السبع ظاهرة بكل قسم: تختار وحدة واحدة فيطلع نموذجها
// عشوائياً من نماذجها هي بقسمها، وفيه عشوائي من كل وحدات القسم،
// ولا يتكرر النموذج المفتوح. صفحات الملف معروضة بدقة ٣٠٠dpi واضحة
// جداً، تنزل فيها صفحة صفحة وتكبّر بزر + وبقرص إصبعين وتعلّم
// بالقلم على أي صفحة، والمقارنة تفتح ملف الإجابات بجانب الأسئلة،
// والملفان قابلان للتنزيل PDF.
(function(){
  var work=document.getElementById('chemWork');
  if(!work)return;
  var MODELS=[
    {id:'m4',kind:'images',scope:'all',visible:true, title:'اختبار شامل ٤',sub:'نوع أول · بالصور · شامل الكتاب',q:6,a:6},
    {id:'m8',kind:'images',scope:'all',visible:true, title:'اختبار شامل ٨',sub:'نوع ثانٍ · بالصور · شامل الكتاب',q:4,a:5},
    {id:'u-covalent',kind:'images',scope:'units',unit:'u4',title:'الوحدة ٤ · الروابط التساهمية — نموذج إضافي',sub:'بالصور',q:3,a:3},
    {id:'u-gases',kind:'images',scope:'units',unit:'u7',title:'الوحدة ٧ · الغازات — نموذج إضافي',sub:'بالصور',q:3,a:3},
    {id:'m1',kind:'text',scope:'all',visible:true, title:'اختبار شامل ١',sub:'نوع أول · بدون صور · شامل الكتاب',q:3,a:3},
    {id:'m5',kind:'text',scope:'all',visible:true, title:'اختبار شامل ٥',sub:'نوع ثانٍ · بدون صور · شامل الكتاب',q:3,a:4},
    {id:'m2',kind:'text',scope:'all',visible:false,title:'اختبار شامل ٢',sub:'نوع أول · بدون صور · شامل الكتاب',q:3,a:3},
    {id:'m3',kind:'text',scope:'all',visible:false,title:'اختبار شامل ٣',sub:'نوع أول · بدون صور · شامل الكتاب',q:3,a:3},
    {id:'m6',kind:'text',scope:'all',visible:false,title:'اختبار شامل ٦',sub:'نوع ثانٍ · بدون صور · شامل الكتاب',q:3,a:4},
    {id:'m7',kind:'text',scope:'all',visible:false,title:'اختبار شامل ٧',sub:'نوع ثانٍ · بدون صور · شامل الكتاب',q:3,a:4},
    {id:'u-electrons',kind:'text',scope:'units',unit:'u1',title:'الوحدة ١ · الإلكترونات في الذرات — نموذج إضافي',sub:'بدون صور',q:2,a:2},
    {id:'u-periodic',kind:'text',scope:'units',unit:'u2',title:'الوحدة ٢ · الجدول الدوري والتدرج في خواص العناصر — نموذج إضافي',sub:'بدون صور',q:2,a:2},
    {id:'u-ionic',kind:'text',scope:'units',unit:'u3',title:'الوحدة ٣ · المركبات الأيونية والفلزات — نموذج إضافي',sub:'بدون صور',q:2,a:2},
    {id:'u-calc',kind:'text',scope:'units',unit:'u5',title:'الوحدة ٥ · الحسابات الكيميائية — نموذج إضافي',sub:'بدون صور',q:2,a:2},
    {id:'u-states',kind:'text',scope:'units',unit:'u6',title:'الوحدة ٦ · حالات المادة — نموذج إضافي',sub:'بدون صور',q:2,a:2},
    // نماذج الوحدات الجديدة: ٦ بصور و٦ بدون صور لكل وحدة، كلها بالخلفية
    {id:'u1-i1',kind:'images',scope:'units',unit:'u1',title:'الوحدة ١ · الإلكترونات في الذرات — نموذج ١',sub:'بالصور',q:3,a:3},
    {id:'u1-i2',kind:'images',scope:'units',unit:'u1',title:'الوحدة ١ · الإلكترونات في الذرات — نموذج ٢',sub:'بالصور',q:3,a:3},
    {id:'u1-i3',kind:'images',scope:'units',unit:'u1',title:'الوحدة ١ · الإلكترونات في الذرات — نموذج ٣',sub:'بالصور',q:3,a:3},
    {id:'u1-i4',kind:'images',scope:'units',unit:'u1',title:'الوحدة ١ · الإلكترونات في الذرات — نموذج ٤',sub:'بالصور',q:2,a:2},
    {id:'u1-i5',kind:'images',scope:'units',unit:'u1',title:'الوحدة ١ · الإلكترونات في الذرات — نموذج ٥',sub:'بالصور',q:3,a:3},
    {id:'u1-i6',kind:'images',scope:'units',unit:'u1',title:'الوحدة ١ · الإلكترونات في الذرات — نموذج ٦',sub:'بالصور',q:3,a:3},
    {id:'u1-t1',kind:'text',scope:'units',unit:'u1',title:'الوحدة ١ · الإلكترونات في الذرات — نموذج ١',sub:'بدون صور',q:2,a:2},
    {id:'u1-t2',kind:'text',scope:'units',unit:'u1',title:'الوحدة ١ · الإلكترونات في الذرات — نموذج ٢',sub:'بدون صور',q:2,a:2},
    {id:'u1-t3',kind:'text',scope:'units',unit:'u1',title:'الوحدة ١ · الإلكترونات في الذرات — نموذج ٣',sub:'بدون صور',q:2,a:2},
    {id:'u1-t4',kind:'text',scope:'units',unit:'u1',title:'الوحدة ١ · الإلكترونات في الذرات — نموذج ٤',sub:'بدون صور',q:2,a:2},
    {id:'u1-t5',kind:'text',scope:'units',unit:'u1',title:'الوحدة ١ · الإلكترونات في الذرات — نموذج ٥',sub:'بدون صور',q:2,a:2},
    {id:'u1-t6',kind:'text',scope:'units',unit:'u1',title:'الوحدة ١ · الإلكترونات في الذرات — نموذج ٦',sub:'بدون صور',q:2,a:2},
    {id:'u2-i1',kind:'images',scope:'units',unit:'u2',title:'الوحدة ٢ · الجدول الدوري والتدرج في خواص العناصر — نموذج ١',sub:'بالصور',q:3,a:3},
    {id:'u2-i2',kind:'images',scope:'units',unit:'u2',title:'الوحدة ٢ · الجدول الدوري والتدرج في خواص العناصر — نموذج ٢',sub:'بالصور',q:3,a:3},
    {id:'u2-i3',kind:'images',scope:'units',unit:'u2',title:'الوحدة ٢ · الجدول الدوري والتدرج في خواص العناصر — نموذج ٣',sub:'بالصور',q:3,a:3},
    {id:'u2-i4',kind:'images',scope:'units',unit:'u2',title:'الوحدة ٢ · الجدول الدوري والتدرج في خواص العناصر — نموذج ٤',sub:'بالصور',q:3,a:3},
    {id:'u2-i5',kind:'images',scope:'units',unit:'u2',title:'الوحدة ٢ · الجدول الدوري والتدرج في خواص العناصر — نموذج ٥',sub:'بالصور',q:3,a:3},
    {id:'u2-i7',kind:'images',scope:'units',unit:'u2',title:'الوحدة ٢ · الجدول الدوري والتدرج في خواص العناصر — نموذج ٧',sub:'بالصور',q:3,a:3},
    {id:'u2-t1',kind:'text',scope:'units',unit:'u2',title:'الوحدة ٢ · الجدول الدوري والتدرج في خواص العناصر — نموذج ١',sub:'بدون صور',q:2,a:2},
    {id:'u2-t2',kind:'text',scope:'units',unit:'u2',title:'الوحدة ٢ · الجدول الدوري والتدرج في خواص العناصر — نموذج ٢',sub:'بدون صور',q:2,a:2},
    {id:'u2-t3',kind:'text',scope:'units',unit:'u2',title:'الوحدة ٢ · الجدول الدوري والتدرج في خواص العناصر — نموذج ٣',sub:'بدون صور',q:2,a:2},
    {id:'u2-t4',kind:'text',scope:'units',unit:'u2',title:'الوحدة ٢ · الجدول الدوري والتدرج في خواص العناصر — نموذج ٤',sub:'بدون صور',q:2,a:2},
    {id:'u2-t5',kind:'text',scope:'units',unit:'u2',title:'الوحدة ٢ · الجدول الدوري والتدرج في خواص العناصر — نموذج ٥',sub:'بدون صور',q:2,a:2},
    {id:'u2-t6',kind:'text',scope:'units',unit:'u2',title:'الوحدة ٢ · الجدول الدوري والتدرج في خواص العناصر — نموذج ٦',sub:'بدون صور',q:2,a:2},
    {id:'u3-i1',kind:'images',scope:'units',unit:'u3',title:'الوحدة ٣ · المركبات الأيونية والفلزات — نموذج ١',sub:'بالصور',q:2,a:2},
    {id:'u3-i2',kind:'images',scope:'units',unit:'u3',title:'الوحدة ٣ · المركبات الأيونية والفلزات — نموذج ٢',sub:'بالصور',q:3,a:3},
    {id:'u3-i3',kind:'images',scope:'units',unit:'u3',title:'الوحدة ٣ · المركبات الأيونية والفلزات — نموذج ٣',sub:'بالصور',q:3,a:3},
    {id:'u3-i4',kind:'images',scope:'units',unit:'u3',title:'الوحدة ٣ · المركبات الأيونية والفلزات — نموذج ٤',sub:'بالصور',q:3,a:3},
    {id:'u3-i6',kind:'images',scope:'units',unit:'u3',title:'الوحدة ٣ · المركبات الأيونية والفلزات — نموذج ٦',sub:'بالصور',q:3,a:3},
    {id:'u3-i7',kind:'images',scope:'units',unit:'u3',title:'الوحدة ٣ · المركبات الأيونية والفلزات — نموذج ٧',sub:'بالصور',q:3,a:3},
    {id:'u3-t1',kind:'text',scope:'units',unit:'u3',title:'الوحدة ٣ · المركبات الأيونية والفلزات — نموذج ١',sub:'بدون صور',q:2,a:2},
    {id:'u3-t2',kind:'text',scope:'units',unit:'u3',title:'الوحدة ٣ · المركبات الأيونية والفلزات — نموذج ٢',sub:'بدون صور',q:2,a:2},
    {id:'u3-t3',kind:'text',scope:'units',unit:'u3',title:'الوحدة ٣ · المركبات الأيونية والفلزات — نموذج ٣',sub:'بدون صور',q:2,a:2},
    {id:'u3-t4',kind:'text',scope:'units',unit:'u3',title:'الوحدة ٣ · المركبات الأيونية والفلزات — نموذج ٤',sub:'بدون صور',q:2,a:2},
    {id:'u3-t6',kind:'text',scope:'units',unit:'u3',title:'الوحدة ٣ · المركبات الأيونية والفلزات — نموذج ٦',sub:'بدون صور',q:2,a:2},
    {id:'u3-t7',kind:'text',scope:'units',unit:'u3',title:'الوحدة ٣ · المركبات الأيونية والفلزات — نموذج ٧',sub:'بدون صور',q:2,a:2},
    {id:'u4-i1',kind:'images',scope:'units',unit:'u4',title:'الوحدة ٤ · الروابط التساهمية — نموذج ١',sub:'بالصور',q:2,a:2},
    {id:'u4-i3',kind:'images',scope:'units',unit:'u4',title:'الوحدة ٤ · الروابط التساهمية — نموذج ٣',sub:'بالصور',q:3,a:3},
    {id:'u4-i5',kind:'images',scope:'units',unit:'u4',title:'الوحدة ٤ · الروابط التساهمية — نموذج ٥',sub:'بالصور',q:2,a:2},
    {id:'u4-i6',kind:'images',scope:'units',unit:'u4',title:'الوحدة ٤ · الروابط التساهمية — نموذج ٦',sub:'بالصور',q:3,a:3},
    {id:'u4-i8',kind:'images',scope:'units',unit:'u4',title:'الوحدة ٤ · الروابط التساهمية — نموذج ٨',sub:'بالصور',q:2,a:2},
    {id:'u4-i9',kind:'images',scope:'units',unit:'u4',title:'الوحدة ٤ · الروابط التساهمية — نموذج ٩',sub:'بالصور',q:3,a:3},
    {id:'u4-t5',kind:'text',scope:'units',unit:'u4',title:'الوحدة ٤ · الروابط التساهمية — نموذج ٥',sub:'بدون صور',q:2,a:2},
    {id:'u4-t10',kind:'text',scope:'units',unit:'u4',title:'الوحدة ٤ · الروابط التساهمية — نموذج ١٠',sub:'بدون صور',q:2,a:2},
    {id:'u4-t11',kind:'text',scope:'units',unit:'u4',title:'الوحدة ٤ · الروابط التساهمية — نموذج ١١',sub:'بدون صور',q:2,a:2},
    {id:'u4-t12',kind:'text',scope:'units',unit:'u4',title:'الوحدة ٤ · الروابط التساهمية — نموذج ١٢',sub:'بدون صور',q:2,a:2},
    {id:'u4-t14',kind:'text',scope:'units',unit:'u4',title:'الوحدة ٤ · الروابط التساهمية — نموذج ١٤',sub:'بدون صور',q:2,a:2},
    {id:'u4-t18',kind:'text',scope:'units',unit:'u4',title:'الوحدة ٤ · الروابط التساهمية — نموذج ١٨',sub:'بدون صور',q:2,a:2},
    {id:'u5-i8',kind:'images',scope:'units',unit:'u5',title:'الوحدة ٥ · الحسابات الكيميائية — نموذج ٨',sub:'بالصور',q:3,a:3},
    {id:'u5-i9',kind:'images',scope:'units',unit:'u5',title:'الوحدة ٥ · الحسابات الكيميائية — نموذج ٩',sub:'بالصور',q:3,a:3},
    {id:'u5-i10',kind:'images',scope:'units',unit:'u5',title:'الوحدة ٥ · الحسابات الكيميائية — نموذج ١٠',sub:'بالصور',q:2,a:2},
    {id:'u5-i11',kind:'images',scope:'units',unit:'u5',title:'الوحدة ٥ · الحسابات الكيميائية — نموذج ١١',sub:'بالصور',q:3,a:3},
    {id:'u5-i12',kind:'images',scope:'units',unit:'u5',title:'الوحدة ٥ · الحسابات الكيميائية — نموذج ١٢',sub:'بالصور',q:3,a:3},
    {id:'u5-i13',kind:'images',scope:'units',unit:'u5',title:'الوحدة ٥ · الحسابات الكيميائية — نموذج ١٣',sub:'بالصور',q:2,a:2},
    {id:'u5-t1',kind:'text',scope:'units',unit:'u5',title:'الوحدة ٥ · الحسابات الكيميائية — نموذج ١',sub:'بدون صور',q:2,a:2},
    {id:'u5-t2',kind:'text',scope:'units',unit:'u5',title:'الوحدة ٥ · الحسابات الكيميائية — نموذج ٢',sub:'بدون صور',q:2,a:2},
    {id:'u5-t3',kind:'text',scope:'units',unit:'u5',title:'الوحدة ٥ · الحسابات الكيميائية — نموذج ٣',sub:'بدون صور',q:2,a:2},
    {id:'u5-t4',kind:'text',scope:'units',unit:'u5',title:'الوحدة ٥ · الحسابات الكيميائية — نموذج ٤',sub:'بدون صور',q:2,a:2},
    {id:'u5-t5',kind:'text',scope:'units',unit:'u5',title:'الوحدة ٥ · الحسابات الكيميائية — نموذج ٥',sub:'بدون صور',q:2,a:2},
    {id:'u5-t6',kind:'text',scope:'units',unit:'u5',title:'الوحدة ٥ · الحسابات الكيميائية — نموذج ٦',sub:'بدون صور',q:2,a:2},
    {id:'u6-i1',kind:'images',scope:'units',unit:'u6',title:'الوحدة ٦ · حالات المادة — نموذج ١',sub:'بالصور',q:3,a:3},
    {id:'u6-i2',kind:'images',scope:'units',unit:'u6',title:'الوحدة ٦ · حالات المادة — نموذج ٢',sub:'بالصور',q:3,a:3},
    {id:'u6-i3',kind:'images',scope:'units',unit:'u6',title:'الوحدة ٦ · حالات المادة — نموذج ٣',sub:'بالصور',q:3,a:3},
    {id:'u6-i4',kind:'images',scope:'units',unit:'u6',title:'الوحدة ٦ · حالات المادة — نموذج ٤',sub:'بالصور',q:3,a:3},
    {id:'u6-i5',kind:'images',scope:'units',unit:'u6',title:'الوحدة ٦ · حالات المادة — نموذج ٥',sub:'بالصور',q:3,a:3},
    {id:'u6-i6',kind:'images',scope:'units',unit:'u6',title:'الوحدة ٦ · حالات المادة — نموذج ٦',sub:'بالصور',q:3,a:3},
    {id:'u6-t1',kind:'text',scope:'units',unit:'u6',title:'الوحدة ٦ · حالات المادة — نموذج ١',sub:'بدون صور',q:2,a:2},
    {id:'u6-t2',kind:'text',scope:'units',unit:'u6',title:'الوحدة ٦ · حالات المادة — نموذج ٢',sub:'بدون صور',q:2,a:2},
    {id:'u6-t3',kind:'text',scope:'units',unit:'u6',title:'الوحدة ٦ · حالات المادة — نموذج ٣',sub:'بدون صور',q:2,a:2},
    {id:'u6-t4',kind:'text',scope:'units',unit:'u6',title:'الوحدة ٦ · حالات المادة — نموذج ٤',sub:'بدون صور',q:2,a:2},
    {id:'u6-t5',kind:'text',scope:'units',unit:'u6',title:'الوحدة ٦ · حالات المادة — نموذج ٥',sub:'بدون صور',q:2,a:2},
    {id:'u6-t6',kind:'text',scope:'units',unit:'u6',title:'الوحدة ٦ · حالات المادة — نموذج ٦',sub:'بدون صور',q:2,a:2},
    {id:'u7-i1',kind:'images',scope:'units',unit:'u7',title:'الوحدة ٧ · الغازات — نموذج ١',sub:'بالصور',q:3,a:3},
    {id:'u7-i2',kind:'images',scope:'units',unit:'u7',title:'الوحدة ٧ · الغازات — نموذج ٢',sub:'بالصور',q:4,a:4},
    {id:'u7-i3',kind:'images',scope:'units',unit:'u7',title:'الوحدة ٧ · الغازات — نموذج ٣',sub:'بالصور',q:3,a:3},
    {id:'u7-i4',kind:'images',scope:'units',unit:'u7',title:'الوحدة ٧ · الغازات — نموذج ٤',sub:'بالصور',q:3,a:3},
    {id:'u7-i5',kind:'images',scope:'units',unit:'u7',title:'الوحدة ٧ · الغازات — نموذج ٥',sub:'بالصور',q:3,a:3},
    {id:'u7-i6',kind:'images',scope:'units',unit:'u7',title:'الوحدة ٧ · الغازات — نموذج ٦',sub:'بالصور',q:3,a:3},
    {id:'u7-t1',kind:'text',scope:'units',unit:'u7',title:'الوحدة ٧ · الغازات — نموذج ١',sub:'بدون صور',q:2,a:2},
    {id:'u7-t2',kind:'text',scope:'units',unit:'u7',title:'الوحدة ٧ · الغازات — نموذج ٢',sub:'بدون صور',q:2,a:2},
    {id:'u7-t3',kind:'text',scope:'units',unit:'u7',title:'الوحدة ٧ · الغازات — نموذج ٣',sub:'بدون صور',q:2,a:2},
    {id:'u7-t4',kind:'text',scope:'units',unit:'u7',title:'الوحدة ٧ · الغازات — نموذج ٤',sub:'بدون صور',q:2,a:2},
    {id:'u7-t5',kind:'text',scope:'units',unit:'u7',title:'الوحدة ٧ · الغازات — نموذج ٥',sub:'بدون صور',q:2,a:2},
    {id:'u7-t6',kind:'text',scope:'units',unit:'u7',title:'الوحدة ٧ · الغازات — نموذج ٦',sub:'بدون صور',q:2,a:2}
  ];
  function arNum(n){return String(n).replace(/[0-9]/g,function(d){return '٠١٢٣٤٥٦٧٨٩'[d];});}
  var file=document.getElementById('chemFile');
  var inner=document.getElementById('chemZoomInner');
  var answersPane=document.getElementById('chemAnswersPane');
  var answersFile=document.getElementById('chemAnswersFile');
  var answersInner=document.getElementById('chemAnswersInner');
  var panes=document.getElementById('chemPanes');
  var questionsTitle=document.getElementById('chemQuestionsTitle');
  var title=document.getElementById('chemWorkTitle');
  var meta=document.getElementById('chemWorkMeta');
  var scrollBtn=document.getElementById('chemScroll');
  var penBtn=document.getElementById('chemPen');
  var eraserBtn=document.getElementById('chemEraser');
  var zoomLevel=document.getElementById('chemZoomLevel');
  var compareBtn=document.getElementById('chemCompare');
  var current=null,answersBuiltFor=null;

  // نطاق الاختبار: شامل أو الوحدات، ويبدّل محتوى لوحتي بصور وبدون
  // صور معاً حتى لو كانت إحداهما مفتوحة
  var scopeBtns=document.querySelectorAll('[data-chem-scope]');
  var scopePanels=document.querySelectorAll('[data-chem-scope-panel]');
  scopeBtns.forEach(function(b){
    b.addEventListener('click',function(){
      var scope=b.getAttribute('data-chem-scope');
      scopeBtns.forEach(function(o){
        o.setAttribute('aria-pressed',o===b?'true':'false');
      });
      scopePanels.forEach(function(p){
        p.hidden=p.getAttribute('data-chem-scope-panel')!==scope;
      });
    });
  });

  // قسما بصور / بدون صور: بطاقة تفتح لوحتها وتغلق الثانية
  var kinds=[
    {btn:document.getElementById('chemKindImages'),panel:document.getElementById('chemPanelImages')},
    {btn:document.getElementById('chemKindText'),panel:document.getElementById('chemPanelText')}
  ];
  kinds.forEach(function(k){
    k.btn.addEventListener('click',function(){
      var open=k.panel.hidden;
      kinds.forEach(function(o){
        o.panel.hidden=true;
        o.btn.setAttribute('aria-expanded','false');
      });
      if(open){
        k.panel.hidden=false;
        k.btn.setAttribute('aria-expanded','true');
        k.panel.scrollIntoView({behavior:'smooth',block:'nearest'});
      }
    });
  });

  // الظاهرة: أفضل ٤ شاملة في لوحة الشامل، وأزرار الوحدات السبع في
  // لوحة الوحدات بكل قسم. ضغط الوحدة يطلع نموذجاً عشوائياً من
  // نماذجها هي بقسمها (بصور أو بدون صور)، ولا يكرر المفتوح.
  var slotBtns=[];
  function addSlot(box,titleText,smallText,onClick,match){
    var b=document.createElement('button');
    b.type='button';b.className='chem-slot';b.setAttribute('aria-pressed','false');
    var strong=document.createElement('strong');strong.textContent=titleText;
    var small=document.createElement('small');small.textContent=smallText;
    b.appendChild(strong);b.appendChild(small);
    b.addEventListener('click',onClick);
    box.appendChild(b);
    slotBtns.push({btn:b,match:match});
  }
  function pickRandom(pool){
    var fresh=pool.filter(function(m){return m!==current;});
    var from=fresh.length?fresh:pool;
    return from[Math.floor(Math.random()*from.length)];
  }
  MODELS.filter(function(m){return m.visible;}).forEach(function(m){
    var box=document.getElementById(m.kind==='images'?'chemSlotsImages':'chemSlotsText');
    addSlot(box,m.title,m.sub+' · '+arNum(m.q)+' صفحات',
      function(){openModel(m);},
      function(x){return x.id===m.id;});
  });
  var UNITS=[
    {id:'u1',title:'الوحدة ١ · الإلكترونات في الذرات'},
    {id:'u2',title:'الوحدة ٢ · الجدول الدوري والتدرج في خواص العناصر'},
    {id:'u3',title:'الوحدة ٣ · المركبات الأيونية والفلزات'},
    {id:'u4',title:'الوحدة ٤ · الروابط التساهمية'},
    {id:'u5',title:'الوحدة ٥ · الحسابات الكيميائية'},
    {id:'u6',title:'الوحدة ٦ · حالات المادة'},
    {id:'u7',title:'الوحدة ٧ · الغازات'}
  ];
  ['images','text'].forEach(function(kind){
    var box=document.getElementById(kind==='images'?'chemUnitsImages':'chemUnitsText');
    UNITS.forEach(function(u){
      var pool=MODELS.filter(function(m){
        return m.scope==='units'&&m.kind===kind&&m.unit===u.id;
      });
      addSlot(box,u.title,
        (kind==='images'?'بالصور':'بدون صور')+' · '+arNum(pool.length)+' نماذج عشوائية',
        function(){openModel(pickRandom(pool));},
        function(x){return x.scope==='units'&&x.kind===kind&&x.unit===u.id;});
    });
  });
  // الاختيار العشوائي على حسب النطاق والقسم: شامل من كل الشاملة
  // (الظاهرة والخلفية)، أو من كل وحدات القسم، ولا يكرر المفتوح
  document.querySelectorAll('[data-chem-random]').forEach(function(b){
    b.addEventListener('click',function(){
      var parts=b.getAttribute('data-chem-random').split(':');
      var pool=MODELS.filter(function(m){
        return m.kind===parts[0]&&m.scope===parts[1];
      });
      openModel(pickRandom(pool));
    });
  });

  function buildPages(box,model,which,withCanvas){
    box.textContent='';
    var count=which==='q'?model.q:model.a;
    for(var i=1;i<=count;i++){
      var page=document.createElement('section');
      page.className='chem-page';
      page.setAttribute('aria-label',(which==='q'?'صفحة الأسئلة ':'صفحة الإجابات ')+arNum(i)+' من '+arNum(count));
      var img=document.createElement('img');
      img.src='assets/chem/pages/'+model.id+'-'+which+i+'.webp';
      img.alt=model.title+' — '+(which==='q'?'الأسئلة':'الإجابات')+'، صفحة '+arNum(i);
      img.width=2481;img.height=3508;
      if(i>1)img.loading='lazy';
      img.decoding='async';
      img.draggable=false;
      page.appendChild(img);
      if(withCanvas){
        var canvas=document.createElement('canvas');
        canvas.className='chem-canvas';
        canvas.width=1860;canvas.height=2631;
        canvas.setAttribute('aria-label','مساحة التأشير والحل بالقلم على الصفحة '+arNum(i));
        page.appendChild(canvas);
      }
      var num=document.createElement('span');
      num.className='chem-page-num';num.textContent=arNum(i)+' / '+arNum(count);
      page.appendChild(num);
      box.appendChild(page);
    }
  }

  function openModel(model){
    current=model;
    slotBtns.forEach(function(s){
      s.btn.setAttribute('aria-pressed',s.match(model)?'true':'false');
    });
    title.textContent=model.title;
    meta.textContent=model.sub+' · '+arNum(model.q)+' صفحات';
    document.getElementById('chemDownloadQ').href='assets/chem/'+model.id+'-q.pdf';
    document.getElementById('chemDownloadA').href='assets/chem/'+model.id+'-a.pdf';
    buildPages(inner,model,'q',true);
    answersBuiltFor=null;
    answersInner.textContent='';
    setCompare(false);
    work.hidden=false;
    setTool('scroll');
    zoom=1;
    requestAnimationFrame(function(){
      applyZoom();
      file.scrollTop=0;file.scrollLeft=0;
      work.scrollIntoView({behavior:'smooth',block:'start'});
    });
  }

  // المقارنة: ملف الإجابات بجانب الأسئلة (وتحته على الجوال)،
  // ويُبنى عند أول فتح حتى لا تُحمّل صفحاته قبل الحاجة
  function setCompare(on){
    compareBtn.setAttribute('aria-pressed',on?'true':'false');
    answersPane.hidden=!on;
    questionsTitle.hidden=!on;
    panes.classList.toggle('comparing',on);
    if(on&&current&&answersBuiltFor!==current.id){
      buildPages(answersInner,current,'a',false);
      answersBuiltFor=current.id;
    }
    if(!work.hidden){
      requestAnimationFrame(function(){
        applyZoom();
        if(on){answersFile.scrollTop=0;answersFile.scrollLeft=0;}
      });
    }
  }
  compareBtn.addEventListener('click',function(){
    setCompare(answersPane.hidden);
    if(!answersPane.hidden&&window.innerWidth<900){
      answersPane.scrollIntoView({behavior:'smooth',block:'start'});
    }
  });

  // التكبير: من ٥٠٪ إلى ٣٠٠٪، وعرض الصفحة يرجع ١٠٠٪،
  // ويسري على الأسئلة والإجابات معاً حتى تبقى المقارنة متوازية
  var zoom=1,MIN_ZOOM=0.5,MAX_ZOOM=3;
  function baseWidth(f){
    return Math.max(220,Math.min(f.clientWidth-28,820));
  }
  function applyZoom(anchorFile,anchorX,anchorY){
    var f=anchorFile||file;
    var box=f===file?inner:answersInner;
    var oldW=box.offsetWidth||baseWidth(f);
    var oldH=box.offsetHeight||oldW*297/210;
    var cx=(anchorX==null?f.clientWidth/2:anchorX);
    var cy=(anchorY==null?f.clientHeight/2:anchorY);
    var ratioX=oldW?(f.scrollLeft+cx)/oldW:0.5;
    var ratioY=oldH?(f.scrollTop+cy)/oldH:0;
    inner.style.width=Math.round(baseWidth(file)*zoom)+'px';
    answersInner.style.width=Math.round(baseWidth(answersFile)*zoom)+'px';
    zoomLevel.textContent=arNum(Math.round(zoom*100))+'٪';
    f.scrollLeft=ratioX*box.offsetWidth-cx;
    f.scrollTop=ratioY*box.offsetHeight-cy;
  }
  function setZoom(z,anchorFile,anchorX,anchorY){
    zoom=Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,z));
    applyZoom(anchorFile,anchorX,anchorY);
  }
  document.getElementById('chemZoomIn').addEventListener('click',function(){setZoom(zoom*1.25);});
  document.getElementById('chemZoomOut').addEventListener('click',function(){setZoom(zoom/1.25);});
  document.getElementById('chemZoomFit').addEventListener('click',function(){setZoom(1);});
  zoomLevel.addEventListener('click',function(){setZoom(1);});
  [file,answersFile].forEach(function(f){
    f.addEventListener('wheel',function(e){
      if(!e.ctrlKey)return;
      e.preventDefault();
      var r=f.getBoundingClientRect();
      setZoom(zoom*(e.deltaY<0?1.12:1/1.12),f,e.clientX-r.left,e.clientY-r.top);
    },{passive:false});
  });
  window.addEventListener('resize',function(){if(!work.hidden)applyZoom();});

  // الأدوات: تمرير / قلم / ممحاة
  var tool='scroll';
  function setTool(t){
    tool=t;
    file.setAttribute('data-tool',t);
    scrollBtn.setAttribute('aria-pressed',t==='scroll'?'true':'false');
    penBtn.setAttribute('aria-pressed',t==='pen'?'true':'false');
    eraserBtn.setAttribute('aria-pressed',t==='eraser'?'true':'false');
  }
  scrollBtn.addEventListener('click',function(){setTool('scroll');});
  penBtn.addEventListener('click',function(){setTool('pen');});
  eraserBtn.addEventListener('click',function(){setTool('eraser');});
  document.getElementById('chemClear').addEventListener('click',function(){
    inner.querySelectorAll('.chem-canvas').forEach(function(c){
      c.getContext('2d').clearRect(0,0,c.width,c.height);
    });
  });

  // القلم: خط عريض باين بلون أزرق قوي يفرق عن الأصفر والرمادي
  // الرسمي، على لوحة عالية الدقة فلا يغبش مهما كبّرت، ويعمل على
  // كل صفحة. اللمسة الواحدة تترك علامة واضحة لاختيار الإجابة.
  var drawing=false,last=null,mid=null,drawCanvas=null;
  function pos(canvas,e){
    var r=canvas.getBoundingClientRect();
    return{x:(e.clientX-r.left)*canvas.width/r.width,
           y:(e.clientY-r.top)*canvas.height/r.height};
  }
  function styleCtx(ctx){
    ctx.globalCompositeOperation=tool==='eraser'?'destination-out':'source-over';
    ctx.strokeStyle='#1746c8';
    ctx.fillStyle='#1746c8';
    ctx.lineWidth=tool==='eraser'?110:17;
    ctx.lineCap='round';ctx.lineJoin='round';
  }
  inner.addEventListener('pointerdown',function(e){
    var canvas=e.target.closest?e.target.closest('.chem-canvas'):null;
    if(!canvas||tool==='scroll'||pinching)return;
    drawing=true;drawCanvas=canvas;last=pos(canvas,e);mid=last;
    canvas.setPointerCapture(e.pointerId);
    var ctx=canvas.getContext('2d');
    styleCtx(ctx);
    ctx.beginPath();
    ctx.arc(last.x,last.y,ctx.lineWidth/2,0,Math.PI*2);
    ctx.fill();
    e.preventDefault();
  });
  inner.addEventListener('pointermove',function(e){
    if(!drawing||pinching||!drawCanvas)return;
    var p=pos(drawCanvas,e);
    var m={x:(last.x+p.x)/2,y:(last.y+p.y)/2};
    var ctx=drawCanvas.getContext('2d');
    styleCtx(ctx);
    ctx.beginPath();ctx.moveTo(mid.x,mid.y);
    ctx.quadraticCurveTo(last.x,last.y,m.x,m.y);ctx.stroke();
    last=p;mid=m;
    e.preventDefault();
  });
  ['pointerup','pointercancel'].forEach(function(ev){
    inner.addEventListener(ev,function(){drawing=false;last=null;mid=null;drawCanvas=null;});
  });

  // قرص إصبعين للتكبير والتصغير مثل أدوبي، بأي أداة وفي أي ملف
  var pointers={},pinching=false,pinchDist=0,pinchZoom=1,pinchFile=null;
  [file,answersFile].forEach(function(f){
    f.addEventListener('pointerdown',function(e){
      pointers[e.pointerId]={x:e.clientX,y:e.clientY};
      var ids=Object.keys(pointers);
      if(ids.length===2){
        pinching=true;drawing=false;pinchFile=f;
        var a=pointers[ids[0]],b=pointers[ids[1]];
        pinchDist=Math.hypot(a.x-b.x,a.y-b.y)||1;
        pinchZoom=zoom;
      }
    });
    f.addEventListener('pointermove',function(e){
      if(!pointers[e.pointerId])return;
      pointers[e.pointerId]={x:e.clientX,y:e.clientY};
      var ids=Object.keys(pointers);
      if(pinching&&ids.length===2&&pinchFile===f){
        var a=pointers[ids[0]],b=pointers[ids[1]];
        var d=Math.hypot(a.x-b.x,a.y-b.y)||1;
        var r=f.getBoundingClientRect();
        setZoom(pinchZoom*d/pinchDist,f,(a.x+b.x)/2-r.left,(a.y+b.y)/2-r.top);
        e.preventDefault();
      }
    });
    ['pointerup','pointercancel'].forEach(function(ev){
      f.addEventListener(ev,function(e){
        delete pointers[e.pointerId];
        if(Object.keys(pointers).length<2)pinching=false;
      });
    });
  });
})();
