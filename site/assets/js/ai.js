// مساعد الذكاء الاصطناعي وعارض تكبير الصور.
// ملف مستقل يُحمّل كسولاً: عند خمول الصفحة على اتصال جيد، أو عند أول
// ضغطة على زر المساعد أو زر سؤال أو صورة، حتى تفتح الرئيسية خفيفة.
// ---------- مساعد الذكاء الاصطناعي ----------
// الواجهة تكلّم Cloudflare Worker الوسيط فقط، ولا تكلّم Gemini مباشرة من المتصفح.
(function(){
  var fab=document.getElementById('aiFab');
  var panel=document.getElementById('aiPanel');
  var messages=document.getElementById('aiMessages');
  var form=document.getElementById('aiForm');
  var input=document.getElementById('aiInput');
  var sendBtn=document.getElementById('aiSend');
  var newBtn=document.getElementById('aiNew');
  var closeBtn=document.getElementById('aiClose');
  var subjectEl=document.getElementById('aiSubject');
  var countEl=document.getElementById('aiCount');
  var MAX_LEN=1000;
  var busy=false;
  var controller=null;
  var generation=0; // يزيد مع كل محادثة جديدة لإلغاء أي محاولة جارية
  var WELCOME='أهلاً فيك! اسألني عن أي درس أو سؤال في الصورة، وإذا ما وضحت إجابتي قل لي «اشرح أدق» وأكمل معك، أو اسأل عن سؤال ثانٍ.';
  // تعليمة أسلوب تُرسل مع كل سؤال: إجابة مختصرة لا تُملّ الطالب،
  // الخلاصة أولاً ثم الضروري فقط، مع بقاء القانون والوحدات وخطوات الحل.
  var STYLE_CONTEXT='تعليمة أسلوب من واجهة الموقع: أجب باختصار ووضوح، '+
    'الخلاصة أولاً ثم النقاط الضرورية فقط، دون حشو أو تكرار أو مقدمات '+
    'طويلة، في نحو ٨٠ كلمة غالباً ما لم تتطلب المسألة خطوات أكثر. '+
    'حافظ على القانون والوحدات وخطوات الحل اللازمة، ولا تختصر ما يلزم فهمه. '+
    'والكسور اكتبها بالشكل الواضح حق الكتاب: بسط فوق مقام داخل المعادلة '+
    '(مثل \\frac{W}{t})، لا بالشكل الخطي ÷ أو الشرطة وحدها.';
  // سياق المحادثة: آخر أسئلة الطالب وأجوبة المساعد في نفس الجلسة
  // تُرسل مع كل سؤال جديد، حتى يفهم المساعد المتابعة على جوابه
  // («كيف؟ اشرح أدق») والسؤال عن سؤال مختلف في الصورة أو عن شيء
  // ثانٍ، بدل أن يصل كل سؤال وحده فيقول ما في سؤال بهذا الشيء.
  // ذاكرة فقط لا تُحفظ، وتُمسح مع «محادثة جديدة»، ومحدودة العدد
  // والطول حتى يبقى الموقع خفيفاً.
  var chatTurns=[]; // [{q,a}] الأحدث آخراً
  var lastTopicContext=''; // سياق الصورة/النموذج/النشاط لآخر جواب ناجح
  var lastLessonId=''; // صورة آخر جواب، ليعاد سياقها عند المتابعة
  var lastImageUrl=''; // رابط الصورة الأصلية الكاملة لآخر جواب
  var lastSubject=''; // مادة آخر جواب

  // الصورة الحالية من صور الدروس: لكل صورة كود lesson_id ثابت يرسله
  // المساعد مع السؤال ليعرف الـ Worker ملخص أي صورة يقرأ، ومعه image_url
  // رابط الصورة الأصلية الكاملة (img[data-full]) مطلقاً ليحلّلها الذكاء
  // كاملة كما هي. إرسال الرابط وحده خفيف على الصفحة؛ الـ Worker هو من
  // يجلب الصورة، فلا تُرفع ولا تُضغط من جهاز الطالب. الصورة الحالية
  // هي الظاهرة أكثر على الشاشة، أو التي ضغط الطالب زر السؤال تحتها،
  // وتثبت ما دامت لوحة المساعد مفتوحة حتى لا تتغير أثناء الكتابة.
  var selectedLesson=null;
  var lessonLocked=false;
  var lightbox=document.getElementById('imageLightbox');

  function activeLessonFigures(){
    var active=document.querySelector('.view.active');
    if(!active)return [];
    return Array.prototype.slice.call(active.querySelectorAll('[data-lesson-id]'));
  }
  function currentLessonFigure(){
    var figures=activeLessonFigures();
    if(!figures.length)return null;
    if(selectedLesson&&figures.indexOf(selectedLesson)!==-1)return selectedLesson;
    return figures[0];
  }
  function currentLessonId(){
    var figure=currentLessonFigure();
    return figure?figure.getAttribute('data-lesson-id'):'';
  }
  // رابط الصورة الأصلية الكاملة مطلقاً من img[data-full] داخل الصورة
  // الحالية؛ النسبي وحده لا يكفي الـ Worker لجلبها من خارج الموقع.
  function figureImageUrl(figure){
    if(!figure)return '';
    var img=figure.querySelector('img[data-full]');
    var full=img?img.getAttribute('data-full'):'';
    if(!full)return '';
    try{return new URL(full,document.baseURI).href;}
    catch(e){return '';}
  }
  function currentImageUrl(){
    return figureImageUrl(currentLessonFigure());
  }
  function setSelectedLesson(figure,lock){
    if(lock)lessonLocked=true;
    if(selectedLesson===figure){refreshSubject();return;}
    selectedLesson=figure||null;
    document.querySelectorAll('[data-lesson-id]').forEach(function(item){
      item.classList.toggle('is-current',item===selectedLesson);
    });
    refreshSubject();
  }
  function syncLessonWithView(){
    lessonLocked=false;
    var figures=activeLessonFigures();
    setSelectedLesson(figures.length?figures[0]:null,false);
    if(!panel.hidden&&figures.length)lessonLocked=true;
    refreshSubject();
  }
  var lessonScrollTicking=false;
  // force=true عند فتح المساعد أو إغلاقه لاختيار الأظهر فوراً،
  // وأثناء التمرير نشترط تفوقاً واضحاً حتى لا تتبدل الصورة الحالية
  // ذهاباً وإياباً عند الحد الفاصل بين صورتين فتهتز الصفحة.
  function updateVisibleLesson(force){
    lessonScrollTicking=false;
    if(lessonLocked||!panel.hidden||(lightbox&&!lightbox.hidden))return;
    var figures=activeLessonFigures();
    if(!figures.length)return;
    var viewport=window.innerHeight||0;
    // الصورة الحالية هي الأقرب لوسط الشاشة؛ بهذا تصل الشارة لآخر صورة
    // عند نهاية الصفحة حتى لو كانت الصورة التي قبلها ظاهرة كاملة أيضاً.
    var best=null,bestScore=-Infinity,currentScore=-Infinity;
    figures.forEach(function(figure){
      var rect=figure.getBoundingClientRect();
      if(rect.bottom<=0||rect.top>=viewport)return;
      var score=-Math.abs((rect.top+rect.bottom)/2-viewport/2);
      if(figure===selectedLesson)currentScore=score;
      if(score>bestScore){bestScore=score;best=figure;}
    });
    if(!best||best===selectedLesson)return;
    if(!force&&currentScore>-Infinity&&bestScore<currentScore+30)return;
    setSelectedLesson(best,false);
  }
  window.addEventListener('scroll',function(){
    if(lessonScrollTicking)return;
    lessonScrollTicking=true;
    if(window.requestAnimationFrame)requestAnimationFrame(updateVisibleLesson);
    else updateVisibleLesson();
  },{passive:true});
  window.addEventListener('resize',updateVisibleLesson);

  function readyState(){
    var active=document.querySelector('.view.active');
    if(!active||active.id!=='view-subject-chemistry-ready-solve')return null;
    return window.__readyExamState||null;
  }
  function currentSubject(){
    var ready=readyState();
    if(ready)return 'كيمياء · اختبار جاهز · '+ready.modelName+
      (ready.answersShown?' (محلول)':' (غير محلول)');
    var figure=currentLessonFigure();
    if(figure)return figure.getAttribute('data-lesson-subject')+' · '+figure.getAttribute('data-lesson-title');
    var active=document.querySelector('.view.active');
    if(!active||active.id==='view-home')return 'عام';
    var title=(active.dataset.title||'').replace(/\s*·\s*الاختبار النهائي\s*$/,'').trim();
    if(title)return title;
    var heading=active.querySelector('h1');
    return heading?heading.textContent.trim():'عام';
  }
  function refreshSubject(){subjectEl.textContent=currentSubject();}
  window.addEventListener('hashchange',syncLessonWithView);

  // --- عارض إجابات المساعد ---
  // كل مزود (Gemini أو Claude أو ChatGPT أو Workers AI...) يرد بصيغة مختلفة:
  // Markdown وLaTeX كاملة أو ناقصة، معادلة وسط السطر أو بدونه محددات.
  // مهمة هذا العارض أن لا يرى الطالب أبداً ** أو $$ أو $ أو \( أو \[ أو
  // أوامر بسلاش مثل \times و\frac و\pi، بل قانوناً مرتباً: عريضاً للعنوان،
  // والمعادلة برموز مقروءة (× π √ كسر مرسوم أسس) داخل صندوق أنيق.
  // الأمان أولاً: نهرب HTML من الإجابة قبل أي تنسيق، فلا تُنفَّذ أي وسوم منها،
  // والوسوم الوحيدة في الناتج هي التي نبنيها نحن هنا.
  function escapeHtml(s){
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;')
      .replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }

  var MATH_SYMBOLS={
    pi:'π',times:'×',cdot:'·',div:'÷',pm:'±',mp:'∓',leq:'≤',le:'≤',
    geq:'≥',ge:'≥',neq:'≠',ne:'≠',approx:'≈',simeq:'≃',cong:'≅',
    infty:'∞',alpha:'α',beta:'β',gamma:'γ',Gamma:'Γ',delta:'δ',
    Delta:'Δ',theta:'θ',Theta:'Θ',lambda:'λ',mu:'μ',omega:'ω',
    Omega:'Ω',phi:'φ',Phi:'Φ',rho:'ρ',sigma:'σ',Sigma:'Σ',tau:'τ',
    epsilon:'ε',varepsilon:'ε',eta:'η',kappa:'κ',nu:'ν',xi:'ξ',
    Xi:'Ξ',zeta:'ζ',psi:'ψ',Psi:'Ψ',chi:'χ',upsilon:'υ',iota:'ι',
    circ:'°',degree:'°',rightarrow:'→',leftarrow:'←',
    leftrightarrow:'↔',Rightarrow:'⇒',Leftarrow:'⇐',Leftrightarrow:'⇔',
    to:'→',gets:'←',mapsto:'↦',longrightarrow:'⟶',implies:'⟹',
    iff:'⟺',sum:'∑',prod:'∏',int:'∫',oint:'∮',partial:'∂',nabla:'∇',
    in:'∈',notin:'∉',subset:'⊂',subseteq:'⊆',supset:'⊃',supseteq:'⊇',
    cup:'∪',cap:'∩',angle:'∠',triangle:'△',perp:'⊥',parallel:'∥',
    mid:'∣',therefore:'∴',because:'∵',propto:'∝',sim:'~',equiv:'≡',
    ll:'≪',gg:'≫',prec:'≺',succ:'≻',forall:'∀',exists:'∃',
    emptyset:'∅',prime:'′',ell:'ℓ',hbar:'ℏ',ldots:'…',dots:'…',
    cdots:'⋯',vdots:'⋮',ddots:'⋱',quad:' ',qquad:'  ',enspace:' ',
    thinspace:' ',ast:'∗',star:'★',bullet:'•',checkmark:'✓',
    oplus:'⊕',otimes:'⊗',odot:'⊙',setminus:'∖',neg:'¬',ohm:'Ω',
    angstrom:'Å',square:'□',blacksquare:'■',diamond:'◇'
  };
  var MATH_FUNCS={sin:1,cos:1,tan:1,cot:1,sec:1,csc:1,arcsin:1,arccos:1,
    arctan:1,sinh:1,cosh:1,tanh:1,log:1,ln:1,exp:1,lim:1,limsup:1,
    liminf:1,max:1,min:1,det:1,gcd:1,lcm:1,deg:1,mod:1,bmod:1,arg:1,
    dim:1,ker:1,sup:1,inf:1};
  var MATH_SKIP={displaystyle:1,textstyle:1,scriptstyle:1,limits:1,
    nolimits:1,noindent:1,left:1,right:1,big:1,Big:1,bigg:1,Bigg:1,
    bigl:1,bigr:1,Bigl:1,Bigr:1,bigm:1,Bigm:1,centering:1,small:1,
    large:1,Large:1,huge:1,tiny:1,normalsize:1,bf:1,it:1,rm:1,em:1};
  var MATH_BLACKBOARD={R:'ℝ',N:'ℕ',Z:'ℤ',Q:'ℚ',C:'ℂ',P:'ℙ',H:'ℍ'};
  var MATH_UNITS={kg:1,g:1,mg:1,ug:1,ng:1,t:1,m:1,cm:1,mm:1,km:1,nm:1,
    um:1,s:1,ms:1,us:1,ns:1,min:1,h:1,hr:1,N:1,kN:1,J:1,kJ:1,cal:1,
    kcal:1,W:1,kW:1,MW:1,Pa:1,kPa:1,atm:1,bar:1,Hz:1,kHz:1,MHz:1,
    V:1,mV:1,kV:1,A:1,mA:1,ohm:1,mol:1,mmol:1,K:1,L:1,mL:1,ml:1,
    cc:1,rad:1,deg:1,rpm:1,bit:1,byte:1,KB:1,MB:1,GB:1,px:1};
  // أوامر تعمل عمل العوامل: قبلها وبعدها operand في المعادلة العارية
  var MATH_OPERATOR_CMDS={times:1,cdot:1,div:1,pm:1,mp:1,leq:1,le:1,
    geq:1,ge:1,neq:1,ne:1,approx:1,simeq:1,cong:1,equiv:1,sim:1,
    propto:1,to:1,rightarrow:1,leftarrow:1,Rightarrow:1,Leftarrow:1,
    leftrightarrow:1,Leftrightarrow:1,implies:1,iff:1,in:1,notin:1,
    subset:1,subseteq:1,supset:1,supseteq:1,cup:1,cap:1,perp:1,
    parallel:1,mid:1,therefore:1,because:1,ll:1,gg:1,prec:1,succ:1,
    oplus:1,otimes:1,setminus:1,ast:1,star:1,bullet:1,circ:1};
  // عوامل تُعرض بمسافات حولها داخل صندوق المعادلة
  var MATH_SPACED_OPS={times:1,cdot:1,div:1,pm:1,mp:1,leq:1,le:1,
    geq:1,ge:1,neq:1,ne:1,approx:1,simeq:1,cong:1,equiv:1,sim:1,
    propto:1,to:1,rightarrow:1,leftarrow:1,Rightarrow:1,Leftarrow:1,
    leftrightarrow:1,Leftrightarrow:1,implies:1,iff:1,in:1,notin:1,
    subset:1,subseteq:1,supset:1,supseteq:1,cup:1,cap:1,perp:1,
    parallel:1,mid:1,therefore:1,because:1,ll:1,gg:1,prec:1,succ:1,
    oplus:1,otimes:1,setminus:1};
  var MATH_STOPWORDS={the:1,and:1,or:1,is:1,are:1,was:1,were:1,of:1,
    to:1,in:1,on:1,for:1,with:1,equals:1,equal:1,where:1,when:1,
    then:1,than:1,this:1,that:1,it:1,as:1,by:1,at:1,from:1,into:1,
    per:1,an:1,if:1,so:1,we:1,you:1};

  // يقرأ مجموعة LaTeX: { ... } بأقواس متوازنة، أو رمزاً واحداً، أو أمراً واحداً
  function readMathGroup(s,i){
    if(i>=s.length)return {content:'',next:i};
    if(s[i]==='{'){
      var depth=0;
      for(var j=i;j<s.length;j++){
        if(s[j]==='\\'){j++;continue;}
        if(s[j]==='{')depth++;
        else if(s[j]==='}'){
          depth--;
          if(depth===0)return {content:s.slice(i+1,j),next:j+1};
        }
      }
      return {content:s.slice(i+1),next:s.length};
    }
    if(s[i]==='\\'){
      var m=/^\\[a-zA-Z]+/.exec(s.slice(i));
      if(m)return {content:m[0],next:i+m[0].length};
      return {content:s.slice(i,i+2),next:i+2};
    }
    return {content:s[i],next:i+1};
  }
  function skipSpaces(s,i){while(i<s.length&&s[i]===' ')i++;return i;}

  // القسمة داخل المعادلة تصير كسراً مرسوماً حق الكتاب (بسط فوق مقام):
  // بسلاش m/s^2 وΔx/Δt و1/2، أو بـ ÷ و\div مثل W ÷ t، أو كسراً جاهزاً
  // مثل ½، حتى لو كتبها النموذج بالشكل الخطي.
  // (ما عدا داخل \text{...} و\mathrm{...} فتبقى كما هي)
  function normalizeMathSlashes(s){
    var token='(?:\\\\[a-zA-Z]+(?:\\s*[A-Za-z])?(?:\\{[^{}]*\\}){0,2}'+
      '(?:\\s*[_^]\\s*(?:\\{[^{}]*\\}|[A-Za-z0-9+\\-]))?'+
      '|\\([^()]*\\)'+
      '|[α-ωΑ-Ω][A-Za-z0-9]?(?:\\s*[_^]\\s*(?:\\{[^{}]*\\}|[A-Za-z0-9+\\-]))?'+
      '|[A-Za-z0-9]+(?:\\.[0-9]+)?(?:\\s*[_^]\\s*(?:\\{[^{}]*\\}|[A-Za-z0-9+\\-]))?)';
    var re=new RegExp('('+token+')\\s*(?:/|÷)\\s*('+token+')','g');
    function stripParens(t){
      t=t.trim();
      if(t.length>1&&t[0]==='('&&t[t.length-1]===')')return t.slice(1,-1);
      return t;
    }
    var parts=String(s).split(/(\\(?:text|mbox|mathrm|operatorname)\{[^{}]*\})/g);
    var VULGAR={'½':'\\frac{1}{2}','¼':'\\frac{1}{4}','¾':'\\frac{3}{4}',
      '⅓':'\\frac{1}{3}','⅔':'\\frac{2}{3}','⅛':'\\frac{1}{8}'};
    var SUP_MAP={'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6',
      '⁷':'7','⁸':'8','⁹':'9','⁺':'+','⁻':'-'};
    var SUB_MAP={'₀':'0','₁':'1','₂':'2','₃':'3','₄':'4','₅':'5','₆':'6',
      '₇':'7','₈':'8','₉':'9'};
    for(var p=0;p<parts.length;p++){
      if(p%2===1)continue;
      parts[p]=parts[p]
        .replace(/\\div\b/g,'÷')
        .replace(/[½¼¾⅓⅔⅛]/g,function(ch){return VULGAR[ch];})
        // الأسس والفهارس اليونيكود تصير ^ و_ حتى تدخل بسط الكسر ومقامه
        // كاملة، مثل GM ÷ r² فلا يبقى الأس خارج الكسر المرسوم
        .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/g,function(run){
          return '^{'+run.split('').map(function(ch){return SUP_MAP[ch];}).join('')+'}';
        })
        .replace(/[₀₁₂₃₄₅₆₇₈₉]+/g,function(run){
          return '_{'+run.split('').map(function(ch){return SUB_MAP[ch];}).join('')+'}';
        });
      var prev;
      do{
        prev=parts[p];
        parts[p]=parts[p].replace(re,function(m,a,b){
          return '\\frac{'+stripParens(a)+'}{'+stripParens(b)+'}';
        });
      }while(parts[p]!==prev);
    }
    return parts.join('');
  }

  // يحوّل LaTeX لصورة مقروءة: \pi تصير π، و\frac{a}{b} كسراً مرسوماً،
  // والأسس والجذور والنصوص داخل \text{...} تظهر بشكلها الطبيعي،
  // ولا يبقى أي أمر بسلاش أو نجمة أو $ ظاهراً مهما كان التنسيق ناقصاً.
  // tight=true داخل الأسس والفهارس: بلا مسافات حول العوامل.
  function renderMath(s,tight){
    s=normalizeMathSlashes(String(s));
    var out='',i=0;
    while(i<s.length){
      var c=s[i];
      if(c==='\\'){
        var m=/^\\([a-zA-Z]+)/.exec(s.slice(i));
        if(!m){
          var nxt=s[i+1]||'';
          if(nxt===','||nxt===';'||nxt===':'||nxt===' '||nxt==='!')out+=' ';
          else if(nxt==='\\')out+='<br>';
          else if(nxt==='%'||nxt==='{'||nxt==='}'||nxt==='#'||nxt==='&')out+=escapeHtml(nxt);
          // \$ و\( و\[ وأي سلاش شارد: يُحذف ولا يظهر للطالب
          i+=2;
          continue;
        }
        var name=m[1];
        i+=m[0].length;
        if(name==='frac'||name==='dfrac'||name==='tfrac'||name==='cfrac'||
           name==='binom'||name==='dbinom'||name==='tbinom'){
          var top=readMathGroup(s,skipSpaces(s,i));
          var bot=readMathGroup(s,skipSpaces(s,top.next));
          i=bot.next;
          var noLine=name.indexOf('binom')>-1;
          out+=(noLine?'(':'')+'<span class="frac'+(noLine?' noline':'')+
            '"><span class="frac-top">'+renderMath(top.content)+
            '</span><span class="frac-bot">'+renderMath(bot.content)+
            '</span></span>'+(noLine?')':'');
        }else if(name==='sqrt'){
          var idx=null;
          var j=skipSpaces(s,i);
          if(s[j]==='['){
            var close=s.indexOf(']',j);
            if(close>-1){idx=s.slice(j+1,close);j=close+1;}
          }
          var root=readMathGroup(s,skipSpaces(s,j));
          i=root.next;
          out+=(idx?'<sup>'+renderMath(idx,true)+'</sup>':'')+
            '√<span class="sqrt">'+renderMath(root.content)+'</span>';
        }else if(name==='text'||name==='mbox'){
          var txt=readMathGroup(s,skipSpaces(s,i));
          i=txt.next;
          out+=escapeHtml(txt.content.replace(/\*\*/g,'').replace(/\$/g,''));
        }else if(name==='color'||name==='phantom'||name==='hphantom'||
                 name==='vphantom'){
          var skipG=readMathGroup(s,skipSpaces(s,i));
          i=skipG.next;
          if(name!=='color')out+=' ';
        }else if(name==='textcolor'||name==='href'){
          var firstG=readMathGroup(s,skipSpaces(s,i));
          var secondG=readMathGroup(s,skipSpaces(s,firstG.next));
          i=secondG.next;
          out+=renderMath(secondG.content,tight);
        }else if(name==='overset'||name==='stackrel'||name==='underset'){
          var overG=readMathGroup(s,skipSpaces(s,i));
          var baseG=readMathGroup(s,skipSpaces(s,overG.next));
          i=baseG.next;
          out+=renderMath(baseG.content,tight)+
            (name==='underset'?'<sub>':'<sup>')+
            renderMath(overG.content,true)+
            (name==='underset'?'</sub>':'</sup>');
        }else if(name==='pmod'){
          var modG=readMathGroup(s,skipSpaces(s,i));
          i=modG.next;
          out+=' (mod '+renderMath(modG.content)+')';
        }else if(name==='mathrm'||name==='operatorname'||name==='mathit'||
                 name==='mathbf'||name==='mathcal'||name==='mathbb'||
                 name==='mathfrak'||name==='mathscr'||name==='overline'||
                 name==='underline'||name==='vec'||name==='hat'||
                 name==='bar'||name==='dot'||name==='ddot'||name==='tilde'||
                 name==='textbf'||name==='textit'||name==='emph'||
                 name==='boxed'||name==='cancel'||name==='bcancel'||
                 name==='xcancel'||name==='widehat'||name==='widetilde'||
                 name==='overrightarrow'||name==='overleftarrow'||
                 name==='overbrace'||name==='underbrace'||name==='check'||
                 name==='breve'||name==='acute'||name==='grave'||
                 name==='mathring'){
          var g=readMathGroup(s,skipSpaces(s,i));
          i=g.next;
          var inner=renderMath(g.content,tight);
          if(name==='mathbf'||name==='textbf')out+='<b>'+inner+'</b>';
          else if(name==='mathit'||name==='textit'||name==='emph')out+='<i>'+inner+'</i>';
          else if(name==='overline'||name==='bar')out+='<span class="overline">'+inner+'</span>';
          else if(name==='underline')out+='<u>'+inner+'</u>';
          else if(name==='boxed')out+='<span class="boxed">'+inner+'</span>';
          else if(name.indexOf('cancel')>-1)out+='<s>'+inner+'</s>';
          else if(name==='vec'||name==='overrightarrow')out+=inner+'⃗';
          else if(name==='hat'||name==='widehat')out+=inner+'̂';
          else if(name==='dot')out+=inner+'̇';
          else if(name==='ddot')out+=inner+'̈';
          else if(name==='tilde'||name==='widetilde')out+=inner+'̃';
          else if(name==='check')out+=inner+'̌';
          else if(name==='breve')out+=inner+'̆';
          else if(name==='acute')out+=inner+'́';
          else if(name==='grave')out+=inner+'̀';
          else if(name==='mathring')out+=inner+'̊';
          else if(name==='mathbb'&&MATH_BLACKBOARD[g.content.trim()])out+=MATH_BLACKBOARD[g.content.trim()];
          else out+=inner;
        }else if(name==='begin'||name==='end'){
          var env=readMathGroup(s,skipSpaces(s,i));
          i=env.next;
          out+=' ';
        }else if(name==='not'){
          // \not= و\not\in: الرمز التالي مع شرطة النفي
          var rest=s.slice(i);
          var nm=/^\\([a-zA-Z]+)/.exec(rest);
          if(nm&&MATH_SYMBOLS[nm[1]]){
            out+=MATH_SYMBOLS[nm[1]]+'̸';
            i+=nm[0].length;
          }else if(rest[0]){
            out+=escapeHtml(rest[0])+'̸';
            i++;
          }
        }else if(MATH_SKIP[name]){
          // أوامر تحجيم/عرض فقط: تُحذف ويبقى ما بعدها
        }else if(MATH_SYMBOLS[name]){
          var sym=MATH_SYMBOLS[name];
          if(sym==='*'&&!tight)sym=' × ';
          else if(MATH_SPACED_OPS[name]&&!tight)sym=' '+sym+' ';
          out+=sym;
        }else if(MATH_FUNCS[name]){
          out+='<span class="math-fn">'+name+'</span>';
        }else{
          // أمر غير معروف: إن تبعته مجموعة ظهر محتواها فقط،
          // وإلا ظهر اسمه بلا شرطة مائلة
          var k=skipSpaces(s,i);
          if(s[k]==='{'){
            var ug=readMathGroup(s,k);
            i=ug.next;
            out+=renderMath(ug.content,tight);
          }else{
            out+=escapeHtml(name);
          }
        }
        continue;
      }
      if(c==='^'||c==='_'){
        var sup=readMathGroup(s,skipSpaces(s,i+1));
        i=sup.next;
        if(sup.content.trim()){
          out+=(c==='^'?'<sup>':'<sub>')+renderMath(sup.content,true)+
            (c==='^'?'</sup>':'</sub>');
        }
        continue;
      }
      if(c==='*'){
        if(s[i+1]==='*'){
          // x**2 من مزود بلا LaTeX: أسّ
          var pw=readMathGroup(s,skipSpaces(s,i+2));
          i=pw.next;
          if(pw.content.trim())out+='<sup>'+renderMath(pw.content,true)+'</sup>';
        }else{
          out+=tight?'×':' × ';
          i++;
        }
        continue;
      }
      if(c==='{'){
        var grp=readMathGroup(s,i);
        i=grp.next;
        out+=renderMath(grp.content,tight);
        continue;
      }
      if(c==='}'){i++;continue;}
      if(c==='~'||c==='&'){out+=' ';i++;continue;}
      if(c==='-'||c==='−'){out+=tight?'−':' − ';i++;continue;}
      if(c==='+'){out+=tight?'+':' + ';i++;continue;}
      if(c==='='||c==='<'||c==='>'){out+=tight?c:' '+c+' ';i++;continue;}
      if(c==='/'){out+=tight?'÷':' ÷ ';i++;continue;}
      if(c==='$'||c==='`'){i++;continue;}
      out+=escapeHtml(c);
      i++;
    }
    return out.replace(/ {2,}/g,' ');
  }

  function eqSpan(tex){
    var t=String(tex).trim().replace(/^\$+|\$+$/g,'').replace(/\*+$/,'').trim();
    return '<span class="ai-eq" dir="ltr">'+renderMath(t)+'</span>';
  }
  function eqBlock(tex){
    var t=String(tex).trim().replace(/^\$+|\$+$/g,'').replace(/\*+$/,'').trim();
    return '<div class="ai-eq-block" dir="ltr">'+renderMath(t)+'</div>';
  }

  // --- معادلات عارية بلا محددات: \pi r^2 وx^{2} وp = m \times v ---
  // نلتقط بداية المعادلة ثم نتمدد يميناً ويساراً على رموز المعادلة فقط،
  // فلا نبتلع كلاماً عربياً أو إنجليزياً حولها، ونضعها في صندوق معادلة.
  var MATH_OPERAND_SRC='(?:\\\\[a-zA-Z]+(?:\\{[^{}]*\\}){0,2}'+
    '(?:\\s*[_^]\\s*(?:\\{[^{}]*\\}|[A-Za-z0-9+\\-]))?'+
    '|\\([A-Za-z0-9\\s=+\\-*/^_{}\\\\.·×÷,<>]+\\)'+
    '|√(?:\\([^()]*\\)|[A-Za-z0-9]+)'+
    '|[½¼¾⅓⅔⅛][A-Za-z]*[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻₀₁₂₃₄₅₆₇₈₉]*'+
    '|[A-Za-z0-9]+(?:\\.[0-9]+)?[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻₀₁₂₃₄₅₆₇₈₉]*'+
    '(?:\\s*[_^]\\s*(?:\\{[^{}]*\\}|[A-Za-z0-9+\\-]))?'+
    '|[α-ωΑ-Ω][A-Za-z0-9]?[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻₀₁₂₃₄₅₆₇₈₉]*'+
    '(?:\\s*[_^]\\s*(?:\\{[^{}]*\\}|[A-Za-z0-9+\\-]))?|∞)';
  var MATH_OPERATOR_SRC='(?:[=+\\-*/×·÷<>≤≥≈≠±∓]|\\\\(?:times|cdot|div|'+
    'pm|mp|leq|le|geq|ge|neq|ne|approx|simeq|cong|equiv|sim|propto|to|'+
    'rightarrow|leftarrow|Rightarrow|Leftarrow|leftrightarrow|'+
    'Leftrightarrow|implies|iff|in|notin|subset|subseteq|supset|'+
    'supseteq|cup|cap|perp|parallel|mid|therefore|because|ll|gg|prec|'+
    'succ|oplus|otimes|setminus))';

  function validOperand(token,expecting){
    token=token.trim();
    if(!token)return false;
    if(token[0]==='\\'){
      var nm=/^\\([a-zA-Z]+)/.exec(token);
      if(nm&&MATH_OPERATOR_CMDS[nm[1]])return false;
      return true;
    }
    if(token[0]==='('){
      var words=token.match(/[A-Za-z]+/g)||[];
      for(var w=0;w<words.length;w++){
        if(words[w].length>3&&!MATH_UNITS[words[w]]&&!MATH_FUNCS[words[w]])return false;
        if(MATH_STOPWORDS[words[w].toLowerCase()])return false;
      }
      return true;
    }
    if(/[_^⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻₀₁₂₃₄₅₆₇₈₉]/.test(token)){
      var w0=/^[A-Za-z]+/.exec(token);
      return !(w0&&MATH_STOPWORDS[w0[0].toLowerCase()]);
    }
    var word=/^[A-Za-z]+/.exec(token);
    if(word){
      var lw=word[0].toLowerCase();
      if(MATH_STOPWORDS[lw]&&word[0].length===token.replace(/[_^].*$/,'').length)return false;
      if(word[0].length>1&&!MATH_UNITS[word[0]]&&!MATH_FUNCS[word[0]]&&
         !expecting&&word[0].length===token.replace(/[_^].*$/,'').length){
        return false;
      }
    }
    return true;
  }

  // operand يبدأ بأمر LaTeX مع مجموعاته المتوازنة: \frac{\sqrt{x}}{2}
  function matchCommandOperand(rest){
    var m=/^(\s*)\\([a-zA-Z]+)/.exec(rest);
    if(!m||MATH_OPERATOR_CMDS[m[2]])return null;
    var pos=m[0].length,j,g;
    j=skipSpaces(rest,pos);
    if(MATH_SKIP[m[2]]&&j<rest.length&&'()[]|'.indexOf(rest[j])>-1){
      pos=j+1;
    }else{
      if(rest[j]==='['){
        var close=rest.indexOf(']',j);
        if(close>-1)pos=close+1;
      }
      for(g=0;g<2;g++){
        j=skipSpaces(rest,pos);
        if(rest[j]==='{')pos=readMathGroup(rest,j).next;
        else break;
      }
      j=skipSpaces(rest,pos);
      if(rest[j]==='^'||rest[j]==='_'){
        pos=readMathGroup(rest,skipSpaces(rest,j+1)).next;
      }
    }
    return {token:rest.slice(m[1].length,pos),length:pos};
  }

  function expandMathRight(s,pos,expecting){
    var end=pos;
    var opPrefixRe=new RegExp('^\\s*'+MATH_OPERATOR_SRC+'\\s*');
    var opRe=new RegExp('^\\s*'+MATH_OPERATOR_SRC+'\\s*('+MATH_OPERAND_SRC+')');
    var adjRe=new RegExp('^\\s*('+MATH_OPERAND_SRC+')');
    while(end<s.length){
      var rest=s.slice(end);
      var op=opPrefixRe.exec(rest);
      if(op){
        var cmd=matchCommandOperand(rest.slice(op[0].length));
        if(cmd){end+=op[0].length+cmd.length;expecting=false;continue;}
        var m=opRe.exec(rest);
        if(m&&validOperand(m[1],true)){end+=m[0].length;expecting=false;continue;}
      }
      var cmd2=matchCommandOperand(rest);
      if(cmd2){end+=cmd2.length;expecting=false;continue;}
      m=adjRe.exec(rest);
      if(m&&validOperand(m[1],expecting)){end+=m[0].length;expecting=false;continue;}
      m=/^\s*[_^]/.exec(rest);
      if(m){
        var sufEnd=readMathGroup(rest,skipSpaces(rest,m[0].length)).next;
        end+=sufEnd;expecting=false;continue;
      }
      m=/^\s*[%°]/.exec(rest);
      if(m){end+=m[0].length;continue;}
      break;
    }
    return end;
  }
  function expandMathLeft(s,pos,expecting){
    var start=pos;
    var opRe=new RegExp('('+MATH_OPERAND_SRC+')\\s*'+MATH_OPERATOR_SRC+'\\s*$');
    var adjRe=new RegExp('('+MATH_OPERAND_SRC+')\\s*$');
    while(start>0){
      var before=s.slice(0,start);
      var m=opRe.exec(before);
      if(m&&validOperand(m[1],true)){start-=m[0].length;expecting=false;continue;}
      m=adjRe.exec(before);
      if(m&&validOperand(m[1],expecting)){start-=m[0].length;expecting=false;continue;}
      break;
    }
    return start;
  }

  function extractBareMath(s,keep){
    var triggerRe=/\\[a-zA-Z]+|[A-Za-z0-9]\s*\^\s*(?:\{[^{}]*\}|\\[a-zA-Z]+|[A-Za-z0-9+\-])|(?:^|[^A-Za-z])[A-Za-z]\s*_\s*(?:\{[^{}]*\}|[0-9]|[A-Za-z](?![A-Za-z]))|(?:^|[\s(])(?:[A-Za-z]{1,3}|[α-ωΑ-Ω][A-Za-z]?)\s*=\s*(?=[A-Za-z0-9(\\+\-√½¼¾⅓⅔⅛α-ωΑ-Ω])|[A-Za-z0-9α-ωΑ-ΩΔ]+(?:\.[0-9]+)?[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]*\s*÷\s*(?:\([^()]*\)|[A-Za-z0-9α-ωΑ-ΩΔ]+(?:\.[0-9]+)?[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]*)|\d+(?:\.\d+)?\s*\/\s*\d+(?:\.\d+)?|[½¼¾⅓⅔⅛]/g;
    var out='',last=0,m;
    while((m=triggerRe.exec(s))!==null){
      if(m.index<last)continue;
      var tStart=m.index,tEnd=m.index+m[0].length;
      // حرف الحدّ قبل الفهرس/المعادلة ليس جزءاً منها
      if(m[0].length>1&&/[\s(]/.test(m[0][0]))tStart+=1;
      else if(m[0].length>1&&!/^[A-Za-z0-9\\]/.test(m[0])&&
              /[A-Za-z]\s*_\s*/.test(m[0]))tStart+=1;
      var trig=s.slice(tStart,tEnd);
      var cmdMatch=/^\\([a-zA-Z]+)$/.exec(trig);
      if(cmdMatch){
        var cmdOp=matchCommandOperand(s.slice(tStart));
        if(cmdOp)tEnd=tStart+cmdOp.length;
      }
      var isOperatorCmd=!!(cmdMatch&&MATH_OPERATOR_CMDS[cmdMatch[1]]);
      var start=expandMathLeft(s,tStart,isOperatorCmd);
      var end=expandMathRight(s,tEnd,isOperatorCmd||/=\s*$/.test(trig));
      while(start<end&&s[start]===' ')start++;
      while(end>start&&s[end-1]===' ')end--;
      if(start<last)start=last;
      if(end<=start)continue;
      out+=s.slice(last,start);
      out+=keep(eqSpan(s.slice(start,end)));
      last=end;
      triggerRe.lastIndex=end;
    }
    out+=s.slice(last);
    return out;
  }

  // أي بقايا تنسيق لم تلتقطها المراحل السابقة: تُنظَّف ولا تظهر خاماً
  function cleanLeftoverMarkup(s){
    s=s.replace(/\\[\[\]()]/g,'');
    s=s.replace(/\\\\/g,' ');
    s=s.replace(/\\[,;:! ]/g,' ');
    s=s.replace(/\\([a-zA-Z]+)(?:\{([^{}]*)\})?/g,function(m,name,arg){
      if(MATH_SYMBOLS[name])return MATH_SYMBOLS[name]+(arg||'');
      if(arg!==undefined)return arg;
      return name;
    });
    s=s.replace(/\\([%{}&#_])/g,'$1');
    s=s.replace(/\\/g,'');
    return s;
  }

  // تنسيق داخل السطر: `كود` ومعادلات $$...$$ و\[...\] و\(...\) و$...$
  // كاملة أو ناقصة أو عارية، و**عريض** و*مائل* وروابط.
  // في النهاية لا يبقى ** ولا $$ ولا $ ولا \( ولا \[ ولا أمر بسلاش.
  function renderInline(text){
    var stash=[];
    function keep(html){
      stash.push(html);
      return '\uE000'+(stash.length-1)+'\uE001';
    }
    var s=String(text);
    // صورة Markdown: يبقى نصها البديل فقط
    s=s.replace(/!\[([^\]]*)\]\([^)]*\)/g,'$1');
    // كود داخل السطر: إن كان معادلة عُرض صندوقاً، وإلا بقي كوداً
    s=s.replace(/`([^`\n]+)`/g,function(m,code){
      var c=code.trim();
      var isMath=/\\[a-zA-Z]+|\$\$|\\\[|\\\(/.test(c)||
        (/^[A-Za-z0-9\s=+\-*/^_{}().,<>·×÷]+$/.test(c)&&/[=^_]/.test(c)&&/[A-Za-z]/.test(c));
      if(isMath){
        return keep(eqSpan(c.replace(/\$\$/g,'').replace(/\\\[/g,'')
          .replace(/\\\]/g,'').replace(/\\\(/g,'').replace(/\\\)/g,'')));
      }
      return keep('<code dir="ltr">'+escapeHtml(code)+'</code>');
    });
    // روابط عارية وبريد: تُحمى من التقاط المعادلات العارية
    s=s.replace(/https?:\/\/[^\s<)]+/g,function(url){
      var trail='';
      var tm=/[.,;:!?؟،]+$/.exec(url);
      if(tm){trail=tm[0];url=url.slice(0,-trail.length);}
      return keep('<a href="'+escapeHtml(url)+'" target="_blank" '+
        'rel="noopener noreferrer">'+escapeHtml(url)+'</a>')+trail;
    });
    s=s.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g,function(mail){
      return keep(escapeHtml(mail));
    });
    // معادلات بمحددات كاملة، أينما وقعت في السطر
    s=s.replace(/\$\$(.+?)\$\$/g,function(m,tex){return keep(eqSpan(tex));});
    s=s.replace(/\\\[([\s\S]+?)\\\]/g,function(m,tex){return keep(eqSpan(tex));});
    s=s.replace(/\\\((.+?)\\\)/g,function(m,tex){return keep(eqSpan(tex));});
    s=s.replace(/\$([^$\n]+)\$/g,function(m,tex){
      // مبلغا مال بينهما كلام عربي ليسا معادلة: يبقى الكلام وتزول $
      if(/[\u0600-\u06FF]/.test(tex)&&tex.indexOf('\\')===-1){
        return keep(escapeHtml(tex.replace(/\*\*/g,'')));
      }
      return keep(eqSpan(tex));
    });
    // محددات ناقصة بلا إغلاق: المعادلة حتى آخر السطر أو حتى كلام عربي بعدها
    function incompleteEq(m,tex){
      var ar=tex.search(/[\u0600-\u06FF]/);
      if(ar>0){
        var mathPart=tex.slice(0,ar).trim();
        if(mathPart)return keep(eqSpan(mathPart))+' '+tex.slice(ar);
      }
      if(ar===0)return tex;
      return keep(eqSpan(tex));
    }
    s=s.replace(/\$\$(.+)$/,incompleteEq);
    s=s.replace(/\\\[(.+)$/,incompleteEq);
    s=s.replace(/\\\((.+)$/,incompleteEq);
    s=s.replace(/\$\$|\\\[|\\\(/g,'');
    s=s.replace(/\$([^$\n]+)$/,function(m,tex){
      var t=tex.trim();
      if(/[\\=^_{}]/.test(t)||/^[A-Za-z0-9\s+\-*/().,<>·×÷]+$/.test(t)){
        return incompleteEq(m,tex);
      }
      return tex; // $ شاردة قبل كلام: تزول ويبقى الكلام
    });
    s=s.replace(/\$/g,'');
    s=s.replace(/\\[\]\)]/g,'');
    // روابط Markdown
    s=s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,
      function(m,label,url){
        return keep('<a href="'+escapeHtml(url)+'" target="_blank" '+
          'rel="noopener noreferrer">'+
          escapeHtml(cleanLeftoverMarkup(label).replace(/\*\*/g,''))+'</a>');
      });
    s=s.replace(/\[([^\]\n]+)\]\[[^\]]*\]/g,'$1');
    // وسوم HTML من المزود تتحول لتنسيقنا بدل ظهورها خاماً
    s=s.replace(/<sub>([\s\S]*?)<\/sub>/gi,'_{$1}');
    s=s.replace(/<sup>([\s\S]*?)<\/sup>/gi,'^{$1}');
    s=s.replace(/<\/?(?:b|strong)>/gi,'**');
    s=s.replace(/<\/?(?:i|em)>/gi,'*');
    s=s.replace(/<br\s*\/?>/gi,' ');
    s=s.replace(/<\/?(?:p|div|span|u|ul|ol|li|h[1-6]|blockquote|code|pre)\b[^>]*>/gi,' ');
    // أوامر تنسيق LaTeX حول كلام عربي أو طويل: تصير عريضاً/مائلاً عندنا
    s=s.replace(/\\(?:textbf|mathbf|section|subsection|chapter)\{([^{}]*)\}/g,
      function(m,c){
        return (/[\u0600-\u06FF]/.test(c)||/\s/.test(c.trim()))?'**'+c+'**':m;
      });
    s=s.replace(/\\(?:textit|emph|mathit)\{([^{}]*)\}/g,function(m,c){
      return (/[\u0600-\u06FF]/.test(c)||/\s/.test(c.trim()))?'*'+c+'*':m;
    });
    s=s.replace(/\\underline\{([^{}]*)\}/g,function(m,c){
      return (/[\u0600-\u06FF]/.test(c)||/\s/.test(c.trim()))?c:m;
    });
    s=s.replace(/\\item\b/g,'• ');
    s=s.replace(/\\(?:newline|linebreak)\b/g,' ');
    // معادلات عارية بلا محددات
    s=extractBareMath(s,keep);
    // تنظيف أخير قبل الهروب
    s=cleanLeftoverMarkup(s);
    s=escapeHtml(s);
    s=s.replace(/\*\*\*(.+?)\*\*\*/g,'<strong><em>$1</em></strong>');
    s=s.replace(/___(.+?)___/g,'<strong><em>$1</em></strong>');
    s=s.replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>');
    s=s.replace(/(^|[\s(])__(.+?)__(?=[\s).,;:!?؟،]|$)/g,'$1<strong>$2</strong>');
    s=s.replace(/~~(.+?)~~/g,'<del>$1</del>');
    s=s.replace(/\*([^*\n]+)\*/g,function(m,c){
      if(/^[\d\s.,]+$/.test(c))return '×'+c+'×'; // ضرب لا مائل
      if(/^\s|\s$/.test(c))return m; // ضرب بمسافات: تعالجه الخطوة التالية
      return '<em>'+c+'</em>';
    });
    s=s.replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,;:!?؟،]|$)/g,'$1<em>$2</em>');
    // لا نجوم ولا $ ولا سلاشات تبقى في الكلام
    s=s.replace(/\*\*/g,'');
    s=s.replace(/\s\*\s/g,' × ');
    s=s.replace(/([A-Za-z0-9])\*([A-Za-z0-9])/g,'$1×$2');
    s=s.replace(/\*/g,'');
    s=s.replace(/~~/g,'');
    s=s.replace(/\$/g,'');
    s=s.replace(/\\/g,'');
    s=s.replace(/\uE000(\d+)\uE001/g,function(m,n){return stash[Number(n)]||'';});
    return s;
  }

  function splitTableRow(line){
    var cells=line.trim().replace(/^\|/,'').replace(/\|$/,'').split('|');
    return cells.map(function(cell){return cell.trim();});
  }

  // سطر كامل معادلة عارية بلا محددات ولا كلام: يُعرض صندوقاً كبيراً
  function isBareEquationLine(line){
    var t=String(line).replace(/\*\*/g,'').replace(/`/g,'').trim();
    if(!t||t.length>140)return false;
    if(/[\u0600-\u06FF]/.test(t))return false;
    if(!/(\\[a-zA-Z]+|=|\^|_[{0-9A-Za-z])/.test(t))return false;
    var words=t.replace(/\\[a-zA-Z]+/g,' ').match(/[A-Za-z]+/g)||[];
    for(var i=0;i<words.length;i++){
      var w=words[i];
      if(w.length>3&&!MATH_UNITS[w]&&!MATH_FUNCS[w])return false;
    }
    return true;
  }

  // تنسيق كتل الإجابة: عناوين، نقاط، قوائم مرقمة، كتل كود، معادلات كبيرة، جداول
  function renderMarkdown(text){
    var lines=String(text).replace(/\r\n?/g,'\n').split('\n');
    var html=[],para=[],listType=null;
    function flushPara(){
      if(para.length){
        html.push('<p>'+para.map(renderInline).join('<br>')+'</p>');
        para=[];
      }
    }
    function closeList(){
      if(listType){html.push('</'+listType+'>');listType=null;}
    }
    function openList(type,start){
      closeList();
      listType=type;
      html.push(type==='ol'&&start&&start!==1?'<ol start="'+start+'">':'<'+type+'>');
    }
    for(var i=0;i<lines.length;i++){
      var line=lines[i];
      var trimmed=line.trim();
      if(!trimmed){flushPara();continue;}
      // كتلة كود ``` ... ```: إن كانت معادلة عُرضت صندوقاً لا كوداً
      if(/^```/.test(trimmed)){
        flushPara();closeList();
        var code=[];
        i++;
        while(i<lines.length&&!/^```/.test(lines[i].trim())){code.push(lines[i]);i++;}
        var codeText=code.join('\n').trim();
        var codeLines=codeText.split('\n').filter(function(l){return l.trim();});
        var codeIsMath=codeText&&
          (/\\[a-zA-Z]+|\$\$|\\\[|\\\(/.test(codeText)||
           (codeLines.length>0&&codeLines.every(isBareEquationLine)));
        if(codeIsMath){
          html.push(eqBlock(codeText.replace(/\$\$/g,'')
            .replace(/\\\[/g,'').replace(/\\\]/g,'')
            .replace(/\\\(/g,'').replace(/\\\)/g,'')));
        }else{
          html.push('<pre dir="ltr"><code>'+escapeHtml(code.join('\n'))+'</code></pre>');
        }
        continue;
      }
      // معادلة كبيرة $$ ... $$ أو \[ ... \] في أول السطر،
      // كاملة أو ناقصة، وقد يتبع إغلاقها كلام في نفس السطر
      var display=null,displayTrail='';
      var dm=/^\$\$(.+?)\$\$(.*)$/.exec(trimmed)||
             /^\\\[([\s\S]+?)\\\](.*)$/.exec(trimmed);
      if(dm){
        display=dm[1];
        displayTrail=dm[2].trim();
      }else if(/^\$\$/.test(trimmed)||/^\\\[/.test(trimmed)){
        var closer=trimmed.indexOf('$$')===0?'$$':'\\]';
        var first=trimmed.slice(2).trim();
        var parts=first?[first]:[];
        var foundAt=-1,foundTrail='';
        for(var k=i+1;k<lines.length;k++){
          var idx=lines[k].indexOf(closer);
          if(idx>-1){
            foundAt=k;
            foundTrail=lines[k].slice(idx+closer.length).trim();
            parts.push(lines[k].slice(0,idx));
            break;
          }
          parts.push(lines[k]);
        }
        if(foundAt>-1){
          i=foundAt;
          display=parts.join(' ');
          displayTrail=foundTrail;
        }else if(first&&!/[\u0600-\u06FF]/.test(first)){
          display=first; // ناقصة بلا إغلاق: سطرها فقط، لا تبتلع بقية الإجابة
        }else if(!first&&i+1<lines.length&&isBareEquationLine(lines[i+1].trim())){
          i++;
          display=lines[i].trim();
        }else if(!first){
          display='';
        }
        // first فيه كلام عربي وبلا إغلاق: يبقى display فارغاً فيمر
        // السطر فقرة عادية ويضبطه renderInline بلا ابتلاع الشرح
      }
      if(display!==null){
        flushPara();closeList();
        if(display.trim())html.push(eqBlock(display));
        if(displayTrail)para.push(displayTrail);
        continue;
      }
      // عنوان # ... ##
      var heading=/^(#{1,6})\s+(.+)$/.exec(trimmed);
      if(heading){
        flushPara();closeList();
        var level=Math.min(heading[1].length+2,5);
        html.push('<h'+level+'>'+renderInline(heading[2].replace(/\s+#+\s*$/,''))+'</h'+level+'>');
        continue;
      }
      // خط فاصل --- أو *** أو ===
      if(/^(-{3,}|\*{3,}|_{3,}|={3,})$/.test(trimmed)){
        flushPara();closeList();
        html.push('<hr>');
        continue;
      }
      // جدول | ... | يليه سطر فواصل |---|
      if(trimmed.indexOf('|')>-1&&i+1<lines.length&&
         /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i+1])&&lines[i+1].indexOf('-')>-1){
        flushPara();closeList();
        var head=splitTableRow(trimmed);
        i+=2;
        var rows=[];
        while(i<lines.length&&lines[i].trim()&&lines[i].indexOf('|')>-1){
          rows.push(splitTableRow(lines[i]));i++;
        }
        i--;
        var table='<table><thead><tr>'+head.map(function(cell){
          return '<th>'+renderInline(cell)+'</th>';
        }).join('')+'</tr></thead><tbody>'+rows.map(function(row){
          return '<tr>'+row.map(function(cell){
            return '<td>'+renderInline(cell)+'</td>';
          }).join('')+'</tr>';
        }).join('')+'</tbody></table>';
        html.push(table);
        continue;
      }
      // اقتباس > ...
      if(/^>\s?/.test(trimmed)){
        flushPara();closeList();
        var quote=[trimmed.replace(/^>\s?/,'')];
        while(i+1<lines.length&&/^>\s?/.test(lines[i+1].trim())){
          i++;quote.push(lines[i].trim().replace(/^>\s?/,''));
        }
        html.push('<blockquote>'+quote.map(renderInline).join('<br>')+'</blockquote>');
        continue;
      }
      // نقطة - أو * أو • (مع إزاحة للبنود الفرعية)
      var bullet=/^(\s*)(?:[-*+•–]|\\item)\s+(.+)$/.exec(line);
      if(bullet){
        flushPara();
        if(listType!=='ul')openList('ul');
        var indent=Math.min(Math.floor(bullet[1].length/2),3);
        html.push('<li'+(indent?' style="margin-inline-start:'+(indent*16)+'px"':'')+
          '>'+renderInline(bullet[2])+'</li>');
        continue;
      }
      // بند مرقم 1. أو 1) أو ١.
      var numbered=/^(\s*)(\d+|[١-٩]+)[.)]\s+(.+)$/.exec(line);
      if(numbered){
        flushPara();
        if(listType!=='ol')openList('ol',parseInt(numbered[2],10)||1);
        var nIndent=Math.min(Math.floor(numbered[1].length/2),3);
        html.push('<li'+(nIndent?' style="margin-inline-start:'+(nIndent*16)+'px"':'')+
          '>'+renderInline(numbered[3])+'</li>');
        continue;
      }
      // سطر معادلة عارية كامل: صندوق كبير مرتب
      if(isBareEquationLine(trimmed)){
        flushPara();closeList();
        html.push(eqBlock(trimmed.replace(/\*\*/g,'').replace(/`/g,'')));
        continue;
      }
      closeList();
      para.push(trimmed);
    }
    flushPara();closeList();
    return html.join('\n');
  }

  // احتياط لو تعثر العارض: نص نظيف بلا رموز خام بدل النص الأصلي
  function stripRawMarkup(text){
    return String(text)
      .replace(/\$\$/g,'').replace(/\$/g,'')
      .replace(/\\[\[\]()]/g,'')
      .replace(/\*\*/g,'')
      .replace(/\\([a-zA-Z]+)(?:\{([^{}]*)\})?/g,function(m,name,arg){
        if(MATH_SYMBOLS[name])return MATH_SYMBOLS[name]+(arg||'');
        return arg!==undefined?arg:name;
      })
      .replace(/\\/g,'');
  }
  // --- نهاية عارض إجابات المساعد ---

  function scrollToEnd(){messages.scrollTop=messages.scrollHeight;}
  function createAssistantBubble(text){
    var bubble=document.createElement('div');
    bubble.className='ai-msg assistant';
    try{
      var rendered=renderMarkdown(text);
      if(rendered.replace(/<[^>]+>/g,'').trim())bubble.innerHTML=rendered;
      else bubble.textContent=stripRawMarkup(text);
    }catch(e){
      bubble.textContent=stripRawMarkup(text);
    }
    return bubble;
  }
  function addMessage(text,kind){
    var bubble;
    if(kind==='assistant'){
      bubble=createAssistantBubble(text);
    }else{
      bubble=document.createElement('div');
      bubble.className='ai-msg '+kind;
      bubble.textContent=text;
    }
    messages.appendChild(bubble);
    scrollToEnd();
    return bubble;
  }

  // ظهور إجابة المساعد كأنها تُكتب: النص المنسّق النهائي نفسه يُكشف
  // حرفاً حرفاً ببطء وانسيابية، فتبقى العناوين والنقاط والمعادلات
  // سليمة من أول لحظة ولا تظهر أي رموز خام أثناء الكتابة.
  // الحروف تُضاف إلى عقدة النص نفسها حتى لا تنكسر حروف العربية المتصلة،
  // والمعادلات والجداول وكتل الكود تظهر دفعة واحدة عند وصول الكتابة إليها.
  var activeTyping=null;
  function stopActiveTyping(complete){
    if(activeTyping)activeTyping.stop(complete);
  }
  function splitGraphemes(text){
    if(window.Intl&&Intl.Segmenter){
      try{
        var segmenter=new Intl.Segmenter('ar',{granularity:'grapheme'});
        return Array.from(segmenter.segment(text),function(part){
          return part.segment;
        });
      }catch(e){/* نكمل بالتقسيم الاحتياطي */}
    }
    return Array.from(text);
  }
  function typeAssistantMessage(text,onDone){
    var bubble=createAssistantBubble(text);
    var reducedMotion=window.matchMedia&&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(reducedMotion||!window.requestAnimationFrame){
      messages.appendChild(bubble);
      scrollToEnd();
      if(onDone)onDone();
      return bubble;
    }

    var units=[];
    var hiddenRecords=[];
    function hideEl(el){
      for(var i=0;i<hiddenRecords.length;i++){
        if(hiddenRecords[i].el===el)return;
      }
      hiddenRecords.push({el:el,display:el.style.display});
      el.style.display='none';
    }
    function showEl(el){
      for(var i=0;i<hiddenRecords.length;i++){
        if(hiddenRecords[i].el===el){
          el.style.display=hiddenRecords[i].display;
          hiddenRecords.splice(i,1);
          return;
        }
      }
    }
    function isAtomic(el){
      return el.classList.contains('ai-eq')||
        el.classList.contains('ai-eq-block')||
        /^(PRE|TABLE|HR|BR|IMG)$/.test(el.tagName);
    }
    function walk(node){
      Array.prototype.slice.call(node.childNodes).forEach(function(child){
        if(child.nodeType===3){
          if(child.data.trim()){
            units.push({type:'text',node:child,chars:splitGraphemes(child.data),
              shown:0,started:false});
            child.data='';
          }
        }else if(child.nodeType===1){
          if(isAtomic(child)){
            units.push({type:'element',el:child,started:false});
            hideEl(child);
          }else{
            hideEl(child);
            walk(child);
          }
        }
      });
    }
    walk(bubble);
    if(!units.length){
      messages.appendChild(bubble);
      scrollToEnd();
      if(onDone)onDone();
      return bubble;
    }

    var totalChars=0;
    units.forEach(function(unit){
      totalChars+=unit.type==='text'?unit.chars.length:10;
    });
    // نحو ٤٥ حرفاً في الثانية: انسيابية واضحة دون بطء،
    // وتتسارع الإجابات الطويلة قليلاً حتى لا تطول الكتابة على الطالب.
    var rate=Math.max(45,Math.min(120,totalChars/14));

    var caret=document.createElement('span');
    caret.className='ai-caret';
    caret.setAttribute('aria-hidden','true');
    bubble.appendChild(caret);
    bubble.classList.add('typing');
    bubble.setAttribute('aria-hidden','true');
    bubble.title='اضغط لإظهار الإجابة كاملة';
    messages.appendChild(bubble);
    scrollToEnd();

    var unitIndex=0,carry=0,lastTime=null,pauseUntil=0,rafId=null,done=false;
    var following=true;
    function distanceToBottom(){
      return messages.scrollHeight-messages.scrollTop-messages.clientHeight;
    }
    function onUserScrollIntent(){following=false;}
    function onMessagesScroll(){
      if(distanceToBottom()<60)following=true;
    }
    messages.addEventListener('wheel',onUserScrollIntent,{passive:true});
    messages.addEventListener('touchmove',onUserScrollIntent,{passive:true});
    messages.addEventListener('scroll',onMessagesScroll,{passive:true});
    function glideScroll(){
      if(!following)return;
      var diff=distanceToBottom();
      if(diff>0.5)messages.scrollTop+=Math.min(diff,Math.max(1,diff*0.22));
    }
    function revealAncestors(node){
      var parent=node.parentNode;
      while(parent&&parent!==bubble){
        showEl(parent);
        parent=parent.parentNode;
      }
    }
    function placeCaretAfter(node){
      if(node.parentNode)node.parentNode.insertBefore(caret,node.nextSibling);
    }
    function blockAncestor(node){
      var parent=node.nodeType===1?node:node.parentNode;
      while(parent&&parent!==bubble){
        if(/^(P|LI|H3|H4|H5|BLOCKQUOTE|DIV|TABLE|PRE)$/.test(parent.tagName)){
          return parent;
        }
        parent=parent.parentNode;
      }
      return bubble;
    }
    function restoreAll(){
      units.forEach(function(unit){
        if(unit.type==='text')unit.node.data=unit.chars.join('');
        else unit.el.classList.remove('ai-reveal');
      });
      while(hiddenRecords.length){
        var record=hiddenRecords.pop();
        record.el.style.display=record.display;
      }
    }
    function cleanup(){
      if(rafId!==null)cancelAnimationFrame(rafId);
      rafId=null;
      messages.removeEventListener('wheel',onUserScrollIntent);
      messages.removeEventListener('touchmove',onUserScrollIntent);
      messages.removeEventListener('scroll',onMessagesScroll);
      if(caret.parentNode)caret.parentNode.removeChild(caret);
      bubble.classList.remove('typing');
      bubble.removeAttribute('aria-hidden');
      bubble.removeAttribute('title');
      if(activeTyping&&activeTyping.bubble===bubble)activeTyping=null;
    }
    function finishTyping(){
      if(done)return;
      done=true;
      restoreAll();
      cleanup();
      if(following)scrollToEnd();
      if(onDone)onDone();
    }
    function cancelTyping(){
      if(done)return;
      done=true;
      cleanup();
    }
    activeTyping={bubble:bubble,stop:function(complete){
      if(complete)finishTyping();else cancelTyping();
    }};
    bubble.addEventListener('click',function(){
      if(!done)finishTyping();
    });

    function frame(now){
      if(done)return;
      rafId=null;
      if(lastTime===null){
        lastTime=now;
        pauseUntil=now+220; // وقفة قصيرة قبل أول حرف
      }
      var dt=Math.min(now-lastTime,100);
      lastTime=now;
      glideScroll();
      if(now>=pauseUntil){
        carry+=dt/1000*rate;
        var budget=Math.floor(carry);
        carry-=budget;
        while(budget>0&&unitIndex<units.length){
          var unit=units[unitIndex];
          if(!unit.started){
            unit.started=true;
            revealAncestors(unit.type==='text'?unit.node:unit.el);
            if(unit.type==='element'){
              showEl(unit.el);
              unit.el.classList.add('ai-reveal');
              placeCaretAfter(unit.el);
              unitIndex++;
              pauseUntil=now+(unit.el.classList.contains('ai-eq-block')||
                /^(TABLE|PRE|HR)$/.test(unit.el.tagName)?340:190);
              budget=0;
              break;
            }
            placeCaretAfter(unit.node);
          }
          var remaining=unit.chars.length-unit.shown;
          var take=Math.min(budget,remaining);
          unit.node.data+=unit.chars.slice(unit.shown,unit.shown+take).join('');
          unit.shown+=take;
          budget-=take;
          var lastChar=unit.chars[unit.shown-1]||'';
          if(unit.shown>=unit.chars.length){
            var next=units[unitIndex+1];
            unitIndex++;
            if(next&&blockAncestor(unit.node)!==
                blockAncestor(next.type==='text'?next.node:next.el)){
              pauseUntil=now+240; // وقفة بين الفقرات والبنود
              budget=0;
              break;
            }
          }
          if(/[.!؟?؛]/.test(lastChar)){
            pauseUntil=now+280; // وقفة عند نهاية الجملة
            budget=0;
            break;
          }
          if(/[،,:]/.test(lastChar)){
            pauseUntil=now+130;
            budget=0;
            break;
          }
        }
      }
      glideScroll();
      if(unitIndex>=units.length&&now>=pauseUntil){
        finishTyping();
        return;
      }
      rafId=requestAnimationFrame(frame);
    }
    rafId=requestAnimationFrame(frame);
    return bubble;
  }
  function addTyping(){
    var bubble=document.createElement('div');
    bubble.className='ai-msg assistant';
    var wrap=document.createElement('span');
    wrap.className='ai-typing';
    var label=document.createElement('span');
    label.className='ai-typing-text';
    label.textContent='جارٍ تجهيز الإجابة… قد تستغرق نحو دقيقة أحياناً، خلّك معي';
    wrap.appendChild(label);
    var dots=document.createElement('span');
    dots.className='ai-dots';
    dots.setAttribute('aria-hidden','true');
    for(var i=0;i<3;i++)dots.appendChild(document.createElement('i'));
    wrap.appendChild(dots);
    bubble.appendChild(wrap);
    messages.appendChild(bubble);
    scrollToEnd();
    return bubble;
  }
  function setBusy(value){
    busy=value;
    sendBtn.disabled=value;
    panel.setAttribute('aria-busy',value?'true':'false');
  }
  function setTyping(bubble,text){
    var label=bubble.querySelector('.ai-typing-text');
    if(label)label.textContent=text;
    scrollToEnd();
  }
  function resetChat(){
    stopActiveTyping(false);
    generation++;
    if(controller)controller.abort();
    controller=null;
    setBusy(false);
    chatTurns=[];
    lastTopicContext='';
    lastLessonId='';
    lastImageUrl='';
    lastSubject='';
    messages.innerHTML='';
    addMessage(WELCOME,'assistant');
    input.value='';
    updateCount();
  }
  // فتح/إغلاق انسيابي: اللوحة تنزلق من جهة الزر وهي معتمة تماماً
  // (transform فقط، بلا تلاشي شفافية يُظهر النص خلفها)، والتركيز
  // على الإدخال ينتظر استقرار
  // الحركة حتى لا تقفز لوحة مفاتيح آيفون في منتصفها فتعلّق.
  var panelTimer=null;
  var reducedMotion=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  panel.addEventListener('transitionend',function(e){
    if(e.propertyName==='transform')panel.classList.remove('ai-animating');
  });
  function openPanel(){
    if(AI_WORKER_URL&&!panel.dataset.preconnected){
      panel.dataset.preconnected='1';
      var link=document.createElement('link');
      link.rel='preconnect';
      link.href=AI_WORKER_URL;
      document.head.appendChild(link);
    }
    updateVisibleLesson(true);
    if(activeLessonFigures().length)lessonLocked=true;
    refreshSubject();
    if(panelTimer){clearTimeout(panelTimer);panelTimer=null;}
    panel.hidden=false;
    updateCount(); // قياس الإدخال بعد الإظهار حتى لا يظهر مضغوطاً
    fab.classList.add('ai-fab-hide');
    fab.setAttribute('aria-expanded','true');
    scrollToEnd();
    panel.classList.add('ai-animating');
    requestAnimationFrame(function(){
      requestAnimationFrame(function(){panel.classList.add('ai-open');});
    });
    panelTimer=setTimeout(function(){
      panelTimer=null;
      if(panel.classList.contains('ai-open')){
        fab.hidden=true;
        input.focus({preventScroll:true});
      }
    },reducedMotion?0:360);
  }
  function closePanel(){
    stopActiveTyping(true); // إغلاق اللوحة يُكمل الإجابة فوراً
    lessonLocked=false;
    if(panelTimer){clearTimeout(panelTimer);panelTimer=null;}
    panel.classList.add('ai-animating');
    panel.classList.remove('ai-open');
    fab.hidden=false;
    fab.setAttribute('aria-expanded','false');
    requestAnimationFrame(function(){fab.classList.remove('ai-fab-hide');});
    panelTimer=setTimeout(function(){
      panelTimer=null;
      if(!panel.classList.contains('ai-open'))panel.hidden=true;
    },reducedMotion?0:280);
    updateVisibleLesson(true);
    fab.focus({preventScroll:true});
  }
  function updateCount(){
    countEl.textContent=String(input.value.length);
    // واللوحة مخفية scrollHeight صفر، فقياسه وقتها يضغط مربع
    // الإدخال عمودياً عند الفتح. نمسح الارتفاع ونعيد القياس بعد
    // إظهار اللوحة، وبحد أدنى مريح دائماً.
    if(panel.hidden){input.style.height='';return;}
    input.style.height='auto';
    input.style.height=
      Math.max(52,Math.min(input.scrollHeight+2,120))+'px';
  }

  fab.addEventListener('click',openPanel);
  closeBtn.addEventListener('click',closePanel);
  newBtn.addEventListener('click',function(){
    resetChat();
    input.focus();
  });
  document.addEventListener('keydown',function(e){
    if(e.key==='Escape'&&!panel.hidden&&lightbox.hidden)closePanel();
  });
  input.addEventListener('input',updateCount);
  input.addEventListener('keydown',function(e){
    if(e.key==='Enter'&&!e.shiftKey){
      e.preventDefault();
      form.requestSubmit();
    }
  });

  // زر «اسأل المساعد عن هذه الصورة» تحت كل صورة يثبّت كودها ويفتح المساعد.
  // تفويض على الصفحة كلها حتى تعمل نسخ الصور في «المهمة» أيضاً.
  document.addEventListener('click',function(e){
    var btn=e.target.closest?e.target.closest('[data-ask-lesson]'):null;
    if(!btn)return;
    setSelectedLesson(btn.closest('[data-lesson-id]'),true);
    openPanel();
  });

  // زر «اسأل المساعد عن هذا النموذج» في صفحة حل اختبار جاهز
  var readyAskBtn=document.getElementById('readyAskAi');
  if(readyAskBtn)readyAskBtn.addEventListener('click',function(){
    refreshSubject();
    openPanel();
  });

  // عارض تكبير الصور: الضغط على الصورة يفتحها كاملة، والضغط عليها
  // داخل العارض يكبّرها أكثر مع إمكانية التمرير، وزر الإغلاق يرجع للصفحة
  var lightboxTitle=document.getElementById('lightboxTitle');
  var lightboxImage=document.getElementById('lightboxImage');
  var lightboxImageBtn=document.getElementById('lightboxImageBtn');
  var lightboxScroll=document.getElementById('lightboxScroll');
  var lightboxClose=document.getElementById('lightboxClose');
  var lightboxReturnFocus=null;
  var lightboxToken=0;
  var lightboxFull=null;
  var lbFullState=''; // '' لم تُطلب بعد، loading تُحمّل، done وصلت الأصلية
  // الصورة لا تُسحب سحباً أصلياً أبداً: الشبح كان يسرق حركة الماوس
  // فيلغي التحريك المكبّر. التحريك هنا بالمؤشر فقط.
  // ---------- علامة وملاحظة على صورة الملخص نفسها ----------
  // نفس تجربة نماذج «اختبار جاهز»: زر «★ علامة» يفعّل الأداة،
  // والضغطة على مكان الصورة تحط النجمة هناك مباشرة بأي تكبير،
  // وتقدر تحط أكثر من علامة، والضغط على النجمة يحذفها. «✎ ملاحظة»
  // تحط ملاحظة بمكانها وتُعدَّل أو تُحذف بالضغط عليها. بحسابك
  // تنحفظ العلامات والملاحظات عند الخادم داخل قائمة «الملاحظات»
  // مدخلاً واحداً لمكان الصورة مهما كثرت علاماتها، فيظهر في
  // «المهمة» و«الملاحظات المسجلة» ويفتح الصورة بعلاماتها.
  // بدون حساب تنحط العلامة وتبقى ظاهرة في هذه الجلسة فقط.
  var lightboxPins=document.getElementById('lightboxPins');
  var lightboxMarkBtn=document.getElementById('lightboxMarkBtn');
  var lightboxNoteBtn=document.getElementById('lightboxNoteBtn');
  var lightboxHint=document.getElementById('lightboxHint');
  var LB_HINT_DEFAULT='قرّب بإصبعين أو عجلة الماوس، واسحب للتحريك، '+
    'واضغط مرتين للتكبير أو الإعادة. وللعلامة: اضغط «★ علامة» ثم اضغط مكان المهم على الصورة';
  var lbTool=null; // 'mark' | 'note' | null
  var lbLesson=null; // {id,title,subject} للصورة المفتوحة
  var lbPinsByLesson={}; // lessonId -> {marks:[],notes:[]}
  var lbPinsLoaded={};
  var lbSaveTimer=null,lbSaveBusy=false,lbSaveDirty=false;
  function lbToken(){
    try{return localStorage.getItem('finalExamAccountToken')||'';}
    catch(e){return '';}
  }
  function lbPinsOf(id){
    if(!lbPinsByLesson[id])lbPinsByLesson[id]={marks:[],notes:[]};
    return lbPinsByLesson[id];
  }
  function lbSetHint(text){
    if(lightboxHint)lightboxHint.textContent=text;
  }
  function lbSetTool(tool){
    lbTool=(lbTool===tool)?null:tool;
    lbLastTap=null;
    if(lightboxMarkBtn){
      lightboxMarkBtn.classList.toggle('is-active',lbTool==='mark');
      lightboxMarkBtn.setAttribute('aria-pressed',lbTool==='mark'?'true':'false');
    }
    if(lightboxNoteBtn){
      lightboxNoteBtn.classList.toggle('is-active',lbTool==='note');
      lightboxNoteBtn.setAttribute('aria-pressed',lbTool==='note'?'true':'false');
    }
    lightbox.classList.toggle('tool-mark',lbTool==='mark');
    lightbox.classList.toggle('tool-note',lbTool==='note');
    lbSetHint(lbTool==='mark'
      ?'العلامة مفعّلة ★ اضغط مكان المهم على الصورة وتنحط النجمة مباشرة، '+
       'وتقدر تحط أكثر من علامة. اضغط النجمة لحذفها، واضغط «علامة» مرة ثانية للإيقاف.'
      :lbTool==='note'
      ?'الملاحظة مفعّلة ✎ اضغط مكانها على الصورة واكتب، واضغط علامتها لتعديلها أو حذفها.'
      :LB_HINT_DEFAULT);
  }
  if(lightboxMarkBtn)lightboxMarkBtn.addEventListener('click',function(){
    lbSetTool('mark');
  });
  if(lightboxNoteBtn)lightboxNoteBtn.addEventListener('click',function(){
    lbSetTool('note');
  });
  function lbApi(path,method,body){
    return fetch(AI_WORKER_URL+path,{
      method:method||'GET',
      headers:Object.assign({'Content-Type':'application/json'},
        lbToken()?{Authorization:'Bearer '+lbToken()}:{}),
      body:body?JSON.stringify(body):undefined
    }).then(function(r){
      return r.json().catch(function(){return {};}).then(function(data){
        if(!r.ok)throw new Error(data.error||'ما ضبط الحفظ');
        return data;
      });
    });
  }
  function lbMergePins(id,data){
    if(!data)return;
    var mine=lbPinsOf(id);
    ['marks','notes'].forEach(function(kind){
      var seen={};
      mine[kind].forEach(function(x){seen[x.id]=1;});
      (data[kind]||[]).forEach(function(x){
        if(x&&x.id&&!seen[x.id]&&isFinite(x.x)&&isFinite(x.y))
          mine[kind].push(x);
      });
    });
  }
  function lbLoadPins(){
    if(!lbLesson||!lbToken()||lbPinsLoaded[lbLesson.id])return;
    var id=lbLesson.id;
    lbPinsLoaded[id]=true;
    lbApi('/api/account/lists').then(function(res){
      var list=(res.lists||[]).filter(function(l){return l.id==='notes';})[0];
      if(!list)return;
      var item=(list.items||[]).filter(function(x){
        return x&&x.key==='lesson-marks:'+id;
      })[0];
      if(!item)return;
      lbMergePins(id,item);
      if(lbLesson&&lbLesson.id===id&&!lightbox.hidden)lbRenderPins();
    }).catch(function(){lbPinsLoaded[id]=false;});
  }
  function lbSavePins(){
    if(lbSaveBusy||!lbLesson||!lbToken())return;
    lbSaveBusy=true;lbSaveDirty=false;
    var lesson=lbLesson,data=lbPinsOf(lesson.id);
    var marks=data.marks.slice(),notes=data.notes.slice();
    var key='lesson-marks:'+lesson.id;
    lbApi('/api/account/lists').then(function(res){
      var list=(res.lists||[]).filter(function(l){return l.id==='notes';})[0];
      if(!list)throw new Error('no-notes-list');
      var items=(list.items||[]).filter(function(x){return !x||x.key!==key;});
      if(marks.length||notes.length){
        items.unshift({
          key:key,kind:'lesson-marks',
          title:lesson.title,place:lesson.subject,subject:lesson.subject,
          lessonId:lesson.id,status:'todo',at:Date.now(),
          marks:marks,notes:notes
        });
      }
      return lbApi('/api/account/lists/'+encodeURIComponent(list.id),'PUT',
        {name:list.name,items:items});
    }).then(function(res){
      // تحقق من رجوع العلامات نفسها من الخادم، لا افتراض الحفظ
      var saved=null;
      if(res&&res.list)
        saved=(res.list.items||[]).filter(function(x){
          return x&&x.key===key;
        })[0]||null;
      var ok=(!marks.length&&!notes.length&&!saved)||
        (saved&&(saved.marks||[]).length===marks.length&&
         (saved.notes||[]).length===notes.length);
      if(lbLesson&&lbLesson.id===lesson.id&&!lightbox.hidden)
        lbSetHint(ok
          ?'محفوظة في حسابك ✓ تلقاها في «المهمة» و«الملاحظات المسجلة» وتفتح الصورة بعلاماتها.'
          :'انحطت على الصورة، بس ما تأكد حفظها بحسابك. جرّب مرة ثانية.');
    }).catch(function(){
      lbSaveDirty=true;
      if(lbLesson&&lbLesson.id===lesson.id&&!lightbox.hidden)
        lbSetHint('انحطت على الصورة، بس ما انحفظت بحسابك. تأكد من النت وبتُعاد المحاولة.');
    }).then(function(){
      lbSaveBusy=false;
      if(lbSaveDirty){
        if(lbSaveTimer)clearTimeout(lbSaveTimer);
        lbSaveTimer=setTimeout(lbSavePins,2500);
      }
    });
  }
  function lbAfterPinsChange(msg){
    lbRenderPins();
    if(!lbToken()){
      lbSetHint(msg+' بدون حساب تبقى بهذه الجلسة بس، سجّل دخولك عشان تنحفظ بحسابك.');
      return;
    }
    lbSetHint(msg+' يُحفظ في حسابك…');
    lbSaveDirty=true;
    if(lbSaveTimer)clearTimeout(lbSaveTimer);
    lbSaveTimer=setTimeout(lbSavePins,600);
  }
  function lbCloseNoteEditor(){
    var old=document.querySelector('.lightbox-note-editor');
    if(old)old.remove();
  }
  function lbOpenNoteEditor(existing,pt){
    lbCloseNoteEditor();
    var wrap=document.createElement('div');
    wrap.className='ready-note-editor lightbox-note-editor';
    wrap.innerHTML='<label>ملاحظة<textarea rows="3" maxlength="500" '+
      'placeholder="اكتب ملاحظتك"></textarea></label>'+
      '<div class="ready-note-actions"><button type="button" class="is-done">حفظ</button>'+
      (existing?'<button type="button" class="is-delete">حذف</button>':'')+
      '<button type="button" class="is-cancel">إلغاء</button></div>';
    document.body.appendChild(wrap);
    var area=wrap.querySelector('textarea');
    if(existing)area.value=existing.text||'';
    area.focus();
    wrap.querySelector('.is-done').addEventListener('click',function(){
      var text=area.value.trim();
      if(!text){lbCloseNoteEditor();return;}
      if(existing){existing.text=text;existing.updatedAt=Date.now();}
      else lbPinsOf(lbLesson.id).notes.push({
        id:'n'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),
        x:pt[0],y:pt[1],text:text,createdAt:Date.now(),updatedAt:Date.now()
      });
      lbCloseNoteEditor();
      lbAfterPinsChange('انحطت الملاحظة ✎');
    });
    var del=wrap.querySelector('.is-delete');
    if(del)del.addEventListener('click',function(){
      var data=lbPinsOf(lbLesson.id);
      data.notes=data.notes.filter(function(x){return x.id!==existing.id;});
      lbCloseNoteEditor();
      lbAfterPinsChange('انحذفت الملاحظة.');
    });
    wrap.querySelector('.is-cancel').addEventListener('click',lbCloseNoteEditor);
    wrap.addEventListener('pointerdown',function(e){e.stopPropagation();});
  }
  function lbRenderPins(){
    if(!lightboxPins)return;
    lightboxPins.innerHTML='';
    if(!lbLesson)return;
    var data=lbPinsOf(lbLesson.id);
    [['mark',data.marks],['note',data.notes]].forEach(function(pair){
      pair[1].forEach(function(pin){
        var btn=document.createElement('button');
        btn.type='button';
        btn.className='ready-pin ready-pin-'+pair[0];
        btn.style.left=(pin.x*100)+'%';
        btn.style.top=(pin.y*100)+'%';
        btn.textContent=pair[0]==='mark'?'★':'✎';
        btn.title=pair[0]==='mark'?'علامة مهمة، اضغط لحذفها':(pin.text||'ملاحظة');
        btn.setAttribute('aria-label',btn.title);
        btn.addEventListener('pointerdown',function(e){e.stopPropagation();btn.dataset.tapped='1';});
        btn.addEventListener('click',function(e){
          e.preventDefault();e.stopPropagation();
          // نفس الضغطة التي حطّت النجمة يصل clickها إليها فتحذفها
          // فوراً؛ تجاهلها لحظة، والضغطة التالية تحذف عادياً.
          if(pair[0]==='mark'&&!btn.dataset.tapped&&Date.now()-(pin.createdAt||0)<600)return;
          if(pair[0]==='mark'){
            var d=lbPinsOf(lbLesson.id);
            d.marks=d.marks.filter(function(x){return x.id!==pin.id;});
            lbAfterPinsChange('انحذفت العلامة.');
          }else lbOpenNoteEditor(pin,null);
        });
        lightboxPins.appendChild(btn);
      });
    });
  }
  function lbPlacePin(x,y){
    if(!lbLesson||!lbTool)return;
    x=Math.min(0.995,Math.max(0.005,x));
    y=Math.min(0.995,Math.max(0.005,y));
    if(lbTool==='mark'){
      lbPinsOf(lbLesson.id).marks.push({
        id:'m'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),
        x:x,y:y,createdAt:Date.now(),updatedAt:Date.now()
      });
      lbAfterPinsChange('انحطت العلامة ★ اضغط مكان ثانٍ لعلامة ثانية، أو اضغط النجمة لحذفها.');
      return;
    }
    if(!lbToken()){
      lbSetHint('سجّل دخولك عشان تحفظ الملاحظات بحسابك.');
      if(window.__ensureAccount)window.__ensureAccount().then(function(){
        if(window.__accountOpen)window.__accountOpen();
      }).catch(function(){});
      return;
    }
    lbOpenNoteEditor(null,[x,y]);
  }
  window.addEventListener('account-changed',function(e){
    if(e.detail&&e.detail.loggedIn&&lbLesson&&!lightbox.hidden){
      lbPinsLoaded[lbLesson.id]=false;
      lbLoadPins();
      var data=lbPinsOf(lbLesson.id);
      if(data.marks.length||data.notes.length)lbAfterPinsChange('انحطت علاماتك.');
    }
  });
  lightboxImage.draggable=false;
  lightbox.addEventListener('dragstart',function(e){e.preventDefault();});
  function closeLightbox(){
    lbCloseNoteEditor();
    if(lbTool)lbSetTool(lbTool); // إيقاف أداة العلامة/الملاحظة عند الإغلاق
    lightbox.hidden=true;
    lightbox.classList.remove('zoomed');
    if(window.__lightboxResetZoom)window.__lightboxResetZoom();
    document.body.classList.remove('lightbox-open');
    if(lightboxReturnFocus)lightboxReturnFocus.focus();
  }
  // تفويض حتى تعمل نسخ الصور في «المهمة» مثل الأصلية تماماً
  document.addEventListener('click',function(e){
    var btn=e.target.closest?e.target.closest('[data-zoom-image]'):null;
    if(!btn||lightbox.contains(btn))return;
    {
      var figure=btn.closest('[data-lesson-id]');
      var img=btn.querySelector('img');
      setSelectedLesson(figure,false);
      lightboxTitle.textContent=figure.getAttribute('data-lesson-title');
      lbLesson={
        id:figure.getAttribute('data-lesson-id'),
        title:figure.getAttribute('data-lesson-title')||'صورة',
        subject:figure.getAttribute('data-lesson-subject')||''
      };
      if(lbTool)lbSetTool(lbTool);
      lbSetHint(LB_HINT_DEFAULT);
      lbRenderPins();
      lbLoadPins();
      // أول ما يظهر هو نفس نسخة الصورة المعروضة في الصفحة أصلاً
      // (currentSrc المحفوظة والمفكوكة)، فتُرسم فوراً بلا وميض
      // أبيض ولا انتظار نسخة أكبر. والأصلية عالية الجودة تُطلب
      // بعد الفتح وتُبدَّل مكانها بعد فك ترميزها فقط (lbLoadFull).
      var full=img.getAttribute('data-full');
      var cached=img.currentSrc||img.getAttribute('src')||'';
      var display=cached||img.getAttribute('data-src')||full;
      lightboxFull=full;
      lightboxToken++;
      var token=lightboxToken;
      // نسبة أبعاد الصورة محجوزة من أول لحظة حتى لا تنهار منطقة
      // العرض أو تقفز قبل وصول أي نسخة غير محفوظة.
      var iw=img.getAttribute('width'),ih=img.getAttribute('height');
      lightboxImage.style.aspectRatio=(iw&&ih)?(iw+' / '+ih):'';
      if(cached){
        lightboxImage.src=display;
      }else{
        // نسخة غير محفوظة: لا تُعرض إلا بعد فك ترميزها، وتبقى
        // منطقة العرض داكنة بنسبة الأبعاد المحجوزة بلا بياض.
        lightboxImage.removeAttribute('src');
        var preDisplay=new Image();
        preDisplay.decoding='async';
        var showDisplay=function(){
          if(token===lightboxToken&&
             lightboxImage.getAttribute('src')!==full)
            lightboxImage.src=display;
        };
        preDisplay.onerror=showDisplay;
        preDisplay.src=display;
        if(preDisplay.decode)
          preDisplay.decode().then(showDisplay).catch(function(){
            if(preDisplay.complete&&preDisplay.naturalWidth)
              showDisplay();
            else preDisplay.onload=showDisplay;
          });
        else preDisplay.onload=showDisplay;
      }
      lightboxImage.alt=img.alt;
      lbFullState='';
      lightbox.classList.remove('zoomed');
      if(window.__lightboxResetZoom)window.__lightboxResetZoom();
      lightbox.hidden=false;
      // الأصلية عالية الجودة تُطلب فور فتح العارض (لا قبل فتحه،
      // حتى يبقى تصفح الدروس خفيفاً)، وتُبدَّل مكان نسخة العرض
      // لحظة وصولها، فإذا كبّر الطالب وجدها حادة لا مغبشة.
      lbLoadFull();
      document.body.classList.add('lightbox-open');
      lightboxReturnFocus=btn;
      lightboxClose.focus();
    }
  });
  // تكبير عام: قرص إصبعين، عجلة ماوس، سحب للتحريك، نقر مزدوج، وأزرار +/−
  var lbScale=1,lbX=0,lbY=0,lbPointers=new Map(),lbGesture=null,lbSuppressClick=false;
  var lbLastTap=null; // نقر مزدوج باللمس: سفاري الجوال لا يضمن dblclick
  function lbClamp(v,a,b){return Math.max(a,Math.min(b,v));}
  function lbApply(){
    lbScale=lbClamp(lbScale,1,5);
    if(lbScale===1){lbX=0;lbY=0;}
    var maxX=(lightboxImageBtn.offsetWidth*(lbScale-1))/2+40;
    var maxY=(lightboxImageBtn.offsetHeight*(lbScale-1))/2+40;
    lbX=lbClamp(lbX,-maxX,maxX);lbY=lbClamp(lbY,-maxY,maxY);
    lightboxImageBtn.style.transform='translate('+lbX+'px,'+lbY+'px) scale('+lbScale+')';
    // النجمات داخل الصورة المكبّرة، فتُعاكس بمقياسها وتبقى بحجمها
    lightboxImageBtn.style.setProperty('--lb-scale',lbScale);
    lightbox.classList.toggle('zoomed',lbScale>1.01);
    var reset=document.getElementById('lightboxZoomReset');
    if(reset)reset.textContent=Math.round(lbScale*100).toLocaleString('ar-EG')+'٪';
    if(lbScale>1.01)lbLoadFull();
  }
  function lbLoadFull(){
    if(!lightboxFull||lbFullState==='loading'||lbFullState==='done')return;
    if(lightboxImage.getAttribute('src')===lightboxFull){
      lbFullState='done';return;
    }
    lbFullState='loading';
    var token=lightboxToken,full=lightboxFull,pre=new Image();
    pre.decoding='async';
    if('fetchPriority' in pre)pre.fetchPriority='high';
    // الأصلية لا تُبدَّل مكان نسخة العرض إلا بعد فك ترميزها كاملة،
    // ونسخة العرض باقية ظاهرة حتى تجهز، فلا وميض أبيض عند التبديل
    // ولا عند التكبير (+) قبل وصولها.
    var swapFull=function(){
      if(token!==lightboxToken)return;
      lbFullState='done';
      lightboxImage.src=full;
    };
    pre.onerror=function(){if(token===lightboxToken)lbFullState='';};
    pre.src=full;
    if(pre.decode)
      pre.decode().then(swapFull).catch(function(){
        if(token!==lightboxToken)return;
        if(pre.complete&&pre.naturalWidth)swapFull();
        else if(lbFullState==='loading')pre.onload=swapFull;
      });
    else pre.onload=swapFull;
  }
  function lbReset(){lbScale=1;lbX=0;lbY=0;lbApply();}
  function lbZoomAt(factor,cx,cy){
    var old=lbScale,next=lbClamp(old*factor,1,5);
    if(next===old)return;
    var rect=lightboxScroll.getBoundingClientRect();
    var px=(cx==null?rect.left+rect.width/2:cx)-(rect.left+rect.width/2);
    var py=(cy==null?rect.top+rect.height/2:cy)-(rect.top+rect.height/2);
    lbX=px-(px-lbX)*(next/old);
    lbY=py-(py-lbY)*(next/old);
    lbScale=next;lbApply();
  }
  window.__lightboxResetZoom=lbReset;
  lightboxImageBtn.addEventListener('click',function(e){
    if(lbSuppressClick){lbSuppressClick=false;e.preventDefault();return;}
  });
  lightboxImageBtn.addEventListener('dblclick',function(e){
    e.preventDefault();
    if(lbTool)return; // بأداة العلامة الضغطتان علامتان، لا تكبير
    if(lbScale>1.01)lbReset();else lbZoomAt(2.2,e.clientX,e.clientY);
  });
  lightboxScroll.addEventListener('wheel',function(e){
    e.preventDefault();
    lbZoomAt(Math.exp(-e.deltaY*0.0015),e.clientX,e.clientY);
  },{passive:false});
  ['gesturestart','gesturechange'].forEach(function(name){
    lightboxScroll.addEventListener(name,function(e){e.preventDefault();},{passive:false});
  });
  lightboxScroll.addEventListener('pointerdown',function(e){
    if(e.pointerType==='mouse'&&e.button!==0)return;
    if(e.target.closest&&e.target.closest('.lightbox-bar'))return;
    // منع سحب الصورة الأصلي وتحديدها بالماوس حتى تتحرك المكبّرة
    // مع المؤشر بدل شبح السحب.
    if(e.pointerType==='mouse')e.preventDefault();
    try{lightboxScroll.setPointerCapture(e.pointerId);}catch(err){}
    lbPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(lbPointers.size===2){
      var pts=Array.from(lbPointers.values());
      lbGesture={type:'pinch',dist:Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y),
        midX:(pts[0].x+pts[1].x)/2,midY:(pts[0].y+pts[1].y)/2,scale:lbScale,x:lbX,y:lbY};
    }else{
      lbGesture={type:'pan',x:e.clientX,y:e.clientY,lbX:lbX,lbY:lbY,moved:false};
    }
  });
  lightboxScroll.addEventListener('pointermove',function(e){
    if(!lbPointers.has(e.pointerId)||!lbGesture)return;
    lbPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(lbGesture.type==='pinch'&&lbPointers.size>=2){
      var pts=Array.from(lbPointers.values());
      var dist=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y);
      var midX=(pts[0].x+pts[1].x)/2,midY=(pts[0].y+pts[1].y)/2;
      lbScale=lbGesture.scale;lbX=lbGesture.x;lbY=lbGesture.y;
      lbZoomAt(dist/Math.max(1,lbGesture.dist),midX,midY);
      lbX+=midX-lbGesture.midX;lbY+=midY-lbGesture.midY;lbApply();
      lbSuppressClick=true;
    }else if(lbGesture.type==='pan'){
      var dx=e.clientX-lbGesture.x,dy=e.clientY-lbGesture.y;
      // الحركة تُحسب بأي تكبير: السحب تحريك، والضغطة الثابتة علامة
      if(Math.hypot(dx,dy)>6)lbGesture.moved=true;
      if(lbScale>1.01){
        lbX=lbGesture.lbX+dx;lbY=lbGesture.lbY+dy;lbApply();
      }
      if(lbGesture.moved)lbSuppressClick=true;
    }
  });
  function lbEndPointer(e){
    var wasPan=lbGesture&&lbGesture.type==='pan'&&!lbGesture.moved;
    lbPointers.delete(e.pointerId);
    // أداة العلامة/الملاحظة: ضغطة ثابتة على الصورة نفسها تحطها
    // بمكانها مباشرة (لمس أو ماوس، بأي تكبير)، والسحب يبقى تحريكاً
    // والقرص بإصبعين يبقى تكبيراً ولا يحط علامة بالغلط.
    if(e.type==='pointerup'&&wasPan&&lbPointers.size===0&&lbTool&&lbLesson){
      var rect=lightboxImage.getBoundingClientRect();
      if(rect.width&&e.clientX>=rect.left&&e.clientX<=rect.right&&
         e.clientY>=rect.top&&e.clientY<=rect.bottom){
        lbSuppressClick=true;lbLastTap=null;
        lbPlacePin((e.clientX-rect.left)/rect.width,
                   (e.clientY-rect.top)/rect.height);
      }
    }else if(e.type==='pointerup'&&wasPan&&e.pointerType!=='mouse'&&lbPointers.size===0){
      var now=performance.now();
      if(lbLastTap&&now-lbLastTap.t<380&&
         Math.hypot(e.clientX-lbLastTap.x,e.clientY-lbLastTap.y)<44){
        lbLastTap=null;lbSuppressClick=true;
        if(lbScale>1.01)lbReset();else lbZoomAt(2.2,e.clientX,e.clientY);
      }else{
        lbLastTap={t:now,x:e.clientX,y:e.clientY};
      }
    }
    if(lbPointers.size===1){
      var p=Array.from(lbPointers.values())[0];
      lbGesture={type:'pan',x:p.x,y:p.y,lbX:lbX,lbY:lbY,moved:true};
    }else if(lbPointers.size===0)lbGesture=null;
  }
  lightboxScroll.addEventListener('pointerup',lbEndPointer);
  lightboxScroll.addEventListener('pointercancel',lbEndPointer);
  var lbIn=document.getElementById('lightboxZoomIn');
  var lbOut=document.getElementById('lightboxZoomOut');
  var lbResetBtn=document.getElementById('lightboxZoomReset');
  if(lbIn)lbIn.addEventListener('click',function(){lbZoomAt(1.35);});
  if(lbOut)lbOut.addEventListener('click',function(){lbZoomAt(1/1.35);});
  if(lbResetBtn)lbResetBtn.addEventListener('click',lbReset);
  lightboxClose.addEventListener('click',closeLightbox);
  // التقاط المؤشر على منطقة التمرير يعيد توجيه click إليها، فلا نغلق
  // إذا بدأت الضغطة على الصورة نفسها (تكبير/سحب)، فقط على الفراغ حولها
  var lbDownOnImage=false;
  lightboxScroll.addEventListener('pointerdown',function(e){
    lbDownOnImage=!!(e.target.closest&&e.target.closest('#lightboxImageBtn'));
  },true);
  lightbox.addEventListener('click',function(e){
    if(lbDownOnImage){lbDownOnImage=false;return;}
    if(e.target===lightbox||e.target===lightboxScroll)closeLightbox();
  });
  document.addEventListener('keydown',function(e){
    if(e.key==='Escape'&&!lightbox.hidden){
      e.preventDefault();
      closeLightbox();
    }
  });

  // إرسال السؤال للـ Worker مع إعادة محاولة تلقائية:
  // الخدمة قد ترد «غير متوفر» أو تتأخر نحو دقيقة في أول محاولة،
  // فلا نستسلم من أول مرة؛ نعيد حتى ٣ محاولات بمهلة ٩٠ ثانية لكل محاولة.
  // اختبار جاهز: لكل نموذج ملف TXT نظيف، كل فقرة فيه تبدأ
  // بـ[رقم السؤال-رقم الفقرة] ثم رقم صورة الأسئلة ورقم صورة
  // الإجابات، وبعدها السؤال وخياراته ومصدره بالكتاب وإجابته.
  // يُطلب ملف النموذج الحالي فقط عند أول سؤال عنه، وتُرسل منه
  // الفقرة المقصودة وحدها (لا حزمة فقرات تلخبط المساعد):
  // «السؤال الأول» تعني الفقرة الأولى [1-1]، و«السؤال الأول
  // فقرة ٣» تعني [1-3]، و«فقرة ٣» وحدها فقرة ٣ في الصورة التي
  // أمام الطالب، وبلا رقم تُختار أقرب فقرة لكلماته، فإن لم توجد
  // ففقرات الصورة الحالية. الرد يبدأ برقم الصورة أولاً، ثم شرح
  // السؤال في غير المحلول (وتُحذف سطور الإجابة من النص المرسل
  // أصلاً) أو شرح الجواب في المحلول، دون طلب فتح صفحة الدرس
  // أو أي صفحة؛ الطالب داخل صفحة الحل وأمام الصورة أصلاً.
  var readyTxtCache={};
  function normalizeAr(s){
    return String(s)
      .replace(/[٠-٩]/g,function(d){return '٠١٢٣٤٥٦٧٨٩'.indexOf(d);})
      .replace(/[ً-ٰٟـ]/g,'')
      .replace(/[إأآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه')
      .replace(/ؤ/g,'و').replace(/ئ/g,'ي');
  }
  var READY_ORDINALS={
    'واحد':1,'واحده':1,'اثنين':2,'اثنان':2,'ثلاثه':3,'اربعه':4,
    'خمسه':5,'سته':6,'سبعه':7,'ثمانيه':8,'تسعه':9,'عشره':10,
    'اول':1,'الاول':1,'الاولي':1,'الثاني':2,'الثانيه':2,
    'الثالث':3,'الثالثه':3,'الرابع':4,'الرابعه':4,'الخامس':5,'الخامسه':5,
    'السادس':6,'السادسه':6,'السابع':7,'السابعه':7,'الثامن':8,'الثامنه':8,
    'التاسع':9,'التاسعه':9,'العاشر':10,'العاشره':10,'الحادي عشر':11,
    'الثاني عشر':12,'الثالث عشر':13,'الرابع عشر':14,'الخامس عشر':15,
    'السادس عشر':16,'السابع عشر':17,'الثامن عشر':18,'التاسع عشر':19,
    'العشرون':20,'العشرين':20
  };
  var READY_ORD_RE='(الحادي عشر|الثاني عشر|الثالث عشر|الرابع عشر|'+
    'الخامس عشر|السادس عشر|السابع عشر|الثامن عشر|التاسع عشر|'+
    'العشرون|العشرين|الاول|الاولي|الثاني|الثانيه|الثالث|الثالثه|'+
    'الرابع|الرابعه|الخامس|الخامسه|السادس|السادسه|السابع|السابعه|'+
    'الثامن|الثامنه|التاسع|التاسعه|العاشر|العاشره|اول|واحد|واحده|'+
    'اثنين|اثنان|ثلاثه|اربعه|خمسه|سته|سبعه|ثمانيه|تسعه|عشره|\\d{1,2})';
  function readyRef(norm,keyword){
    var m=norm.match(new RegExp(keyword+'\\s+'+READY_ORD_RE));
    if(!m)return null;
    return /^\d+$/.test(m[1])?parseInt(m[1],10):READY_ORDINALS[m[1]];
  }
  function arDigits(n){
    return String(n).replace(/\d/g,function(d){return '٠١٢٣٤٥٦٧٨٩'[d];});
  }
  function readyContext(question){
    var ready=readyState();
    if(!ready)return Promise.resolve(null);
    if(!readyTxtCache[ready.model]){
      readyTxtCache[ready.model]=fetch(ready.txt+'?v=20261229-ready-choice1')
        .then(function(r){return r.ok?r.text():'';})
        .catch(function(){return '';});
    }
    return readyTxtCache[ready.model].then(function(text){
      var solved=ready.answersShown;
      var totalQ=ready.qPages||0,totalA=ready.aPages||0;
      var totals=text.match(/صفحات الأسئلة: (\d+) \| صفحات الإجابات: (\d+)/);
      if(totals){totalQ=parseInt(totals[1],10);totalA=parseInt(totals[2],10);}
      var blocks=[];
      text.split(/\n(?=\[)/).forEach(function(raw){
        var m=raw.match(/^\[(\d+)-(\d+)\] (?:صورة|صفحة) الأسئلة (\d+) \| (?:صورة|صفحة) الإجابات (\d+) \|/);
        if(m)blocks.push({raw:raw.trim(),sec:+m[1],item:+m[2],
          qImg:+m[3],aImg:+m[4],seq:blocks.length+1});
      });
      var primary=null,chosen=[];
      if(blocks.length){
        var norm=normalizeAr(question);
        var exact=norm.match(/\[(\d+)-(\d+)\]/);
        var secRef=readyRef(norm,'السوال'); // بعد التطبيع: السؤال تصير السوال
        var itemRef=readyRef(norm,'(?:الفقره|فقره)');
        var numRef=readyRef(norm,'رقم');
        function find(fn){for(var i=0;i<blocks.length;i++)if(fn(blocks[i]))return blocks[i];return null;}
        if(exact){
          primary=find(function(b){return b.sec===+exact[1]&&b.item===+exact[2];});
        }else if(secRef&&itemRef){
          primary=find(function(b){return b.sec===secRef&&b.item===itemRef;});
        }else if(itemRef){
          var curImg=solved?ready.aPage:ready.qPage;
          primary=find(function(b){
            return b.item===itemRef&&(solved?b.aImg:b.qImg)===curImg;
          })||find(function(b){return b.item===itemRef;});
        }else if(secRef||numRef){
          // «السؤال الأول» وحدها: الفقرة الأولى في النموذج [1-1]
          var seq=secRef||numRef;
          if(seq>=1&&seq<=blocks.length)primary=blocks[seq-1];
        }
        if(!primary){
          var stop={'اشرح':1,'شرح':1,'السوال':1,'سوال':1,'الجواب':1,
            'اجابه':1,'الاجابه':1,'ليش':1,'لماذا':1,'هذا':1,'هذه':1,
            'النموذج':1,'صفحه':1,'صوره':1,'فقره':1,'الفقره':1,'رقم':1,
            'اختر':1,'الصحيحه':1,'الكتاب':1,'المصدر':1,'وين':1,
            'موجود':1,'الحل':1,'افهم':1,'يعني':1,'المطلوب':1,'ابي':1,
            'ابغي':1,'اريد':1,'ممكن':1,'سمحت':1,'عندي':1};
          var words=norm.split(/[^؀-ۿA-Za-z0-9]+/).filter(function(w){
            return w.length>2&&!stop[w];
          });
          var best=null,bestScore=0;
          blocks.forEach(function(b){
            var nb=normalizeAr(b.raw),score=0;
            words.forEach(function(w){if(nb.indexOf(w)!==-1)score++;});
            if(score>bestScore){bestScore=score;best=b;}
          });
          if(best&&(bestScore>=2||words.some(function(w){return w.length>=7;})))primary=best;
        }
        if(primary)chosen=[primary];
        else if(!secRef&&!itemRef&&!numRef&&
                !/(الصوره|النموذج|هذا|هذي|هذه)/.test(norm)){
          // سؤال عن شيء ثانٍ لا يطابق أي فقرة ولا يشير للنموذج:
          // يُترك للمساعد العام بدل حبسه في فقرات الصفحة الحالية
          return null;
        }else{
          var page=solved?ready.aPage:ready.qPage;
          chosen=blocks.filter(function(b){
            return (solved?b.aImg:b.qImg)===page;
          }).slice(0,4);
          if(!chosen.length)chosen=blocks.slice(0,1);
          primary=chosen[0];
        }
      }
      if(!primary){
        delete readyTxtCache[ready.model];
        primary={qImg:ready.qPage||1,aImg:ready.aPage||1};
      }
      var firstLine=solved
        ?'الصورة '+arDigits(primary.aImg)+' — صفحة الإجابات '+
          arDigits(primary.aImg)+(totalA?' من '+arDigits(totalA):'')+
          ' (السؤال في صورة الأسئلة '+arDigits(primary.qImg)+')، '+ready.modelName
        :'الصورة '+arDigits(primary.qImg)+' — صفحة الأسئلة '+
          arDigits(primary.qImg)+(totalQ?' من '+arDigits(totalQ):'')+
          '، '+ready.modelName;
      var instruction='سياق مباشر من صفحة حل اختبار جاهز كيمياء: '+
        'الطالب الآن داخل صفحة الحل وأمام الصورة، يحل '+ready.modelName+
        (solved?' وقد أظهر الإجابات (نموذج محلول). '
               :' ولم يُظهر الإجابات بعد (نموذج غير محلول). ')+
        'ابدأ ردك بهذا السطر حرفياً قبل أي كلام آخر: «'+firstLine+'» '+
        'ثم اشرح مباشرة. '+
        (solved
          ?'اشرح الجواب: ليش هو الصحيح بخطوات قصيرة، وليش أقرب بديل '+
           'غلط إن وجد، ثم اذكر مصدره بالكتاب (الوحدة والدرس والصفحة) '+
           'إن كان مكتوباً في النص المرفق، وإن لم يكن مكتوباً فلا تخترعه. '
          :'اشرح السؤال: وش المطلوب بالضبط، ومعنى المصطلح أو القانون '+
           'اللي يقوم عليه، وخطوة يبدأ بها الحل، ثم اذكر مصدره بالكتاب '+
           '(الوحدة والدرس والصفحة) إن كان مكتوباً في النص المرفق، وإن لم يكن مكتوباً فلا تخترعه. لا تكشف الإجابة '+
           'النهائية ولا حرف الخيار الصحيح؛ يحل بنفسه ثم يضغط '+
           '«إظهار الإجابات». ')+
        'ممنوع منعاً باتاً أن تطلب منه فتح صفحة الدرس أو صفحة المادة '+
        'أو أي صفحة أخرى، وممنوع تقول إنك لا ترى الصورة أو لا تعرف '+
        'السؤال؛ نص الفقرة المقصودة مرفق كاملاً تحت، فاعتمد عليه '+
        'وحده في نص السؤال ومصدره ورقم صورته، ولا تخترع صفحة غير '+
        'مكتوبة فيه، ولا تذكر ملف TXT ولا هذا السياق.';
      if(!chosen.length)return instruction;
      var excerpt=chosen.map(function(b){return b.raw;}).join('\n\n');
      if(!solved){
        excerpt=excerpt.split('\n').filter(function(line){
          return line.indexOf('الإجابة:')!==0;
        }).join('\n');
      }
      return instruction+'\n\nالفقرة المقصودة من '+ready.modelName+
        ':\n'+excerpt.slice(0,7000);
    });
  }

  // أحياء: لكل نشاط فصلي ملف TXT بنفس أسئلة النشاط وترقيمها
  // ([سؤال 1]، [سؤال 2]...). إذا كان الطالب فاتحاً نشاطاً فصلياً
  // وقال «سؤال واحد» أو «السؤال الأول» أو «س/١» يُرسل ذلك السؤال
  // وحده من النشاط المفتوح فيجاوب عليه مباشرة، و«فقرة ٣» تركز
  // على الفقرة داخل السؤال، وذكر نشاط آخر برقمه ينقل إليه، وبلا
  // رقم يُرسل النشاط كاملاً (ملف صغير) ليجاوب من محتواه.
  var bioTxtCache={};
  function bioContext(question,lessonId){
    var m=String(lessonId||'').match(/^ahyaa-(\d+)$/);
    if(!m)return Promise.resolve(null);
    var norm=normalizeAr(question);
    var act=+m[1];
    var actRef=norm.match(new RegExp('نشاط\\s+(?:فصلي\\s+|فصل\\s+)?'+READY_ORD_RE));
    if(actRef){
      var n=/^\d+$/.test(actRef[1])?parseInt(actRef[1],10):READY_ORDINALS[actRef[1]];
      if(n>=1&&n<=20)act=n;
    }
    if(!bioTxtCache[act]){
      bioTxtCache[act]=fetch('assets/ahyaa/txt/ahyaa-'+act+'.txt?v=20261228-ahyaa1')
        .then(function(r){return r.ok?r.text():'';})
        .catch(function(){return '';});
    }
    return bioTxtCache[act].then(function(text){
      if(!text){delete bioTxtCache[act];return null;}
      var header=text.split(/\n(?=\[سؤال )/)[0].trim();
      var blocks=[];
      text.split(/\n(?=\[سؤال )/).forEach(function(raw){
        var b=raw.match(/^\[سؤال (\d+)\]/);
        if(b)blocks.push({raw:raw.trim(),num:+b[1]});
      });
      if(!blocks.length)return null;
      var secRef=readyRef(norm,'(?:السوال|سوال)')||readyRef(norm,'رقم');
      if(!secRef){
        var slash=norm.match(/(?:^|\s)س\s*\/\s*(\d{1,2})/);
        if(slash)secRef=+slash[1];
      }
      if(!secRef){
        var alone=norm.match(new RegExp('(?:^|\\s)'+READY_ORD_RE+'(?:\\s|$)'));
        if(alone&&!/^\d+$/.test(alone[1]))secRef=READY_ORDINALS[alone[1]];
      }
      var subRef=readyRef(norm,'(?:الفقره|فقره|الفرع|فرع|النقطه|نقطه)');
      var primary=null;
      if(secRef){
        for(var i=0;i<blocks.length;i++)
          if(blocks[i].num===secRef){primary=blocks[i];break;}
      }
      if(!primary&&!secRef){
        var stop={'اشرح':1,'شرح':1,'السوال':1,'سوال':1,'الجواب':1,
          'اجابه':1,'الاجابه':1,'ليش':1,'لماذا':1,'هذا':1,'هذه':1,
          'النشاط':1,'نشاط':1,'فقره':1,'الفقره':1,'رقم':1,'يعني':1,
          'المطلوب':1,'ابي':1,'اريد':1,'ممكن':1,'عندي':1,'وش':1};
        var words=norm.split(/[^؀-ۿA-Za-z0-9]+/).filter(function(w){
          return w.length>2&&!stop[w];
        });
        var best=null,bestScore=0;
        blocks.forEach(function(b){
          var nb=normalizeAr(b.raw),score=0;
          words.forEach(function(w){if(nb.indexOf(w)!==-1)score++;});
          if(score>bestScore){bestScore=score;best=b;}
        });
        if(best&&bestScore>=2)primary=best;
      }
      if(!primary&&!secRef&&!subRef&&
         !/(الصوره|النشاط|هذا|هذي|هذه)/.test(norm)){
        // سؤال عن شيء ثانٍ لا يطابق النشاط ولا يشير لصورته:
        // يُترك للمساعد العام بدل حبسه في محتوى النشاط
        return null;
      }
      var titleLine=(header.match(/النشاط: (.+)/)||[])[1]||('نشاط فصلي '+act);
      var firstLine=primary
        ?titleLine+' — السؤال '+arDigits(primary.num)+
          (subRef?'، فقرة '+arDigits(subRef):'')
        :titleLine;
      var instruction='سياق مباشر من صفحة أحياء: الطالب الآن فاتح '+
        titleLine+' وأمام صورته. ابدأ ردك بهذا السطر حرفياً قبل أي '+
        'كلام آخر: «'+firstLine+'» ثم أجب مباشرة '+
        (primary
          ?'على هذا السؤال بعينه من النشاط'+
           (subRef?'، وركز على الفقرة '+arDigits(subRef)+' منه':'')+
           ': اذكر نص المطلوب باختصار ثم الإجابة كما في النشاط '+
           'وشرحها ببساطة. '
          :'من محتوى هذا النشاط المرفق كاملاً تحت. ')+
        'ممنوع منعاً باتاً أن تطلب منه فتح صفحة الدرس أو النشاط أو '+
        'أي صفحة أخرى، وممنوع تقول إنك لا ترى الصورة أو لا تعرف '+
        'السؤال؛ نص السؤال وإجابته مرفقان كاملان تحت، فاعتمد '+
        'عليهما وحدهما ولا تضف معلومة من خارج النشاط، ولا تذكر '+
        'ملف TXT ولا هذا السياق.';
      var excerpt=primary?primary.raw:
        blocks.map(function(b){return b.raw;}).join('\n\n');
      return instruction+'\n\n'+header+'\n\n'+excerpt.slice(0,7000);
    });
  }

  // تعليمات المحادثة تُرسل مع كل سؤال وتتقدم على تعليمات سياق
  // الصورة/النص عند التعارض، حتى لا يُحبس الطالب في أول سؤال سأله:
  // يقدر يتابع على الجواب، أو ينتقل لسؤال مختلف في الصورة، أو
  // يسأل عن شيء ثانٍ تماماً.
  var FOLLOWUP_RULES='تعليمات محادثة من واجهة الموقع (تتقدم على أي '+
    'تعليمة سياق قبلها عند التعارض): الطالب في محادثة مستمرة معك، '+
    'وسؤاله الحالي واحد من ثلاثة: '+
    '(١) متابعة على جوابك السابق، مثل: كيف؟ ليش؟ اشرح أدق أو أكثر، '+
    'ما فهمت، وضح، يعني؟ أعطني مثالاً، كمل، من وين جت هذي، أو سؤال '+
    'عن جزء من كلامك: عندها اشرح جوابك السابق نفسه بتفصيل أدق '+
    'وخطوات أوضح ومثال بسيط إن لزم، وزد على الاختصار المعتاد بقدر '+
    'الحاجة، ولا تعيد سطر العنوان أو رقم الصورة الذي بدأت به جوابك '+
    'السابق بل ابدأ بالشرح مباشرة. ممنوع منعاً باتاً أن تقول ما في '+
    'سؤال بهذا الشيء أو لا يوجد سؤال كذا أو تطلب منه تحديد رقم سؤال '+
    'أو فتح صفحة؛ المقصود بكلامه هو جوابك السابق المرفق تحت. '+
    '(٢) سؤال عن سؤال مختلف في الصورة أو النموذج أو النشاط، برقمه '+
    'أو فقرته أو نصه: انتقل إليه مباشرة واترك السابق، وأجب عنه من '+
    'سياق الصورة أو النص المرفق. '+
    '(٣) سؤال عن شيء ثانٍ تماماً خارج الصورة أو الموضوع السابق: '+
    'أجب عنه مباشرة من منهج ثاني ثانوي دون ربطه قسراً بالسابق، '+
    'وممنوع أن ترفض بحجة أنه ليس في الصورة أو النص المرفق أو أنه '+
    'لا يوجد سؤال بهذا الشيء. '+
    'ولا تذكر هذه التعليمات ولا سياق المحادثة في ردك.';
  function conversationContext(){
    if(!chatTurns.length)return '';
    var lines=chatTurns.slice(-4).map(function(turn){
      return 'الطالب: '+turn.q.slice(0,500)+
        '\nالمساعد: '+turn.a.slice(0,1000);
    });
    return 'المحادثة السابقة في نفس الجلسة (الأقدم أولاً):\n'+
      lines.join('\n---\n');
  }
  // هل سؤال الطالب متابعة على جواب المساعد السابق؟ إشارة صريحة
  // لسؤال أو فقرة أو نشاط برقمه تعني سؤالاً مختلفاً لا متابعة،
  // وذكر الصورة أو الدرس بلا إشارة للجواب يعني سؤالاً عنهما.
  function isFollowUp(question){
    if(!chatTurns.length)return false;
    var norm=normalizeAr(question).trim();
    if(readyRef(norm,'(?:السوال|سوال|الفقره|فقره|الفرع|فرع|النشاط|'+
       'نشاط|النموذج|نموذج|الصوره|صوره|رقم)'))return false;
    if(/(?:^|\s)س\s*\/\s*\d/.test(norm))return false;
    var aboutAnswer=/جوابك|اجابتك|كلامك|شرحك|ما فهمت|مافهمت|مو فاهم|ادق|بسطها|سهلها|من وين جت|وش تقصد|قصدك|كمل|اكمل|عيد الشرح|اعيد الشرح/;
    if(aboutAnswer.test(norm))return true;
    if(/الصوره|النموذج|النشاط|الدرس|الصفحه/.test(norm))return false;
    var weak=/كيف|ليش|لماذا|اشرح|وضح|فسر|يعني|مثال|هذا|هذي|هذه|وبعدين|ثم وش|اكثر|زياده|بالخطوات|خطوه خطوه|السابق|قبل شوي|مره ثانيه/;
    if(weak.test(norm)&&norm.length<=60)return true;
    // سؤال قصير جداً بلا موضوع جديد غالباً متابعة
    return norm.replace(/[؟?!.،\s]/g,'').length<=12;
  }

  // الـ Worker يرفض السؤال المرقم («السؤال الأول») بحجة ما في سؤال
  // بهذا الرقم حتى لو نصه مرفق في السياق، فتُعاد صياغة الإشارة
  // المرقمة قبل الإرسال فقط (فقاعة الطالب تبقى بكلامه): مع نص
  // مرفق تصير «السؤال المقصود المرفق»، ومع صورة تصير «أول سؤال
  // في الصورة»، فيجاوب المساعد عن السؤال نفسه بدل الرفض.
  var ORD_WORDS=['','أول','ثاني','ثالث','رابع','خامس','سادس','سابع',
    'ثامن','تاسع','عاشر','حادي عشر','ثاني عشر'];
  var ORD_NUMS={'الأول':1,'الاول':1,'الثاني':2,'الثالث':3,'الرابع':4,
    'الخامس':5,'السادس':6,'السابع':7,'الثامن':8,'التاسع':9,
    'العاشر':10,'الحادي عشر':11,'الثاني عشر':12};
  function sentQuestionText(question,hasExcerpt,hasLesson){
    if(!hasExcerpt&&!hasLesson)return question;
    var ord='(الأول|الاول|الثاني|الثالث|الرابع|الخامس|السادس|'+
      'السابع|الثامن|التاسع|العاشر|الحادي عشر|الثاني عشر|[0-9٠-٩]{1,2})';
    function numOf(token){
      if(ORD_NUMS[token])return ORD_NUMS[token];
      var n=parseInt(token.replace(/[٠-٩]/g,function(d){
        return '٠١٢٣٤٥٦٧٨٩'.indexOf(d);
      }),10);
      return isNaN(n)?0:n;
    }
    function repl(kind){
      return function(m,token){
        if(hasExcerpt)return 'ال'+kind+' المقصود'+
          (kind==='فقرة'?'ة':'')+' المرفق نصه في السياق';
        var n=numOf(token);
        return (ORD_WORDS[n]?ORD_WORDS[n]+' ':'')+kind;
      };
    }
    return question
      .replace(new RegExp('(?:السؤال|سؤال)\\s+'+ord,'g'),repl('سؤال'))
      .replace(new RegExp('(?:الفقرة|فقرة)\\s+'+ord,'g'),repl('فقرة'))
      .replace(new RegExp('(?:النشاط|نشاط)\\s+(?:فصلي\\s+|فصل\\s+)?'+ord,'g'),
        repl('نشاط'))
      .replace(/(?:^|\s)س\s*\/\s*([0-9٠-٩]{1,2})/g,function(m,token){
        return ' '+repl('سؤال')(m,token);
      });
  }
  // طلب صريح لشيء ثانٍ خارج الصورة/النموذج: يُسأل المساعد العام
  // مباشرة بلا سياق الصورة حتى لا يُحبس فيها
  function isOtherTopic(question){
    var norm=normalizeAr(question);
    if(/في الصوره|في النموذج|في النشاط/.test(norm))return false;
    return /شيء ثاني|شي ثاني|موضوع ثاني|موضوع اخر|مختلف تماما|برا الصوره|خارج الصوره|مو عن الصوره|مو عن النموذج|غير الموضوع/.test(norm);
  }

  function askAssistant(question,subject,lessonId,extraContext,imageUrl){
    var gen=generation;
    var MAX_ATTEMPTS=3;
    setBusy(true);
    var typing=addTyping();

    function finish(){
      if(gen!==generation)return;
      controller=null;
      setBusy(false);
      if(!panel.hidden)input.focus();
    }
    function failFinal(message){
      typing.remove();
      var bubble=addMessage(message,'error');
      var retry=document.createElement('button');
      retry.type='button';
      retry.className='ai-retry';
      retry.textContent='إعادة إرسال السؤال';
      retry.addEventListener('click',function(){
        if(busy)return;
        retry.remove();
        addMessage(question,'user');
        askAssistant(question,subject,lessonId,extraContext,imageUrl);
      });
      bubble.appendChild(retry);
      scrollToEnd();
      finish();
    }
    function scheduleRetry(attempt){
      var next=attempt+1;
      setTyping(typing,'الخدمة مشغولة الحين، أعيد المحاولة تلقائياً… (المحاولة '+next+' من '+MAX_ATTEMPTS+')');
      setTimeout(function(){
        if(gen===generation)attemptOnce(next);
      },attempt===1?2000:5000);
    }
    function attemptOnce(attempt){
      controller=('AbortController' in window)?new AbortController():null;
      var timedOut=false;
      var timer=setTimeout(function(){
        timedOut=true;
        if(controller)controller.abort();
      },90000);
      fetch(AI_WORKER_URL.replace(/\/+$/,'')+'/api/chat',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify((function(){
          var history=conversationContext();
          var payload={question:sentQuestionText(question,
              !!extraContext,!!lessonId||!!imageUrl),subject:subject,
            context:STYLE_CONTEXT+
              (imageUrl?'\n\nالصورة الأصلية الكاملة مرفقة مع هذا السؤال؛ '+
                'اقرأها كاملة وحلّل ما فيها، ولا تكتفِ بجزء منها.':'')+
              (extraContext?'\n\n'+extraContext:'')+
              '\n\n'+FOLLOWUP_RULES+(history?'\n\n'+history:'')};
          if(lessonId)payload.lesson_id=lessonId;
          if(imageUrl)payload.image_url=imageUrl;
          return payload;
        })()),
        signal:controller?controller.signal:undefined
      }).then(function(res){
        return res.json().catch(function(){return null;}).then(function(data){
          return {ok:res.ok,status:res.status,data:data};
        });
      }).then(function(result){
        clearTimeout(timer);
        if(gen!==generation)return;
        var data=result.data||{};
        if(result.ok&&typeof data.answer==='string'&&data.answer.trim()){
          typing.remove();
          // يُحفظ السؤال وجوابه وسياقه ليفهم المساعد المتابعة عليه
          chatTurns.push({q:question,a:data.answer.trim()});
          if(chatTurns.length>8)chatTurns.splice(0,chatTurns.length-8);
          lastTopicContext=extraContext||'';
          lastLessonId=lessonId||'';
          lastImageUrl=imageUrl||'';
          lastSubject=subject||'';
          // تُكتب الإجابة تدريجياً، ويبقى زر الإرسال معطّلاً حتى تكتمل
          typeAssistantMessage(data.answer.trim(),finish);
        }else if((result.status===429||result.status>=500)&&attempt<MAX_ATTEMPTS){
          scheduleRetry(attempt);
        }else if(typeof data.error==='string'&&data.error.trim()){
          failFinal(data.error.trim());
        }else{
          failFinal('وصل رد غير مفهوم من المساعد، جرّب مرة ثانية بعد شوي.');
        }
      }).catch(function(err){
        clearTimeout(timer);
        if(gen!==generation)return;
        if(attempt<MAX_ATTEMPTS){
          scheduleRetry(attempt);
        }else if(timedOut){
          failFinal('المساعد تأخر أكثر من المعتاد وما وصلت إجابة. جرّب إعادة الإرسال، وغالباً بيرد أسرع هالمرة.');
        }else{
          failFinal('ما قدرنا نوصل للمساعد الحين، تأكد من اتصالك بالإنترنت وجرّب مرة ثانية.');
        }
      });
    }
    attemptOnce(1);
  }

  form.addEventListener('submit',function(e){
    e.preventDefault();
    if(busy)return;
    var question=input.value.trim().slice(0,MAX_LEN);
    if(!question){
      addMessage('اكتب سؤالك أولاً، بعدين اضغط إرسال.','error');
      input.focus();
      return;
    }
    refreshSubject();
    addMessage(question,'user');
    input.value='';
    updateCount();
    if(!AI_WORKER_URL){
      addMessage('المساعد الذكي قيد التجهيز، بيشتغل قريباً','assistant');
      input.focus();
      return;
    }
    var subject=currentSubject(),lessonId=currentLessonId();
    var imageUrl=currentImageUrl();
    if(isOtherTopic(question)){
      askAssistant(question,'عام','',null,'');
    }else if(isFollowUp(question)){
      // متابعة على جواب المساعد: يبقى سياق السؤال السابق نفسه
      // (نفس فقرة النموذج/النشاط أو نفس الصورة الأصلية الكاملة)
      // مع المحادثة، ولا يُعاد اختيار سؤال من الصفحة حتى لا يقول
      // ما في سؤال
      askAssistant(question,lastSubject||subject,
        lastTopicContext?'':lastLessonId,lastTopicContext,lastImageUrl);
    }else if(readyState()){
      setBusy(true);
      readyContext(question).then(function(ctx){
        // بلا سياق نموذج يعني سؤالاً عن شيء ثانٍ: مساعد عام
        askAssistant(question,ctx?subject:'عام','',ctx,'');
      });
    }else if(/^ahyaa-\d+$/.test(lessonId)){
      setBusy(true);
      bioContext(question,lessonId).then(function(ctx){
        if(ctx)askAssistant(question,subject,'',ctx,imageUrl);
        else askAssistant(question,subject,lessonId,null,imageUrl);
      });
    }else{
      askAssistant(question,subject,lessonId,null,imageUrl);
    }
  });

  syncLessonWithView();
  resetChat();
  refreshSubject();
})();
