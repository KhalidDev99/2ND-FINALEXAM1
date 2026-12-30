// تنزيل بعلامات الطالب: يُحمّل كسولاً عند أول تنزيل فيه علامة فقط،
// فلا يثقّل فتح الموقع. القاعدة على حسب المصدر: الصورة المقسّمة
// تُنزّل صورة وعلامة الصح مرسومة عليها، وملف PDF يُنزّل PDF نفسه
// وعلامة الصح مختومة على صفحة كل درس معلّم فيه. بدون علامة يبقى
// التنزيل الأصلي كما هو دون أي تغيير.
(function(){
  'use strict';
  if(window.__markDownloadInit)return;
  window.__markDownloadInit=true;

  var BADGE_GREEN='#2e9e62';

  // خريطة كل PDF: معرّف الصورة المعلّمة -> رقم صفحتها داخل الملف.
  // الكيمياء والفيزياء ملخصاهما النصيان يجمعان درسين أحياناً في
  // صفحة واحدة، فتظهر علامتان جنب بعض إذا عُلّم الدرسان معاً.
  // الرياضيات محلول وغير محلول صفحاتهما متقابلة، فعلامة الصفحة
  // تظهر في الملفين. نشاط الأحياء ٢٠ (تركيب الزهرة) صورة فقط
  // وليس داخل PDF النشاطات، فلا صفحة له هنا.
  function rangeMap(prefix,count){
    var m={};
    for(var i=1;i<=count;i++)m[prefix+i]=i;
    return m;
  }
  function mergeMaps(){
    var out={};
    for(var i=0;i<arguments.length;i++)
      for(var k in arguments[i])out[k]=arguments[i][k];
    return out;
  }
  var KIFAYAT_PAGES={
    'kifayat-nahw-1':1,'kifayat-nahw-2':2,
    'kifayat-imla-1':3,'kifayat-imla-2':4,'kifayat-imla-tanbih':5,
    'kifayat-qiraa-1':6,'kifayat-qiraa-2':7,'kifayat-4':8,
    'kifayat-5-1':9,'kifayat-5-2':10,'kifayat-5-tathir':11,
    'kifayat-5-kadhib':12
  };
  var PDF_PAGES={
    'chemistry-full.pdf':{
      'chemistry-u1-1':2,'chemistry-u1-2':2,
      'chemistry-u1-3':3,'chemistry-u1-4':3,
      'chemistry-u2-1':4,'chemistry-u2-2':4,
      'chemistry-u2-3':5,'chemistry-u2-5':5,'chemistry-u2-4':6,
      'chemistry-u3-1':7,'chemistry-u3-2':7,
      'chemistry-u3-3':8,'chemistry-u3-4':8,
      'chemistry-u4-1':9,'chemistry-u4-2':9,
      'chemistry-u4-4':10,'chemistry-u4-5':10,
      'chemistry-u4-6':11,'chemistry-u6-1':11,
      'chemistry-u6-2':12,'chemistry-u7-1':12,
      'chemistry-u7-2':13,'chemistry-u7-3':13
    },
    'physics-full.pdf':{
      'physics-gravity-1':1,'physics-gravity-2':2,
      'physics-gravity-3':3,'physics-gravity-4':4,'physics-eq-1':5,
      'physics-rotation-1':6,'physics-rotation-2':7,'physics-eq-2':7,
      'physics-rotation-3':8,'physics-eq-3':8,'physics-eq-4':9,
      'physics-momentum-1':10,'physics-momentum-2':11,
      'physics-momentum-3':12,'physics-eq-5':13,'physics-eq-6':14,
      'physics-work-1':15,'physics-work-2':16,'physics-work-3':17,
      'physics-eq-7':18,'physics-energy-1':19,'physics-energy-2':20,
      'physics-energy-3':21,'physics-eq-8':22,'physics-units-1':23
    },
    'ahyaa-full.pdf':rangeMap('ahyaa-',19),
    'math-solved-law.pdf':mergeMaps(
      rangeMap('math-solved-',5),rangeMap('math-unsolved-',5)),
    'math-unsolved.pdf':mergeMaps(
      rangeMap('math-solved-',5),rangeMap('math-unsolved-',5)),
    'kifayat-solved.pdf':KIFAYAT_PAGES,
    'kifayat-unsolved.pdf':KIFAYAT_PAGES
  };

  // ---------- أدوات عامة ----------
  function markedIds(){
    var ids={},out=[];
    document.querySelectorAll(
      '.lesson-image[data-lesson-id] .fav-check.is-active'
    ).forEach(function(btn){
      var fig=btn.closest('.lesson-image');
      var id=fig&&fig.getAttribute('data-lesson-id');
      if(id&&!ids[id]){ids[id]=1;out.push(id);}
    });
    return out;
  }
  function refreshMarks(){
    var token='';
    try{token=localStorage.getItem('finalExamAccountToken')||'';}catch(e){}
    if(!token||!navigator.onLine||!window.__ensureAccount||
       window.__favoritesLoaded)
      return Promise.resolve();
    // العلامات لم تصل من الحساب بعد (تنزيل سريع بعد فتح الموقع):
    // اجلبها قبل الحكم حتى لا ينزل الملف بلا علامة، وبمهلة حتى
    // لا يعلّق التنزيل على الشبكة.
    var work=window.__ensureAccount().then(function(){
      if(window.__loadFavorites)return window.__loadFavorites();
    }).catch(function(){});
    return Promise.race([work,new Promise(function(res){
      setTimeout(res,6000);
    })]);
  }
  function saveBlob(blob,filename){
    var url=URL.createObjectURL(blob);
    var a=document.createElement('a');
    a.href=url;a.download=filename;
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(url);},4000);
  }
  function nativeDownload(anchor){
    var a=document.createElement('a');
    a.href=anchor.href;
    a.download=anchor.getAttribute('download')||'';
    a.dataset.markNative='1';
    document.body.appendChild(a);a.click();a.remove();
  }
  function markedFilename(name,suffix){
    name=name||'ملف';
    var m=name.match(/^(.*?)(\.[A-Za-z0-9]+)$/);
    return m?m[1]+suffix+m[2]:name+suffix;
  }
  function setBusy(anchor,text){
    if(!anchor._markOrigHtml)anchor._markOrigHtml=anchor.innerHTML;
    anchor.setAttribute('aria-busy','true');
    anchor.classList.add('is-busy');
    anchor.textContent=text;
  }
  function clearBusy(anchor,errorText){
    anchor.removeAttribute('aria-busy');
    anchor.classList.remove('is-busy');
    if(errorText){
      anchor.textContent=errorText;
      setTimeout(function(){
        if(anchor._markOrigHtml)anchor.innerHTML=anchor._markOrigHtml;
      },2800);
    }else if(anchor._markOrigHtml){
      anchor.innerHTML=anchor._markOrigHtml;
    }
  }

  // ---------- صورة بعلامة الصح ----------
  function drawBadge(ctx,cx,cy,r){
    ctx.save();
    ctx.shadowColor='rgba(0,0,0,.35)';
    ctx.shadowBlur=r*.28;ctx.shadowOffsetY=r*.09;
    ctx.beginPath();ctx.arc(cx,cy,r*1.14,0,Math.PI*2);
    ctx.fillStyle='#fff';ctx.fill();
    ctx.shadowColor='transparent';ctx.shadowBlur=0;ctx.shadowOffsetY=0;
    ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);
    ctx.fillStyle=BADGE_GREEN;ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx-r*.44,cy+r*.02);
    ctx.lineTo(cx-r*.13,cy+r*.34);
    ctx.lineTo(cx+r*.47,cy-r*.38);
    ctx.strokeStyle='#fff';ctx.lineWidth=r*.36;
    ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();
    ctx.restore();
  }
  function downloadMarkedImage(anchor){
    var fig=anchor.closest('.lesson-image');
    var img=fig?fig.querySelector('img'):null;
    var src=(img&&img.getAttribute('data-full'))||anchor.href;
    // data-full نسبي مثل رابط التنزيل؛ حوّله لرابط كامل من الصفحة
    try{src=new URL(src,location.href).href;}catch(e){}
    return new Promise(function(resolve,reject){
      var im=new Image();
      im.onload=function(){
        try{
          var w=im.naturalWidth,h=im.naturalHeight;
          if(!w||!h)throw new Error('image size');
          var canvas=document.createElement('canvas');
          canvas.width=w;canvas.height=h;
          var ctx=canvas.getContext('2d');
          ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
          ctx.drawImage(im,0,0,w,h);
          var r=Math.max(34,Math.min(64,w*.036));
          var margin=r*.62;
          drawBadge(ctx,w-margin-r,margin+r,r);
          var name=anchor.getAttribute('download')||'صورة.png';
          var jpeg=/\.jpe?g$/i.test(name);
          canvas.toBlob(function(blob){
            if(!blob){reject(new Error('toBlob'));return;}
            saveBlob(blob,markedFilename(name,' بعلامتي'));
            resolve();
          },jpeg?'image/jpeg':'image/png',jpeg?.92:undefined);
        }catch(e){reject(e);}
      };
      im.onerror=function(){reject(new Error('image load'));};
      im.src=src;
    });
  }

  // ---------- PDF مختوم بالعلامات ----------
  // ختم تزايدي: تُترك بايتات الملف الأصلي كما هي وتُضاف في آخره
  // نسخ معدّلة من صفحات العلامات فقط، كل نسخة تحمل محتواها الأصلي
  // زائد رسم العلامة. يقرأ جداول xref وstreams وObject Streams
  // (ملخصا الكيمياء والفيزياء) وفك الضغط بمكتبة pako الصغيرة
  // التي تُطلب عند تنزيل PDF معلّم فقط.
  function latin1(bytes){
    var out='',CH=8192;
    for(var i=0;i<bytes.length;i+=CH)
      out+=String.fromCharCode.apply(null,bytes.subarray(i,i+CH));
    return out;
  }
  function asciiBytes(text){
    var out=new Uint8Array(text.length);
    for(var i=0;i<text.length;i++)out[i]=text.charCodeAt(i)&255;
    return out;
  }
  function skipWs(s,i){
    while(i<s.length){
      var c=s[i];
      if(c===' '||c==='\t'||c==='\r'||c==='\n'||c==='\f'||c==='\0')i++;
      else if(c==='%'){while(i<s.length&&s[i]!=='\n'&&s[i]!=='\r')i++;}
      else break;
    }
    return i;
  }
  // نهاية قيمة PDF تبدأ عند i (قاموس/مصفوفة/نص/اسم/رقم/مرجع)
  function valueEnd(s,i){
    i=skipWs(s,i);
    if(s.substr(i,2)==='<<'){
      var depth=0;
      while(i<s.length){
        if(s.substr(i,2)==='<<'){depth++;i+=2;}
        else if(s.substr(i,2)==='>>'){depth--;i+=2;if(!depth)return i;}
        else if(s[i]==='(')i=valueEnd(s,i);
        else if(s[i]==='<'){var j=s.indexOf('>',i);i=j<0?s.length:j+1;}
        else i++;
      }
      return i;
    }
    if(s[i]==='['){
      var d=0;
      while(i<s.length){
        if(s[i]==='['){d++;i++;}
        else if(s[i]===']'){d--;i++;if(!d)return i;}
        else if(s.substr(i,2)==='<<'||s[i]==='(')i=valueEnd(s,i);
        else if(s[i]==='<'){var k=s.indexOf('>',i);i=k<0?s.length:k+1;}
        else i++;
      }
      return i;
    }
    if(s[i]==='('){
      var nest=1;i++;
      while(i<s.length&&nest){
        if(s[i]==='\\')i+=2;
        else if(s[i]==='('){nest++;i++;}
        else if(s[i]===')'){nest--;i++;}
        else i++;
      }
      return i;
    }
    if(s[i]==='<'){
      var e=s.indexOf('>',i);return e<0?s.length:e+1;
    }
    if(s[i]==='/'){
      var nm=/^\/[^\s\[\]<>(){}\/%]+/.exec(s.slice(i));
      return nm?i+nm[0].length:i+1;
    }
    var m=/^[^\s\[\]<>(){}\/%]+/.exec(s.slice(i));
    if(!m)return i+1;
    var end=i+m[0].length;
    // مرجع: رقم رقم R قيمة واحدة
    if(/^\d+$/.test(m[0])){
      var rest=/^\s+(\d+)\s+R(?![A-Za-z0-9])/.exec(s.slice(end));
      if(rest)return end+rest[0].length;
    }
    return end;
  }
  function dictEntries(dict){
    var entries=[],i=skipWs(dict,0);
    if(dict.substr(i,2)!=='<<')return entries;
    i+=2;
    while(i<dict.length){
      i=skipWs(dict,i);
      if(dict.substr(i,2)==='>>')break;
      if(dict[i]!=='/')break;
      var km=/^\/[^\s\[\]<>(){}\/%]+/.exec(dict.slice(i));
      if(!km)break;
      var key=km[0].slice(1);
      var vStart=skipWs(dict,i+km[0].length);
      var vEnd=valueEnd(dict,vStart);
      entries.push({key:key,value:dict.slice(vStart,vEnd),
        valueStart:vStart,valueEnd:vEnd});
      i=vEnd;
    }
    return entries;
  }
  function entryOf(entries,key){
    for(var i=0;i<entries.length;i++)
      if(entries[i].key===key)return entries[i];
    return null;
  }
  function refOf(value){
    var m=/^(\d+)\s+(\d+)\s+R$/.exec((value||'').trim());
    return m?{num:+m[1],gen:+m[2]}:null;
  }
  function refsOf(value){
    var out=[],m,re=/(\d+)\s+(\d+)\s+R/g;
    while((m=re.exec(value||'')))out.push({num:+m[1],gen:+m[2]});
    return out;
  }
  function numbersOf(value){
    return (value||'').replace(/[\[\]]/g,' ').trim().split(/\s+/)
      .filter(Boolean).map(Number);
  }

  function stampPdf(bytes,pageCounts,inflate){
    var text=latin1(bytes);
    var sxMatches=[],m;
    var sxRe=/startxref\s*(\d+)/g;
    while((m=sxRe.exec(text)))sxMatches.push(+m[1]);
    if(!sxMatches.length)throw new Error('no startxref');
    var prevXref=sxMatches[sxMatches.length-1];

    var xref={};       // num -> {type,offset,gen,objStm,index}
    var trailer={};    // Root/Size/Info/ID من أحدث trailer
    var objCache={},objStmCache={};

    function streamBytes(dictText,bodyStart){
      var entries=dictEntries(dictText);
      var lenEntry=entryOf(entries,'Length');
      var len=lenEntry?parseInt(lenEntry.value,10):NaN;
      if(isNaN(len)&&lenEntry){
        var ref=refOf(lenEntry.value);
        if(ref)len=parseInt(objectBody(ref.num).text,10);
      }
      var i=skipWs(text,bodyStart);
      if(text.substr(i,6)!=='stream')return null;
      i+=6;
      if(text.substr(i,2)==='\r\n')i+=2;
      else if(text[i]==='\n'||text[i]==='\r')i++;
      if(isNaN(len)){
        var end=text.indexOf('endstream',i);
        if(end<0)throw new Error('stream end');
        len=end-i;
        while(len>0&&(text[i+len-1]==='\n'||text[i+len-1]==='\r'))len--;
      }
      return bytes.subarray(i,i+len);
    }
    // جسم كائن عادي (غير مضغوط): نصه وقاموسه وبيانات stream إن وجد
    function plainObject(num){
      var e=xref[num];
      if(!e||e.type!==1)throw new Error('object '+num);
      var head=/^(\d+)\s+(\d+)\s+obj\b/.exec(text.slice(e.offset,e.offset+40));
      if(!head)throw new Error('object head '+num);
      var i=skipWs(text,e.offset+head[0].length);
      var dict=null,dictEnd=i;
      if(text.substr(i,2)==='<<'){
        dictEnd=valueEnd(text,i);
        dict=text.slice(i,dictEnd);
      }
      var stream=dict?streamBytes(dict,dictEnd):null;
      var end=text.indexOf('endobj',dictEnd);
      return {num:num,gen:e.gen||0,dict:dict,stream:stream,
        text:text.slice(i,end<0?i+200:end).trim()};
    }
    function objectBody(num){
      if(objCache[num])return objCache[num];
      var e=xref[num];
      if(!e||e.type===0)throw new Error('missing object '+num);
      var out;
      if(e.type===1){
        out=plainObject(num);
      }else{
        // كائن داخل Object Stream مضغوط
        if(!objStmCache[e.objStm]){
          var holder=plainObject(e.objStm);
          var hEntries=dictEntries(holder.dict||'');
          var first=+entryOf(hEntries,'First').value;
          var raw=inflate(holder.stream);
          var header=latin1(raw.subarray(0,first)).trim().split(/\s+/);
          var pairs=[];
          for(var p=0;p+1<header.length;p+=2)
            pairs.push({num:+header[p],offset:+header[p+1]});
          objStmCache[e.objStm]={raw:raw,first:first,pairs:pairs};
        }
        var stm=objStmCache[e.objStm];
        var pair=stm.pairs[e.index];
        if(!pair||pair.num!==num)throw new Error('objstm index '+num);
        var next=stm.pairs[e.index+1];
        var slice=stm.raw.subarray(stm.first+pair.offset,
          next?stm.first+next.offset:stm.raw.length);
        var body=latin1(slice).trim();
        out={num:num,gen:0,
          dict:body.substr(0,2)==='<<'?body.slice(0,valueEnd(body,0)):null,
          stream:null,text:body};
      }
      objCache[num]=out;
      return out;
    }
    function readXrefAt(offset){
      var i=skipWs(text,offset);
      var dictText=null;
      if(text.substr(i,4)==='xref'){
        i+=4;
        while(true){
          i=skipWs(text,i);
          if(text.substr(i,7)==='trailer'){i+=7;break;}
          var hm=/^(\d+)\s+(\d+)/.exec(text.slice(i,i+40));
          if(!hm)throw new Error('xref subsection');
          var first=+hm[1],count=+hm[2];
          i+=hm[0].length;
          // إدخالات بعرض ثابت ٢٠ بايت بعد نهاية السطر
          if(text.substr(i,2)==='\r\n')i+=2;
          else if(text[i]==='\n'||text[i]==='\r')i++;
          for(var n=0;n<count;n++){
            var line=text.substr(i,20);i+=20;
            var em=/^(\d{10})\s(\d{5})\s([nf])/.exec(line);
            if(em&&!xref[first+n])
              xref[first+n]={type:em[3]==='n'?1:0,
                offset:+em[1],gen:+em[2]};
          }
        }
        i=skipWs(text,i);
        dictText=text.slice(i,valueEnd(text,i));
      }else{
        // xref stream داخل كائن
        var head=/^(\d+)\s+(\d+)\s+obj\b/.exec(text.slice(i,i+40));
        if(!head)throw new Error('xref stream head');
        var dStart=skipWs(text,i+head[0].length);
        var dEnd=valueEnd(text,dStart);
        dictText=text.slice(dStart,dEnd);
        var entries=dictEntries(dictText);
        var w=numbersOf(entryOf(entries,'W').value);
        var size=+entryOf(entries,'Size').value;
        var indexEntry=entryOf(entries,'Index');
        var index=indexEntry?numbersOf(indexEntry.value):[0,size];
        var raw=inflate(streamBytes(dictText,dEnd));
        var pos=0,rowLen=w[0]+w[1]+w[2];
        for(var s=0;s+1<index.length;s+=2){
          for(var r=0;r<index[s+1];r++){
            var fields=[0,0,0],p=pos;
            for(var f=0;f<3;f++){
              var v=0;
              for(var b=0;b<w[f];b++)v=v*256+raw[p++];
              fields[f]=w[f]?v:(f===0?1:0);
            }
            pos+=rowLen;
            var num=index[s]+r;
            if(!xref[num]){
              if(fields[0]===1)
                xref[num]={type:1,offset:fields[1],gen:fields[2]};
              else if(fields[0]===2)
                xref[num]={type:2,objStm:fields[1],index:fields[2],gen:0};
              else xref[num]={type:0};
            }
          }
        }
      }
      var tEntries=dictEntries(dictText);
      ['Root','Size','Info','ID'].forEach(function(key){
        var e=entryOf(tEntries,key);
        if(e&&!trailer[key])trailer[key]=e.value;
      });
      var prev=entryOf(tEntries,'Prev');
      return prev?parseInt(prev.value,10):null;
    }
    var at=prevXref,guard=0;
    while(at!==null&&guard++<20)at=readXrefAt(at);
    if(!trailer.Root)throw new Error('no root');

    // شجرة الصفحات بترتيبها، مع وراثة مقاس الصفحة
    var rootRef=refOf(trailer.Root);
    var rootEntries=dictEntries(objectBody(rootRef.num).dict||'');
    var pagesRef=refOf(entryOf(rootEntries,'Pages').value);
    var pages=[];
    (function walk(ref,inherited){
      var obj=objectBody(ref.num);
      var entries=dictEntries(obj.dict||'');
      function inherit(key){
        var e=entryOf(entries,key);
        return e?e.value:inherited[key];
      }
      var state={
        MediaBox:inherit('MediaBox'),CropBox:inherit('CropBox'),
        Rotate:inherit('Rotate')
      };
      var kids=entryOf(entries,'Kids');
      var type=entryOf(entries,'Type');
      if(kids&&(!type||type.value.trim()!=='/Page')){
        refsOf(kids.value).forEach(function(kid){walk(kid,state);});
      }else{
        var box=numbersOf(state.CropBox||state.MediaBox||'[0 0 595 842]');
        pages.push({num:ref.num,gen:obj.gen||0,dict:obj.dict||'<<>>',
          crop:[box[0],box[1],box[2]-box[0],box[3]-box[1]]});
      }
    })(pagesRef,{});

    function fmt(n){return Math.round(n*100)/100;}
    function circlePath(cx,cy,r){
      var k=r*.5523;
      return [fmt(cx+r)+' '+fmt(cy)+' m',
        fmt(cx+r)+' '+fmt(cy+k)+' '+fmt(cx+k)+' '+fmt(cy+r)+' '+
          fmt(cx)+' '+fmt(cy+r)+' c',
        fmt(cx-k)+' '+fmt(cy+r)+' '+fmt(cx-r)+' '+fmt(cy+k)+' '+
          fmt(cx-r)+' '+fmt(cy)+' c',
        fmt(cx-r)+' '+fmt(cy-k)+' '+fmt(cx-k)+' '+fmt(cy-r)+' '+
          fmt(cx)+' '+fmt(cy-r)+' c',
        fmt(cx+k)+' '+fmt(cy-r)+' '+fmt(cx+r)+' '+fmt(cy-k)+' '+
          fmt(cx+r)+' '+fmt(cy)+' c'].join('\n');
    }
    function badgeContent(crop,count){
      var r=15,margin=16;
      var cy=crop[1]+crop[3]-margin-r;
      var out=['q','1 J','1 j'];
      for(var i=0;i<count;i++){
        var cx=crop[0]+crop[2]-margin-r-i*(2*r+7);
        out.push('1 1 1 rg',circlePath(cx,cy,r*1.14),'f');
        out.push('0.18 0.62 0.384 rg',circlePath(cx,cy,r),'f');
        out.push('1 1 1 RG',fmt(r*.36)+' w',
          fmt(cx-r*.44)+' '+fmt(cy-r*.02)+' m',
          fmt(cx-r*.13)+' '+fmt(cy-r*.34)+' l',
          fmt(cx+r*.47)+' '+fmt(cy+r*.38)+' l','S');
      }
      out.push('Q','');
      return out.join('\n');
    }

    var size=parseInt(trailer.Size,10)||
      (Math.max.apply(null,Object.keys(xref).map(Number))+1);
    var nextNum=size;
    var appended=[],offsets={};
    var base=bytes.length;
    var prefix=(base&&bytes[base-1]!==10)?'\n':'';
    var cursor=base+prefix.length;
    function appendObject(num,gen,body){
      var chunk=num+' '+gen+' obj\n'+body+'\nendobj\n';
      offsets[num]={offset:cursor,gen:gen};
      appended.push(chunk);
      cursor+=chunk.length;
    }
    // بعض الملفات (WeasyPrint) تترك تحويل إحداثيات مقلوباً بعد
    // محتواها، فتُحفظ الحالة قبل المحتوى الأصلي وتُستعاد قبله
    // رسم العلامة حتى تطلع في مكانها الصحيح أعلى الصفحة.
    var saveNum=nextNum++;
    appendObject(saveNum,0,'<< /Length 2 >>\nstream\nq\nendstream');
    Object.keys(pageCounts).forEach(function(pageKey){
      var page=pages[+pageKey-1];
      if(!page)throw new Error('page '+pageKey);
      var content='Q\n'+badgeContent(page.crop,pageCounts[pageKey]);
      var contentNum=nextNum++;
      appendObject(contentNum,0,
        '<< /Length '+content.length+' >>\nstream\n'+content+'endstream');
      var entries=dictEntries(page.dict);
      var contents=entryOf(entries,'Contents');
      var refs=[{num:saveNum,gen:0}].concat(
        contents?refsOf(contents.value):[]);
      refs.push({num:contentNum,gen:0});
      var refsText='['+refs.map(function(r){
        return r.num+' '+r.gen+' R';}).join(' ')+']';
      var newDict;
      if(contents){
        newDict=page.dict.slice(0,contents.valueStart)+refsText+
          page.dict.slice(contents.valueEnd);
      }else{
        var close=page.dict.lastIndexOf('>>');
        newDict=page.dict.slice(0,close)+'/Contents '+refsText+' >>';
      }
      appendObject(page.num,page.gen,newDict);
    });

    var xrefOffset=cursor;
    var nums=Object.keys(offsets).map(Number).sort(function(a,b){return a-b;});
    var xrefText='xref\n';
    for(var i=0;i<nums.length;){
      var j=i;
      while(j+1<nums.length&&nums[j+1]===nums[j]+1)j++;
      xrefText+=nums[i]+' '+(j-i+1)+'\n';
      for(var n=i;n<=j;n++){
        var o=offsets[nums[n]];
        xrefText+=('0000000000'+o.offset).slice(-10)+' '+
          ('00000'+o.gen).slice(-5)+' n \n';
      }
      i=j+1;
    }
    xrefText+='trailer\n<< /Size '+nextNum+' /Root '+trailer.Root+
      ' /Prev '+prevXref+
      (trailer.Info?' /Info '+trailer.Info:'')+
      (trailer.ID?' /ID '+trailer.ID:'')+
      ' >>\nstartxref\n'+xrefOffset+'\n%%EOF\n';
    var tail=asciiBytes(prefix+appended.join('')+xrefText);
    var out=new Uint8Array(bytes.length+tail.length);
    out.set(bytes,0);out.set(tail,bytes.length);
    return out;
  }

  function downloadMarkedPdf(anchor,pageCounts){
    return window.__loadScript('assets/js/pako-inflate.min.js?v=20261230-markdl1')
      .then(function(){
        if(!window.pako||!window.pako.inflate)throw new Error('pako');
        return fetch(anchor.href).then(function(res){
          if(!res.ok)throw new Error('fetch pdf');
          return res.arrayBuffer();
        });
      })
      .then(function(buffer){
        var stamped=stampPdf(new Uint8Array(buffer),pageCounts,
          function(data){return window.pako.inflate(data);});
        saveBlob(new Blob([stamped],{type:'application/pdf'}),
          markedFilename(anchor.getAttribute('download')||'ملف.pdf',
            ' بعلاماتي'));
      });
  }

  // ---------- نقطة الدخول من ضغطة التنزيل ----------
  window.__markDownload=function(anchor){
    var isPdf=/\.pdf($|\?)/i.test(anchor.getAttribute('href')||'');
    setBusy(anchor,'يجهّز بعلاماتك…');
    return refreshMarks().then(function(){
      var ids=markedIds();
      if(!isPdf){
        var fig=anchor.closest('.lesson-image');
        var id=fig&&fig.getAttribute('data-lesson-id');
        if(!id||ids.indexOf(id)===-1){
          clearBusy(anchor);nativeDownload(anchor);return;
        }
        return downloadMarkedImage(anchor).then(function(){
          clearBusy(anchor);
        });
      }
      var base=(anchor.getAttribute('href')||'').split('?')[0]
        .split('/').pop();
      var map=PDF_PAGES[base]||{};
      var pageCounts={},unmapped=false;
      ids.forEach(function(id){
        if(map[id])pageCounts[map[id]]=(pageCounts[map[id]]||0)+1;
        else if(id.split('-')[0]===
          (Object.keys(map)[0]||'').split('-')[0])unmapped=true;
      });
      if(!Object.keys(pageCounts).length){
        clearBusy(anchor,unmapped?
          'علامتك على صورة مو داخل هذا الـPDF، نزل الأصل':null);
        nativeDownload(anchor);
        return;
      }
      return downloadMarkedPdf(anchor,pageCounts).then(function(){
        clearBusy(anchor);
      });
    }).catch(function(){
      clearBusy(anchor,'ما ضبط التنزيل بعلاماتك، حاول مرة ثانية');
    });
  };

  // للاختبار خارج المتصفح فقط
  if(typeof module!=='undefined'&&module.exports)
    module.exports={stampPdf:stampPdf,PDF_PAGES:PDF_PAGES};
})();
