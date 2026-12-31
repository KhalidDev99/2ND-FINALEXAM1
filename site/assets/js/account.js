// الحساب الخاص: اسم مستخدم وكلمة مرور فقط، بلا بريد.
// الصورة والوصف و«المهمة» وعلامات النماذج وملاحظاتها خاصة بصاحب
// الحساب وتنحفظ عند الخادم، ولا تظهر لأحد ثانٍ.
(function(){
  'use strict';
  if(window.__accountInit)return;
  window.__accountInit=true;

  var TOKEN_KEY='finalExamAccountToken';
  var USER_KEY='finalExamAccountUser';
  var user=null;
  var favorites=[];var favStatus={};
  var dialog=null;
  var pendingShareToken=null;
  var activeAvatarCropCleanup=null;

  function token(){try{return localStorage.getItem(TOKEN_KEY)||'';}catch(e){return '';}}
  function setSession(newToken,newUser){
    try{
      if(newToken)localStorage.setItem(TOKEN_KEY,newToken);
      else localStorage.removeItem(TOKEN_KEY);
      if(newUser&&newUser.username)localStorage.setItem(USER_KEY,newUser.username);
      else localStorage.removeItem(USER_KEY);
    }catch(e){}
    user=newUser||null;
    if(!newToken)window.__favoritesLoaded=false;
    renderHeader();
    window.dispatchEvent(new CustomEvent('account-changed',{detail:{loggedIn:!!newToken,user:user}}));
  }
  function api(path,method,body){
    var controller=('AbortController' in window)?new AbortController():null;
    var timer=controller?setTimeout(function(){controller.abort();},30000):null;
    return fetch(AI_WORKER_URL+path,{
      method:method||'GET',
      headers:Object.assign({'Content-Type':'application/json'},
        token()?{Authorization:'Bearer '+token()}:{}),
      body:body?JSON.stringify(body):undefined,
      signal:controller?controller.signal:undefined
    }).then(function(r){
      if(timer)clearTimeout(timer);
      return r.json().catch(function(){return {};}).then(function(data){
        if(!r.ok)throw new Error(data.error||'ما ضبطت العملية، حاول مرة ثانية');
        return data;
      });
    }).catch(function(e){
      if(timer)clearTimeout(timer);
      if(e&&e.name==='AbortError')throw new Error('طوّل الخادم وما رد، تأكد من النت وحاول مرة ثانية');
      throw e;
    });
  }
  function safeAvatar(v){
    return (typeof v==='string'&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v))?v:'';
  }
  function renderHeader(){
    var img=document.getElementById('accountAvatarImg');
    var btn=document.getElementById('accountBtn');
    if(!img||!btn)return;
    if(user&&safeAvatar(user.avatar)){
      img.src=user.avatar;img.hidden=false;
      btn.classList.add('has-avatar');
    }else{
      img.removeAttribute('src');img.hidden=true;
      btn.classList.remove('has-avatar');
    }
    var star=document.getElementById('adminStarBtn');
    if(star)star.hidden=!(user&&user.role==='admin');
    btn.setAttribute('aria-label',user?('حساب '+user.username):'الحساب');
    btn.title=user?user.username:'الحساب';
  }
  function escapeHtml(s){
    return String(s||'').replace(/[&<>"']/g,function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }

  // ---------- نافذة الحساب ----------
  function ensureDialog(){
    if(dialog)return dialog;
    dialog=document.createElement('div');
    dialog.className='account-overlay';
    dialog.hidden=true;
    dialog.innerHTML=
      '<div class="account-dialog" role="dialog" aria-modal="true" aria-label="الحساب">'+
        '<button type="button" class="account-close" aria-label="إغلاق">✕</button>'+
        '<div class="account-body"></div>'+
      '</div>';
    document.body.appendChild(dialog);
    dialog.querySelector('.account-close').addEventListener('click',closeDialog);
    dialog.addEventListener('pointerdown',function(e){
      if(e.target===dialog)closeDialog();
    });
    document.addEventListener('keydown',function(e){
      if(e.key==='Escape'&&!dialog.hidden)closeDialog();
    });
    return dialog;
  }
  function closeDialog(){
    if(activeAvatarCropCleanup)activeAvatarCropCleanup();
    if(dialog)dialog.hidden=true;
  }
  // لوحة المدير أوسع من منبثقة الحساب الصغيرة؛ بقية النوافذ تبقى صغيرة.
  function setDialogWide(wide){
    ensureDialog();
    var box=dialog.querySelector('.account-dialog');
    if(box)box.classList.toggle('is-wide',!!wide);
  }
  function openDialog(){
    ensureDialog();
    dialog.hidden=false;
    if(pendingShareToken)renderShared(pendingShareToken);
    else if(user)renderProfile();
    else renderAuth('login');
  }
  window.__accountOpen=openDialog;

  // ---------- مشاركة مجموعة برابط ----------
  // الرابط يعرض المجموعة فقط: لا اسم مالك ولا صورة ولا وصف.
  function copyText(text){
    function fallback(){
      return new Promise(function(resolve,reject){
        var ta=document.createElement('textarea');
        ta.value=text;ta.setAttribute('readonly','');
        ta.style.position='fixed';ta.style.opacity='0';
        document.body.appendChild(ta);
        ta.select();
        var ok=false;
        try{ok=document.execCommand('copy');}catch(e){}
        ta.remove();
        if(ok)resolve();else reject(new Error('copy'));
      });
    }
    if(navigator.clipboard&&navigator.clipboard.writeText&&window.isSecureContext)
      return navigator.clipboard.writeText(text).catch(fallback);
    return fallback();
  }
  function renderShared(shareToken){
    ensureDialog();
    dialog.hidden=false;setDialogWide(false);
    var body=dialog.querySelector('.account-body');
    body.innerHTML='<h2>مجموعة مشتركة</h2><p class="account-note">يُجلب…</p>';
    api('/api/share/'+encodeURIComponent(shareToken)).then(function(res){
      var list=(res&&res.list)||{};
      var items=list.items||[];
      body.innerHTML=
        '<h2>'+escapeHtml(list.name||'مجموعة مشتركة')+'</h2>'+
        '<p class="account-note">'+items.length+' عنصر'+
          (list.subject?' · '+escapeHtml(list.subject):'')+'</p>'+
        '<div class="shared-items"></div>'+
        '<p class="account-error" role="alert" hidden></p>'+
        '<p class="account-ok" role="status" hidden></p>'+
        '<button type="button" class="account-primary shared-copy">انسخها لحسابي</button>'+
        (token()?'<button type="button" class="account-switch shared-account">حسابي</button>':'');
      var wrap=body.querySelector('.shared-items');
      items.forEach(function(item){
        var navigable=!!(item.lessonId||(item.model&&item.page));
        var el=document.createElement(navigable?'button':'div');
        if(navigable)el.type='button';
        el.className='account-saved-item shared-item';
        var place=item.place||item.subject||'';
        el.innerHTML='<strong>'+escapeHtml(item.title||place||'محفوظة')+'</strong>'+
          (place?'<span>'+escapeHtml(place)+'</span>':'')+
          (item.answer?'<span>الإجابة: '+escapeHtml(item.answer)+'</span>':'');
        if(navigable)el.addEventListener('click',function(){
          closeDialog();openListItem(item);
        });
        wrap.appendChild(el);
      });
      var accountBtn=body.querySelector('.shared-account');
      if(accountBtn)accountBtn.addEventListener('click',function(){
        pendingShareToken=null;
        if(user)renderProfile();else renderAuth('login');
      });
      var copyBtn=body.querySelector('.shared-copy');
      copyBtn.addEventListener('click',function(){
        if(!token()){
          pendingShareToken=shareToken;
          renderAuth('login');
          return;
        }
        var err=body.querySelector('.account-error');
        var ok=body.querySelector('.account-ok');
        err.hidden=true;ok.hidden=true;
        copyBtn.disabled=true;copyBtn.textContent='لحظة…';
        api('/api/share/'+encodeURIComponent(shareToken)+'/copy','POST',{})
          .then(function(){
            pendingShareToken=null;
            ok.textContent='اننسخت لحسابك ✓';ok.hidden=false;
            copyBtn.textContent='اننسخت ✓';
          })
          .catch(function(ex){
            err.textContent=ex.message;err.hidden=false;
            copyBtn.disabled=false;copyBtn.textContent='انسخها لحسابي';
          });
      });
    }).catch(function(){
      body.innerHTML='<h2>مجموعة مشتركة</h2>'+
        '<p class="account-error" role="alert">هذا الرابط ملغي أو غير موجود</p>'+
        '<button type="button" class="account-primary shared-copy">تمام</button>';
      body.querySelector('.shared-copy').addEventListener('click',function(){
        pendingShareToken=null;closeDialog();
      });
    });
  }
  window.__openShare=function(shareToken){
    pendingShareToken=shareToken;
    renderShared(shareToken);
  };

  function renderAuth(mode){
    setDialogWide(false);
    var body=dialog.querySelector('.account-body');
    var isRegister=mode==='register';
    body.innerHTML=
      '<h2>'+(isRegister?'إنشاء حساب':'تسجيل الدخول')+'</h2>'+
      '<p class="account-note">'+(pendingShareToken?
        'سجّل دخولك عشان تنسخ المجموعة المشتركة لحسابك.':
        'الحساب والمزامنة يحتاجان نت.')+'</p>'+
      '<form class="account-form">'+
        '<label>اسم المستخدم<input name="username" autocomplete="username" maxlength="24" required></label>'+
        '<label>كلمة المرور<input name="password" type="password" autocomplete="'+
          (isRegister?'new-password':'current-password')+'" maxlength="128" required></label>'+
        (isRegister?'<label>تأكيد كلمة المرور<input name="confirm" type="password" autocomplete="new-password" maxlength="128" required></label>':'')+
        '<p class="account-error" role="alert" hidden></p>'+
        '<button type="submit" class="account-primary">'+(isRegister?'أنشئ الحساب':'دخول')+'</button>'+
      '</form>'+
      '<button type="button" class="account-switch">'+
        (isRegister?'عندي حساب، دخول':'ما عندي حساب، إنشاء حساب')+'</button>';
    body.querySelector('.account-switch').addEventListener('click',function(){
      renderAuth(isRegister?'login':'register');
    });
    var form=body.querySelector('form');
    form.addEventListener('submit',function(e){
      e.preventDefault();
      var err=body.querySelector('.account-error');
      var btn=form.querySelector('[type=submit]');
      var username=form.username.value.trim();
      var password=form.password.value;
      err.hidden=true;
      if(isRegister&&password!==form.confirm.value){
        err.textContent='كلمتا المرور غير متطابقتين';err.hidden=false;return;
      }
      btn.disabled=true;btn.textContent='لحظة…';
      var payload={username:username,password:password};
      if(isRegister)payload.confirm=form.confirm.value;
      api('/api/auth/'+(isRegister?'register':'login'),'POST',payload)
        .then(function(res){
          setSession(res.token,res.user);
          loadFavorites();
          if(pendingShareToken)renderShared(pendingShareToken);
          else renderProfile();
        })
        .catch(function(ex){
          err.textContent=ex.message;err.hidden=false;
          btn.disabled=false;btn.textContent=isRegister?'أنشئ الحساب':'دخول';
        });
    });
    var first=body.querySelector('input');
    if(first)first.focus();
  }

  function loadAvatarSource(file){
    return new Promise(function(resolve,reject){
      // صور الجوال بأي صيغة (HEIC وغيرها) وبأحجامها الكبيرة مقبولة؛
      // تُفتح هنا للقص اليدوي، ولا يُحفظ منها إلا الجزء المختار.
      if(file.type&&!/^image\//.test(file.type)){
        reject(new Error('اختر صورة'));return;
      }
      if(file.size>30*1024*1024){
        reject(new Error('الصورة كبيرة مرة، اختر أصغر منها'));return;
      }
      function done(source,width,height,cleanup){
        if(!width||!height){
          if(cleanup)cleanup();
          reject(new Error('ما قدرنا نقرأ هالصورة، جرّب صورة ثانية'));
          return;
        }
        resolve({source:source,width:width,height:height,
          cleanup:cleanup||function(){}});
      }
      function viaImage(){
        var url=URL.createObjectURL(file);
        var img=new Image();
        img.onload=function(){
          done(img,img.naturalWidth,img.naturalHeight,function(){
            URL.revokeObjectURL(url);
          });
        };
        img.onerror=function(){
          URL.revokeObjectURL(url);
          reject(new Error('ما قدرنا نقرأ هالصورة، جرّب صورة ثانية'));
        };
        img.src=url;
      }
      if(window.createImageBitmap){
        var bitmapPromise;
        try{bitmapPromise=createImageBitmap(file,{imageOrientation:'from-image'});}
        catch(e){bitmapPromise=null;}
        if(bitmapPromise&&bitmapPromise.then){
          bitmapPromise.then(function(bitmap){
            done(bitmap,bitmap.width,bitmap.height,function(){
              if(bitmap.close)bitmap.close();
            });
          }).catch(viaImage);
          return;
        }
      }
      viaImage();
    });
  }

  // قص صورة البروفايل: الدائرة هي ما سيظهر في الزاوية. حرّك الصورة
  // بإصبع أو بالماوس، وكبّر وصغّر بإصبعين أو بعجلة الماوس أو المنزلق،
  // ثم لا يُرسل للحساب إلا مربع القص نفسه مصغّراً.
  function renderAvatarCrop(info,bioValue){
    var body=dialog.querySelector('.account-body');
    body.innerHTML=
      '<div class="avatar-crop">'+
        '<h2>قص صورتك</h2>'+
        '<p class="account-note">حرّك الصورة على المكان اللي تبيه، '+
          'وكبّر وصغّر بإصبعين أو بالماوس. اللي داخل الدائرة هو صورتك.</p>'+
        '<div class="avatar-crop-stage" tabindex="0" role="application" '+
          'aria-label="معاينة قص الصورة: اسحب للتحريك، وكبّر بإصبعين أو بعجلة الماوس">'+
          '<canvas aria-hidden="true"></canvas>'+
          '<span class="avatar-crop-ring" aria-hidden="true"></span>'+
        '</div>'+
        '<div class="avatar-crop-zoom" dir="ltr">'+
          '<button type="button" class="avatar-crop-step" data-avatar-zoom="out" '+
            'aria-label="تصغير الصورة">−</button>'+
          '<input type="range" min="1" max="6" step="0.01" value="1" '+
            'aria-label="تكبير الصورة">'+
          '<button type="button" class="avatar-crop-step" data-avatar-zoom="in" '+
            'aria-label="تكبير الصورة">+</button>'+
        '</div>'+
        '<p class="account-avatar-status" role="status" aria-live="polite" hidden></p>'+
        '<div class="avatar-crop-actions">'+
          '<button type="button" class="avatar-crop-cancel">إلغاء</button>'+
          '<button type="button" class="account-primary avatar-crop-save">حفظ الصورة</button>'+
        '</div>'+
      '</div>';
    var stage=body.querySelector('.avatar-crop-stage');
    var canvas=body.querySelector('canvas');
    var range=body.querySelector('input[type="range"]');
    var status=body.querySelector('.account-avatar-status');
    var saveBtn=body.querySelector('.avatar-crop-save');
    var cancelBtn=body.querySelector('.avatar-crop-cancel');
    var zoom=1;
    var centerX=info.width/2,centerY=info.height/2;
    var pointers=new Map();
    var gesture=null;
    var cleaned=false,saving=false;

    function frame(){return stage.clientWidth||300;}
    function baseScale(){
      return Math.max(frame()/info.width,frame()/info.height);
    }
    function scale(){return baseScale()*zoom;}
    function clampCenter(){
      var half=frame()/(2*scale());
      centerX=Math.min(info.width-half,Math.max(half,centerX));
      centerY=Math.min(info.height-half,Math.max(half,centerY));
    }
    function draw(){
      clampCenter();
      var f=frame(),s=scale(),ctx=canvas.getContext('2d');
      if(canvas.width!==720){canvas.width=720;canvas.height=720;}
      ctx.setTransform(720/f,0,0,720/f,0,0);
      ctx.fillStyle='#f8fafc';
      ctx.fillRect(0,0,f,f);
      ctx.imageSmoothingEnabled=true;
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(info.source,f/2-centerX*s,f/2-centerY*s,
        info.width*s,info.height*s);
      if(document.activeElement!==range)range.value=String(zoom);
    }
    function setZoom(next,anchorX,anchorY){
      var f=frame();
      if(anchorX==null){anchorX=f/2;anchorY=f/2;}
      var oldScale=scale();
      var srcX=centerX+(anchorX-f/2)/oldScale;
      var srcY=centerY+(anchorY-f/2)/oldScale;
      zoom=Math.min(6,Math.max(1,next));
      var newScale=scale();
      centerX=srcX-(anchorX-f/2)/newScale;
      centerY=srcY-(anchorY-f/2)/newScale;
      draw();
    }
    function point(e){
      var r=stage.getBoundingClientRect();
      return {x:e.clientX-r.left,y:e.clientY-r.top};
    }
    function twoPointers(){
      var pts=Array.from(pointers.values());
      if(pts.length<2)return null;
      return {
        dist:Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y),
        midX:(pts[0].x+pts[1].x)/2,
        midY:(pts[0].y+pts[1].y)/2
      };
    }
    function startGesture(){
      var two=twoPointers();
      if(two&&two.dist>0){
        gesture={type:'pinch',dist:two.dist,midX:two.midX,midY:two.midY,
          zoom:zoom,centerX:centerX,centerY:centerY};
      }else if(pointers.size===1){
        var p=Array.from(pointers.values())[0];
        gesture={type:'pan',x:p.x,y:p.y,centerX:centerX,centerY:centerY};
      }else gesture=null;
    }
    stage.addEventListener('pointerdown',function(e){
      if(saving)return;
      e.preventDefault();
      try{stage.setPointerCapture(e.pointerId);}catch(err){}
      pointers.set(e.pointerId,point(e));
      startGesture();
    });
    stage.addEventListener('pointermove',function(e){
      if(!pointers.has(e.pointerId)||!gesture)return;
      e.preventDefault();
      pointers.set(e.pointerId,point(e));
      if(gesture.type==='pan'&&pointers.size===1){
        var p=pointers.get(e.pointerId),s=scale();
        centerX=gesture.centerX-(p.x-gesture.x)/s;
        centerY=gesture.centerY-(p.y-gesture.y)/s;
        draw();
      }else if(gesture.type==='pinch'){
        var two=twoPointers();
        if(!two||!two.dist)return;
        var f=frame();
        var oldScale=baseScale()*gesture.zoom;
        var srcX=gesture.centerX+(gesture.midX-f/2)/oldScale;
        var srcY=gesture.centerY+(gesture.midY-f/2)/oldScale;
        zoom=Math.min(6,Math.max(1,gesture.zoom*two.dist/gesture.dist));
        var newScale=scale();
        centerX=srcX-(two.midX-f/2)/newScale;
        centerY=srcY-(two.midY-f/2)/newScale;
        draw();
      }
    });
    function endPointer(e){
      if(!pointers.delete(e.pointerId))return;
      startGesture();
    }
    stage.addEventListener('pointerup',endPointer);
    stage.addEventListener('pointercancel',endPointer);
    stage.addEventListener('wheel',function(e){
      if(saving)return;
      e.preventDefault();
      var p=point(e);
      setZoom(zoom*Math.exp(-e.deltaY*0.0015),p.x,p.y);
    },{passive:false});
    stage.addEventListener('dblclick',function(e){
      var p=point(e);
      setZoom(zoom>1.05?1:2.5,p.x,p.y);
    });
    stage.addEventListener('keydown',function(e){
      var step=frame()*0.08/scale(),used=true;
      if(e.key==='ArrowLeft')centerX+=step;
      else if(e.key==='ArrowRight')centerX-=step;
      else if(e.key==='ArrowUp')centerY+=step;
      else if(e.key==='ArrowDown')centerY-=step;
      else if(e.key==='+'||e.key==='=')setZoom(zoom*1.2);
      else if(e.key==='-'||e.key==='_')setZoom(zoom/1.2);
      else used=false;
      if(used){e.preventDefault();draw();}
    });
    range.addEventListener('input',function(){
      setZoom(parseFloat(range.value)||1);
    });
    body.querySelectorAll('[data-avatar-zoom]').forEach(function(btn){
      btn.addEventListener('click',function(){
        setZoom(zoom*(btn.getAttribute('data-avatar-zoom')==='in'?1.3:1/1.3));
      });
    });
    function onResize(){draw();}
    window.addEventListener('resize',onResize);
    function cleanup(){
      if(cleaned)return;
      cleaned=true;
      window.removeEventListener('resize',onResize);
      info.cleanup();
      if(activeAvatarCropCleanup===cleanup)activeAvatarCropCleanup=null;
    }
    activeAvatarCropCleanup=cleanup;
    function setStatus(text,kind){
      status.textContent=text||'';
      status.className='account-avatar-status'+(kind?' is-'+kind:'');
      status.hidden=!text;
    }
    function cropDataUrl(){
      clampCenter();
      var side=frame()/scale();
      var sx=centerX-side/2,sy=centerY-side/2;
      function encode(size,quality){
        var out=document.createElement('canvas');
        out.width=size;out.height=size;
        var ctx=out.getContext('2d');
        ctx.fillStyle='#f8fafc';
        ctx.fillRect(0,0,size,size);
        ctx.imageSmoothingEnabled=true;
        ctx.imageSmoothingQuality='high';
        ctx.drawImage(info.source,sx,sy,side,side,0,0,size,size);
        return out.toDataURL('image/jpeg',quality);
      }
      var avatar=encode(384,0.86);
      if(avatar.length>180000)avatar=encode(384,0.68);
      if(avatar.length>180000)avatar=encode(256,0.72);
      return avatar;
    }
    cancelBtn.addEventListener('click',function(){
      if(saving)return;
      cleanup();
      if(avatarReturnPage){avatarReturnPage=false;closeDialog();renderAccountPage();}
      else renderProfile(bioValue);
    });
    saveBtn.addEventListener('click',function(){
      if(saving)return;
      saving=true;
      saveBtn.disabled=true;cancelBtn.disabled=true;range.disabled=true;
      saveBtn.textContent='جارٍ الحفظ…';
      setStatus('جارٍ حفظ القص…');
      var avatar;
      try{avatar=cropDataUrl();}
      catch(e){
        saving=false;
        saveBtn.disabled=false;cancelBtn.disabled=false;range.disabled=false;
        saveBtn.textContent='حفظ الصورة';
        setStatus('ما قدرنا نقص هالصورة، جرّب صورة ثانية','error');
        return;
      }
      api('/api/auth/profile','PUT',{bio:bioValue,avatar:avatar})
        .then(function(res){
          user=res.user;
          cleanup();
          renderHeader();
          if(avatarReturnPage){avatarReturnPage=false;closeDialog();renderAccountPage();}else renderProfile(user.bio||'','انحفظت الصورة ✓');
        })
        .catch(function(ex){
          saving=false;
          saveBtn.disabled=false;cancelBtn.disabled=false;range.disabled=false;
          saveBtn.textContent='حفظ الصورة';
          setStatus(ex.message||'ما انحفظت الصورة، حاول مرة ثانية','error');
        });
    });
    requestAnimationFrame(function(){
      draw();
      try{stage.focus({preventScroll:true});}catch(e){stage.focus();}
    });
  }

  function profileHeadHtml(){
    return '<div class="account-profile-head">'+
      '<span class="account-profile-avatar">'+
        (safeAvatar(user.avatar)?'<img alt="" src="'+safeAvatar(user.avatar)+'">':
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6"/></svg>')+
      '</span><div><h2>'+escapeHtml(user.username)+
      (user.role==='admin'?' <button type="button" class="admin-star-inline" title="لوحة المدير" aria-label="لوحة إضافات المدير">★</button>':'')+'</h2>'+
      '<p class="account-note">'+escapeHtml(user.bio||'صورتك ووصفك خاصان فيك.')+'</p></div></div>';
  }
  function bindLogout(body){
    var btn=body.querySelector('.account-logout');if(!btn)return;
    btn.addEventListener('click',function(){
      api('/api/auth/logout','POST',{}).catch(function(){}).then(function(){
        pendingShareToken=null;favorites=[];favStatus={};
        updateFavButtons();renderImportant();setSession(null,null);closeDialog();
        if(location.hash==='#account')renderAccountPage();
      });
    });
  }
  function goView(name){closeDialog();if(location.hash==='#'+name&&typeof showView==='function')showView(name,true);else location.hash=name;}
  // رسالة واضحة أعلى الرئيسية بعد حذف الحساب، تبقى حتى يغلقها.
  function showAccountDeletedBanner(){
    var home=document.getElementById('view-home');
    if(!home)return;
    var old=home.querySelector('.account-deleted-banner');
    if(old)old.remove();
    var banner=document.createElement('div');
    banner.className='account-deleted-banner';
    banner.setAttribute('role','status');
    banner.innerHTML='<span>انحذف حسابك وكل بياناتك، وصار اسمك مستخدم سابق</span>'+
      '<button type="button" aria-label="إغلاق الرسالة">تمام</button>';
    banner.querySelector('button').addEventListener('click',function(){
      banner.remove();
    });
    home.insertBefore(banner,home.firstChild);
  }
  // حذف الحساب آخر صفحة الإعدادات: تأكيد صريح وكلمة المرور الحالية.
  // كلمة خاطئة تعرض خطأ الخادم ولا تحذف ولا تسجّل خروجاً؛ النجاح وحده
  // يمسح الجلسة المحلية ويرجع للرئيسية برسالة الحذف.
  function bindDeleteAccount(body){
    var btn=body.querySelector('.account-delete-btn');
    var form=body.querySelector('.account-delete-confirm');
    if(!btn||!form)return;
    var cancel=form.querySelector('.account-delete-cancel');
    var confirm=form.querySelector('.account-delete-confirm-btn');
    var err=form.querySelector('.account-error');
    btn.addEventListener('click',function(){
      form.hidden=false;
      btn.setAttribute('aria-expanded','true');
      form.scrollIntoView({block:'nearest'});
      form.password.focus();
    });
    cancel.addEventListener('click',function(){
      form.hidden=true;
      btn.setAttribute('aria-expanded','false');
      form.password.value='';
      err.hidden=true;err.textContent='';
      btn.focus();
    });
    form.addEventListener('submit',function(e){
      e.preventDefault();
      var password=form.password.value;
      err.hidden=true;err.textContent='';
      if(!password){
        err.textContent='اكتب كلمة المرور الحالية عشان تأكد الحذف';
        err.hidden=false;form.password.focus();return;
      }
      confirm.disabled=true;cancel.disabled=true;form.password.disabled=true;
      confirm.textContent='جارٍ حذف الحساب…';
      api('/api/auth/account','DELETE',{password:password}).then(function(){
        pendingShareToken=null;favorites=[];favStatus={};myLists=null;
        updateFavButtons();renderImportant();closeDialog();
        setSession(null,null);
        renderAccountPage();
        showAccountDeletedBanner();
        if(location.hash==='#home'&&typeof showView==='function')showView('home',true);
        else location.hash='home';
      }).catch(function(ex){
        err.textContent=ex.message||'ما انحذف الحساب، تأكد من كلمة المرور وحاول مرة ثانية';
        err.hidden=false;
        confirm.disabled=false;cancel.disabled=false;form.password.disabled=false;
        confirm.textContent='تأكيد حذف الحساب';
        form.password.value='';
        form.password.focus();
      });
    });
  }
  // منبثقة صغيرة من صورة الزاوية: مداخل سريعة فقط.
  function renderProfile(bioOverride,avatarStatus){
    setDialogWide(false);
    var body=dialog.querySelector('.account-body');
    body.innerHTML=profileHeadHtml()+
      (avatarStatus?'<p class="account-ok">'+escapeHtml(avatarStatus)+'</p>':'')+
      '<div class="account-menu">'+
      '<button type="button" class="account-menu-btn" data-account-go="account">إعدادات الحساب</button>'+
      '<button type="button" class="account-menu-btn" data-account-go="important">المهمة</button>'+
      (user.role==='admin'?'<button type="button" class="account-menu-btn admin-open">★ لوحة المدير</button>':'')+
      '<button type="button" class="account-menu-btn" data-account-go="terms">الشروط والأحكام</button>'+
      '</div><button type="button" class="account-logout">تسجيل الخروج</button>';
    body.querySelectorAll('[data-account-go]').forEach(function(b){
      b.addEventListener('click',function(){goView(b.getAttribute('data-account-go'));});
    });
    var adm=body.querySelector('.admin-open');
    if(adm)adm.addEventListener('click',renderAdminPanel);
    bindLogout(body);
  }
  var avatarReturnPage=false;
  function bindProfileForm(body,bioOverride,avatarStatus){
    var form=body.querySelector('form.account-form');if(!form)return;
    if(avatarStatus){
      var doneStatus=body.querySelector('.account-avatar-status');
      doneStatus.textContent=avatarStatus;doneStatus.className='account-avatar-status is-ok';doneStatus.hidden=false;
    }
    form.avatar.addEventListener('change',function(){
      var file=form.avatar.files&&form.avatar.files[0];if(!file)return;
      var status=body.querySelector('.account-avatar-status');
      var bioValue=form.bio.value.trim();form.avatar.disabled=true;
      status.textContent='جارٍ تجهيز الصورة…';status.className='account-avatar-status';status.hidden=false;
      avatarReturnPage=true;ensureDialog();dialog.hidden=false;
      loadAvatarSource(file).then(function(info){renderAvatarCrop(info,bioValue);})
      .catch(function(ex){dialog.hidden=true;renderAccountPage();
        var st=document.querySelector('#accountPageBody .account-avatar-status');
        if(st){st.textContent=ex.message||'ما قدرنا نقرأ هالصورة';st.className='account-avatar-status is-error';st.hidden=false;}
      });
    });
    form.addEventListener('submit',function(e){
      e.preventDefault();
      var err=body.querySelector('.account-error'),ok=body.querySelector('.account-ok');
      var btn=form.querySelector('[type=submit]');err.hidden=true;ok.hidden=true;btn.disabled=true;
      api('/api/auth/profile','PUT',{bio:form.bio.value.trim()}).then(function(res){
        user=res.user;renderHeader();ok.hidden=false;btn.disabled=false;
      }).catch(function(ex){err.textContent=ex.message;err.hidden=false;btn.disabled=false;});
    });
  }
  // صفحة حساب كاملة من الدرج: كل شيء يخص الطالب هنا.
  function renderAccountPage(){
    var body=document.getElementById('accountPageBody');if(!body)return;
    if(!user){
      body.innerHTML='<p class="important-empty">سجّل دخولك عشان تشوف حسابك ومحفوظاتك.</p>'+
        '<button type="button" class="account-primary account-page-login">الحساب</button>';
      body.querySelector('.account-page-login').addEventListener('click',openDialog);return;
    }
    body.innerHTML=profileHeadHtml()+
      '<section class="account-saved"><h3>بيانات الحساب</h3>'+
      '<form class="account-form"><label>الصورة الشخصية<input name="avatar" type="file" accept="image/*"></label>'+
      '<p class="account-avatar-status" role="status" aria-live="polite" hidden></p>'+
      '<label>وصف<textarea name="bio" rows="3" maxlength="160" placeholder="اكتب وصفك">'+escapeHtml(user.bio||'')+'</textarea></label>'+
      '<p class="account-error" role="alert" hidden></p><p class="account-ok" hidden>انحفظ ✓</p>'+
      '<button type="submit" class="account-primary">حفظ</button></form></section>'+
      (user.role==='admin'?'<section class="account-saved"><h3>★ لوحة المدير</h3><button type="button" class="account-primary admin-open">افتح لوحة إضافات المدير</button></section>':'')+
      '<section class="account-saved"><h3>المهمة</h3><div id="accountImportantList" class="important-list"></div></section>'+
      '<section class="account-saved"><h3>نقاط الحفظ وعلاماتك وملاحظاتك</h3><div class="account-saved-list">يُجلب…</div></section>'+
      '<section class="account-saved"><h3>مراجعة الاختبار والأغلاط والقوائم والمجموعات والملاحظات المسجلة</h3><div class="account-lists"></div></section>'+
      '<section class="account-saved"><h3>آخر نتائج اختباراتك</h3><div class="account-results-list">يُجلب…</div></section>'+
      '<section class="account-saved"><h3>الشروط والأحكام</h3><button type="button" class="account-menu-btn" data-account-go="terms">افتح الشروط والأحكام</button></section>'+
      '<button type="button" class="account-logout">تسجيل الخروج</button>'+
      '<section class="account-delete-zone"><h3>حذف الحساب</h3>'+
      '<button type="button" class="account-delete-btn" aria-expanded="false">حذف الحساب</button>'+
      '<form class="account-form account-delete-confirm" hidden>'+
      '<p class="account-delete-warning"><strong>متأكد؟ حذف حسابك نهائي وما يتراجع عنه.</strong> '+
      'بينحذف كل شيء: صورتك ووصفك و«المهمة» ونقاط الحفظ والقوائم والمجموعات وروابط المشاركة '+
      'والنتائج والتقدم وحل النماذج وجلساتك. وبعدها يختفي اسمك ويصير «مستخدم سابق».</p>'+
      '<label>كلمة المرور الحالية<input name="password" type="password" autocomplete="current-password" maxlength="128" required></label>'+
      '<p class="account-error" role="alert" hidden></p>'+
      '<div class="account-delete-actions">'+
      '<button type="submit" class="account-delete-confirm-btn">تأكيد حذف الحساب</button>'+
      '<button type="button" class="account-delete-cancel">إلغاء</button>'+
      '</div></form></section>';
    bindProfileForm(body);bindLogout(body);bindDeleteAccount(body);
    body.querySelectorAll('[data-account-go]').forEach(function(b){
      b.addEventListener('click',function(){goView(b.getAttribute('data-account-go'));});
    });
    var adm=body.querySelector('.admin-open');
    if(adm)adm.addEventListener('click',function(){ensureDialog();dialog.hidden=false;renderAdminPanel();});
    loadSavedList(body.querySelector('.account-saved-list'));
    loadResultsList(body.querySelector('.account-results-list'));
    renderListsInto(body.querySelector('.account-lists'));
    renderImportant();
  }
  window.__renderAccountPage=renderAccountPage;
  // لوحة إضافات المدير من النجمة: مستخدمون ضمن حد الخصوصية + إدارة محتوى API.
  function renderAdminPanel(){
    if(!user||user.role!=='admin')return;
    ensureDialog();dialog.hidden=false;setDialogWide(true);
    var body=dialog.querySelector('.account-body');
    body.innerHTML='<h2>★ لوحة المدير</h2>'+
      '<div class="account-saved"><h3>المستخدمون</h3><div class="admin-users-list">يُجلب…</div></div>'+
      '<div class="account-saved"><h3>إدارة المحتوى</h3>'+
      '<div class="admin-tabs">'+['subjects','lessons','exams','questions'].map(function(t){
        return '<button type="button" class="my-list-act" data-admin-table="'+t+'">'+
          {subjects:'المواد',lessons:'الدروس',exams:'الاختبارات',questions:'الأسئلة'}[t]+'</button>';
      }).join('')+'</div><div class="admin-content">اختر قسماً.</div></div>';
    loadAdminUsers(body.querySelector('.admin-users-list'));
    body.querySelectorAll('[data-admin-table]').forEach(function(b){
      b.addEventListener('click',function(){loadAdminContent(body.querySelector('.admin-content'),b.getAttribute('data-admin-table'));});
    });
  }
  window.__openAdminPanel=renderAdminPanel;
  var ADMIN_FIELDS={
    subjects:['slug','name','sort_order','is_active'],
    lessons:['subject_id','slug','title','content_ref','sort_order','is_active'],
    exams:['subject_id','lesson_id','title','description','is_active'],
    questions:['exam_id','subject_id','lesson_id','type','prompt','options_json','correct_answer','explanation','points','sort_order','is_active']};
  var ADMIN_LABELS={slug:'المعرّف (slug)',name:'الاسم',sort_order:'الترتيب',
    is_active:'مفعّل؟ (1 نعم، 0 لا)',subject_id:'رقم المادة',title:'العنوان',
    content_ref:'مرجع المحتوى',lesson_id:'رقم الدرس',description:'الوصف',
    exam_id:'رقم الاختبار',type:'نوع السؤال',prompt:'نص السؤال',
    options_json:'الخيارات (JSON)',correct_answer:'الإجابة الصحيحة',
    explanation:'الشرح',points:'الدرجة'};
  function loadAdminContent(el,table){
    el.innerHTML='يُجلب…';
    api('/api/admin/'+table).then(function(res){
      var items=res.items||[],fields=ADMIN_FIELDS[table];
      el.innerHTML='<p class="admin-total">العدد: <b>'+items.length+'</b></p>'+
        '<form class="account-form admin-form">'+fields.map(function(f){
          return '<label>'+(ADMIN_LABELS[f]||f)+'<input name="'+f+'" dir="auto"></label>';}).join('')+
        '<p class="account-error" role="alert" hidden></p>'+
        '<button class="account-primary" type="submit">أضف</button>'+
        '<button class="my-list-act admin-cancel-edit" type="button" hidden>إلغاء التعديل</button></form>'+
        '<div class="admin-items"></div>';
      var form=el.querySelector('.admin-form'),list=el.querySelector('.admin-items');
      var cancelEdit=form.querySelector('.admin-cancel-edit');
      function fill(item){fields.forEach(function(f){form[f].value=item&&item[f]!=null?item[f]:'';});
        form.dataset.editId=item?item.id:'';form.querySelector('[type=submit]').textContent=item?'احفظ التعديل':'أضف';
        cancelEdit.hidden=!item;}
      cancelEdit.addEventListener('click',function(){fill(null);});
      form.addEventListener('submit',function(e){e.preventDefault();
        var data={};fields.forEach(function(f){var v=form[f].value.trim();if(v!=='')data[f]=v;});
        ['sort_order','is_active','points'].forEach(function(f){if(data[f]!=null)data[f]=Number(data[f]);});
        var id=form.dataset.editId;
        api('/api/admin/'+table+(id?'/'+encodeURIComponent(id):''),id?'PUT':'POST',data)
          .then(function(){loadAdminContent(el,table);})
          .catch(function(ex){var er=form.querySelector('.account-error');er.textContent=ex.message;er.hidden=false;});
      });
      items.slice(0,100).forEach(function(item){
        var row=document.createElement('div');row.className='admin-user';
        var title=item.name||item.title||item.prompt||item.slug||item.id;
        row.innerHTML='<strong>'+escapeHtml(String(title).slice(0,160))+'</strong><span dir="ltr">'+escapeHtml(item.id)+'</span>';
        var edit=document.createElement('button');edit.type='button';edit.className='my-list-act';edit.textContent='عدّل';
        edit.addEventListener('click',function(){fill(item);form.scrollIntoView({block:'nearest'});});
        var del=document.createElement('button');del.type='button';del.className='my-list-act is-delete';del.textContent='احذف';
        del.addEventListener('click',function(){
          if(del.dataset.confirm){del.disabled=true;
            api('/api/admin/'+table+'/'+encodeURIComponent(item.id),'DELETE')
            .then(function(){loadAdminContent(el,table);})
            .catch(function(ex){del.disabled=false;delete del.dataset.confirm;
              del.textContent='احذف';
              var er=form.querySelector('.account-error');
              er.textContent=ex.message;er.hidden=false;});}
          else{del.dataset.confirm='1';del.textContent='متأكد؟ احذف';}
        });
        row.appendChild(edit);row.appendChild(del);list.appendChild(row);
      });
      if(items.length>100){var more=document.createElement('p');more.className='account-note';
        more.textContent='يظهر أول 100 عنصر.';list.appendChild(more);}
    }).catch(function(ex){el.textContent=ex.message;});
  }

  function adminTime(v){
    if(!v)return 'ما سُجّل بعد';
    var d=(typeof v==='number'||/^\d+$/.test(String(v)))?
      new Date(+v<1e12?+v*1000:+v):new Date(v);
    if(isNaN(d.getTime()))return 'ما سُجّل بعد';
    try{return new Intl.DateTimeFormat('ar-SA',{timeZone:'Asia/Riyadh',
      dateStyle:'medium',timeStyle:'short'}).format(d);}
    catch(e){return d.toLocaleString('ar-SA');}
  }
  // لوحة المدير: عدد الحاليين منفصلاً عن السابقين، وأسماء الحاليين
  // وأوقاتهم فقط. السابق يظهر «مستخدم سابق» وتاريخ حذفه فقط، بلا اسم
  // أصلي. لا كلمات مرور ولا محفوظات ولا أسرار ولا بريد ولا صورة ولا وصف.
  function loadAdminUsers(el){
    if(!el)return;
    api('/api/admin/users').then(function(res){
      var rows=res.users||[];
      var former=res.former_users||[];
      el.innerHTML='<p class="admin-total">عدد المستخدمين الحاليين: <b>'+rows.length+
        '</b> · عدد السابقين: <b>'+former.length+'</b></p>'+
        rows.map(function(u){
          return '<div class="admin-user"><strong dir="auto">'+escapeHtml(u.username)+'</strong>'+
            '<span>'+(u.role==='admin'?'مدير':'طالب')+' · جلسات نشطة: '+(+u.active_sessions||0)+'</span>'+
            '<span>إنشاء الحساب: '+adminTime(u.created_at)+'</span>'+
            '<span>آخر دخول: '+adminTime(u.last_login_at)+'</span>'+
            '<span>آخر خروج: '+adminTime(u.last_logout_at)+'</span>'+
            '<span>آخر نشاط: '+adminTime(u.last_seen_at)+'</span></div>';
        }).join('')+
        '<h4 class="admin-former-head">المستخدمون السابقون</h4>'+
        (former.length?former.map(function(u){
          var deletedAt=u&&(u.deleted_at||u.deletedAt||u.deleted_on||u.date||u.created_at);
          return '<div class="admin-user admin-former-user"><strong>مستخدم سابق</strong>'+
            '<span>تاريخ الحذف: '+adminTime(deletedAt)+'</span></div>';
        }).join(''):'<p class="account-note">ما فيه مستخدمون سابقون بعد.</p>');
    }).catch(function(){el.textContent='ما قدرنا نجلب قائمة المستخدمين، تأكد من النت.';});
  }

  function loadResultsList(el){
    if(!el)return;
    api('/api/account/quiz-results').then(function(res){
      var rows=res.results||[];
      if(!rows.length){el.textContent='ما عندك نتائج محفوظة بعد.';return;}
      el.innerHTML=rows.slice(0,8).map(function(r){
        var d=new Date(r.created_at);
        return '<p class="account-saved-item">'+escapeHtml(r.subject)+' · '+
          r.correct+' من '+r.total+' · '+d.toLocaleDateString('ar-SA')+'</p>';
      }).join('');
    }).catch(function(){el.textContent='ما قدرنا نجلبها، تأكد من النت.';});
  }
  var MODEL_NAMES={1:'بكل الأنواع · النموذج الأول',2:'بكل الأنواع · النموذج الثاني',
    3:'بكل الأنواع · النموذج الثالث',4:'بكل الأنواع · النموذج الرابع',
    5:'بكل الأنواع · النموذج الخامس',6:'بكل الأنواع · النموذج السادس',
    7:'بكل الأنواع · النموذج السابع',8:'اختيارات وصح وخطأ · النموذج الأول',
    9:'اختيارات وصح وخطأ · النموذج الثاني'};
  // تجميع العلامات والملاحظات حسب مكان الصورة: مدخل واحد لكل
  // صفحة نموذج مهما كثرت علاماتها، والضغط يفتحها مباشرة.
  function groupSaved(res){
    var groups={},order=[];
    Object.keys(res.models||{}).forEach(function(model){
      var data=res.models[model]||{};
      function add(x,kind){
        var page=+x.page||1,key=model+':'+page;
        if(!groups[key]){
          groups[key]={model:+model,page:page,marks:0,notes:0,at:0};
          order.push(groups[key]);
        }
        groups[key][kind]++;
        groups[key].at=Math.max(groups[key].at,x.updatedAt||x.createdAt||0);
      }
      (data.marks||[]).forEach(function(x){add(x,'marks');});
      (data.notes||[]).forEach(function(x){add(x,'notes');});
    });
    order.sort(function(a,b){return b.at-a.at;});
    return order;
  }
  function openReadyAt(model,page){
    closeDialog();
    var open=function(){
      if(window.__readyAccount)window.__readyAccount.openModelAt(model,page);
    };
    if(window.__readyAccount)open();
    else if(window.__loadScript)
      window.__loadScript('assets/js/ready.js?v=20261231-imgmarkog1').then(open).catch(function(){});
  }
  function savedGroupButton(g){
    var row=document.createElement('div');row.className='my-list-row';
    var btn=document.createElement('button');
    btn.type='button';btn.className='account-saved-item my-list-main';
    var counts=[];
    if(g.marks)counts.push(g.marks+' علامة');
    if(g.notes)counts.push(g.notes+' ملاحظة');
    if(!counts.length)counts.push('صفحة محفوظة');
    // تصنيف الصفحة: أسماء مجموعاتها إن كانت داخل مجموعة، وإلا غير مصنفة
    var groups=g.groups||[];
    counts.push(groups.length
      ?(groups.length===1?'في مجموعة «'+groups[0]+'»'
        :'في مجموعات: '+groups.map(function(n){return '«'+n+'»';}).join('، '))
      :'غير مصنفة');
    var place=(MODEL_NAMES[g.model]||('نموذج '+g.model))+' · صفحة '+g.page;
    btn.innerHTML='<strong>'+escapeHtml(place)+
      '</strong><span>'+escapeHtml(counts.join(' · '))+' · افتحها</span>';
    btn.addEventListener('click',function(){openReadyAt(g.model,g.page);});
    row.appendChild(btn);
    var save=document.createElement('button');
    save.type='button';save.className='my-list-act';save.textContent='احفظ لمجموعة';
    save.addEventListener('click',function(){
      window.__saveToListChooser({key:'markpage:'+g.model+':'+g.page,kind:'markpage',
        title:place,place:place,subject:'كيمياء · اختبار جاهز',
        model:g.model,page:g.page,status:'todo',at:Date.now()},save);
    });
    row.appendChild(save);
    return row;
  }
  // قسم العلامات/الملاحظات العام يجمع كل الصفحات المعلّمة، ومنها
  // التي داخل المجموعات (عناصر markpage في القوائم): مدخل واحد
  // للصفحة الواحدة مهما تعددت مجموعاتها، مكتوب عليه اسم مجموعتها،
  // والتي ليست في أي مجموعة تظهر بوصف «غير مصنفة». عرض فقط:
  // لا حذف ولا نقل لأي بيانات، وصفحة محفوظة في مجموعة تظهر هنا
  // حتى لو لم تعد عليها علامات في النموذج نفسه.
  // مدخل صورة ملخص عليها علامات/ملاحظات: واحد لمكان الصورة مهما
  // كثرت علاماتها، والضغط يفتحها كبيرة بعلاماتها نفسها.
  function savedLessonButton(item){
    var row=document.createElement('div');row.className='my-list-row';
    var btn=document.createElement('button');
    btn.type='button';btn.className='account-saved-item my-list-main';
    var counts=[];
    var marks=(item.marks||[]).length,notes=(item.notes||[]).length;
    if(marks)counts.push(marks+' علامة');
    if(notes)counts.push(notes+' ملاحظة');
    if(item.subject)counts.push(item.subject);
    btn.innerHTML='<strong>'+escapeHtml(item.title||'صورة')+'</strong>'+
      '<span>'+escapeHtml(counts.join(' · '))+' · افتحها بعلاماتها</span>';
    btn.addEventListener('click',function(){
      closeDialog();openListItem(item);
    });
    row.appendChild(btn);
    return row;
  }
  function loadSavedList(el,subjectFilter){
    if(!el)return;
    Promise.all([
      api('/api/account/ready'),
      loadLists().catch(function(){return[];})
    ]).then(function(results){
      // علامات نماذج الكيمياء تظهر بالعام وبمادة الكيمياء فقط
      var groups=(!subjectFilter||subjectBase(subjectFilter)==='كيمياء')
        ?groupSaved(results[0]):[];
      var byKey={};
      groups.forEach(function(g){
        g.groups=[];
        byKey[g.model+':'+g.page]=g;
      });
      (results[1]||[]).forEach(function(list){
        (list.items||[]).forEach(function(item){
          if(!item||item.kind!=='markpage')return;
          var model=+item.model,page=+item.page;
          if(!model||!page){
            var parts=String(item.key||'').split(':');
            model=+parts[1];page=+parts[2];
          }
          if(!model||!page)return;
          var key=model+':'+page,g=byKey[key];
          if(!g){
            g={model:model,page:page,marks:0,notes:0,
              at:item.at||0,groups:[]};
            byKey[key]=g;
            groups.push(g);
          }
          if(list.name&&g.groups.indexOf(list.name)===-1)
            g.groups.push(list.name);
          g.at=Math.max(g.at,item.at||0);
        });
      });
      groups.sort(function(a,b){return b.at-a.at;});
      // علامات صور الملخصات وملاحظاتها من قائمة «الملاحظات»:
      // مدخل واحد لكل صورة، وبمادتها إن كان العرض داخل مادة.
      var lessonItems=[],seenLesson={};
      (results[1]||[]).forEach(function(list){
        (list.items||[]).forEach(function(item){
          if(!item||item.kind!=='lesson-marks'||!item.lessonId)return;
          if(seenLesson[item.lessonId])return;
          if(subjectFilter&&
             subjectBase(item.subject)!==subjectBase(subjectFilter))return;
          seenLesson[item.lessonId]=1;
          lessonItems.push(item);
        });
      });
      lessonItems.sort(function(a,b){return (b.at||0)-(a.at||0);});
      if(!groups.length&&!lessonItems.length){
        el.textContent='ما عندك علامات أو ملاحظات بعد. افتح أي صورة واضغط «★ علامة» ثم مكان المهم.';
        return;
      }
      el.innerHTML='';
      lessonItems.forEach(function(item){
        el.appendChild(savedLessonButton(item));
      });
      groups.forEach(function(g){el.appendChild(savedGroupButton(g));});
    }).catch(function(){el.textContent='ما قدرنا نجلبها، تأكد من النت.';});
  }

  // ---------- قوائمي: المراجعة وقوائم باسمها ----------
  var myLists=null;
  function loadLists(){
    return api('/api/account/lists').then(function(res){
      myLists=res.lists||[];
      return myLists;
    });
  }
  function saveList(list){
    return api('/api/account/lists/'+list.id,'PUT',
      {name:list.name,items:list.items}).then(function(res){
        if(myLists){
          var i=myLists.findIndex(function(l){return l.id===list.id;});
          if(i!==-1)myLists[i]=res.list;
        }
        return res.list;
      });
  }
  // إضافة عناصر لقائمة دون تكرار نفس المفتاح. يرجع عدد الجديد.
  window.__listsAdd=function(listId,items){
    if(!token()){openDialog();return Promise.reject(new Error('login'));}
    return loadLists().then(function(lists){
      var list=lists.find(function(l){return l.id===listId;})||lists[0];
      var seen={};list.items.forEach(function(x){seen[x.key]=1;});
      var added=0;
      (items||[]).forEach(function(x){
        if(!x||!x.key||seen[x.key])return;
        seen[x.key]=1;list.items.unshift(x);added++;
      });
      return saveList(list).then(function(){return added;});
    });
  };
  function openListItem(item){
    if(item.model&&item.page){openReadyAt(item.model,item.page);return;}
    if(item.lessonId){
      var original=document.querySelector(
        '.lesson-image[data-lesson-id="'+item.lessonId+'"]:not(.important-clone)');
      if(original){
        var view=original.closest('.view');
        var name=view?view.id.replace(/^view-/,''):'home';
        if(location.hash==='#'+name&&typeof showView==='function')showView(name,true);
        else location.hash=name;
        setTimeout(function(){
          original.scrollIntoView({block:'start',behavior:'smooth'});
          var zoom=original.querySelector('[data-zoom-image]');
          if(zoom)setTimeout(function(){zoom.click();},350);
        },180);
        return;
      }
    }
  }
  function subjectBase(v){
    var b=String(v||'').split('·')[0].trim();
    if(b.indexOf('الكفاية')===0)return 'الكفايات اللغوية';
    return b;
  }
  // زر «شارك المجموعة» ولوحته داخل قسم المجموعة نفسها.
  function attachShare(sec,list){
    var shareBtn=document.createElement('button');
    shareBtn.type='button';shareBtn.className='my-list-act share-btn';
    shareBtn.textContent='شارك المجموعة';
    var panel=document.createElement('div');
    panel.className='share-panel';panel.hidden=true;
    sec.appendChild(shareBtn);
    sec.appendChild(panel);
    function renderPanel(url){
      panel.hidden=false;
      panel.innerHTML=
        '<input class="share-link" readonly dir="ltr" aria-label="رابط المشاركة">'+
        '<div class="share-actions">'+
          '<button type="button" class="my-list-act share-copy">نسخ الرابط</button>'+
          '<a class="my-list-act share-wa" target="_blank" rel="noopener noreferrer">واتساب</a>'+
          '<button type="button" class="my-list-act is-delete share-revoke">إلغاء الرابط</button>'+
        '</div>'+
        '<p class="share-note">إنشاء رابط جديد يلغي الرابط القديم.</p>'+
        '<p class="share-status" role="status" aria-live="polite" hidden></p>';
      var input=panel.querySelector('.share-link');
      input.value=url;
      input.addEventListener('click',function(){input.select();});
      var wa=panel.querySelector('.share-wa');
      wa.href='https://wa.me/?text='+encodeURIComponent(
        'شاركتك مجموعة «'+list.name+'» من موقع الاختبار النهائي:\n'+url);
      var status=panel.querySelector('.share-status');
      var copyBtn=panel.querySelector('.share-copy');
      copyBtn.addEventListener('click',function(){
        copyText(url).then(function(){
          copyBtn.textContent='اننسخ ✓';
          setTimeout(function(){copyBtn.textContent='نسخ الرابط';},2000);
        }).catch(function(){
          input.focus();input.select();
          status.textContent='ما اننسخ، انسخه من الحقل فوق.';
          status.hidden=false;
        });
      });
      panel.querySelector('.share-revoke').addEventListener('click',function(){
        // تأكيد الإلغاء داخل اللوحة نفسها، لا نافذة متصفح.
        panel.innerHTML=
          '<div class="share-confirm">'+
            '<span>تلغي الرابط؟ ما عاد أحد يقدر يفتحه.</span>'+
            '<button type="button" class="my-list-act is-delete share-revoke-yes">إيه، ألغِه</button>'+
            '<button type="button" class="my-list-act share-revoke-no">تراجع</button>'+
          '</div>';
        panel.querySelector('.share-revoke-no').addEventListener('click',function(){
          renderPanel(url);
        });
        var yes=panel.querySelector('.share-revoke-yes');
        yes.addEventListener('click',function(){
          yes.disabled=true;yes.textContent='لحظة…';
          api('/api/account/lists/'+encodeURIComponent(list.id)+'/share','DELETE')
            .then(function(){
              panel.innerHTML='<p class="share-status">انلغى الرابط ✓</p>';
            })
            .catch(function(ex){
              renderPanel(url);
              var st=panel.querySelector('.share-status');
              st.textContent=ex.message;st.hidden=false;
            });
        });
      });
    }
    shareBtn.addEventListener('click',function(){
      shareBtn.disabled=true;shareBtn.textContent='لحظة…';
      api('/api/account/lists/'+encodeURIComponent(list.id)+'/share','POST',{})
        .then(function(res){
          var url=location.origin+location.pathname+
            '?share='+encodeURIComponent(res.token);
          renderPanel(url);
        })
        .catch(function(ex){
          panel.hidden=false;
          panel.innerHTML='<p class="account-error" role="alert"></p>';
          panel.querySelector('.account-error').textContent=ex.message;
        })
        .then(function(){
          shareBtn.disabled=false;shareBtn.textContent='شارك المجموعة';
        });
    });
  }
  function renderListsInto(wrap,subjectFilter){
    wrap.innerHTML='<p class="important-empty">يُجلب…</p>';
    loadLists().then(function(lists){
      wrap.innerHTML='';
      var create=document.createElement('form');
      create.className='my-list-create';
      create.innerHTML='<input name="name" maxlength="60" placeholder="اسم مجموعة جديدة" aria-label="اسم مجموعة جديدة">'+
        '<button type="submit" class="account-primary">أنشئ مجموعة</button>';
      create.addEventListener('submit',function(e){
        e.preventDefault();
        var name=create.name.value.trim();if(!name)return;
        api('/api/account/lists','POST',{name:name,subject:subjectFilter||''})
          .then(function(){renderListsInto(wrap,subjectFilter);}).catch(function(){});
      });
      wrap.appendChild(create);
      var shown=lists.filter(function(list){
        if(!subjectFilter)return true;
        if(list.id==='review'||list.id==='notes')return true;
        return subjectBase(list.subject)===subjectBase(subjectFilter);
      }).map(function(list){
        if(!subjectFilter||(list.id!=='review'&&list.id!=='notes'))return list;
        var copy=Object.assign({},list);
        copy.items=list.items.filter(function(x){
          return subjectBase(x.subject)===subjectBase(subjectFilter);
        });
        return copy;
      });
      shown.forEach(function(list){
        var sec=document.createElement('section');
        sec.className='my-list';
        var head=document.createElement('h2');
        head.className='important-group';
        head.textContent=list.name+' ('+list.items.length+')';
        sec.appendChild(head);
        if(!list.items.length){
          var empty=document.createElement('p');
          empty.className='important-empty';
          empty.textContent=list.id==='review'?
            'ما عندك أغلاط محفوظة. من نتيجة أي اختبار اضغط «أضف أغلاطي للمراجعة».':
            'فاضية بعد.';
          sec.appendChild(empty);
        }
        // تجميع بالمادة/المكان دون قرقر: عنوان صغير عند تغيّر المكان
        var lastPlace=null;
        list.items.forEach(function(item){
          var place=item.subject||item.place||'';
          if(place&&place!==lastPlace){
            lastPlace=place;
            var ph=document.createElement('p');
            ph.className='my-list-place';ph.textContent=place;
            sec.appendChild(ph);
          }
          var row=document.createElement('div');
          row.className='my-list-row'+(item.status==='done'?' is-done':'');
          var main=document.createElement('button');
          main.type='button';main.className='account-saved-item my-list-main';
          main.innerHTML='<strong>'+escapeHtml(item.title||item.place||'محفوظة')+'</strong>'+
            (item.place&&item.place!==place?'<span>'+escapeHtml(item.place)+'</span>':'')+
            (item.answer?'<span>الإجابة: '+escapeHtml(item.answer)+'</span>':'');
          main.addEventListener('click',function(){openListItem(item);});
          row.appendChild(main);
          var done=document.createElement('button');
          done.type='button';done.className='my-list-act';
          done.textContent=item.status==='done'?'رجّعها':'راجعتها ✓';
          done.addEventListener('click',function(){
            item.status=item.status==='done'?'todo':'done';
            saveList(list).then(function(){renderListsInto(wrap,subjectFilter);}).catch(function(){});
          });
          row.appendChild(done);
          var del=document.createElement('button');
          del.type='button';del.className='my-list-act is-delete';
          del.textContent='احذف';
          del.addEventListener('click',function(){
            list.items=list.items.filter(function(x){return x.key!==item.key;});
            saveList(list).then(function(){renderListsInto(wrap,subjectFilter);}).catch(function(){});
          });
          row.appendChild(del);
          sec.appendChild(row);
        });
        attachShare(sec,list);
        if(list.id!=='review'&&list.id!=='notes'){
          var renameList=document.createElement('button');
          renameList.type='button';renameList.className='my-list-act';
          renameList.textContent='غيّر اسم المجموعة';
          renameList.addEventListener('click',function(){
            // تغيير الاسم داخل الصفحة نفسها، لا نافذة متصفح.
            var form=document.createElement('form');
            form.className='my-list-create';
            form.innerHTML='<input name="name" maxlength="60" aria-label="اسم المجموعة الجديد">'+
              '<button type="submit" class="account-primary">احفظ الاسم</button>'+
              '<button type="button" class="my-list-act">إلغاء</button>';
            form.name.value=list.name;
            form.querySelector('[type="button"]').addEventListener('click',function(){
              renderListsInto(wrap,subjectFilter);
            });
            form.addEventListener('submit',function(e){
              e.preventDefault();
              var name=form.name.value.trim();
              if(!name||name===list.name){renderListsInto(wrap,subjectFilter);return;}
              list.name=name.slice(0,60);
              saveList(list).then(function(){renderListsInto(wrap,subjectFilter);})
                .catch(function(){});
            });
            renameList.replaceWith(form);
            form.name.focus();form.name.select();
          });
          sec.appendChild(renameList);
        }
        if(list.id!=='review'){
          var delList=document.createElement('button');
          delList.type='button';delList.className='my-list-act is-delete';
          delList.textContent='احذف المجموعة';
          delList.addEventListener('click',function(){
            // تأكيد الحذف داخل الصفحة نفسها، لا نافذة متصفح.
            var box=document.createElement('div');
            box.className='my-list-create';
            var msg=document.createElement('span');
            msg.textContent='تحذف مجموعة «'+list.name+'»؟';
            var yes=document.createElement('button');
            yes.type='button';yes.className='my-list-act is-delete';
            yes.textContent='إيه، احذفها';
            yes.addEventListener('click',function(){
              api('/api/account/lists/'+list.id,'DELETE')
                .then(function(){renderListsInto(wrap,subjectFilter);}).catch(function(){});
            });
            var no=document.createElement('button');
            no.type='button';no.className='my-list-act';no.textContent='إلغاء';
            no.addEventListener('click',function(){renderListsInto(wrap,subjectFilter);});
            box.appendChild(msg);box.appendChild(yes);box.appendChild(no);
            delList.replaceWith(box);
          });
          sec.appendChild(delList);
        }
        wrap.appendChild(sec);
      });
    }).catch(function(){
      wrap.innerHTML='<p class="important-empty">ما قدرنا نجلب مجموعاتك، تأكد من النت.</p>';
    });
  }

  // اختيار قائمة سريع لأي شيء قابل للإضافة: المهمة أو المراجعة أو
  // ملاحظات أو قائمة عنده أو قائمة جديدة، دون تعطيل الحل.
  window.__saveToListChooser=function(item,anchor){
    if(!token()){openDialog();return;}
    document.querySelectorAll('.list-chooser').forEach(function(x){x.remove();});
    var box=document.createElement('div');
    box.className='list-chooser';
    box.innerHTML='<strong>احفظ في…</strong><div class="list-chooser-btns">يُجلب…</div>';
    document.body.appendChild(box);
    var r=anchor&&anchor.getBoundingClientRect?anchor.getBoundingClientRect():null;
    if(r){
      box.style.top=(r.bottom+window.scrollY+6)+'px';
      box.style.insetInlineStart=Math.max(8,Math.min(window.innerWidth-248,
        document.documentElement.dir==='rtl'?window.innerWidth-r.right:r.left))+'px';
    }
    function close(){box.remove();}
    setTimeout(function(){
      document.addEventListener('pointerdown',function h(e){
        if(!box.contains(e.target)){close();document.removeEventListener('pointerdown',h);}
      });
    },0);
    function done(msg){
      box.innerHTML='<strong>'+escapeHtml(msg)+'</strong>';
      setTimeout(close,1400);
      if(document.getElementById('view-important')&&
         document.getElementById('view-important').classList.contains('active'))
        renderImportant();
    }
    loadLists().then(function(lists){
      var btns=box.querySelector('.list-chooser-btns');
      btns.innerHTML='';
      function addBtn(label,fn){
        var b=document.createElement('button');
        b.type='button';b.textContent=label;
        b.addEventListener('click',function(){fn(b);});
        btns.appendChild(b);
      }
      if(item.lessonId)addBtn('المهمة ✓',function(){
        api('/api/account/favorites','PUT',
          {lessonId:item.lessonId,favorite:true,status:'todo'})
          .then(function(){loadFavorites();done('انحفظت في المهمة ✓');})
          .catch(function(){done('ما انحفظت، تأكد من النت');});
      });
      lists.filter(function(list){
        return list.id==='review'||list.id==='notes'||!list.subject||
          subjectBase(list.subject)===subjectBase(item.subject);
      }).forEach(function(list){
        addBtn(list.name,function(){
          window.__listsAdd(list.id,[item]).then(function(n){
            done(n?'انحفظت في '+list.name+' ✓':'موجودة أصلاً في '+list.name);
          }).catch(function(){done('ما انحفظت، تأكد من النت');});
        });
      });
      addBtn('مجموعة جديدة…',function(btn){
        // اسم المجموعة الجديدة داخل القائمة نفسها، لا نافذة متصفح.
        var form=document.createElement('form');
        form.className='my-list-create';
        form.innerHTML='<input name="name" maxlength="60" placeholder="اسم المجموعة الجديدة" aria-label="اسم المجموعة الجديدة">'+
          '<button type="submit" class="account-primary">أنشئ واحفظ</button>';
        form.addEventListener('submit',function(e){
          e.preventDefault();
          var name=form.name.value.trim();
          if(!name)return;
          api('/api/account/lists','POST',{name:name,subject:subjectBase(item.subject)}).then(function(res){
            return window.__listsAdd(res.list.id,[item]).then(function(){
              done('انحفظت في '+res.list.name+' ✓');
            });
          }).catch(function(){done('ما انحفظت، تأكد من النت');});
        });
        btn.replaceWith(form);
        form.name.focus();
      });
    }).catch(function(){box.innerHTML='<strong>ما قدرنا نجلب مجموعاتك</strong>';});
  };

  // «الملاحظات المسجلة» داخل المادة: كل محفوظاتها مجمعة بمكانها.
  window.__openSubjectSaved=function(subject){
    ensureDialog();dialog.hidden=false;
    if(!user){renderAuth('login');return;}
    var body=dialog.querySelector('.account-body');
    body.innerHTML='<h2>الملاحظات المسجلة · '+escapeHtml(subject)+'</h2>'+
      '<div class="subject-saved-fav"></div>'+
      '<div class="account-saved"><h3>علاماتك وملاحظاتك</h3>'+
        '<div class="account-saved-list subject-saved-marks">يُجلب…</div></div>'+
      '<div class="account-saved"><h3>مجموعات '+escapeHtml(subject)+'</h3>'+
      '<div class="subject-saved-lists"></div></div>';
    var favWrap=body.querySelector('.subject-saved-fav');
    var favs=favorites.filter(function(id){
      var fig=document.querySelector('.lesson-image[data-lesson-id="'+id+'"]');
      return fig&&subjectBase(fig.getAttribute('data-lesson-subject'))===subjectBase(subject);
    });
    if(favs.length){
      favWrap.innerHTML='<div class="account-saved"><h3>صور المهمة</h3>'+
        '<div class="account-saved-list"></div></div>';
      var fl=favWrap.querySelector('.account-saved-list');
      favs.forEach(function(id){
        var fig=document.querySelector('.lesson-image[data-lesson-id="'+id+'"]');
        var b=document.createElement('button');
        b.type='button';b.className='account-saved-item';
        b.innerHTML='<strong>'+escapeHtml(fig.getAttribute('data-lesson-title')||id)+'</strong>'+
          '<span>'+escapeHtml(fig.getAttribute('data-lesson-subject')||'')+' · افتحها</span>';
        b.addEventListener('click',function(){
          closeDialog();openListItem({lessonId:id});
        });
        fl.appendChild(b);
      });
    }
    var marks=body.querySelector('.subject-saved-marks');
    if(marks)loadSavedList(marks,subject);
    renderListsInto(body.querySelector('.subject-saved-lists'),subject);
  };

  // ---------- المهمة ----------
  function updateFavButtons(){
    document.querySelectorAll('.lesson-image[data-lesson-id]').forEach(function(fig){
      var btn=fig.querySelector('.fav-check');
      if(!btn)return;
      var active=favorites.indexOf(fig.getAttribute('data-lesson-id'))!==-1;
      btn.classList.toggle('is-active',active);
      btn.setAttribute('aria-pressed',active?'true':'false');
      btn.setAttribute('aria-label',active?'أزل هذه الصورة من المهمة':'أضف هذه الصورة إلى المهمة');
      // زر التنزيل يوضح أن الصورة المعلّمة تنزل بعلامتها عليها
      var dl=fig.querySelector('.lesson-download');
      if(dl){
        var textNode=null;
        for(var i=dl.childNodes.length-1;i>=0;i--){
          if(dl.childNodes[i].nodeType===3&&dl.childNodes[i].textContent.trim()){
            textNode=dl.childNodes[i];break;
          }
        }
        if(textNode){
          if(!dl.dataset.baseLabel)
            dl.dataset.baseLabel=textNode.textContent.trim();
          textNode.textContent=active?
            dl.dataset.baseLabel+' بعلامتي ✓':dl.dataset.baseLabel;
        }
      }
    });
  }
  function loadFavorites(){
    if(!token()){favorites=[];favStatus={};window.__favoritesLoaded=false;updateFavButtons();renderImportant();return Promise.resolve();}
    return api('/api/account/favorites').then(function(res){
      favorites=res.favorites||[];favStatus={};
      (res.items||[]).forEach(function(i){favStatus[i.lessonId]=i.status==='done'?'done':'todo';});
      window.__favoritesLoaded=true;
      updateFavButtons();renderImportant();
    }).catch(function(){});
  }
  // وحدة التنزيل بالعلامات تجلب العلامات قبل الحكم إن لم تصل بعد
  window.__loadFavorites=loadFavorites;
  window.__toggleFavorite=function(fig,btn){
    if(!token()){openDialog();return;}
    var id=fig.getAttribute('data-lesson-id');
    var active=favorites.indexOf(id)!==-1;
    btn.disabled=true;
    api('/api/account/favorites','PUT',{lessonId:id,favorite:!active,status:'todo'})
      .then(function(){
        if(active){favorites=favorites.filter(function(x){return x!==id;});delete favStatus[id];}
        else{favorites.unshift(id);favStatus[id]='todo';}
        updateFavButtons();renderImportant();
      })
      .catch(function(){})
      .then(function(){btn.disabled=false;});
  };
  function renderImportantInto(list){
    if(!list)return;
    if(!token()){
      list.innerHTML='<p class="important-empty">سجّل دخولك عشان تشوف صورك المهمة.</p>'+
        '<button type="button" class="account-primary important-login">الحساب</button>';
      list.querySelector('.important-login').addEventListener('click',openDialog);
      return;
    }
    list.innerHTML='';
    if(!favorites.length){
      list.innerHTML='<p class="important-empty">ما حفظت صورة بصح بعد. اضغط ✓ على أي صورة، أو افتحها واضغط «★ علامة» ثم مكان المهم.</p>';
    }
    var ordered=favorites.slice().sort(function(x,y){
      return (favStatus[x]==='done'?1:0)-(favStatus[y]==='done'?1:0);});
    var lastGroup=null;
    ordered.forEach(function(id){
      var group=favStatus[id]==='done'?'حفظتها ✓':'للمذاكرة';
      if(group!==lastGroup){
        lastGroup=group;
        var head=document.createElement('h2');head.className='important-group';
        head.textContent=group;list.appendChild(head);
      }
      var original=document.querySelector(
        '.lesson-image[data-lesson-id="'+id+'"]:not(.important-clone)');
      if(!original)return;
      var clone=original.cloneNode(true);
      clone.classList.add('important-clone');
      var check=clone.querySelector('.fav-check');
      if(check){
        check.classList.add('is-active');
        check.setAttribute('aria-pressed','true');
        check.addEventListener('click',function(e){
          e.preventDefault();e.stopPropagation();
          window.__toggleFavorite(original,check);
        });
      }
      var actions=clone.querySelector('.lesson-actions');
      if(actions){
        var openBtn=document.createElement('button');
        openBtn.type='button';openBtn.className='lesson-ask important-open';
        openBtn.textContent='افتح مكانها';
        openBtn.addEventListener('click',function(){
          var view=original.closest('.view');
          var name=view?view.id.replace(/^view-/,''):'home';
          if(location.hash==='#'+name&&typeof showView==='function')showView(name,true);
          else location.hash=name;
          setTimeout(function(){
            original.scrollIntoView({block:'start',behavior:'smooth'});
          },180);
        });
        actions.appendChild(openBtn);
        var doneBtn=document.createElement('button');
        doneBtn.type='button';doneBtn.className='lesson-ask important-done';
        doneBtn.textContent=favStatus[id]==='done'?'رجّعها للمذاكرة':'حفظتها ✓';
        doneBtn.addEventListener('click',function(){
          var next=favStatus[id]==='done'?'todo':'done';
          doneBtn.disabled=true;
          api('/api/account/favorites','PUT',{lessonId:id,favorite:true,status:next})
            .then(function(){favStatus[id]=next;renderImportant();})
            .catch(function(){doneBtn.disabled=false;});
        });
        actions.appendChild(doneBtn);
      }
      list.appendChild(clone);
    });
    var marksHead=document.createElement('h2');
    marksHead.className='important-group';
    marksHead.textContent='علاماتك وملاحظاتك';
    list.appendChild(marksHead);
    var marksWrap=document.createElement('div');
    marksWrap.className='account-saved-list';
    marksWrap.textContent='يُجلب…';
    list.appendChild(marksWrap);
    loadSavedList(marksWrap);
    var listsHead=document.createElement('h2');
    listsHead.className='important-group';
    listsHead.textContent='مجموعاتي';
    list.appendChild(listsHead);
    var listsWrap=document.createElement('div');
    list.appendChild(listsWrap);
    renderListsInto(listsWrap);
    if(typeof loadViewImages==='function'){
      loadViewImages(document.getElementById('view-important'));
    }
  }
  function renderImportant(){
    renderImportantInto(document.getElementById('importantList'));
    var acc=document.getElementById('accountImportantList');
    if(acc&&document.getElementById('view-account').classList.contains('active'))
      renderImportantInto(acc);
  }
  window.__renderImportant=renderImportant;

  var adminStar=document.getElementById('adminStarBtn');
  if(adminStar)adminStar.addEventListener('click',renderAdminPanel);
  // نجمة المدير بجانب اسمه في المنبثقة وصفحة الحساب تفتح اللوحة أيضاً.
  document.addEventListener('click',function(e){
    if(e.target.closest&&e.target.closest('.admin-star-inline'))renderAdminPanel();
  });
  // استعادة الجلسة المحفوظة
  if(token()){
    api('/api/auth/me').then(function(res){
      user=res.user;renderHeader();loadFavorites();
      window.dispatchEvent(new CustomEvent('account-changed',{detail:{loggedIn:true,user:user}}));
    }).catch(function(){
      setSession(null,null);favorites=[];favStatus={};updateFavButtons();renderImportant();
    });
  }else{
    renderHeader();renderImportant();
  }
})();
