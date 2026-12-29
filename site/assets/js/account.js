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
      window.__loadScript('assets/js/ready.js?v=20261229-markfix1').then(open).catch(function(){});
  }
  function savedGroupButton(g){
    var row=document.createElement('div');row.className='my-list-row';
    var btn=document.createElement('button');
    btn.type='button';btn.className='account-saved-item my-list-main';
    var counts=[];
    if(g.marks)counts.push(g.marks+' علامة');
    if(g.notes)counts.push(g.notes+' ملاحظة');
    var place=(MODEL_NAMES[g.model]||('نموذج '+g.model))+' · صفحة '+g.page;
    btn.innerHTML='<strong>'+escapeHtml(place)+
      '</strong><span>'+counts.join(' · ')+' · افتحها</span>';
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
  function loadSavedList(el){
    if(!el)return;
    api('/api/account/ready').then(function(res){
      var groups=groupSaved(res);
      if(!groups.length){el.textContent='ما عندك علامات أو ملاحظات بعد.';return;}
      el.innerHTML='';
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
      (subjectBase(subject)==='كيمياء'?
        '<div class="account-saved"><h3>علامات النماذج وملاحظاتها</h3>'+
        '<div class="account-saved-list subject-saved-marks">يُجلب…</div></div>':'')+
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
    if(marks)loadSavedList(marks);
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
    list.innerHTML='';
    if(!favorites.length){
      list.innerHTML='<p class="important-empty">ما علّمت على شيء بعد. اضغط ✓ على أي صورة.</p>';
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
