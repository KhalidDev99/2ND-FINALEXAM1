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
    6:{name:'النموذج السادس',q:1,a:2}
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
  function pageSrc(kind,page){
    return 'assets/chemistry/ready/pages/model-'+state.model+'-'+kind+'-'+page+'.webp';
  }
  function strokeKey(page){return state.model+':'+page;}
  function pageStrokes(page){
    var k=strokeKey(page);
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
        canvas.setAttribute('aria-label','لوحة الحل بالقلم فوق صفحة الأسئلة '+ar(page));
        fig.appendChild(canvas);
      }
      stack.appendChild(fig);
    }
    lastLabel[kind]=null;
    setStackWidth(kind);
    measure(kind);
    if(kind==='q')resizeStrokedCanvases();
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
  function commitZoom(kind,newZoom,fx,fy,anchorX,anchorY){
    var vp=vpOf(kind),stack=stackOf(kind);
    newZoom=clampZoom(newZoom);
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

    vp.addEventListener('pointerdown',function(e){
      if(e.pointerType==='mouse'&&e.button!==0)return;
      if(pointers.size>=2)return; // إصبع ثالث يُتجاهل
      if(momentumId&&pan)commitPan(); // لمسة جديدة توقف الزخم وتثبّته
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      try{vp.setPointerCapture(e.pointerId);}catch(err){}
      if(pointers.size===2){
        cancelDrawing();
        if(mode==='pan')commitPan();
        if(startPinch())e.preventDefault();
        return;
      }
      var canvas=e.target.closest?e.target.closest('[data-ready-canvas]'):null;
      if(kind==='q'&&state.tool!=='hand'&&canvas){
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
        if(e.pointerType!=='mouse')e.preventDefault();
      }
    });
    vp.addEventListener('pointermove',function(e){
      if(!pointers.has(e.pointerId))return;
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(mode==='pinch'&&pointers.size>=2){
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
      if(mode==='pinch'){
        commitPinch();
        if(pointers.size===1&&!cancelled){
          // بقي إصبع واحد: يكمل تمريراً من مكانه دون قفزة
          startPan(Array.from(pointers.values())[0]);
        }else mode=null;
        return;
      }
      if(pointers.size>0)return;
      if(mode==='draw'){drawing=null;mode=null;updateUndoClear();}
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
      if(kind==='q'&&state.tool!=='hand')return;
      zoomAtClient(kind,zoomOf(kind)>1.2?1:2,e.clientX,e.clientY);
    });
  }
  attachGestures('q');
  attachGestures('a');

  // ---------- فتح نموذج والأدوات ----------
  function openModel(model,goToSolve){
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
    $('readySolveTitle').textContent=MODELS[model].name;
    $('readyCrumbModel').textContent=MODELS[model].name;
    document.title=MODELS[model].name+' · اختبار جاهز · كيمياء · الاختبار النهائي';
    buildStack('q');
    qViewport.scrollTop=0;qViewport.scrollLeft=0;
    updateUndoClear();
    publishState();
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
    state.tool=tool;
    document.querySelectorAll('[data-ready-tool]').forEach(function(btn){
      var active=btn.getAttribute('data-ready-tool')===tool;
      btn.classList.toggle('is-active',active);
      btn.setAttribute('aria-pressed',active?'true':'false');
    });
    qStack.classList.toggle('tool-hand',tool==='hand');
    qStack.classList.toggle('tool-eraser',tool==='eraser');
    $('readyHint').textContent=tool==='hand'
      ?'التمرير مفعّل: مرّر بإصبع واحد بين الصفحات المتصلة، وبإصبعين كبّر وصغّر وحرّك مباشرة.'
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
      document.querySelectorAll('[data-ready-color]').forEach(function(b){
        var active=b===btn;
        b.classList.toggle('is-active',active);
        b.setAttribute('aria-pressed',active?'true':'false');
      });
      if(state.tool!=='pen')setTool('pen');
    });
  });
  $('readyUndo').addEventListener('click',function(){
    for(var i=strokeOrder.length-1;i>=0;i--){
      if(strokeOrder[i].key.indexOf(state.model+':')!==0)continue;
      var entry=strokeOrder.splice(i,1)[0];
      var page=parseInt(entry.key.split(':')[1],10);
      var list=pageStrokes(page);
      var j=list.indexOf(entry.stroke);
      if(j!==-1)list.splice(j,1);
      redrawPage(page);
      break;
    }
    updateUndoClear();
  });
  $('readyClear').addEventListener('click',function(){
    var page=state.qPage;
    strokes[strokeKey(page)]=[];
    strokeOrder=strokeOrder.filter(function(e){return e.key!==strokeKey(page);});
    redrawPage(page);
    updateUndoClear();
  });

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
