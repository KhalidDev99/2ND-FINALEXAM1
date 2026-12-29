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

  function token(){try{return localStorage.getItem(TOKEN_KEY)||'';}catch(e){return '';}}
  function setSession(newToken,newUser){
    try{
      if(newToken)localStorage.setItem(TOKEN_KEY,newToken);
      else localStorage.removeItem(TOKEN_KEY);
      if(newUser&&newUser.username)localStorage.setItem(USER_KEY,newUser.username);
      else localStorage.removeItem(USER_KEY);
    }catch(e){}
    user=newUser||null;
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
  function closeDialog(){if(dialog)dialog.hidden=true;}
  function openDialog(){
    ensureDialog();
    dialog.hidden=false;
    if(user)renderProfile();
    else renderAuth('login');
  }
  window.__accountOpen=openDialog;

  function renderAuth(mode){
    var body=dialog.querySelector('.account-body');
    var isRegister=mode==='register';
    body.innerHTML=
      '<h2>'+(isRegister?'إنشاء حساب':'تسجيل الدخول')+'</h2>'+
      '<p class="account-note">الحساب والمزامنة يحتاجان نت.</p>'+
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
          renderProfile();
        })
        .catch(function(ex){
          err.textContent=ex.message;err.hidden=false;
          btn.disabled=false;btn.textContent=isRegister?'أنشئ الحساب':'دخول';
        });
    });
    var first=body.querySelector('input');
    if(first)first.focus();
  }

  function resizeAvatar(file){
    return new Promise(function(resolve,reject){
      if(!/^image\/(jpeg|png|webp)$/.test(file.type)){
        reject(new Error('اختر صورة JPG أو PNG أو WebP'));return;
      }
      if(file.size>8*1024*1024){
        reject(new Error('الصورة كبيرة، اختر أصغر منها'));return;
      }
      var url=URL.createObjectURL(file);
      var img=new Image();
      img.onload=function(){
        URL.revokeObjectURL(url);
        var size=256;
        var canvas=document.createElement('canvas');
        canvas.width=size;canvas.height=size;
        var ctx=canvas.getContext('2d');
        var side=Math.min(img.naturalWidth,img.naturalHeight);
        ctx.drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,0,0,size,size);
        var out=canvas.toDataURL('image/jpeg',0.82);
        if(out.length>180000)out=canvas.toDataURL('image/jpeg',0.62);
        resolve(out);
      };
      img.onerror=function(){URL.revokeObjectURL(url);reject(new Error('ما قدرنا نقرأ الصورة'));};
      img.src=url;
    });
  }

  function renderProfile(){
    var body=dialog.querySelector('.account-body');
    body.innerHTML=
      '<div class="account-profile-head">'+
        '<span class="account-profile-avatar">'+
          (safeAvatar(user.avatar)?'<img alt="" src="'+safeAvatar(user.avatar)+'">':
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6"/></svg>')+
        '</span>'+
        '<div><h2>'+escapeHtml(user.username)+'</h2>'+
        '<p class="account-note">صورتك ووصفك خاصان فيك.</p></div>'+
      '</div>'+
      '<form class="account-form">'+
        '<label>الصورة الشخصية<input name="avatar" type="file" accept="image/jpeg,image/png,image/webp"></label>'+
        '<label>وصف<textarea name="bio" rows="3" maxlength="160" placeholder="اكتب وصفك">'+
          escapeHtml(user.bio||'')+'</textarea></label>'+
        '<p class="account-error" role="alert" hidden></p>'+
        '<p class="account-ok" hidden>انحفظ ✓</p>'+
        '<button type="submit" class="account-primary">حفظ</button>'+
      '</form>'+
      '<div class="account-saved"><h3>آخر نتائج اختباراتك</h3><div class="account-results-list">يُجلب…</div></div>'+
      '<div class="account-saved"><h3>علاماتك وملاحظاتك</h3><div class="account-saved-list">يُجلب…</div></div>'+
      '<button type="button" class="account-logout">تسجيل الخروج</button>';
    var form=body.querySelector('form');
    form.addEventListener('submit',function(e){
      e.preventDefault();
      var err=body.querySelector('.account-error');
      var ok=body.querySelector('.account-ok');
      var btn=form.querySelector('[type=submit]');
      err.hidden=true;ok.hidden=true;btn.disabled=true;
      var file=form.avatar.files&&form.avatar.files[0];
      var avatarPromise=file?resizeAvatar(file):Promise.resolve(undefined);
      avatarPromise.then(function(avatar){
        var payload={bio:form.bio.value.trim()};
        if(avatar!==undefined)payload.avatar=avatar;
        return api('/api/auth/profile','PUT',payload);
      }).then(function(res){
        user=res.user;renderHeader();ok.hidden=false;btn.disabled=false;
        setTimeout(renderProfile,500);
      }).catch(function(ex){
        err.textContent=ex.message;err.hidden=false;btn.disabled=false;
      });
    });
    body.querySelector('.account-logout').addEventListener('click',function(){
      api('/api/auth/logout','POST',{}).catch(function(){}).then(function(){
        favorites=[];favStatus={};updateFavButtons();renderImportant();
        setSession(null,null);
        closeDialog();
      });
    });
    loadSavedList(body.querySelector('.account-saved-list'));
    loadResultsList(body.querySelector('.account-results-list'));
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
  function loadSavedList(el){
    if(!el)return;
    api('/api/account/ready').then(function(res){
      var items=[];
      Object.keys(res.models||{}).forEach(function(model){
        var data=res.models[model]||{};
        (data.marks||[]).forEach(function(x){
          items.push({model:+model,page:x.page,kind:'علامة',text:'',at:x.createdAt||0});
        });
        (data.notes||[]).forEach(function(x){
          items.push({model:+model,page:x.page,kind:'ملاحظة',text:x.text||'',at:x.updatedAt||x.createdAt||0});
        });
      });
      items.sort(function(a,b){return b.at-a.at;});
      if(!items.length){el.textContent='ما عندك علامات أو ملاحظات بعد.';return;}
      el.innerHTML='';
      items.slice(0,80).forEach(function(item){
        var btn=document.createElement('button');
        btn.type='button';btn.className='account-saved-item';
        btn.innerHTML='<strong>'+item.kind+' · '+escapeHtml(MODEL_NAMES[item.model]||('نموذج '+item.model))+
          ' · صفحة '+item.page+'</strong>'+(item.text?'<span>'+escapeHtml(item.text)+'</span>':'');
        btn.addEventListener('click',function(){
          closeDialog();
          var open=function(){
            if(window.__readyAccount)window.__readyAccount.openModelAt(item.model,item.page);
          };
          if(window.__readyAccount)open();
          else if(window.__loadScript)window.__loadScript('assets/js/ready.js?v=20261229-account3').then(open).catch(function(){});
        });
        el.appendChild(btn);
      });
    }).catch(function(){el.textContent='ما قدرنا نجلبها، تأكد من النت.';});
  }

  // ---------- المهمة ----------
  function updateFavButtons(){
    document.querySelectorAll('.lesson-image[data-lesson-id]').forEach(function(fig){
      var btn=fig.querySelector('.fav-check');
      if(!btn)return;
      var active=favorites.indexOf(fig.getAttribute('data-lesson-id'))!==-1;
      btn.classList.toggle('is-active',active);
      btn.setAttribute('aria-pressed',active?'true':'false');
      btn.setAttribute('aria-label',active?'أزل هذه الصورة من المهمة':'أضف هذه الصورة إلى المهمة');
    });
  }
  function loadFavorites(){
    if(!token()){favorites=[];favStatus={};updateFavButtons();renderImportant();return Promise.resolve();}
    return api('/api/account/favorites').then(function(res){
      favorites=res.favorites||[];favStatus={};
      (res.items||[]).forEach(function(i){favStatus[i.lessonId]=i.status==='done'?'done':'todo';});
      updateFavButtons();renderImportant();
    }).catch(function(){});
  }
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
  function renderImportant(){
    var list=document.getElementById('importantList');
    if(!list)return;
    if(!token()){
      list.innerHTML='<p class="important-empty">سجّل دخولك عشان تشوف صورك المهمة.</p>'+
        '<button type="button" class="account-primary important-login">الحساب</button>';
      list.querySelector('.important-login').addEventListener('click',openDialog);
      return;
    }
    if(!favorites.length){
      list.innerHTML='<p class="important-empty">ما علّمت على شيء بعد. اضغط ✓ على أي صورة.</p>';
      return;
    }
    list.innerHTML='';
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
    if(typeof loadViewImages==='function'){
      loadViewImages(document.getElementById('view-important'));
    }
  }
  window.__renderImportant=renderImportant;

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
