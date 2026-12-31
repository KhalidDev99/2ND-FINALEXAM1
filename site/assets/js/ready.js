// اختبار جاهز (كيمياء): يُحمّل كسولاً عند دخول قائمة النماذج فقط.
// صفحات النموذج مربوطة ببعضها في تمريرة واحدة واضحة، والتكبير
// والتصغير بإصبعين مباشرة على الصفحة في أي وقت ودون شرط زر أو
// تبديل أداة، والحل بالقلم فوق الأسئلة. صور الإجابات وملف TXT
// النموذج لا يُطلبان إلا عند الحاجة: الإجابات بعد ضغط «إظهار
// الإجابات»، وTXT عند سؤال المساعد فقط، حتى يبقى الموقع خفيفاً.
//
// سلاسة الحركة: أثناء اللمس (تمرير بإصبع أو تكبير بإصبعين) تتحرك
// الصفحات بتحويل transform فقط، فلا إعادة تخطيط ولا كتابة scroll
// مع كل حركة، ويتولى المعالج الرسومي الحركة. عند رفع الإصبع فقط
// يُثبّت الموضع مرة واحدة: عرض جديد عند التكبير وموضع تمرير جديد.
// هذا يخفي التقطيع والتعليق عند النزول والصفحات مكبّرة.
(function(){
  'use strict';
  if(window.__readyExamInit)return;
  window.__readyExamInit=true;

  var MODELS={
    1:{name:'النموذج الأول',q:4,a:5},
    2:{name:'النموذج الثاني',q:6,a:8},
    3:{name:'النموذج الثالث',q:6,a:7},
    4:{name:'النموذج الرابع',q:6,a:6},
    5:{name:'النموذج الخامس',q:4,a:5},
    6:{name:'النموذج السادس',q:1,a:2},
    7:{name:'النموذج السابع',q:2,a:2},
    8:{name:'اختيارات وصح وخطأ فقط · النموذج الأول',shortName:'النموذج الأول',category:'subject-chemistry-ready-choice',categoryName:'اختيارات وصح وخطأ فقط',q:4,a:4},
    9:{name:'اختيارات وصح وخطأ فقط · النموذج الثاني',shortName:'النموذج الثاني',category:'subject-chemistry-ready-choice',categoryName:'اختيارات وصح وخطأ فقط',q:2,a:2}
  };
  var state={
    model:1,qPage:1,aPage:1,tool:'pen',color:'#1d4ed8',
    qZoom:1,aZoom:1,answersShown:false,answersBuilt:false
  };
  var strokes={};      // model:page -> [{tool,color,width,points}] بلا حفظ دائم
  var strokeOrder=[];  // ترتيب الخطوط للتراجع عن آخر خط أينما كان
  var metrics={q:null,a:null};   // قياسات مخزّنة: لا قراءة تخطيط أثناء التمرير
  var lastLabel={q:null,a:null};

  function $(id){return document.getElementById(id);}
  var split=$('readySplit'),answersPane=$('readyAnswersPane'),
      toggleBtn=$('readyToggleAnswers'),
      qStack=$('readyQStack'),aStack=$('readyAStack'),
      qViewport=$('readyQViewport'),aViewport=$('readyAViewport');
  if(!split||!qStack||!qViewport)return;

  function ar(n){return String(n).replace(/\d/g,function(d){return '٠١٢٣٤٥٦٧٨٩'[d];});}
  function pageSrc(kind,page,model){
    var path='assets/chemistry/ready/pages/model-'+(model||state.model)+
      '-'+kind+'-'+page+'.webp';
    // نسخة الملف الواحد تدمج الصفحات وتحوّل مسارها من __asset.
    return window.__asset?window.__asset(path):path;
  }
  function strokeKey(page,model){return (model||state.model)+':'+page;}
  function pageStrokes(page,model){
    var k=strokeKey(page,model);
    if(!strokes[k])strokes[k]=[];
    return strokes[k];
  }
  function vpOf(kind){return kind==='q'?qViewport:aViewport;}
  function stackOf(kind){return kind==='q'?qStack:aStack;}
  function zoomOf(kind){return kind==='q'?state.qZoom:state.aZoom;}
  // حالة النموذج للمساعد: أي نموذج، محلول (الإجابات ظاهرة) أم لا،
  // وأي صفحة أمام الطالب الآن، حتى يشرح من ملف TXT النموذج نفسه.
  function publishState(){
    window.__readyExamState={
      model:state.model,modelName:MODELS[state.model].name,
      answersShown:state.answersShown,
      qPage:state.qPage,aPage:state.aPage,
      qPages:MODELS[state.model].q,aPages:MODELS[state.model].a,
      txt:'assets/chemistry/ready/txt/model-'+state.model+'.txt'
    };
  }

  // قياس واحد عند البناء أو تثبيت التكبير أو تغيّر العرض فقط،
  // وبعده كل حسابات التمرير من الذاكرة دون لمس التخطيط.
  function measure(kind){
    var vp=vpOf(kind),stack=stackOf(kind);
    if(!vp.clientWidth||!stack.clientWidth){metrics[kind]=null;return null;}
    var vr=vp.getBoundingClientRect(),sr=stack.getBoundingClientRect();
    var pages=[];
    stack.querySelectorAll('[data-ready-page]').forEach(function(fig){
      pages.push({
        page:parseInt(fig.getAttribute('data-ready-page'),10),
        top:fig.offsetTop,height:fig.offsetHeight
      });
    });
    metrics[kind]={
      ox:vp.scrollLeft+(sr.left-vr.left),
      oy:vp.scrollTop+(sr.top-vr.top),
      w:stack.clientWidth,h:stack.clientHeight,pages:pages
    };
    return metrics[kind];
  }

  // ---------- بناء الصفحات المتصلة ----------
  function idleDecode(imgs){
    // فك ترميز بقية الصفحات في وقت الخمول واحدة واحدة، حتى لا
    // يعلق النزول عند أول ظهور لصفحة لم تُفك بعد. لا شيء يُطلب
    // قبل فتح النموذج، وكل صفحة خفيفة أصلاً.
    if(!imgs.length)return;
    var run=function(){
      var img=imgs.shift();
      if(img&&img.isConnected&&img.decode){
        img.decode().catch(function(){}).then(function(){idleDecode(imgs);});
      }else idleDecode(imgs);
    };
    if(window.requestIdleCallback)requestIdleCallback(run,{timeout:1800});
    else setTimeout(run,700);
  }
  function buildStack(kind){
    var stack=stackOf(kind);
    var total=kind==='q'?MODELS[state.model].q:MODELS[state.model].a;
    stack.innerHTML='';
    stack.style.transform='';
    stack.classList.remove('is-gesturing');
    stack.classList.toggle('tool-hand',kind==='q'&&state.tool==='hand');
    stack.classList.toggle('tool-eraser',kind==='q'&&state.tool==='eraser');
    stack.classList.toggle('tool-text',kind==='q'&&state.tool==='text');
    stack.classList.toggle('tool-pin',kind==='q'&&(state.tool==='mark'||state.tool==='note'));
    if(kind==='q'&&textEditor)closeTextEditor(true); // يُثبّت قبل إعادة البناء
    var laterImgs=[];
    for(var page=1;page<=total;page++){
      if(page>1){
        var join=document.createElement('div');
        join.className='ready-join';
        join.setAttribute('aria-hidden','true');
        join.textContent='تكمل الصفحة '+ar(page)+' ↓';
        stack.appendChild(join);
      }
      var fig=document.createElement('figure');
      fig.className='ready-page';
      fig.style.margin='0';
      fig.setAttribute('data-ready-page',page);
      var img=document.createElement('img');
      img.src=pageSrc(kind,page);
      img.alt=(kind==='q'?'صفحة أسئلة ':'صفحة إجابات ')+MODELS[state.model].name+'، الصفحة '+ar(page)+' من '+ar(total);
      img.width=1100;img.height=1555;
      img.decoding='async';img.draggable=false;
      if(page>1){img.loading='lazy';laterImgs.push(img);} // الأولى فوراً والباقي عند قربها
      fig.appendChild(img);
      var badge=document.createElement('span');
      badge.className='ready-page-num';
      badge.textContent='صفحة '+ar(page)+' من '+ar(total);
      fig.appendChild(badge);
      if(kind==='q'){
        var canvas=document.createElement('canvas');
        canvas.setAttribute('data-ready-canvas',page);
        canvas.tabIndex=0;
        canvas.setAttribute('aria-label','لوحة الحل فوق صفحة الأسئلة '+ar(page)+'، وبأداة النص اضغط Enter لإضافة نص');
        fig.appendChild(canvas);
      }
      stack.appendChild(fig);
    }
    lastLabel[kind]=null;
    setStackWidth(kind);
    measure(kind);
    if(kind==='q'){resizeStrokedCanvases();if(typeof renderAllPins==='function')renderAllPins();}
    updatePageLabel(kind);
    idleDecode(laterImgs);
  }

  function setStackWidth(kind){
    var vp=vpOf(kind),stack=stackOf(kind),zoom=zoomOf(kind);
    if(!vp.clientWidth)return;
    var avail=Math.max(220,vp.clientWidth-20);
    var w=Math.round(avail*zoom)+'px';
    if(stack.style.width!==w)stack.style.width=w;
    var label=ar(Math.round(zoom*100))+'٪';
    var el=$(kind==='q'?'readyQZoom':'readyAZoom');
    if(el.textContent!==label)el.textContent=label;
  }

  // ---------- القلم ----------
  function canvasFor(page){
    return qStack.querySelector('[data-ready-canvas="'+page+'"]');
  }
  function sizeCanvas(canvas){
    var fig=canvas.parentNode;
    var w=fig.clientWidth,h=fig.clientHeight;
    if(!w||!h)return false;
    // سقف لذاكرة اللوحة: لا تتجاوز عرض الصورة الأصلي مهما كبّر
    var bw=Math.min(1100,Math.max(300,Math.round(w*Math.min(2,window.devicePixelRatio||1))));
    var bh=Math.round(bw*h/w);
    if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;}
    return true;
  }
  function drawStroke(ctx,stroke,w,h){
    if(stroke.tool==='text'){
      ctx.save();
      ctx.globalCompositeOperation='source-over';
      // بلا حد أدنى: الحجم المعروض بعد «تم» هو size×عرض الصفحة
      // بالضبط، وهو نفسه المعروض أثناء الكتابة (انظر renderTextEditor)
      var fs=stroke.size*w;
      ctx.font='bold '+fs+'px Tahoma,Arial,sans-serif';
      ctx.fillStyle=stroke.color;
      ctx.textBaseline='top';
      ctx.direction=stroke.rtl?'rtl':'ltr';
      ctx.textAlign=stroke.align;
      var maxW=Math.max(fs*3,stroke.maxW*w);
      var lines=wrapTextLines(ctx,stroke.text,maxW);
      lines.forEach(function(line,i){
        if(line)ctx.fillText(line,stroke.x*w,stroke.y*h+i*fs*1.35);
      });
      ctx.restore();
      return;
    }
    if(!stroke.points.length)return;
    ctx.save();
    ctx.globalCompositeOperation=stroke.tool==='eraser'?'destination-out':'source-over';
    ctx.strokeStyle=stroke.color;
    ctx.lineWidth=Math.max(1,stroke.width*w);
    ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();
    var p=stroke.points[0];
    ctx.moveTo(p[0]*w,p[1]*h);
    if(stroke.points.length===1)ctx.lineTo(p[0]*w+0.01,p[1]*h+0.01);
    for(var i=1;i<stroke.points.length;i++)ctx.lineTo(stroke.points[i][0]*w,stroke.points[i][1]*h);
    ctx.stroke();
    ctx.restore();
  }
  function redrawPage(page){
    var canvas=canvasFor(page);
    if(!canvas)return;
    if(!pageStrokes(page).length){
      // صفحة بلا كتابة: لوحة صغيرة فارغة، توفيراً للذاكرة
      if(canvas.width!==300){canvas.width=300;canvas.height=150;}
      return;
    }
    if(!sizeCanvas(canvas))return;
    var ctx=canvas.getContext('2d');
    ctx.clearRect(0,0,canvas.width,canvas.height);
    pageStrokes(page).forEach(function(s){drawStroke(ctx,s,canvas.width,canvas.height);});
  }
  function resizeStrokedCanvases(){
    for(var page=1;page<=MODELS[state.model].q;page++){
      if(pageStrokes(page).length)redrawPage(page);
    }
  }
  // ---------- أداة النص: صندوق مثل Acrobat Reader ----------
  // اضغط مكان الإجابة واكتب: المساحة تتمدد مع الكلام ولا ينزل سطر
  // إلا إذا امتلأ عرض الصفحة فعلاً، أو إذا مدّدت/صغّرت الصندوق
  // بنفسك من زواياه فالتفّ النص على مقاسك. الشريط العائم فيه
  // التحريك وحجم الخط والألوان والحذف، والضغط على نص مكتوب
  // يعيد فتحه للتعديل أو التحريك أو الحذف.
  var textEditor=null;
  var TEXT_COLORS=[
    {v:'#1d4ed8',n:'أزرق'},{v:'#dc2626',n:'أحمر'},{v:'#111827',n:'أسود'}
  ];
  var measureCtx=document.createElement('canvas').getContext('2d');
  function wrapTextLines(ctx,text,maxW){
    var lines=[];
    text.split('\n').forEach(function(part){
      var words=part.split(/\s+/).filter(Boolean);
      if(!words.length){lines.push('');return;}
      var line='';
      function fitWord(word){
        // كلمة واحدة أطول من المساحة كلها: تُقسّم حتى لا تخرج عن الصندوق
        while(word.length>1&&ctx.measureText(word).width>maxW){
          var cut=word.length-1;
          while(cut>1&&ctx.measureText(word.slice(0,cut)).width>maxW)cut--;
          lines.push(word.slice(0,cut));
          word=word.slice(cut);
        }
        return word;
      }
      words.forEach(function(word){
        if(!line){line=fitWord(word);return;}
        if(ctx.measureText(line+' '+word).width>maxW){
          lines.push(line);line=fitWord(word);
        }else line+=' '+word;
      });
      if(line)lines.push(line);
    });
    return lines.length?lines:[''];
  }
  function syncColorButtons(){
    document.querySelectorAll('[data-ready-color]').forEach(function(b){
      var active=b.getAttribute('data-ready-color')===state.color;
      b.classList.toggle('is-active',active);
      b.setAttribute('aria-pressed',active?'true':'false');
    });
  }
  function clampNum(v,lo,hi){return Math.min(hi,Math.max(lo,v));}
  function textEntryAt(page,pt){
    var canvas=canvasFor(page);
    if(!canvas)return null;
    var fig=canvas.parentNode,figW=fig.clientWidth||300,figH=fig.clientHeight||420;
    var list=pageStrokes(page);
    for(var i=list.length-1;i>=0;i--){
      var s=list[i];
      if(s.tool!=='text')continue;
      var bw=s.bw||s.maxW||0.4;
      var bx=s.bx!=null?s.bx:(s.align==='right'?s.x-bw:s.x);
      var by=s.by!=null?s.by:s.y;
      var size=s.size||0.046;
      measureCtx.font='bold '+(size*figW)+'px Tahoma,Arial,sans-serif';
      var lines=wrapTextLines(measureCtx,s.text,Math.max(30,(s.maxW||bw)*figW)).length;
      var bh=Math.max(s.bh||0,(lines*size*figW*1.35+12)/figH);
      if(pt[0]>=bx-0.025&&pt[0]<=bx+bw+0.025&&
         pt[1]>=by-0.02&&pt[1]<=by+bh+0.02)return s;
    }
    return null;
  }
  function closeTextEditor(mode){
    // mode: true تثبيت، false إلغاء (يرجع النص القديم)، 'delete' حذف
    if(!textEditor)return;
    var ed=textEditor;textEditor=null;
    var text=ed.area.value.trim();
    ed.wrap.remove();
    if(mode===true&&text){
      var figW=ed.fig.clientWidth||300,figH=ed.fig.clientHeight||420;
      var padX=10/figW,padY=6/figH;
      var entry=ed.existing||{};
      entry.tool='text';entry.color=ed.color;entry.size=ed.size;
      entry.align='right';entry.text=text.slice(0,500);
      entry.bx=ed.bx;entry.by=ed.by;entry.bw=ed.bw;entry.bh=ed.bh||0;
      entry.manual=!!ed.manual;
      entry.maxW=Math.max(0.05,ed.bw-2*padX);
      entry.x=ed.align==='right'?ed.bx+ed.bw-padX:ed.bx+padX;
      entry.y=ed.by+padY;
      entry.rtl=/[\u0600-\u06FF]/.test(text);
      pageStrokes(ed.page).push(entry);
      strokeOrder.push({key:strokeKey(ed.page),stroke:entry});
      state.textSize=ed.size;
      redrawPage(ed.page);
    }else if(mode===false&&ed.existing){
      pageStrokes(ed.page).push(ed.existing);
      strokeOrder.push({key:strokeKey(ed.page),stroke:ed.existing});
      redrawPage(ed.page);
    }else if(ed.existing){
      // حذف صريح أو تثبيت فارغ: «تراجع» يرجّع النص المحذوف
      strokeOrder.push({key:strokeKey(ed.page),stroke:ed.existing,deleted:true});
      redrawPage(ed.page);
    }
    updateUndoClear();
    if(typeof notifyChanged==='function')notifyChanged();
  }
  function placeTextEditor(ed,ensure){
    ed.wrap.style.left=(ed.bx*100)+'%';
    ed.wrap.style.top=(ed.by*100)+'%';
    ed.wrap.style.width=(ed.bw*100)+'%';
    var figW=ed.fig.clientWidth||300;
    ed.barW=ed.bar.offsetWidth||320;
    var barH=ed.bar.offsetHeight||52;
    // الشريط يبقى داخل الصفحة مهما كان مكان الصندوق
    var leftPx=clampNum(ed.bx*figW,4,Math.max(4,figW-ed.barW-4));
    ed.bar.style.left=(leftPx-ed.bx*figW)+'px';
    // الشريط لا يغطي النص ولا يختفي تحته أبداً: موضعه يُحسب على
    // الشاشة المرئية فعلاً (مع لوحة المفاتيح) لا على الصفحة وحدها.
    // إذا لم يتسع تحت الصندوق في المرئي أو داخل الصفحة وانقلب
    // فوقه متسعاً فعل، وإلا مُرّرت حاوية الصفحات حتى يظهر الصندوق
    // والشريط معاً، فلا ينزل سطر جديد خلف الشريط أو تحت الشاشة.
    var figRect=ed.fig.getBoundingClientRect();
    var vpRect=qViewport.getBoundingClientRect();
    var visTop=vpRect.top,visBottom=vpRect.bottom;
    if(window.visualViewport){
      visTop=Math.max(visTop,window.visualViewport.offsetTop);
      visBottom=Math.min(visBottom,
        window.visualViewport.offsetTop+window.visualViewport.height);
    }
    var boxTop=figRect.top+ed.by*figRect.height;
    var boxBottom=boxTop+(ed.boxHPx||44);
    var need=18+barH;
    var fitsBelowFig=boxBottom+need<=figRect.bottom-2;
    var fitsAboveFig=boxTop-need>=figRect.top+2;
    var fitsBelowVis=boxBottom+need<=visBottom-4;
    var fitsAboveVis=boxTop-need>=visTop+4;
    var above=(!fitsBelowFig&&fitsAboveFig)||
      (!fitsBelowVis&&fitsAboveVis&&fitsAboveFig);
    ed.bar.classList.toggle('bar-above',above);
    if(ensure){
      var wantTop=above?boxTop-need:boxTop;
      var wantBottom=above?boxBottom:boxBottom+need;
      if(wantBottom>visBottom-4){
        qViewport.scrollTop+=wantBottom-(visBottom-4);
      }else if(wantTop<visTop+4){
        qViewport.scrollTop-=visTop+4-wantTop;
      }
    }
  }
  function renderTextEditor(ed,ensure){
    var figW=ed.fig.clientWidth||300,figH=ed.fig.clientHeight||420;
    // الحجم المعروض أثناء الكتابة = الحجم بعد «تم» بالضبط:
    // size×عرض الصفحة، بلا حد أدنى يكبّره ثم يصغر عند التثبيت.
    // لكن سفاري يكبّر الصفحة كلها إذا كان خط حقل الكتابة أصغر
    // من ١٦ بكسل، فإذا كان الحجم الحقيقي أصغر من ذلك يُكتب
    // الحقل بخط ١٦ ويُصغَّر بصرياً بـ transform بنفس النسبة،
    // مع تعويض العرض والحشو والحد حتى يبقى الصندوق والتفاف
    // الأسطر على مقاسهما النهائي تماماً.
    var visualFs=figW*ed.size;
    var scale=Math.min(1,visualFs/16);
    ed.scale=scale;
    ed.area.style.fontSize=(visualFs/scale)+'px';
    ed.area.style.transform=scale<1?'scale('+scale+')':'';
    ed.area.style.transformOrigin='top right';
    ed.area.style.left='auto';
    ed.area.style.right='0';
    ed.area.style.width=(ed.bw*figW/scale)+'px';
    ed.area.style.padding=(4/scale)+'px '+(8/scale)+'px';
    ed.area.style.borderWidth=(2/scale)+'px';
    ed.area.style.borderRadius=(10/scale)+'px';
    ed.area.style.color=ed.color;
    ed.area.style.textAlign='right';
    ed.dots.forEach(function(dot){
      var active=dot.getAttribute('data-text-color')===ed.color;
      dot.classList.toggle('is-active',active);
      dot.setAttribute('aria-pressed',active?'true':'false');
    });
    ed.area.style.height='auto';
    // ارتفاع المحتوى بالمقاس المعروض (بعد التصغير البصري)
    ed.contentHPx=ed.area.scrollHeight*scale;
    var h=Math.max(ed.contentHPx,(ed.bh||0)*figH);
    ed.area.style.height=(h/scale)+'px';
    ed.box.style.height=h+'px';
    ed.boxHPx=h;
    placeTextEditor(ed,ensure);
  }
  function autoGrowText(ed){
    if(ed.manual)return; // مقاسك اليدوي يُحترم ويلتف النص عليه
    var figW=ed.fig.clientWidth||300;
    measureCtx.font='bold '+(figW*ed.size)+'px Tahoma,Arial,sans-serif';
    var longest=0;
    (ed.area.value||ed.area.placeholder).split('\n').forEach(function(line){
      longest=Math.max(longest,measureCtx.measureText(line).width);
    });
    var minBw=Math.min(0.6,Math.max(0.2,120/figW));
    var desired=clampNum((longest+28)/figW,minBw,0.98);
    if(ed.align==='right'){
      ed.bx=Math.max(0.01,ed.anchorRight-desired);
      ed.bw=Math.min(desired,0.99-ed.bx);
    }else{
      ed.bx=Math.min(ed.anchorLeft,Math.max(0.01,0.99-desired));
      ed.bw=desired;
    }
  }
  function dragTextControl(el,onMove,onEnd){
    el.addEventListener('pointerdown',function(e){
      if(e.pointerType==='mouse'&&e.button!==0)return;
      e.preventDefault();
      var startX=e.clientX,startY=e.clientY,id=e.pointerId;
      try{el.setPointerCapture(id);}catch(err){}
      function move(ev){
        if(ev.pointerId!==id)return;
        onMove(ev.clientX-startX,ev.clientY-startY);
      }
      function up(ev){
        if(ev.pointerId!==id)return;
        el.removeEventListener('pointermove',move);
        el.removeEventListener('pointerup',up);
        el.removeEventListener('pointercancel',up);
        if(onEnd)onEnd();
      }
      el.addEventListener('pointermove',move);
      el.addEventListener('pointerup',up);
      el.addEventListener('pointercancel',up);
    });
  }
  function openTextEditor(page,pt){
    closeTextEditor(true);
    var canvas=canvasFor(page);
    if(!canvas)return;
    var fig=canvas.parentNode;
    var figW=fig.clientWidth||300,figH=fig.clientHeight||420;
    var existing=textEntryAt(page,pt);
    var ed={page:page,fig:fig,existing:existing,manual:false,bh:0,barW:0};
    if(existing){
      var list=pageStrokes(page),idx=list.indexOf(existing);
      if(idx!==-1)list.splice(idx,1);
      strokeOrder=strokeOrder.filter(function(e){return e.stroke!==existing;});
      ed.align='right';
      ed.size=existing.size||0.046;
      ed.color=existing.color||state.color;
      ed.bw=existing.bw||existing.maxW||0.4;
      ed.bx=existing.bx!=null?existing.bx:
        (ed.align==='right'?existing.x-ed.bw:existing.x);
      ed.by=existing.by!=null?existing.by:existing.y;
      ed.bh=existing.bh||0;
      ed.manual=!!existing.manual;
      redrawPage(page);
    }else{
      // الكتابة عربية من اليمين لليسار دائماً أينما ضغطت: الحافة
      // اليمنى للصندوق عند مكان الضغط والنص يمتد يساراً مع الكلام
      ed.align='right';
      ed.size=state.textSize||0.046;
      ed.color=state.color;
      ed.bw=0.36;
      ed.anchorRight=clampNum(pt[0]+0.02,0.36,0.99);
      ed.bx=ed.anchorRight-ed.bw;
      ed.by=clampNum(pt[1]-6/figH,0.005,0.95);
    }
    ed.bx=clampNum(ed.bx,0.005,Math.max(0.005,0.995-ed.bw));
    ed.by=clampNum(ed.by,0.005,0.97);
    ed.anchorLeft=ed.bx;
    if(existing)ed.anchorRight=ed.bx+ed.bw;

    var wrap=document.createElement('div');
    wrap.className='ready-text-wrap';
    var box=document.createElement('div');
    box.className='ready-text-box';
    var area=document.createElement('textarea');
    area.className='ready-text-edit';
    area.rows=1;area.maxLength=500;area.dir='rtl';
    area.placeholder='اكتب إجابتك هنا…';
    area.setAttribute('aria-label','نص على صفحة الأسئلة '+ar(page));
    if(existing)area.value=existing.text;
    box.appendChild(area);
    var handles={};
    [-1,1].forEach(function(side){
      var handle=document.createElement('button');
      handle.type='button';
      handle.className='ready-text-handle '+(side<0?'handle-left':'handle-right');
      handle.setAttribute('aria-label',side<0?'تمديد صندوق النص من اليسار':'تمديد صندوق النص من اليمين');
      handle.title='اسحب للتمديد';
      box.appendChild(handle);
      handles[side]=handle;
    });
    var bar=document.createElement('div');
    bar.className='ready-text-bar';
    bar.setAttribute('role','toolbar');
    bar.setAttribute('aria-label','أدوات النص');
    function barButton(label,cls,aria){
      var b=document.createElement('button');
      b.type='button';b.textContent=label;
      if(cls)b.className=cls;
      if(aria){b.setAttribute('aria-label',aria);b.title=aria;}
      b.addEventListener('pointerdown',function(e){e.preventDefault();});
      bar.appendChild(b);
      return b;
    }
    var done=barButton('تم ✓','is-done','تثبيت النص');
    var moveBtn=barButton('حرّك','is-move','اسحب لتحريك النص');
    var smaller=barButton('A−','is-font','تصغير الخط');
    var bigger=barButton('A+','is-font','تكبير الخط');
    ed.dots=TEXT_COLORS.map(function(c){
      var dot=barButton('','ready-text-dot','لون النص '+c.n);
      dot.setAttribute('data-text-color',c.v);
      dot.style.setProperty('--pen',c.v);
      dot.addEventListener('click',function(){
        ed.color=c.v;state.color=c.v;syncColorButtons();renderTextEditor(ed);
      });
      return dot;
    });
    var del=barButton('حذف','is-delete','حذف هذا النص');
    var cancel=barButton('✕','','إلغاء التعديل');
    wrap.appendChild(box);
    wrap.appendChild(bar);
    fig.appendChild(wrap);
    // عرض الشريط لا يتجاوز عرض الصفحة حتى لا ينقصّ منه شيء
    bar.style.maxWidth=Math.min(420,Math.max(220,figW-8))+'px';
    ed.wrap=wrap;ed.box=box;ed.area=area;ed.bar=bar;ed.scale=1;
    textEditor=ed;

    function refocus(){
      try{area.focus({preventScroll:true});}catch(err){area.focus();}
    }
    area.addEventListener('input',function(){
      autoGrowText(ed);renderTextEditor(ed,true);
    });
    area.addEventListener('blur',function(e){
      if(e.relatedTarget&&wrap.contains(e.relatedTarget))return;
      closeTextEditor(true);
    });
    area.addEventListener('keydown',function(e){
      if(e.key==='Escape'){e.preventDefault();closeTextEditor(false);}
      else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){
        e.preventDefault();closeTextEditor(true);
      }
    });
    done.addEventListener('click',function(){closeTextEditor(true);});
    del.addEventListener('click',function(){closeTextEditor('delete');});
    cancel.addEventListener('click',function(){closeTextEditor(false);});
    smaller.addEventListener('click',function(){
      ed.size=clampNum(ed.size/1.15,0.026,0.095);
      autoGrowText(ed);renderTextEditor(ed,true);
    });
    bigger.addEventListener('click',function(){
      ed.size=clampNum(ed.size*1.15,0.026,0.095);
      autoGrowText(ed);renderTextEditor(ed,true);
    });
    // التحريك من زر «حرّك»، والتمديد من زاويتي الصندوق السفليتين
    var moveOrig=null;
    dragTextControl(moveBtn,function(dx,dy){
      if(!moveOrig)moveOrig={bx:ed.bx,by:ed.by};
      ed.bx=clampNum(moveOrig.bx+dx/figW,0.005,Math.max(0.005,0.995-ed.bw));
      ed.by=clampNum(moveOrig.by+dy/figH,0.005,
        Math.max(0.005,0.995-(ed.boxHPx||44)/figH));
      ed.anchorLeft=ed.bx;ed.anchorRight=ed.bx+ed.bw;
      placeTextEditor(ed);
    },function(){moveOrig=null;refocus();});
    moveBtn.addEventListener('keydown',function(e){
      var step=e.shiftKey?0.05:0.01,used=true;
      if(e.key==='ArrowLeft')ed.bx-=step;
      else if(e.key==='ArrowRight')ed.bx+=step;
      else if(e.key==='ArrowUp')ed.by-=step;
      else if(e.key==='ArrowDown')ed.by+=step;
      else used=false;
      if(!used)return;
      e.preventDefault();
      ed.bx=clampNum(ed.bx,0.005,Math.max(0.005,0.995-ed.bw));
      ed.by=clampNum(ed.by,0.005,0.97);
      ed.anchorLeft=ed.bx;ed.anchorRight=ed.bx+ed.bw;
      placeTextEditor(ed);
    });
    [-1,1].forEach(function(side){
      var orig=null;
      dragTextControl(handles[side],function(dx,dy){
        if(!orig)orig={bx:ed.bx,bw:ed.bw,boxH:ed.boxHPx||44};
        var minBw=Math.min(0.6,Math.max(0.14,70/figW));
        if(side>0){
          ed.bw=clampNum(orig.bw+dx/figW,minBw,0.995-ed.bx);
        }else{
          var right=orig.bx+orig.bw;
          ed.bx=clampNum(orig.bx+dx/figW,0.005,right-minBw);
          ed.bw=right-ed.bx;
        }
        var bhPx=clampNum(orig.boxH+dy,30,figH*Math.max(0.05,0.995-ed.by));
        ed.bh=bhPx/figH;
        ed.manual=true;
        ed.anchorLeft=ed.bx;ed.anchorRight=ed.bx+ed.bw;
        var h=Math.max(bhPx,ed.contentHPx||0);
        // المقاسات هنا بالمقاس المعروض؛ الحقل نفسه قد يكون
        // مصغّراً بصرياً (انظر renderTextEditor) فيُعوَّض عرضه وارتفاعه
        area.style.width=(ed.bw*figW/(ed.scale||1))+'px';
        area.style.height=(h/(ed.scale||1))+'px';
        box.style.height=h+'px';
        ed.boxHPx=h;
        placeTextEditor(ed);
      },function(){orig=null;renderTextEditor(ed);refocus();});
      handles[side].addEventListener('keydown',function(e){
        var step=e.shiftKey?0.05:0.01,used=true;
        if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
          var d=(e.key==='ArrowRight'?step:-step)*side;
          ed.bw=clampNum(ed.bw+d,0.14,0.99);
          if(side<0)ed.bx=clampNum(ed.anchorRight-ed.bw,0.005,0.99-ed.bw);
          else ed.bx=clampNum(ed.bx,0.005,0.995-ed.bw);
        }else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
          var dh=(e.key==='ArrowDown'?0.02:-0.02);
          ed.bh=clampNum((ed.bh||(ed.boxHPx||44)/figH)+dh,0.02,0.9);
        }else used=false;
        if(!used)return;
        e.preventDefault();
        ed.manual=true;
        ed.anchorLeft=ed.bx;ed.anchorRight=ed.bx+ed.bw;
        renderTextEditor(ed);
      });
    });

    autoGrowText(ed);
    renderTextEditor(ed,true);
    refocus();
    try{area.setSelectionRange(area.value.length,area.value.length);}catch(err){}
  }

  function updateUndoClear(){
    var any=strokeOrder.some(function(e){return e.key.indexOf(state.model+':')===0;});
    $('readyUndo').disabled=!any;
    $('readyClear').disabled=!pageStrokes(state.qPage).length;
  }

  // ---------- رقم الصفحة الحالية أثناء التمرير ----------
  // من القياسات المخزّنة فقط، ولا كتابة في الصفحة إلا إذا تغيّر الرقم.
  function updatePageLabel(kind){
    var vp=vpOf(kind);
    var total=kind==='q'?MODELS[state.model].q:MODELS[state.model].a;
    var m=metrics[kind]||measure(kind);
    var current=1;
    if(m&&m.pages.length&&vp.clientHeight){
      var center=vp.scrollTop+vp.clientHeight/2-m.oy;
      current=m.pages[m.pages.length-1].page;
      for(var i=0;i<m.pages.length;i++){
        if(center<m.pages[i].top+m.pages[i].height){current=m.pages[i].page;break;}
      }
    }
    if(kind==='q')state.qPage=current;else state.aPage=current;
    if(lastLabel[kind]!==current){
      lastLabel[kind]=current;
      $(kind==='q'?'readyQPage':'readyAPage').textContent=
        'صفحة '+ar(current)+' من '+ar(total)+(total>1?' · مرّر للتي بعدها':'');
      if(kind==='q')updateUndoClear();
      publishState();
    }
  }
  ['q','a'].forEach(function(kind){
    var vp=vpOf(kind),ticking=false;
    vp.addEventListener('scroll',function(){
      if(ticking)return;ticking=true;
      requestAnimationFrame(function(){ticking=false;updatePageLabel(kind);});
    },{passive:true});
  });

  // ---------- التكبير: تثبيت مرة واحدة، لا مع كل حركة ----------
  var canvasResizeTimer=null;
  function scheduleCanvasResize(){
    if(canvasResizeTimer)clearTimeout(canvasResizeTimer);
    canvasResizeTimer=setTimeout(resizeStrokedCanvases,180);
  }
  function clampZoom(z){return Math.min(3.5,Math.max(0.7,z));}
  // fx,fy: نقطة التثبيت كنسبة من عرض الصفحات وارتفاعها،
  // وanchorX,anchorY: مكانها داخل إطار العرض، فتبقى تحت الإصبعين.
  // صفحات النموذج بأعلى نسخة موجودة أصلاً (لا نسخة أصغر منها)،
  // وعند التكبير تُحمّل الصفحات الكسولة فوراً وتُفك بأولوية عالية
  // حتى لا تظهر مغبشة أو فارغة وهي مكبّرة.
  function eagerLoadPages(kind){
    stackOf(kind).querySelectorAll('img').forEach(function(img){
      img.loading='eager';
      img.draggable=false;
      if('fetchPriority' in img)img.fetchPriority='high';
      if(img.decode)img.decode().catch(function(){});
    });
  }
  function commitZoom(kind,newZoom,fx,fy,anchorX,anchorY){
    var vp=vpOf(kind),stack=stackOf(kind);
    newZoom=clampZoom(newZoom);
    if(newZoom>1.01)eagerLoadPages(kind);
    stack.style.transform='';
    stack.classList.remove('is-gesturing');
    if(kind==='q')state.qZoom=newZoom;else state.aZoom=newZoom;
    setStackWidth(kind);
    var m=measure(kind);
    if(m&&fx!=null){
      vp.scrollLeft=m.ox+fx*m.w-anchorX;
      vp.scrollTop=m.oy+fy*m.h-anchorY;
    }
    updatePageLabel(kind);
    if(kind==='q')scheduleCanvasResize();
  }
  function zoomAtClient(kind,newZoom,clientX,clientY){
    var vp=vpOf(kind);
    var m=metrics[kind]||measure(kind);
    if(!m){commitZoom(kind,newZoom,null,null,0,0);return;}
    var vr=vp.getBoundingClientRect();
    var ax=clientX-vr.left,ay=clientY-vr.top;
    commitZoom(kind,newZoom,
      (vp.scrollLeft+ax-m.ox)/m.w,(vp.scrollTop+ay-m.oy)/m.h,ax,ay);
  }
  document.querySelectorAll('[data-ready-zoom]').forEach(function(btn){
    btn.addEventListener('click',function(){
      var parts=btn.getAttribute('data-ready-zoom').split(':');
      var kind=parts[0],vp=vpOf(kind),r=vp.getBoundingClientRect();
      zoomAtClient(kind,zoomOf(kind)+parseInt(parts[1],10)*0.25,
        r.left+r.width/2,r.top+r.height/2);
    });
  });

  // ---------- اللمس: إصبع يكتب أو يمرّر، وإصبعان يكبّران ويحرّكان ----------
  function pointOnCanvas(canvas,e){
    var rect=canvas.getBoundingClientRect();
    return [
      Math.min(1,Math.max(0,(e.clientX-rect.left)/rect.width)),
      Math.min(1,Math.max(0,(e.clientY-rect.top)/rect.height))
    ];
  }
  function attachGestures(kind){
    var vp=vpOf(kind),stack=stackOf(kind);
    var pointers=new Map();
    var mode=null; // draw | pan | pinch
    var drawing=null,drawPage=0,drawCanvas=null;
    var textTap=null,suppressTap=false,pendingMark=null;
    function cancelPendingMark(){
      if(!pendingMark)return;
      modelPins(state.model).marks=modelPins(state.model).marks.filter(function(x){return x.id!==pendingMark.id;});
      renderPins(pendingMark.page);
      pendingMark=null;
      notifyChanged();
    }
    var pan=null,pinch=null,momentumId=0,frameId=0;

    function cancelDrawing(){
      // إصبع ثانٍ وصل: الخط الذي بدأه الإصبع الأول بالغلط يُلغى
      if(!drawing)return;
      var list=pageStrokes(drawPage);
      var i=list.indexOf(drawing);
      if(i!==-1)list.splice(i,1);
      strokeOrder=strokeOrder.filter(function(e){return e.stroke!==drawing;});
      drawing=null;
      redrawPage(drawPage);
      updateUndoClear();
    }
    function twoPointers(){
      var pts=Array.from(pointers.values());
      return {
        dist:Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y),
        midX:(pts[0].x+pts[1].x)/2,midY:(pts[0].y+pts[1].y)/2
      };
    }
    function scheduleFrame(){
      if(frameId)return;
      frameId=requestAnimationFrame(function(){
        frameId=0;
        if(mode==='pan')applyPan();
        else if(mode==='pinch')applyPinch();
      });
    }
    // --- تمرير بإصبع: تحويل فقط أثناء الحركة، وتثبيت عند الرفع ---
    function startPan(p){
      mode='pan';
      pan={x:p.x,y:p.y,left:vp.scrollLeft,top:vp.scrollTop,
        maxL:Math.max(0,vp.scrollWidth-vp.clientWidth),
        maxT:Math.max(0,vp.scrollHeight-vp.clientHeight),
        tx:0,ty:0,vx:0,vy:0,lastX:p.x,lastY:p.y,lastT:performance.now()};
      stack.classList.add('is-gesturing');
    }
    function applyPan(){
      if(!pan)return;
      var p=Array.from(pointers.values())[0];
      if(p){
        var wantL=Math.min(pan.maxL,Math.max(0,pan.left-(p.x-pan.x)));
        var wantT=Math.min(pan.maxT,Math.max(0,pan.top-(p.y-pan.y)));
        pan.tx=pan.left-wantL;
        pan.ty=pan.top-wantT;
      }
      stack.style.transform='translate3d('+pan.tx+'px,'+pan.ty+'px,0)';
    }
    function commitPan(){
      if(!pan)return;
      if(momentumId){cancelAnimationFrame(momentumId);momentumId=0;}
      var done=pan;pan=null;
      vp.scrollLeft=done.left-done.tx;
      vp.scrollTop=done.top-done.ty;
      stack.style.transform='';
      stack.classList.remove('is-gesturing');
      updatePageLabel(kind);
    }
    function releasePan(pointerType){
      // زخم ناعم بزمن حقيقي: يكمل التحويل ثم يثبّت مرة واحدة
      var now=performance.now();
      if(pointerType==='mouse'||now-pan.lastT>70||
         Math.hypot(pan.vx,pan.vy)<0.05){commitPan();return;}
      var vx=pan.vx,vy=pan.vy,last=now;
      var step=function(t){
        if(!pan){momentumId=0;return;}
        var dt=Math.min(32,Math.max(1,t-last));last=t;
        pan.tx+=vx*dt;pan.ty+=vy*dt;
        if(pan.tx<pan.left-pan.maxL){pan.tx=pan.left-pan.maxL;vx=0;}
        if(pan.tx>pan.left){pan.tx=pan.left;vx=0;}
        if(pan.ty<pan.top-pan.maxT){pan.ty=pan.top-pan.maxT;vy=0;}
        if(pan.ty>pan.top){pan.ty=pan.top;vy=0;}
        stack.style.transform='translate3d('+pan.tx+'px,'+pan.ty+'px,0)';
        var decay=Math.exp(-dt/325);
        vx*=decay;vy*=decay;
        if(Math.hypot(vx,vy)>0.02)momentumId=requestAnimationFrame(step);
        else{momentumId=0;commitPan();}
      };
      momentumId=requestAnimationFrame(step);
    }
    // --- تكبير بإصبعين: تحويل فقط أثناء الحركة، وتثبيت عند الرفع ---
    function startPinch(){
      eagerLoadPages(kind);
      var m=metrics[kind]||measure(kind);
      if(!m)return false;
      var t=twoPointers();
      var vr=vp.getBoundingClientRect();
      mode='pinch';
      pinch={
        dist0:Math.max(10,t.dist),zoom0:zoomOf(kind),s:1,
        midX:t.midX,midY:t.midY,vrLeft:vr.left,vrTop:vr.top,
        w0:m.w,h0:m.h,
        px:vp.scrollLeft+(t.midX-vr.left)-m.ox,
        py:vp.scrollTop+(t.midY-vr.top)-m.oy,
        ox:m.ox,oy:m.oy,left:vp.scrollLeft,top:vp.scrollTop
      };
      stack.style.transformOrigin=pinch.px+'px '+pinch.py+'px';
      stack.classList.add('is-gesturing');
      return true;
    }
    function applyPinch(){
      if(!pinch||pointers.size<2)return;
      var t=twoPointers();
      pinch.s=clampZoom(pinch.zoom0*t.dist/pinch.dist0)/pinch.zoom0;
      pinch.midX=t.midX;pinch.midY=t.midY;
      var tx=(t.midX-pinch.vrLeft)-(pinch.ox-pinch.left+pinch.px);
      var ty=(t.midY-pinch.vrTop)-(pinch.oy-pinch.top+pinch.py);
      stack.style.transform=
        'translate3d('+tx+'px,'+ty+'px,0) scale('+pinch.s+')';
    }
    function commitPinch(){
      if(!pinch)return;
      var p=pinch;pinch=null;
      commitZoom(kind,p.zoom0*p.s,p.px/p.w0,p.py/p.h0,
        p.midX-p.vrLeft,p.midY-p.vrTop);
    }

    // لا سحب أصلي للصورة أبداً: الشبح كان يسرق حركة الماوس فيلغي
    // تحريك الصفحات المكبّرة. التحريك هنا بالمؤشر فقط.
    vp.addEventListener('dragstart',function(e){e.preventDefault();});
    vp.addEventListener('pointerdown',function(e){
      if(e.pointerType==='mouse'&&e.button!==0)return;
      if(e.target.closest&&e.target.closest('.ready-text-wrap'))return;
      if(textEditor){closeTextEditor(true);suppressTap=true;}
      if(pointers.size>=2)return; // إصبع ثالث يُتجاهل
      if(momentumId&&pan)commitPan(); // لمسة جديدة توقف الزخم وتثبّته
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      try{vp.setPointerCapture(e.pointerId);}catch(err){}
      if(pointers.size===2){
        textTap=null;
        cancelPendingMark();
        cancelDrawing();
        if(mode==='pan')commitPan();
        if(startPinch())e.preventDefault();
        return;
      }
      var canvas=e.target.closest?e.target.closest('[data-ready-canvas]'):null;
      if(!canvas&&kind==='q'&&e.target.closest){
        var fig=e.target.closest('[data-ready-page]');
        if(fig)canvas=fig.querySelector('[data-ready-canvas]');
      }
      if(kind==='q'&&state.tool==='mark'&&canvas&&!suppressTap){
        // العلامة تنحط مباشرة عند الضغط بأي تكبير، ولا تنتظر رفع
        // الإصبع ولا تسجيل الدخول. إن تحوّلت الحركة لتمرير أو قرص
        // بإصبعين تُلغى هذه العلامة المؤقتة قبل تثبيتها.
        mode='texttap';
        var markPage=parseInt(canvas.getAttribute('data-ready-canvas'),10);
        var markPt=pointOnCanvas(canvas,e);
        textTap={x:e.clientX,y:e.clientY,t:performance.now(),page:markPage,pt:markPt};
        pendingMark=placePin(markPage,markPt);
        e.preventDefault();
      }else if(kind==='q'&&(state.tool==='text'||state.tool==='note')&&canvas&&!suppressTap){
        mode='texttap';
        textTap={x:e.clientX,y:e.clientY,t:performance.now(),
          page:parseInt(canvas.getAttribute('data-ready-canvas'),10),
          pt:pointOnCanvas(canvas,e)};
        e.preventDefault();
      }else if(kind==='q'&&(state.tool==='pen'||state.tool==='eraser')&&canvas){
        mode='draw';
        drawCanvas=canvas;
        drawPage=parseInt(canvas.getAttribute('data-ready-canvas'),10);
        sizeCanvas(canvas);
        drawing={tool:state.tool,color:state.color,
          width:state.tool==='eraser'?0.035:0.0048,
          points:[pointOnCanvas(canvas,e)]};
        pageStrokes(drawPage).push(drawing);
        strokeOrder.push({key:strokeKey(drawPage),stroke:drawing});
        var ctx=canvas.getContext('2d');
        drawStroke(ctx,drawing,canvas.width,canvas.height);
        updateUndoClear();
        e.preventDefault();
      }else{
        startPan({x:e.clientX,y:e.clientY});
        // الماوس أيضاً: منع السحب الأصلي والتحديد حتى تتحرك
        // الصفحات المكبّرة مع المؤشر.
        e.preventDefault();
      }
    });
    vp.addEventListener('pointermove',function(e){
      if(!pointers.has(e.pointerId))return;
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(mode==='texttap'&&textTap){
        // سحب بأداة النص يمرّر الصفحات، والضغطة الثابتة تفتح الكتابة
        if(Math.hypot(e.clientX-textTap.x,e.clientY-textTap.y)>12){
          var start=textTap;textTap=null;
          cancelPendingMark();
          startPan({x:start.x,y:start.y});
          applyPan();
        }
        e.preventDefault();
      }else if(mode==='pinch'&&pointers.size>=2){
        scheduleFrame();
        e.preventDefault();
      }else if(mode==='draw'&&drawing){
        var events=e.getCoalescedEvents?e.getCoalescedEvents():[e];
        var ctx=drawCanvas.getContext('2d');
        var prev=drawing.points[drawing.points.length-1];
        for(var i=0;i<events.length;i++){
          var p=pointOnCanvas(drawCanvas,events[i]);
          drawing.points.push(p);
          drawStroke(ctx,{tool:drawing.tool,color:drawing.color,width:drawing.width,
            points:[prev,p]},drawCanvas.width,drawCanvas.height);
          prev=p;
        }
        e.preventDefault();
      }else if(mode==='pan'&&pan){
        var now=performance.now(),dt=now-pan.lastT;
        if(dt>0&&dt<100){
          // سرعة ملساء بمتوسط متحرك حتى لا يهتز الزخم
          pan.vx=pan.vx*0.5+((e.clientX-pan.lastX)/dt)*0.5;
          pan.vy=pan.vy*0.5+((e.clientY-pan.lastY)/dt)*0.5;
        }
        pan.lastX=e.clientX;pan.lastY=e.clientY;pan.lastT=now;
        scheduleFrame();
        e.preventDefault();
      }
    });
    function endPointer(e,cancelled){
      if(!pointers.has(e.pointerId))return;
      pointers.delete(e.pointerId);
      if(pointers.size===0)suppressTap=false;
      if(mode==='texttap'){
        var tap=textTap;textTap=null;mode=null;
        if(state.tool==='mark'){
          // انحطت عند الضغط؛ الرفع يثبّتها مهما طالت الضغطة
          if(cancelled)cancelPendingMark();
          else if(pendingMark){pendingMark=null;notifyChanged();}
        }else if(!cancelled&&tap&&performance.now()-tap.t<700){
          if(state.tool==='note')placePin(tap.page,tap.pt);
          else openTextEditor(tap.page,tap.pt);
        }
        return;
      }
      if(mode==='pinch'){
        commitPinch();
        if(pointers.size===1&&!cancelled){
          // بقي إصبع واحد: يكمل تمريراً من مكانه دون قفزة
          startPan(Array.from(pointers.values())[0]);
        }else mode=null;
        return;
      }
      if(pointers.size>0)return;
      if(mode==='draw'){drawing=null;mode=null;updateUndoClear();notifyChanged();}
      else if(mode==='pan'&&pan){
        mode=null;
        if(cancelled)commitPan();else releasePan(e.pointerType);
      }
    }
    vp.addEventListener('pointerup',function(e){endPointer(e,false);});
    vp.addEventListener('pointercancel',function(e){endPointer(e,true);});
    // سفاري: امنع تكبير الصفحة كلها، التكبير هنا لصفحات النموذج فقط
    ['gesturestart','gesturechange'].forEach(function(name){
      vp.addEventListener(name,function(e){e.preventDefault();},{passive:false});
    });
    var wheelFactor=1,wheelX=0,wheelY=0,wheelFrame=0;
    vp.addEventListener('wheel',function(e){
      if(!e.ctrlKey&&!e.metaKey)return; // العجلة العادية تمرير طبيعي سلس
      e.preventDefault();
      wheelFactor*=e.deltaY<0?1.12:0.89;
      wheelX=e.clientX;wheelY=e.clientY;
      if(wheelFrame)return;
      wheelFrame=requestAnimationFrame(function(){
        wheelFrame=0;
        var f=wheelFactor;wheelFactor=1;
        zoomAtClient(kind,zoomOf(kind)*f,wheelX,wheelY);
      });
    },{passive:false});
    vp.addEventListener('dblclick',function(e){
      if(kind==='q'&&state.tool!=='hand')return; // النص والقلم لا يكبّران
      zoomAtClient(kind,zoomOf(kind)>1.2?1:2,e.clientX,e.clientY);
    });
  }
  attachGestures('q');
  attachGestures('a');
  // لوحة المفاتيح: Enter على صفحة الأسئلة بأداة النص يفتح صندوقاً
  qStack.addEventListener('keydown',function(e){
    if(state.tool!=='text'||(e.key!=='Enter'&&e.key!==' '))return;
    var canvas=e.target.closest?e.target.closest('[data-ready-canvas]'):null;
    if(!canvas)return;
    e.preventDefault();
    openTextEditor(parseInt(canvas.getAttribute('data-ready-canvas'),10),[0.85,0.25]);
  });


  // ---------- حفظ الحساب: رسومات وعلامات وملاحظات النموذج ----------
  var pins={}; // model -> {marks:[],notes:[]}
  var syncedModels={},dirtyModels={},saveTimer=null,syncBusy=false;
  function modelPins(model){
    if(!pins[model])pins[model]={marks:[],notes:[]};
    return pins[model];
  }
  function accountToken(){
    try{return localStorage.getItem('finalExamAccountToken')||'';}catch(e){return '';}
  }
  function accountName(){
    try{return localStorage.getItem('finalExamAccountUser')||'';}catch(e){return '';}
  }
  function setAccountStatus(text){
    var el=$('readyAccountStatus');if(el)el.textContent=text;
    var btn=$('readyAccountBtn');
    if(btn)btn.textContent=accountToken()?('حساب '+accountName()):'الحساب';
  }
  function serializeModel(model){
    var out={version:1,strokes:{},marks:modelPins(model).marks,notes:modelPins(model).notes,updatedAt:Date.now()};
    Object.keys(strokes).forEach(function(k){
      var parts=k.split(':');
      if(parseInt(parts[0],10)===model&&strokes[k].length)out.strokes[parts[1]]=strokes[k];
    });
    return out;
  }
  function strokeSig(s){try{return JSON.stringify(s);}catch(e){return '';}}
  function applyModelData(model,data,merge){
    if(!data)return;
    var incoming=data.strokes||{};
    Object.keys(incoming).forEach(function(page){
      var key=model+':'+page;
      if(!merge||!strokes[key]||!strokes[key].length){
        strokes[key]=incoming[page]||[];
      }else{
        var seen={};
        strokes[key].forEach(function(s){seen[strokeSig(s)]=1;});
        (incoming[page]||[]).forEach(function(s){
          if(!seen[strokeSig(s)])strokes[key].push(s);
        });
      }
    });
    ['marks','notes'].forEach(function(kind){
      var list=data[kind]||[];
      if(!merge||!modelPins(model)[kind].length){
        modelPins(model)[kind]=list;
      }else{
        var byId={};
        modelPins(model)[kind].forEach(function(x){byId[x.id]=x;});
        list.forEach(function(x){if(!byId[x.id])modelPins(model)[kind].push(x);});
      }
    });
    // سجل التراجع من المحفوظ بترتيب الصفحات
    strokeOrder=strokeOrder.filter(function(e){return e.key.indexOf(model+':')!==0;});
    Object.keys(strokes).filter(function(k){return k.indexOf(model+':')===0;})
      .sort().forEach(function(k){
        strokes[k].forEach(function(s){strokeOrder.push({key:k,stroke:s});});
      });
    if(model===state.model){
      for(var p=1;p<=MODELS[model].q;p++){redrawPage(p);renderPins(p);}
      updateUndoClear();
    }
  }
  function apiReady(path,method,body){
    return fetch(AI_WORKER_URL+path,{
      method:method||'GET',
      headers:Object.assign({'Content-Type':'application/json'},
        accountToken()?{Authorization:'Bearer '+accountToken()}:{}),
      body:body?JSON.stringify(body):undefined
    }).then(function(r){
      return r.json().catch(function(){return {};}).then(function(data){
        if(!r.ok)throw new Error(data.error||'ما ضبط الحفظ');
        return data;
      });
    });
  }
  function saveModel(model){
    if(!accountToken()){setAccountStatus('بدون حساب الحل ما ينحفظ.');return Promise.resolve();}
    if(syncBusy){dirtyModels[model]=true;return Promise.resolve();}
    syncBusy=true;
    setAccountStatus('يُحفظ في حسابك…');
    return apiReady('/api/account/ready/'+model,'PUT',{data:serializeModel(model)})
      .then(function(){
        dirtyModels[model]=false;syncedModels[model]=true;
        setAccountStatus('محفوظ في حسابك ✓');
      })
      .catch(function(){
        dirtyModels[model]=true;
        setAccountStatus('ما انحفظ، تأكد من النت وبيُعاد الحفظ.');
      })
      .then(function(){
        syncBusy=false;
        if(dirtyModels[model])scheduleSave(model);
      });
  }
  function scheduleSave(model){
    if(!accountToken())return;
    dirtyModels[model]=true;
    if(saveTimer)clearTimeout(saveTimer);
    saveTimer=setTimeout(function(){saveModel(model);},800);
  }
  function notifyChanged(){
    if(accountToken())scheduleSave(state.model);
    else setAccountStatus('بدون حساب الحل ما ينحفظ.');
  }
  function loadModelFromAccount(model){
    if(!accountToken()){setAccountStatus('بدون حساب الحل ما ينحفظ.');return;}
    setAccountStatus('يُجلب حفظك…');
    apiReady('/api/account/ready/'+model).then(function(res){
      var hadLocal=Object.keys(strokes).some(function(k){
        return k.indexOf(model+':')===0&&strokes[k].length;
      })||modelPins(model).marks.length||modelPins(model).notes.length;
      applyModelData(model,res.data,hadLocal&&!syncedModels[model]);
      syncedModels[model]=true;
      setAccountStatus('محفوظ في حسابك ✓');
      if(hadLocal&&res.data)scheduleSave(model);
    }).catch(function(){
      setAccountStatus('ما قدرنا نجلب حفظك، تأكد من النت.');
    });
  }
  function renderPins(page){
    var fig=qStack.querySelector('[data-ready-page="'+page+'"]');
    if(!fig)return;
    fig.querySelectorAll('.ready-pin').forEach(function(el){el.remove();});
    var data=modelPins(state.model);
    [['mark',data.marks],['note',data.notes]].forEach(function(pair){
      pair[1].filter(function(x){return x.page===page;}).forEach(function(pin){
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
          // العلامة تنحط عند الضغط، ونفس الضغطة يصل clickها إلى
          // النجمة الجديدة فتحذفها فوراً؛ تجاهله لحظة، والتالية تحذف.
          if(pair[0]==='mark'&&!btn.dataset.tapped&&Date.now()-(pin.createdAt||0)<600)return;
          if(pair[0]==='mark'){
            modelPins(state.model).marks=modelPins(state.model).marks.filter(function(x){return x.id!==pin.id;});
            renderPins(page);notifyChanged();
          }else openNoteEditor(page,pin);
        });
        fig.appendChild(btn);
      });
    });
  }
  function renderAllPins(){
    for(var p=1;p<=MODELS[state.model].q;p++)renderPins(p);
  }
  function openNoteEditor(page,existing,pt){
    closeNoteEditor();
    var wrap=document.createElement('div');
    wrap.className='ready-note-editor';
    wrap.innerHTML='<label>ملاحظة<textarea rows="3" maxlength="500" placeholder="اكتب ملاحظتك"></textarea></label>'+
      '<div class="ready-note-actions"><button type="button" class="is-done">حفظ</button>'+
      (existing?'<button type="button" class="is-delete">حذف</button>':'')+
      '<button type="button" class="is-cancel">إلغاء</button></div>';
    document.body.appendChild(wrap);
    var area=wrap.querySelector('textarea');
    if(existing)area.value=existing.text||'';
    area.focus();
    wrap.querySelector('.is-done').addEventListener('click',function(){
      var text=area.value.trim();
      if(!text){closeNoteEditor();return;}
      if(existing){existing.text=text;existing.updatedAt=Date.now();}
      else modelPins(state.model).notes.push({
        id:'n'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),
        page:page,x:pt[0],y:pt[1],text:text,createdAt:Date.now(),updatedAt:Date.now()
      });
      closeNoteEditor();renderPins(page);notifyChanged();
    });
    var del=wrap.querySelector('.is-delete');
    if(del)del.addEventListener('click',function(){
      modelPins(state.model).notes=modelPins(state.model).notes.filter(function(x){return x.id!==existing.id;});
      closeNoteEditor();renderPins(page);notifyChanged();
    });
    wrap.querySelector('.is-cancel').addEventListener('click',closeNoteEditor);
    wrap.addEventListener('pointerdown',function(e){e.stopPropagation();});
  }
  function closeNoteEditor(){
    var old=document.querySelector('.ready-note-editor');
    if(old)old.remove();
  }
  function placePin(page,pt){
    if(state.tool==='mark'){
      // تنحط مباشرة ولو بدون حساب؛ الحساب لحفظها ومزامنتها فقط،
      // وبدونه تبقى ظاهرة في هذه الجلسة بدل ما تختفي الضغطة.
      var pin={
        id:'m'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),
        page:page,x:pt[0],y:pt[1],createdAt:Date.now(),updatedAt:Date.now()
      };
      modelPins(state.model).marks.push(pin);
      renderPins(page);
      if(accountToken())notifyChanged();
      else setAccountStatus('انحطت العلامة. سجّل دخولك عشان تنحفظ بحسابك.');
      return pin;
    }
    if(!accountToken()){
      setAccountStatus('سجّل دخولك عشان تحفظ الملاحظات.');
      if(window.__ensureAccount)window.__ensureAccount().then(function(){
        if(window.__accountOpen)window.__accountOpen();
      }).catch(function(){});
      return null;
    }
    if(state.tool==='note')openNoteEditor(page,null,pt);
    return null;
  }
  window.addEventListener('account-changed',function(e){
    if(e.detail&&e.detail.loggedIn){
      syncedModels={};
      loadModelFromAccount(state.model);
    }else{
      strokes={};strokeOrder=[];pins={};syncedModels={};dirtyModels={};
      buildStack('q');updateUndoClear();
      setAccountStatus('بدون حساب الحل ما ينحفظ.');
    }
  });
  window.addEventListener('online',function(){
    Object.keys(dirtyModels).forEach(function(m){if(dirtyModels[m])saveModel(parseInt(m,10));});
  });
  window.__readyAccount={
    openModelAt:function(model,page){
      openModel(model,true);
      setTimeout(function(){
        var fig=qStack.querySelector('[data-ready-page="'+page+'"]');
        if(fig)qViewport.scrollTop=Math.max(0,fig.offsetTop-8);
      },160);
    },
    currentModel:function(){return state.model;},
    serialize:serializeModel,
    load:loadModelFromAccount
  };

  // ---------- فتح نموذج والأدوات ----------
  function openModel(model,goToSolve){
    closeTextEditor(true);
    if(!MODELS[model])model=1;
    state.model=model;state.qPage=1;state.aPage=1;
    state.qZoom=1;state.aZoom=1;
    state.answersShown=false;state.answersBuilt=false;
    answersPane.hidden=true;
    aStack.innerHTML=''; // لا إجابة تُطلب قبل ضغط «إظهار الإجابات»
    metrics.a=null;lastLabel.a=null;
    split.classList.remove('comparing');
    toggleBtn.textContent='إظهار الإجابات';
    toggleBtn.setAttribute('aria-expanded','false');
    $('readyAStatus').textContent='';
    $('readyQStatus').textContent='';
    $('readySolveTitle').textContent=MODELS[model].shortName||MODELS[model].name;
    $('readyCrumbModel').textContent=MODELS[model].shortName||MODELS[model].name;
    var category=MODELS[model].category||'subject-chemistry-ready-all';
    var categoryName=MODELS[model].categoryName||'اختبارات بكل الأنواع';
    var backBtn=$('readyBackBtn');if(backBtn)backBtn.setAttribute('data-go',category);
    var crumbCategory=$('readyCrumbCategory');
    if(crumbCategory){crumbCategory.setAttribute('data-go',category);crumbCategory.textContent=categoryName;}
    document.title=MODELS[model].name+' · اختبار جاهز · كيمياء · الاختبار النهائي';
    buildStack('q');
    qViewport.scrollTop=0;qViewport.scrollLeft=0;
    updateUndoClear();
    publishState();
    loadModelFromAccount(model);
    if(goToSolve){
      if(location.hash==='#subject-chemistry-ready-solve'){
        if(typeof showView==='function')showView('subject-chemistry-ready-solve',true);
      }else{
        location.hash='subject-chemistry-ready-solve';
      }
      requestAnimationFrame(function(){
        setStackWidth('q');measure('q');updatePageLabel('q');
        resizeStrokedCanvases();
      });
      setTimeout(function(){
        document.querySelector('.ready-toolbar').scrollIntoView({block:'start'});
        setStackWidth('q');measure('q');updatePageLabel('q');
        resizeStrokedCanvases();
      },80);
    }
  }
  document.querySelectorAll('[data-ready-model]').forEach(function(btn){
    btn.addEventListener('click',function(){
      openModel(parseInt(btn.getAttribute('data-ready-model'),10),true);
    });
  });

  function setTool(tool){
    if(tool!=='text')closeTextEditor(true);
    state.tool=tool;
    document.querySelectorAll('[data-ready-tool]').forEach(function(btn){
      var active=btn.getAttribute('data-ready-tool')===tool;
      btn.classList.toggle('is-active',active);
      btn.setAttribute('aria-pressed',active?'true':'false');
    });
    qStack.classList.toggle('tool-hand',tool==='hand');
    qStack.classList.toggle('tool-eraser',tool==='eraser');
    qStack.classList.toggle('tool-text',tool==='text');
    qStack.classList.toggle('tool-pin',tool==='mark'||tool==='note');
    $('readyHint').textContent=tool==='mark'?'العلامة مفعّلة: اضغط مكان المهم وتنحط مباشرة بأي تكبير، واضغط العلامة لحذفها. بحسابك تنحفظ وتتزامن.'
      :tool==='note'?'الملاحظة مفعّلة: اضغط مكانها واكتب، واضغط علامتها لتعديلها أو حذفها. تنحفظ بحسابك.'
      :tool==='hand'
      ?'التمرير مفعّل: مرّر بإصبع واحد بين الصفحات المتصلة، وبإصبعين كبّر وصغّر وحرّك مباشرة.'
      :tool==='text'
        ?'النص مفعّل: اضغط مكان الإجابة واكتب، والمساحة تتمدد مع كلامك ولا ينزل سطر إلا إذا امتلأ عرض الصفحة. اسحب زوايا الصندوق للتمديد بنفسك، و«حرّك» للتحريك، وA−/A+ لحجم الخط، والألوان و«حذف» من الشريط، واضغط نصاً مكتوباً لتعديله. السحب على الصفحة يمرّرها، وبإصبعين كبّر وصغّر.'
        :tool==='eraser'
        ?'الممحاة مفعّلة: مرّرها فوق كتابتك لمسحها، وبإصبعين كبّر وصغّر دون ما تبدّل الأداة، و«تراجع» يرجع آخر خط.'
        :'القلم مفعّل: اكتب وعلّم على الأسئلة، وبإصبعين كبّر وصغّر وحرّك الصفحة مباشرة دون ما تبدّل الأداة. الصفحات متصلة: مرّر بأداة «تمرير» أو بعجلة الفأرة وتكمل اللي بعدها.';
  }
  document.querySelectorAll('[data-ready-tool]').forEach(function(btn){
    btn.addEventListener('click',function(){setTool(btn.getAttribute('data-ready-tool'));});
  });
  document.querySelectorAll('[data-ready-color]').forEach(function(btn){
    btn.addEventListener('click',function(){
      state.color=btn.getAttribute('data-ready-color');
      syncColorButtons();
      if(state.tool==='hand'||state.tool==='eraser')setTool('pen');
      if(textEditor){
        textEditor.color=state.color;
        renderTextEditor(textEditor);
      }
    });
  });
  $('readyUndo').addEventListener('click',function(){
    for(var i=strokeOrder.length-1;i>=0;i--){
      if(strokeOrder[i].key.indexOf(state.model+':')!==0)continue;
      var entry=strokeOrder.splice(i,1)[0];
      var page=parseInt(entry.key.split(':')[1],10);
      var list=pageStrokes(page);
      if(entry.deleted){
        if(list.indexOf(entry.stroke)===-1)list.push(entry.stroke);
        // يرجع النص لسجل التراجع، فتراجع ثانٍ يمسحه كأنه جديد
        strokeOrder.splice(i,0,{key:entry.key,stroke:entry.stroke});
      }else{
        var j=list.indexOf(entry.stroke);
        if(j!==-1)list.splice(j,1);
      }
      redrawPage(page);
      break;
    }
    updateUndoClear();notifyChanged();
  });
  $('readyClear').addEventListener('click',function(){
    var page=state.qPage;
    strokes[strokeKey(page)]=[];
    strokeOrder=strokeOrder.filter(function(e){return e.key!==strokeKey(page);});
    redrawPage(page);
    updateUndoClear();notifyChanged();
  });

  // رسم صفحة أسئلة واحدة كما ستنزل: الصورة وحدها، أو وعليها حل
  // الطالب بالقلم والنص ونجمات العلامات وملاحظاتها في أماكنها.
  function renderQuestionCanvas(model,page,img,includeMarks){
    var w=img.naturalWidth||1100,h=img.naturalHeight||1555;
    var canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    var ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
    ctx.drawImage(img,0,0,w,h);
    if(!includeMarks)return {canvas:canvas,hasAny:false};
    // الحل على طبقة مستقلة حتى تمسح الممحاة الحبر وحده
    // ولا تمسح صورة الصفحة تحتها
    var ink=document.createElement('canvas');
    ink.width=w;ink.height=h;
    var inkCtx=ink.getContext('2d');
    pageStrokes(page,model).forEach(function(stroke){
      drawStroke(inkCtx,stroke,w,h);
    });
    ctx.drawImage(ink,0,0);
    var data=modelPins(model);
    var marks=data.marks.filter(function(x){return x.page===page;});
    var notes=data.notes.filter(function(x){return x.page===page;});
    var r=w*.034;
    function pin(x,y,fill,glyph,glyphColor){
      ctx.save();
      ctx.shadowColor='rgba(0,0,0,.35)';
      ctx.shadowBlur=r*.28;ctx.shadowOffsetY=r*.09;
      ctx.beginPath();ctx.arc(x,y,r*1.14,0,Math.PI*2);
      ctx.fillStyle='#fff';ctx.fill();
      ctx.shadowColor='transparent';ctx.shadowBlur=0;
      ctx.shadowOffsetY=0;
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
      ctx.fillStyle=fill;ctx.fill();
      ctx.fillStyle=glyphColor;
      ctx.font='bold '+(r*1.05)+'px Tahoma,Arial,sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(glyph,x,y+r*.04);
      ctx.restore();
    }
    marks.forEach(function(mark){
      pin(mark.x*w,mark.y*h,'#f59e0b','★','#111827');
    });
    notes.forEach(function(note){
      var x=note.x*w,y=note.y*h;
      pin(x,y,'#1d4ed8','✎','#fff');
      if(!note.text)return;
      // نص الملاحظة في صندوق جنب علامتها حتى لا يضيع بالتنزيل
      ctx.save();
      var fs=Math.max(20,r*.62);
      ctx.font='bold '+fs+'px Tahoma,Arial,sans-serif';
      var maxW=w*.4,pad=fs*.55,lineH=fs*1.45;
      var lines=wrapTextLines(ctx,note.text,maxW);
      var textW=0;
      lines.forEach(function(line){
        textW=Math.max(textW,ctx.measureText(line).width);
      });
      var boxW=textW+pad*2,boxH=lines.length*lineH+pad*1.4;
      var boxX=x>w/2?x-r*1.5-boxW:x+r*1.5;
      var boxY=Math.max(8,Math.min(h-boxH-8,y-boxH/2));
      boxX=Math.max(8,Math.min(w-boxW-8,boxX));
      ctx.beginPath();
      if(ctx.roundRect)ctx.roundRect(boxX,boxY,boxW,boxH,fs*.5);
      else ctx.rect(boxX,boxY,boxW,boxH);
      ctx.fillStyle='rgba(255,255,255,.95)';ctx.fill();
      ctx.strokeStyle='#1d4ed8';ctx.lineWidth=Math.max(2,fs*.09);
      ctx.stroke();
      ctx.fillStyle='#111827';
      ctx.direction='rtl';ctx.textAlign='right';
      ctx.textBaseline='top';
      lines.forEach(function(line,i){
        ctx.fillText(line,boxX+boxW-pad,boxY+pad*.7+i*lineH);
      });
      ctx.restore();
    });
    return {canvas:canvas,
      hasAny:!!(marks.length||notes.length||pageStrokes(page,model).length)};
  }
  function loadQuestionImage(model,page){
    return new Promise(function(resolve,reject){
      var img=new Image();
      img.decoding='async';
      img.onload=function(){resolve(img);};
      img.onerror=function(){reject(new Error('page-image'));};
      img.src=pageSrc('q',page,model);
      if(img.complete&&img.naturalWidth)resolve(img);
    });
  }
  function downloadBlob(blob,filename){
    var url=URL.createObjectURL(blob);
    var a=document.createElement('a');
    a.href=url;a.download=filename;
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(url);},4000);
  }

  // تنزيل صفحة الأسئلة الحالية كصورة وعليها كل ما حطّه الطالب.
  function downloadMarkedPage(){
    var btn=$('readyDownloadMarked');
    if(!btn||btn.disabled)return;
    var model=state.model,page=state.qPage;
    var fig=qStack.querySelector('[data-ready-page="'+page+'"]');
    var img=fig?fig.querySelector('img'):null;
    if(!img)return;
    btn.disabled=true;
    var original=btn.textContent;
    btn.textContent='يجهّز الصفحة…';
    function finish(msg){
      btn.disabled=false;btn.textContent=original;
      var status=$('readyQStatus');
      if(status&&msg)status.textContent=msg;
    }
    function render(){
      try{
        var rendered=renderQuestionCanvas(model,page,img,true);
        rendered.canvas.toBlob(function(blob){
          if(!blob){finish('ما ضبط تنزيل الصفحة، حاول مرة ثانية');return;}
          downloadBlob(blob,MODELS[model].name+' - صفحة '+page+
            (rendered.hasAny?' بعلاماتي':'')+'.png');
          finish(rendered.hasAny?'نزلت الصفحة بعلاماتك ✓':
            'ما فيه علامات أو حل على هذي الصفحة، نزلتها كما هي');
        },'image/png');
      }catch(e){
        finish('ما ضبط تنزيل الصفحة، حاول مرة ثانية');
      }
    }
    if(img.complete&&img.naturalWidth)render();
    else{
      img.addEventListener('load',render,{once:true});
      img.addEventListener('error',function(){
        finish('ما ضبط تنزيل الصفحة، حاول مرة ثانية');
      },{once:true});
    }
  }
  var downloadMarkedBtn=$('readyDownloadMarked');
  if(downloadMarkedBtn)
    downloadMarkedBtn.addEventListener('click',downloadMarkedPage);

  // PDF النموذج يُبنى هنا من صفحات الأسئلة نفسها، بلا مكتبة ولا
  // ملف إضافي: كل صفحة صورة JPEG داخل صفحة A4. الخياران: الأسئلة
  // نظيفة، أو الأسئلة وعليها حل الطالب وعلاماته وملاحظاته.
  function canvasJpeg(canvas){
    return new Promise(function(resolve,reject){
      canvas.toBlob(function(blob){
        if(!blob){reject(new Error('jpeg'));return;}
        blob.arrayBuffer().then(function(buffer){
          resolve({width:canvas.width,height:canvas.height,
            bytes:new Uint8Array(buffer)});
        },reject);
      },'image/jpeg',0.88);
    });
  }
  function buildPdf(pages){
    var encoder=new TextEncoder();
    var parts=[],offsets=[],length=0;
    function add(data){
      var bytes=typeof data==='string'?encoder.encode(data):data;
      parts.push(bytes);length+=bytes.byteLength;
    }
    function object(id,body){
      offsets[id]=length;
      add(id+' 0 obj\n');
      if(Array.isArray(body))body.forEach(add);else add(body);
      add('\nendobj\n');
    }
    add(new Uint8Array([37,80,68,70,45,49,46,52,10,37,226,227,207,211,10]));
    object(1,'<< /Type /Catalog /Pages 2 0 R >>');
    var kids=pages.map(function(_,i){return (3+i*3)+' 0 R';}).join(' ');
    object(2,'<< /Type /Pages /Kids ['+kids+'] /Count '+pages.length+' >>');
    pages.forEach(function(page,i){
      var pageId=3+i*3,contentId=pageId+1,imageId=pageId+2;
      object(pageId,'<< /Type /Page /Parent 2 0 R '+
        '/MediaBox [0 0 595.28 841.89] '+
        '/Resources << /XObject << /Im0 '+imageId+' 0 R >> >> '+
        '/Contents '+contentId+' 0 R >>');
      var content='q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n';
      object(contentId,['<< /Length '+encoder.encode(content).byteLength+
        ' >>\nstream\n',content,'endstream']);
      object(imageId,['<< /Type /XObject /Subtype /Image /Width '+page.width+
        ' /Height '+page.height+' /ColorSpace /DeviceRGB '+
        '/BitsPerComponent 8 /Filter /DCTDecode /Length '+
        page.bytes.byteLength+' >>\nstream\n',page.bytes,'\nendstream']);
    });
    var xref=length,total=3+pages.length*3;
    add('xref\n0 '+total+'\n');
    add('0000000000 65535 f \n');
    for(var id=1;id<total;id++)
      add(String(offsets[id]).padStart(10,'0')+' 00000 n \n');
    add('trailer\n<< /Size '+total+' /Root 1 0 R >>\nstartxref\n'+
      xref+'\n%%EOF\n');
    return new Blob(parts,{type:'application/pdf'});
  }
  var pdfBusy=false;
  function downloadModelPdf(mode){
    var btn=$('readyDownloadPdf'),menu=$('readyPdfMenu');
    if(!btn||pdfBusy)return;
    var model=state.model,total=MODELS[model].q;
    var includeMarks=mode==='marked';
    var pages=[],hasAny=false;
    pdfBusy=true;
    btn.disabled=true;
    if(menu)menu.querySelectorAll('button').forEach(function(b){b.disabled=true;});
    var original=btn.textContent;
    function status(text){
      var el=$('readyQStatus');
      if(el)el.textContent=text;
    }
    function finish(msg){
      pdfBusy=false;
      btn.disabled=false;btn.textContent=original;
      if(menu)menu.querySelectorAll('button').forEach(function(b){b.disabled=false;});
      status(msg);
    }
    btn.textContent='يجهّز PDF…';
    var chain=Promise.resolve();
    for(var page=1;page<=total;page++)(function(page){
      chain=chain.then(function(){
        status('يجهّز PDF… صفحة '+ar(page)+' من '+ar(total));
        return loadQuestionImage(model,page).then(function(img){
          var rendered=renderQuestionCanvas(model,page,img,includeMarks);
          hasAny=hasAny||rendered.hasAny;
          return canvasJpeg(rendered.canvas);
        }).then(function(jpeg){pages.push(jpeg);});
      });
    })(page);
    chain.then(function(){
      var suffix=includeMarks&&hasAny?' مع حلّي وعلاماتي':' - الأسئلة فقط';
      downloadBlob(buildPdf(pages),MODELS[model].name+suffix+'.pdf');
      finish(includeMarks&&!hasAny?
        'ما فيه حل أو علامات بعد، نزل PDF الأسئلة فقط ✓':
        'نزل PDF النموذج ✓');
    }).catch(function(){
      finish('ما ضبط تنزيل PDF، حاول مرة ثانية');
    });
  }
  var pdfBtn=$('readyDownloadPdf'),pdfMenu=$('readyPdfMenu');
  function closePdfMenu(){
    if(!pdfBtn||!pdfMenu)return;
    pdfMenu.hidden=true;
    pdfBtn.setAttribute('aria-expanded','false');
  }
  if(pdfBtn&&pdfMenu){
    pdfBtn.addEventListener('click',function(e){
      e.stopPropagation();
      var open=pdfMenu.hidden;
      pdfMenu.hidden=!open;
      pdfBtn.setAttribute('aria-expanded',open?'true':'false');
      if(open){
        var first=pdfMenu.querySelector('button');
        if(first)first.focus();
      }
    });
    pdfMenu.querySelectorAll('[data-ready-pdf]').forEach(function(btn){
      btn.addEventListener('click',function(){
        var mode=btn.getAttribute('data-ready-pdf');
        closePdfMenu();
        downloadModelPdf(mode);
      });
    });
    document.addEventListener('click',function(e){
      if(!pdfMenu.hidden&&!e.target.closest('.ready-pdf-wrap'))closePdfMenu();
    });
    document.addEventListener('keydown',function(e){
      if(e.key==='Escape'&&!pdfMenu.hidden){
        closePdfMenu();pdfBtn.focus();
      }
    });
  }

  toggleBtn.addEventListener('click',function(){
    state.answersShown=!state.answersShown;
    answersPane.hidden=!state.answersShown;
    split.classList.toggle('comparing',state.answersShown);
    toggleBtn.textContent=state.answersShown?'إخفاء الإجابات':'إظهار الإجابات';
    toggleBtn.setAttribute('aria-expanded',state.answersShown?'true':'false');
    publishState();
    requestAnimationFrame(function(){
      setStackWidth('q');measure('q');updatePageLabel('q');
      resizeStrokedCanvases();
      if(state.answersShown){
        if(!state.answersBuilt){
          state.aZoom=state.qZoom; // المقارنة بنفس مقاس الأسئلة
          buildStack('a');
          state.answersBuilt=true;
          aViewport.scrollTop=0;aViewport.scrollLeft=0;
        }else{
          setStackWidth('a');measure('a');
        }
        updatePageLabel('a');
        split.scrollIntoView({block:'start',behavior:'smooth'});
      }
    });
  });

  // تغيّر الارتفاع وحده (شريط سفاري يظهر ويختفي مع التمرير) لا
  // يعيد أي حساب؛ العرض وحده هو ما يغيّر مقاس الصفحات.
  var lastWidths={q:0,a:0};
  function onViewportWidth(kind){
    var vp=vpOf(kind),w=vp.clientWidth;
    if(!w||Math.abs(w-lastWidths[kind])<1)return;
    var first=!lastWidths[kind];
    lastWidths[kind]=w;
    var m=metrics[kind];
    if(first||!m){
      setStackWidth(kind);measure(kind);updatePageLabel(kind);
      if(kind==='q')scheduleCanvasResize();
      return;
    }
    // حافظ على ما في منتصف الشاشة عند تغيّر العرض فعلاً
    var fx=(vp.scrollLeft+vp.clientWidth/2-m.ox)/m.w;
    var fy=(vp.scrollTop+vp.clientHeight/2-m.oy)/m.h;
    setStackWidth(kind);
    var nm=measure(kind);
    if(nm){
      vp.scrollLeft=nm.ox+fx*nm.w-vp.clientWidth/2;
      vp.scrollTop=nm.oy+fy*nm.h-vp.clientHeight/2;
    }
    updatePageLabel(kind);
    if(kind==='q')scheduleCanvasResize();
  }
  if('ResizeObserver' in window){
    var ro=new ResizeObserver(function(entries){
      entries.forEach(function(entry){
        onViewportWidth(entry.target===qViewport?'q':'a');
      });
    });
    ro.observe(qViewport);
    ro.observe(aViewport);
  }else{
    window.addEventListener('resize',function(){
      onViewportWidth('q');
      if(state.answersShown)onViewportWidth('a');
    });
  }

  setTool('pen');
  // دخول مباشر لرابط الحل: يفتح النموذج الأول دون أي إجابة ظاهرة.
  if(document.getElementById('view-subject-chemistry-ready-solve').classList.contains('active')){
    openModel(1,false);
    requestAnimationFrame(function(){
      setStackWidth('q');measure('q');updatePageLabel('q');
    });
  }else{
    publishState();
  }
})();
