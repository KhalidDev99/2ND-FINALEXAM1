/* الإنجليزي: كل الـ Grammar وتحته أسئلته، وReal Talk توصيل،
   والتعبير (Writing) النموذجي واختباره، والاختبار الكامل.
   يُحمّل كسولاً عند دخول صفحات الإنجليزي فقط حتى يبقى الموقع خفيفاً. */
(function(){
"use strict";
function esc(s){return String(s).replace(/[&<>"']/g,function(c){
  return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function shuffle(a){a=a.slice();for(var i=a.length-1;i>0;i--){
  var j=Math.floor(Math.random()*(i+1)),t=a[i];a[i]=a[j];a[j]=t;}return a;}

/* كل قاعدة: شرح عربي قصير + التكوين + مثال + ٥ أسئلة
   [السؤال, [الخيارات], رقم الصحيح, التعليل] */
var UNITS=[
{unit:"Connect",rules:[
{id:"had-better",t:"Had Better",ar:"نصيحة قوية أو تحذير: الأفضل أن تفعل كذا، وإلا حدثت نتيجة سيئة. بعدها فعل مجرد، ونفيها had better not.",
f:"subject + had better (not) + base verb",ex:"You had better study tonight. / You had better not be late.",
q:[["You ____ take an umbrella. It is going to rain.",["had better","had better to","better had"],0,"بعد had better يأتي فعل مجرد."],
["He had better ____ late again.",["not be","be not","not to be"],0,"النفي: had better not + فعل مجرد."],
["We had better ____ now or we will miss the bus.",["leave","leaves","left"],0,"فعل مجرد بعد had better."],
["She ____ drive so fast. It is dangerous.",["had better not","had not better","better not had"],0,"النفي الصحيح had better not."],
["I had better ____ my homework before dinner.",["finish","finishing","finished"],0,"فعل مجرد بعد had better."]]}
]},
{unit:"Unit 1 · Connected by Technology",rules:[
{id:"aux",t:"Auxiliary Verbs: do, have, be",ar:"أفعال مساعدة: do/does للأسئلة والنفي في المضارع البسيط، have/has مع التصريف الثالث، be مع -ing أو التصريف الثالث.",
f:"do/does + base · have/has + p.p. · be + verb-ing / p.p.",ex:"Do you use a tablet? She has sent the email. They are chatting now.",
q:[["____ you still go to the gym every day?",["Do","Have","Are"],0,"مضارع بسيط وعادة يومية: Do."],
["She ____ finished her work already.",["has","does","is"],0,"already مع المضارع التام: has + تصريف ثالث."],
["They ____ studying English at the moment.",["are","do","have"],0,"at the moment: are + verb-ing."],
["He ____ not like coffee.",["does","is","has"],0,"نفي المضارع البسيط مع he: does not."],
["Have you eaten dinner? Yes, I ____.",["have","do","am"],0,"الرد يكون بنفس الفعل المساعد have."]]},
{id:"comparative",t:"Comparative & Superlative",ar:"المقارنة بين اثنين بـ -er than أو more ... than، والتفضيل على الكل بـ the -est أو the most. انتبه: good→better→best وbad→worse→worst.",
f:"adj-er + than · more + adj + than · the adj-est · the most + adj",ex:"This phone is faster than mine. It is the fastest phone here.",
q:[["This question is the ____ of them all.",["easiest","easier","easy"],0,"of them all تفضيل: the easiest."],
["The weather today is ____ than yesterday.",["worse","badder","worst"],0,"مقارنة bad تصبح worse."],
["A laptop is ____ than a tablet.",["more expensive","expensiver","most expensive"],0,"صفة طويلة: more + صفة + than."],
["He is the ____ student in the class.",["best","better","goodest"],0,"تفضيل good هو best."],
["My bag is ____ than yours.",["heavier","heavyer","heaviest"],0,"heavy تنقلب y إلى i: heavier."]]},
{id:"have-done",t:"Need to Be Done · Have/Get Something Done",ar:"شيء يحتاج أن يُعمل: needs to be + تصريف ثالث. وشيء يعمله لك غيرك: have/get + الشيء + تصريف ثالث.",
f:"need(s) to be + p.p. · have/get + object + p.p.",ex:"The car needs to be washed. I had my hair cut yesterday.",
q:[["The yard needs to be ____.",["cleaned","cleaning","cleans"],0,"needs to be + تصريف ثالث."],
["Laila got her room ____.",["painted","paint","painting"],0,"got + الشيء + تصريف ثالث."],
["He is having his car ____.",["repaired","repair","repairing"],0,"having + الشيء + تصريف ثالث."],
["My phone needs to be ____. The screen is broken.",["fixed","fix","fixes"],0,"needs to be + تصريف ثالث."],
["We had our house ____ last year.",["painted","paint","paints"],0,"had + الشيء + تصريف ثالث."]]},
{id:"participle-adj",t:"Past Participles as Adjectives",ar:"التصريف الثالث صفة تصف الشعور أو الحالة (tired, interested)، و-ing تصف الشيء المسبِّب للشعور (tiring, interesting).",
f:"-ed = شعور الشخص · -ing = صفة الشيء",ex:"I am bored because the lesson is boring.",
q:[["She was ____ when she saw the damaged homes.",["tearful","tearing","tear"],0,"شعورها هي: tearful."],
["The film was very ____. We all enjoyed it.",["interesting","interested","interest"],0,"الفيلم مسبِّب للاهتمام: interesting."],
["I feel ____ after the long trip.",["tired","tiring","tire"],0,"شعور الشخص: tired."],
["The news was ____ to everyone.",["shocking","shocked","shock"],0,"الخبر مسبِّب للصدمة: shocking."],
["He is ____ in technology.",["interested","interesting","interest"],0,"اهتمام الشخص: interested in."]]}
]},
{unit:"Unit 2 · Crime Doesn't Pay",rules:[
{id:"passive",t:"The Passive",ar:"المبني للمجهول: المفعول يصير فاعلاً، ونستخدم be بحسب الزمن + التصريف الثالث. الفاعل الحقيقي يأتي بعد by عند الحاجة.",
f:"object + be (حسب الزمن) + p.p. (+ by + agent)",ex:"The car was stolen last night. The thief was caught by the police.",
q:[["The window ____ broken yesterday.",["was","is","were"],0,"ماضٍ ومفرد: was + تصريف ثالث."],
["English ____ spoken in many countries.",["is","are","was being"],0,"حقيقة عامة مفردة: is spoken."],
["The thief ____ by the police last night.",["was caught","caught","catches"],0,"مبني للمجهول في الماضي: was caught."],
["The letters ____ every morning.",["are delivered","delivers","is delivered"],0,"جمع ومضارع: are delivered."],
["This bridge ____ in 1990.",["was built","built","builds"],0,"بُني في الماضي: was built."]]},
{id:"simple-past",t:"Simple Past · Used to & Would",ar:"الماضي البسيط لحدث انتهى في وقت محدد (yesterday, ago). used to لعادة أو حالة قديمة انتهت، وwould لعادة قديمة متكررة فقط.",
f:"verb-ed / irregular past · used to + base · would + base",ex:"He stole the car. I used to live in Jeddah. We would play outside every day.",
q:[["The robber ____ the car two days ago.",["stole","steals","steal"],0,"ago ماضٍ بسيط: stole."],
["I ____ live in a small village, but now I live in a city.",["used to","use to","would to"],0,"حالة قديمة انتهت: used to."],
["When we were children, we ____ visit our grandfather every Friday.",["would","will","used"],0,"عادة متكررة في الماضي: would."],
["She ____ to school yesterday.",["went","goes","gone"],0,"yesterday: went."],
["He did not ____ the money.",["take","took","taken"],0,"بعد did not فعل مجرد."]]},
{id:"past-prog",t:"Past Progressive",ar:"الماضي المستمر لحدث كان جارياً في وقت معين بالماضي، وغالباً يقطعه حدث قصير بالماضي البسيط مع when/while.",
f:"was/were + verb-ing",ex:"I was sleeping when the phone rang. While they were driving, it started to rain.",
q:[["I ____ when he called me.",["was sleeping","sleep","sleeps"],0,"حدث جارٍ قطعه الاتصال: was sleeping."],
["They ____ football at 5 p.m. yesterday.",["were playing","was playing","plays"],0,"جمع: were + verb-ing."],
["While she ____, the thief entered the house.",["was cooking","cooks","cook"],0,"while + ماضٍ مستمر."],
["He ____ his homework when I arrived.",["was doing","do","does"],0,"كان يفعل عند وصولي: was doing."],
["We were watching TV when the lights ____ out.",["went","were going","go"],0,"الحدث القاطع ماضٍ بسيط: went."]]},
{id:"past-perfect",t:"Past Perfect & Past Perfect Progressive",ar:"الماضي التام لحدث تم قبل حدث ماضٍ آخر: had + تصريف ثالث. والمستمر منه لحدث استمر قبل ذلك الحدث: had been + -ing.",
f:"had + p.p. · had been + verb-ing",ex:"The train had left before we arrived. He had been waiting for an hour when she came.",
q:[["When she arrived at the station, the train had already ____.",["left","leaving","leave"],0,"had + تصريف ثالث: left."],
["He was tired because he ____ all day.",["had been working","has work","works"],0,"استمرار قبل حدث ماضٍ: had been working."],
["After I ____ my homework, I went out.",["had finished","finish","finishes"],0,"حدث أسبق: had finished."],
["They had ____ the house before the police came.",["left","leave","leaving"],0,"had + تصريف ثالث."],
["She had been ____ for two hours when he called.",["studying","study","studied"],0,"had been + verb-ing."]]}
]},
{unit:"Unit 3 · Far and Away",rules:[
{id:"adverbs",t:"Adverbs of Degree & Sentence Adverbs",ar:"ظروف الدرجة (very, quite, rather, fairly, too, enough) تأتي قبل الصفة غالباً، وenough بعدها. وظروف الجملة (fortunately, unfortunately) تعلّق على الجملة كلها.",
f:"very/quite/rather + adj · adj + enough · Fortunately, ...",ex:"The hotel was quite comfortable. Fortunately, we found a room.",
q:[["The room is big ____ for three people.",["enough","very","too"],0,"enough تأتي بعد الصفة."],
["It was ____ cold to swim.",["too","enough","very much"],0,"too + صفة + to."],
["____, we arrived on time.",["Fortunately","Fortunate","Fortune"],0,"ظرف جملة: Fortunately."],
["The trip was ____ enjoyable.",["very","enough","much"],0,"very قبل الصفة."],
["He is old ____ to drive.",["enough","too","quite"],0,"صفة + enough + to."]]},
{id:"future",t:"Future: be going to, will, Present Progressive",ar:"be going to لخطة مقررة أو تنبؤ بدليل، will لقرار لحظي أو وعد أو عرض، والمضارع المستمر لترتيب ثابت قريب.",
f:"be going to + base · will + base · be + verb-ing (ترتيب)",ex:"We are going to travel in June. I will help you. I am meeting him tomorrow.",
q:[["Look at the clouds! It ____ rain.",["is going to","will to","rains"],0,"تنبؤ بدليل حاضر: is going to."],
["I ____ carry your bag for you.",["will","am going carry","carry to"],0,"عرض لحظي: will."],
["We ____ our cousins tomorrow evening. We planned it last week.",["are visiting","visit yesterday","will visits"],0,"ترتيب ثابت: مضارع مستمر."],
["She ____ study medicine next year. She has decided.",["is going to","will to","studies yesterday"],0,"خطة مقررة: is going to."],
["I promise I ____ be late.",["will not","am not going be","not will"],0,"وعد: will not."]]},
{id:"info-questions",t:"Information Questions",ar:"أسئلة المعلومات تبدأ بكلمة سؤال ثم فعل مساعد ثم الفاعل ثم الفعل. انتبه لأسئلة الفاعل: Who called you? بلا مساعد.",
f:"Wh- + auxiliary + subject + base verb?",ex:"Where did you stay? How long have you lived here? Who wrote this?",
q:[["____ did you stay in London?",["Where","Who","Whose"],0,"سؤال عن مكان: Where."],
["How long ____ you lived here?",["have","do","are"],0,"have lived مضارع تام."],
["____ wrote this book?",["Who","Whom did","Who did wrote"],0,"سؤال عن الفاعل بلا مساعد."],
["Why ____ she crying?",["is","does","has"],0,"is crying مضارع مستمر."],
["What time ____ the plane leave?",["does","is","has"],0,"مضارع بسيط مفرد: does."]]},
{id:"adj-position",t:"Position of Adjectives",ar:"ترتيب الصفات قبل الاسم: رأي، حجم، عمر، شكل، لون، أصل، مادة. مثل: a beautiful big old round brown Saudi wooden table.",
f:"opinion → size → age → shape → color → origin → material",ex:"a lovely small old white house",
q:[["She bought a ____ bag.",["beautiful big red","red big beautiful","big red beautiful"],0,"رأي ثم حجم ثم لون."],
["He lives in a ____ house.",["small old white","white old small","old white small"],0,"حجم ثم عمر ثم لون."],
["I saw a ____ car.",["nice new black","black new nice","new black nice"],0,"رأي ثم عمر ثم لون."],
["They have a ____ table.",["big round wooden","wooden round big","round wooden big"],0,"حجم ثم شكل ثم مادة."],
["It is a ____ city.",["beautiful big modern","modern big beautiful","big modern beautiful"],0,"رأي ثم حجم ثم عمر."]]}
]},
{unit:"Unit 4 · TV Around the World",rules:[
{id:"objects",t:"Direct & Indirect Objects: to / for",ar:"المفعول غير المباشر (الشخص) يأتي قبل المباشر (الشيء)، أو بعده مع to/for. أفعال مثل give/send/show تأخذ to، وأفعال مثل buy/make/cook تأخذ for.",
f:"give + person + thing = give + thing + to + person · buy + thing + for + person",ex:"She gave me a book. = She gave a book to me. He bought a gift for his mother.",
q:[["She gave ____ a present.",["me","to me","for me"],0,"give + شخص + شيء."],
["He bought a gift ____ his sister.",["for","to","at"],0,"buy تأخذ for."],
["Please send the email ____ me.",["to","for","with"],0,"send + شيء + to + شخص."],
["My mother cooked dinner ____ us.",["for","to","by"],0,"cook تأخذ for."],
["Show ____ your homework.",["me","to me","for me"],0,"show + شخص + شيء."]]},
{id:"articles",t:"Articles: a, an, the",ar:"a/an لشيء يُذكر أول مرة أو غير محدد، وan قبل صوت متحرك. the لشيء محدد معروف أو وحيد. وبلا أداة مع الجمع والعموميات.",
f:"a/an + singular (أول مرة) · the + محدد · no article + plural/عام",ex:"I saw a film. The film was great. An hour ago. Dogs are loyal.",
q:[["I watched ____ interesting film last night.",["an","a","the"],0,"interesting تبدأ بصوت متحرك: an."],
["____ sun rises in the east.",["The","A","An"],0,"شيء وحيد معروف: the."],
["She is ____ teacher.",["a","an","the"],0,"مهنة مفردة أول مرة: a."],
["He waited for ____ hour.",["an","a","the"],0,"hour تبدأ بصوت متحرك: an."],
["____ books are useful for students.",["No article","A","An"],0,"جمع بمعنى عام بلا أداة."]]},
{id:"relative",t:"Adjective Clauses & Relative Pronouns",ar:"جملة وصفية تصف اسماً قبلها: who للعاقل، which لغير العاقل، that للاثنين، whose للملكية، where للمكان.",
f:"who (عاقل) · which (غير عاقل) · that · whose · where",ex:"The man who called is my uncle. The city where I live is beautiful.",
q:[["The student ____ won the prize is my friend.",["who","which","where"],0,"عاقل: who."],
["The book ____ I bought is interesting.",["which","who","whose"],0,"غير عاقل: which."],
["This is the house ____ I was born.",["where","who","which"],0,"مكان: where."],
["The girl ____ bag is red is Sara.",["whose","who","which"],0,"ملكية: whose."],
["He is the teacher ____ teaches us English.",["who","which","where"],0,"عاقل: who."]]}
]},
{unit:"Unit 5 · Working 9 to 5",rules:[
{id:"subjunctive",t:"The Subjunctive",ar:"بعد أفعال الاقتراح والإصرار والطلب (suggest, insist, recommend, demand) يأتي that + فاعل + فعل مجرد، حتى مع he/she بلا s.",
f:"suggest/insist/recommend + that + subject + base verb",ex:"I suggest that he be on time. The doctor recommended that she rest.",
q:[["I suggest that he ____ on time.",["be","is","was"],0,"بعد suggest that فعل مجرد: be."],
["The manager insists that she ____ the report today.",["finish","finishes","finished"],0,"فعل مجرد بلا s."],
["It is important that he ____ early.",["arrive","arrives","arrived"],0,"فعل مجرد بعد that."],
["They demanded that the price ____ lowered.",["be","is","was"],0,"فعل مجرد: be."],
["I recommend that you ____ this book.",["read","reads","reading"],0,"فعل مجرد بعد recommend that."]]},
{id:"like-you-to",t:"I'd Like You to / I Want You to",ar:"طلب مهذب أو رغبة أن يفعل غيرك شيئاً: would like / want + شخص + to + فعل مجرد.",
f:"would like / want + object + to + base verb",ex:"I'd like you to help me. I want him to call me tonight.",
q:[["I'd like you ____ me with this task.",["to help","help","helping"],0,"I'd like you to + فعل مجرد."],
["I want him ____ early tomorrow.",["to come","come","comes"],0,"want + شخص + to."],
["She would like us ____ quiet.",["to be","be","are"],0,"would like us to be."],
["The teacher wants the students ____ their homework.",["to do","do","does"],0,"want + مفعول + to."],
["I'd like ____ to wait here, please.",["you","your","yours"],0,"ضمير مفعول: you."]]},
{id:"tag-questions",t:"Tag Questions",ar:"سؤال ذيلي للتأكيد: جملة مثبتة يتبعها ذيل منفي، وجملة منفية يتبعها ذيل مثبت، بنفس الفعل المساعد والضمير.",
f:"positive, + auxiliary + n't + pronoun? · negative, + auxiliary + pronoun?",ex:"You are a student, aren't you? He doesn't smoke, does he?",
q:[["You are coming, ____?",["aren't you","are you","isn't you"],0,"مثبتة: ذيل منفي aren't you."],
["He doesn't like tea, ____?",["does he","doesn't he","is he"],0,"منفية: ذيل مثبت does he."],
["She can swim, ____?",["can't she","can she","isn't she"],0,"can تصبح can't she."],
["They visited us yesterday, ____?",["didn't they","don't they","aren't they"],0,"ماضٍ بسيط: didn't they."],
["It is hot today, ____?",["isn't it","is it","doesn't it"],0,"is تصبح isn't it."]]},
{id:"modals",t:"Modals: can, could, would, must, have to",ar:"can للقدرة، could/would لطلب مهذب، must لإلزام داخلي أو قانون، have to لإلزام خارجي. بعدها كلها فعل مجرد.",
f:"modal + base verb · must / have to + base",ex:"Could you help me? You must wear a seat belt. I have to work tomorrow.",
q:[["____ you open the window, please?",["Could","Must","Have to"],0,"طلب مهذب: Could."],
["You ____ stop at a red light. It is the law.",["must","can","would"],0,"قانون وإلزام: must."],
["I ____ get up early tomorrow. My flight is at 6.",["have to","must to","can to"],0,"إلزام خارجي: have to."],
["She ____ speak three languages.",["can","must to","have"],0,"قدرة: can."],
["____ you like some tea?",["Would","Must","Have"],0,"عرض مهذب: Would you like."]]}
]},
{unit:"Unit 6 · Going Green",rules:[
{id:"gerund",t:"Gerunds after Verbs",ar:"بعد أفعال مثل enjoy, avoid, finish, keep, mind, suggest يأتي فعل بـ -ing. وكذلك بعد حروف الجر دائماً.",
f:"enjoy/avoid/finish/keep + verb-ing · preposition + verb-ing",ex:"I enjoy reading. Thank you for helping me.",
q:[["I enjoy ____ in the park.",["walking","to walk","walk"],0,"بعد enjoy يأتي -ing."],
["He finished ____ his homework.",["doing","to do","do"],0,"بعد finish يأتي -ing."],
["Thank you for ____ me.",["helping","to help","help"],0,"بعد حرف الجر -ing."],
["Avoid ____ plastic bags.",["using","to use","use"],0,"بعد avoid يأتي -ing."],
["She keeps ____ the same mistake.",["making","to make","make"],0,"بعد keep يأتي -ing."]]},
{id:"infinitive",t:"Infinitives after Verbs",ar:"بعد أفعال مثل want, hope, decide, plan, need, learn يأتي to + فعل مجرد.",
f:"want/hope/decide/plan/need + to + base verb",ex:"We hope to visit the park. They decided to recycle more.",
q:[["We hope ____ the city clean.",["to keep","keeping","keep"],0,"بعد hope يأتي to + فعل مجرد."],
["They decided ____ trees.",["to plant","planting","plant"],0,"بعد decide يأتي to."],
["I want ____ English well.",["to learn","learning","learns"],0,"بعد want يأتي to."],
["She needs ____ more water.",["to drink","drinking","drinks"],0,"بعد need يأتي to."],
["He plans ____ a new bike.",["to buy","buying","buys"],0,"بعد plan يأتي to."]]},
{id:"present-vs-prog",t:"Simple Present vs. Present Progressive",ar:"المضارع البسيط للعادات والحقائق (always, every day)، والمستمر لما يحدث الآن (now, at the moment).",
f:"always/every day → simple · now/at the moment → be + verb-ing",ex:"He recycles every week. Look! He is recycling now.",
q:[["She ____ to school every day.",["goes","is going","going"],0,"عادة يومية: مضارع بسيط."],
["Look! The baby ____.",["is sleeping","sleeps every day","sleep"],0,"يحدث الآن: مضارع مستمر."],
["Water ____ at 100 degrees.",["boils","is boiling now","boiling"],0,"حقيقة علمية: مضارع بسيط."],
["I ____ my homework at the moment.",["am doing","do every day","does"],0,"at the moment: مستمر."],
["They usually ____ football on Fridays.",["play","are playing now","plays"],0,"usually عادة: مضارع بسيط."]]},
{id:"conditional",t:"Conditionals & I'd Rather",ar:"شرط حقيقي مستقبلي: If + مضارع بسيط، will + فعل مجرد. وI'd rather + فعل مجرد للتفضيل.",
f:"If + simple present, will + base · I'd rather + base",ex:"If we recycle, we will save energy. I'd rather walk than drive.",
q:[["If it rains, we ____ at home.",["will stay","stays","stayed yesterday"],0,"نتيجة الشرط: will + فعل مجرد."],
["If you study hard, you ____.",["will succeed","succeeds","succeeded"],0,"will + فعل مجرد."],
["I'd rather ____ tea than coffee.",["drink","to drink","drinking"],0,"I'd rather + فعل مجرد."],
["If she ____ early, she will catch the bus.",["leaves","will leave","left"],0,"بعد If مضارع بسيط."],
["He'd rather ____ at home tonight.",["stay","to stay","stays"],0,"I'd rather + فعل مجرد."]]}
]}
];
var ALL_RULES=[];UNITS.forEach(function(u){u.rules.forEach(function(r){r.unit=u.unit;ALL_RULES.push(r);});});
function ruleById(id){for(var i=0;i<ALL_RULES.length;i++)if(ALL_RULES[i].id===id)return ALL_RULES[i];return ALL_RULES[0];}

/* Real Talk: صل عمود أ بعمود ب — تعبيرات المحادثة من وحدات الكتاب وردودها */
var REAL_TALK=[
["Could you repeat that, please?","Sure. I said the meeting is at nine."],
["What do you mean by that?","I mean we should start earlier."],
["Have you heard about the robbery?","Yes, the police caught the thief."],
["How was your trip to London?","It was wonderful. We visited many places."],
["I'd like to book a room, please.","Single or double, sir?"],
["What kind of programs do you like?","I prefer documentaries and news."],
["Do you mind if I change the channel?","Not at all. Go ahead."],
["Could you help me with this report?","Of course. What do you need?"],
["What do you do for a living?","I'm a teacher at a secondary school."],
["How can we protect the environment?","We can recycle and save water."],
["Would you like me to carry that?","That's very kind of you. Thanks."],
["I'm sorry, I didn't catch that.","No problem. Let me say it again."],
["Excuse me, where is the nearest bank?","Go straight and turn left."],
["Congratulations on your new job!","Thank you so much."],
["See you later. Take care!","You too. Goodbye!"]
];

/* التعبير النموذجي My City — نفس النص المعروض في خانة التعبير */
var MODEL_ESSAY={title:"My City",body:[
"I am [اسمك]. I live in a beautiful city, and I love it very much. My city is big and modern, but it is also quiet and clean. It is bigger and more modern than before. There are many wide streets, tall buildings, and green parks where families can relax and children can play.",
"In my city, there are good schools, hospitals, and shopping centers, so people can find everything they need. A new library was built last year, and many students visit it every day. The people in my city are kind and friendly, and they always help each other. I have lived here since I was a child, and I have many happy memories in every place.",
"In my free time, I enjoy walking in the parks and reading books in the library. I am proud of my city, and I hope it will become even more beautiful in the future."]};

/* تعبيرات عن موضوع آخر (سليمة لكنها ليست My City) */
var OFF_TOPIC=[
{title:"My School",body:["I am [اسمك]. I study at a big school near my house. My school has many classrooms, a library, and a large playground. The teachers are kind and helpful, and they always explain the lessons clearly.","I have many friends at school, and we study and play together every day. I like English and science because they are interesting and useful. I am proud of my school, and I hope to get excellent marks this year."]},
{title:"My Hobby",body:["I am [اسمك]. My favorite hobby is reading. I read books every day because reading helps me learn new words and ideas. I usually read stories and books about science and history.","In my free time, I go to the library to choose new books. Reading makes me happy and relaxed, and it improves my English. I hope to build a big library at home in the future."]},
{title:"My Family",body:["I am [اسمك]. I live with my family in a nice house. My father is a teacher, and my mother is a doctor. I have one brother and one sister, and we love each other very much.","We spend a lot of time together, especially on Fridays. We eat lunch together and visit our grandparents. My family is the most important thing in my life, and I am very proud of them."]},
{title:"My Favorite Sport",body:["I am [اسمك]. My favorite sport is football. I play football with my friends every week because it keeps me healthy and strong. Football is the most popular sport in the world.","I watch football matches on TV, and I support my favorite team. Playing sport helps me relax after studying. I hope to become a better player in the future."]}
];

/* نسخ My City بأخطاء، بحسب الصعوبة:
   سهل = أخطاء be والفاعل الواضحة (am/are/is/was/were)
   متوسط = أخطاء إملائية في الكلمات
   صعب = أخطاء تصريف وقواعد المنهج (تصريف ثالث، مقارنة، gerund، مبني للمجهول) */
var WRONG_ESSAYS={
easy:[
{body:["I are [اسمك]. I lives in a beautiful city, and I loves it very much. My city are big and modern, but it are also quiet and clean. There is many wide streets, tall buildings, and green parks where families can relax and children can play.","In my city, there is good schools, hospitals, and shopping centers, so people can find everything they need. The people in my city is kind and friendly, and they always helps each other. I has lived here since I were a child.","In my free time, I enjoys walking in the parks. I are proud of my city, and I hopes it will becomes even more beautiful in the future."],
errors:["I are ← الصح I am","My city are ← الصح is","There is many streets ← الصح There are","people is / they helps ← الصح are / help","since I were ← الصح I was"]},
{body:["He am [اسمك]. I live in a beautiful city, and I love it very much. My city were big and modern, but it were also quiet and clean. There are many wide streets and green parks where families can relax.","The people in my city are kind and friendly, and they always help each other. I have lived here since I was a child, and I has many happy memories in every place.","In my free time, I enjoy walking in the parks and reading books. I is proud of my city, and I hope it will become even more beautiful in the future."],
errors:["He am ← الصح I am","My city were ← الصح is","I has ← الصح I have","I is proud ← الصح I am proud"]},
{body:["I am [اسمك]. I live in a beautiful city. My city is big and modern, but it is also quiet and clean. The streets was wide, and the parks was green and beautiful.","In my city, there are good schools and hospitals. The people was kind and friendly when I was a child, and they is still kind today. I have lived here since I were young.","I enjoy walking in the parks. I am proud of my city because it are my home, and I hope it will become even more beautiful."],
errors:["streets was / parks was ← الصح were","people was ← الصح were","they is ← الصح they are","since I were ← الصح I was","it are ← الصح it is"]}
],
medium:[
{body:["I am [اسمك]. I live in a beautifull cety, and I love it very much. My cety is big and modren, but it is also quiet and cleen. There are many wide strets, tall bildings, and green parks where famlies can relax and children can play.","In my cety, there are good schols, hospetals, and shoping centers, so peple can find everything they need. The peple in my cety are kind and freindly, and they always help each other.","In my free time, I enjoy walking in the parks and reading books in the libary. I am proud of my cety, and I hope it will become even more beautifull in the future."],
errors:["cety ← city","beautifull ← beautiful","modren ← modern","peple ← people","freindly ← friendly","libary ← library"]},
{body:["I am [اسمك]. I live in a beautiful city, and I love it very much. My city is big and modern, but it is also quite and clean. There are many wide streets, tall buildings, and green parks were families can relax and children can play.","In my city, there are good schools, hospitals, and shopping centers, so people can find everythink they need. A new library was built last year, and many studants visit it every day.","In my free time, I enjoy walking in the parks. I am prowd of my city, and I hope it will become even more beautiful in the futcher."],
errors:["quite ← quiet (هادئة)","were ← where","everythink ← everything","studants ← students","prowd ← proud","futcher ← future"]},
{body:["I am [اسمك]. I live in a beautiful city, and I love it vary much. My city is bigger and more modern then before. There are many wide streets, tall buildings, and green parks where families can relax and childrens can play.","The people in my city are kind and friendly, and they always help each other. I have lived hear since I was a child, and I have many happy memorys in every place.","In my free time, I enjoy walking in the parks and reading books. I am proud of my city, and I hope it will become even more beautiful in the future."],
errors:["vary ← very","then ← than (في المقارنة)","childrens ← children","hear ← here","memorys ← memories"]}
],
hard:[
{body:["I am [اسمك]. I live in a beautiful city, and I love it very much. My city is big and modern, but it is also quiet and clean. It is more bigger and more modern than before. There are many wide streets, tall buildings, and green parks where families can relax and children can play.","In my city, there are good schools, hospitals, and shopping centers. A new library was build last year, and many students visit it every day. The people in my city are kind and friendly. I have live here since I was a child.","In my free time, I enjoy to walk in the parks and to read books in the library. I am proud of my city, and I hope it will becomes even more beautiful in the future."],
errors:["more bigger ← bigger (لا تجمع more مع -er)","was build ← was built (تصريف ثالث في المبني للمجهول)","have live ← have lived (تصريف ثالث)","enjoy to walk ← enjoy walking (gerund)","will becomes ← will become (فعل مجرد بعد will)"]},
{body:["I am [اسمك]. I live in a beautiful city, and I love it very much. My city is the more beautiful city in my country. There are many wide streets and green parks which families can relax and children can play.","In my city, there are good schools and hospitals, so people can find everything they need. The people which live in my city are kind and friendly. I have lived here since five years.","In my free time, I enjoy walking in the parks. I am proud of my city, and I hope it become even more beautiful in the future. If we keep it clean, it would be the best city."],
errors:["the more beautiful ← the most beautiful (تفضيل)","parks which families can relax ← where (للمكان)","people which ← people who (للعاقل)","since five years ← for five years","hope it become ← becomes / will become"]},
{body:["I am [اسمك]. I live in a beautiful city, and I love it very much. My city is big and modern, but it is also quiet and clean. The streets are wider then before, and a new park was opened last year.","In my city, there are good schools and hospitals. I had lived here since I am a child, and I have many happy memories. The people are kind, and they always help each other.","In my free time, I enjoy walking in the parks and reading books. I am proud of my city, and I want it to becomes even more beautiful. We must to keep it clean."],
errors:["wider then ← wider than","had lived ... since I am ← have lived ... since I was","want it to becomes ← to become","must to keep ← must keep (فعل مجرد بعد must)"]}
]
};
var DIFF_LABEL={easy:"سهل",medium:"متوسط",hard:"صعب"};

/* ---------- مكوّنات مشتركة ---------- */
function optionButtons(q,instant,onPick){
  var wrap=document.createElement("div");wrap.className="eng-opts";wrap.dir="ltr";
  var opts=shuffle(q[1].map(function(t,i){return {t:t,ok:i===q[2]};}));
  var done=false;
  opts.forEach(function(o){
    var b=document.createElement("button");b.type="button";b.className="eng-opt";b.textContent=o.t;
    b.addEventListener("click",function(){
      if(instant){
        if(done)return;done=true;
        wrap.querySelectorAll(".eng-opt").forEach(function(x){x.disabled=true;});
        opts.forEach(function(oo,i){if(oo.ok)wrap.children[i].classList.add("ok");});
        if(!o.ok)b.classList.add("bad");
        onPick(o.ok);
      }else{
        wrap.querySelectorAll(".eng-opt").forEach(function(x){x.classList.remove("sel");});
        b.classList.add("sel");onPick(o.ok,o.t);
      }
    });
    wrap.appendChild(b);
  });
  return wrap;
}
function questionBlock(q,label,instant,onPick){
  var box=document.createElement("div");box.className="eng-q";
  if(label){var l=document.createElement("p");l.className="eng-q-label";l.textContent=label;box.appendChild(l);}
  var p=document.createElement("p");p.className="eng-q-text";p.dir="ltr";p.lang="en";p.textContent=q[0];box.appendChild(p);
  var fb=document.createElement("p");fb.className="eng-fb";fb.setAttribute("aria-live","polite");
  box.appendChild(optionButtons(q,instant,function(ok,picked){
    if(instant){fb.textContent=(ok?"أحسنت! ":"الإجابة الصحيحة: "+q[1][q[2]]+" — ")+q[3];
      fb.className="eng-fb "+(ok?"ok":"bad");}
    onPick(ok,picked);
  }));
  box.appendChild(fb);
  return box;
}
function essayCard(essay,letter){
  var card=document.createElement("article");card.className="eng-essay";
  var h=document.createElement("h3");h.dir="ltr";h.lang="en";
  h.innerHTML='<span class="eng-essay-letter">'+letter+'</span> '+esc(essay.title);
  card.appendChild(h);
  essay.body.forEach(function(par){
    var p=document.createElement("p");p.dir="ltr";p.lang="en";p.textContent=par;card.appendChild(p);
  });
  return card;
}
function writingOptions(diff,round){
  var wrong=WRONG_ESSAYS[diff][round%WRONG_ESSAYS[diff].length];
  var off=OFF_TOPIC[round%OFF_TOPIC.length];
  return shuffle([
    {essay:MODEL_ESSAY,kind:"correct"},
    {essay:{title:"My City",body:wrong.body},kind:"wrong",errors:wrong.errors},
    {essay:off,kind:"off"}
  ]);
}
function writingFeedback(picked,opts){
  var wrong=opts.filter(function(o){return o.kind==="wrong";})[0];
  var off=opts.filter(function(o){return o.kind==="off";})[0];
  var head=picked.kind==="correct"?"أحسنت! هذا هو التعبير الصحيح عن My City.":
    picked.kind==="off"?"هذا التعبير سليم لكنه عن موضوع آخر ("+off.essay.title+")، والمطلوب My City.":
    "هذا التعبير عن My City لكن فيه أخطاء.";
  return "<p><b>"+esc(head)+"</b></p>"+
    "<p>التعبير الآخر عن My City فيه هذه الأخطاء:</p><ul dir=\"ltr\" lang=\"en\">"+
    wrong.errors.map(function(e){return "<li>"+esc(e)+"</li>";}).join("")+"</ul>"+
    "<p>والتعبير الثالث عن "+esc(off.essay.title)+" وليس عن My City.</p>";
}

/* توصيل Real Talk: اضغط من عمود أ ثم ما يناسبه من عمود ب */
function matchingBlock(count,onDone){
  var pairs=shuffle(REAL_TALK).slice(0,count);
  var left=shuffle(pairs.map(function(p,i){return {t:p[0],id:i};}));
  var right=shuffle(pairs.map(function(p,i){return {t:p[1],id:i};}));
  var box=document.createElement("div");box.className="eng-match";
  var hint=document.createElement("p");hint.className="eng-hint";
  hint.textContent="صل عمود أ بعمود ب: اضغط جملة من أ ثم الرد المناسب لها من ب.";
  box.appendChild(hint);
  var cols=document.createElement("div");cols.className="eng-match-cols";
  var colA=document.createElement("div");colA.className="eng-match-col";
  var colB=document.createElement("div");colB.className="eng-match-col";
  colA.innerHTML='<h3>عمود أ</h3>';colB.innerHTML='<h3>عمود ب</h3>';
  var sel=null,matched=0,firstTry={},score=0;
  function makeBtn(item,side){
    var b=document.createElement("button");b.type="button";b.className="eng-match-btn";
    b.dir="ltr";b.lang="en";b.textContent=item.t;b.dataset.id=item.id;
    b.addEventListener("click",function(){
      if(b.disabled)return;
      if(side==="a"){
        colA.querySelectorAll(".eng-match-btn").forEach(function(x){x.classList.remove("sel");});
        b.classList.add("sel");sel=b;
      }else{
        if(!sel){hint.textContent="اختر أولاً جملة من عمود أ.";return;}
        if(sel.dataset.id===b.dataset.id){
          if(!(sel.dataset.id in firstTry)){firstTry[sel.dataset.id]=true;score++;}
          sel.disabled=true;b.disabled=true;
          sel.classList.remove("sel");sel.classList.add("ok");b.classList.add("ok");
          sel=null;matched++;
          hint.textContent="أحسنت! وصلت "+matched+" من "+count+".";
          if(matched===count)onDone(score,count);
        }else{
          if(!(sel.dataset.id in firstTry))firstTry[sel.dataset.id]=false;
          b.classList.add("bad");
          hint.textContent="ليس هذا الرد المناسب، جرّب غيره.";
          setTimeout(function(){b.classList.remove("bad");},700);
        }
      }
    });
    return b;
  }
  left.forEach(function(it){colA.appendChild(makeBtn(it,"a"));});
  right.forEach(function(it){colB.appendChild(makeBtn(it,"b"));});
  cols.appendChild(colA);cols.appendChild(colB);box.appendChild(cols);
  return box;
}
function chips(name,items,checked){
  return '<div class="eng-chips" role="radiogroup">'+items.map(function(it){
    return '<label class="quiz-chip"><input type="radio" name="'+name+'" value="'+it[0]+'"'+
      (it[0]===checked?" checked":"")+'><span>'+it[1]+'</span></label>';
  }).join("")+"</div>";
}
function chipValue(root,name){
  var el=root.querySelector('input[name="'+name+'"]:checked');
  return el?el.value:null;
}

/* ---------- صفحة Grammar: كل القواعد وتحتها أسئلتها ---------- */
var grammarRoot=document.getElementById("engGrammar");
if(grammarRoot){
  grammarRoot.innerHTML="";
  UNITS.forEach(function(u){
    var uh=document.createElement("h2");uh.className="eng-unit";uh.dir="ltr";uh.lang="en";
    uh.textContent=u.unit;grammarRoot.appendChild(uh);
    u.rules.forEach(function(r){
      var card=document.createElement("section");card.className="eng-rule";
      card.innerHTML='<h3 dir="ltr" lang="en">'+esc(r.t)+'</h3>'+
        '<p class="eng-rule-ar">'+esc(r.ar)+'</p>'+
        '<p class="eng-formula" dir="ltr" lang="en">'+esc(r.f)+'</p>'+
        '<p class="eng-example" dir="ltr" lang="en">'+esc(r.ex)+'</p>'+
        '<h4>أسئلة على القاعدة</h4>';
      r.q.forEach(function(q,i){
        card.appendChild(questionBlock(q,"سؤال "+(i+1),true,function(){}));
      });
      grammarRoot.appendChild(card);
    });
  });
}

/* ---------- صفحة Real Talk: تدريب توصيل ---------- */
var rtRoot=document.getElementById("engRealTalk");
if(rtRoot){
  rtRoot.innerHTML='<p class="eng-hint">تدرّب على محادثات Real Talk بالتوصيل: اختر العدد ثم ابدأ.</p>'+
    chips("rtCount",[["10","١٠ جمل"],["15","١٥ جملة"]],"10")+
    '<button class="eng-btn" type="button" id="rtStart">ابدأ التوصيل</button><div id="rtArea"></div>';
  rtRoot.querySelector("#rtStart").addEventListener("click",function(){
    var area=rtRoot.querySelector("#rtArea");area.innerHTML="";
    var count=parseInt(chipValue(rtRoot,"rtCount"),10);
    area.appendChild(matchingBlock(count,function(score,total){
      var p=document.createElement("p");p.className="eng-score";
      p.textContent="خلصت! نتيجتك من أول محاولة: "+score+" من "+total+".";
      area.appendChild(p);
    }));
  });
}

/* ---------- خانة التعبير: اختبار اختر التعبير الصحيح ---------- */
var writingRoot=document.getElementById("engWritingTest");
if(writingRoot){
  writingRoot.innerHTML='<h2>اختبار التعبير</h2>'+
    '<p class="eng-hint">اختر التعبير الصحيح عن <span dir="ltr" lang="en">My City</span> من ثلاثة تعبيرات: واحد عن موضوع آخر، واثنان عن <span dir="ltr" lang="en">My City</span> أحدهما فيه أخطاء. اختر الصعوبة ثم ابدأ (٣ أسئلة).</p>'+
    chips("wDiff",[["easy","سهل"],["medium","متوسط"],["hard","صعب"]],"easy")+
    '<button class="eng-btn" type="button" id="wStart">ابدأ اختبار التعبير</button><div id="wArea"></div>';
  writingRoot.querySelector("#wStart").addEventListener("click",function(){
    var diff=chipValue(writingRoot,"wDiff");
    var area=writingRoot.querySelector("#wArea");var round=0,score=0;
    function next(){
      area.innerHTML="";
      if(round>=3){
        area.innerHTML='<p class="eng-score">خلصت اختبار التعبير ('+DIFF_LABEL[diff]+')! نتيجتك: '+score+' من ٣.</p>';
        return;
      }
      var head=document.createElement("p");head.className="eng-hint";
      head.textContent="سؤال "+(round+1)+" من ٣ · اختر التعبير الصحيح عن My City:";
      area.appendChild(head);
      var opts=writingOptions(diff,round);var answered=false;
      opts.forEach(function(o,i){
        var card=essayCard(o.essay,"ABC"[i]);
        card.classList.add("eng-essay-pick");card.tabIndex=0;card.setAttribute("role","button");
        function pick(){
          if(answered)return;answered=true;
          if(o.kind==="correct")score++;
          area.querySelectorAll(".eng-essay").forEach(function(c,j){
            c.classList.remove("eng-essay-pick");
            if(opts[j].kind==="correct")c.classList.add("ok");
          });
          if(o.kind!=="correct")card.classList.add("bad");
          var fb=document.createElement("div");fb.className="eng-fb-box";
          fb.innerHTML=writingFeedback(o,opts);
          var btn=document.createElement("button");btn.type="button";btn.className="eng-btn";
          btn.textContent=round>=2?"عرض النتيجة":"السؤال التالي";
          btn.addEventListener("click",function(){round++;next();});
          area.appendChild(fb);area.appendChild(btn);
          btn.focus({preventScroll:true});
        }
        card.addEventListener("click",pick);
        card.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();pick();}});
        area.appendChild(card);
      });
    }
    next();
  });
}

/* ---------- اختبار إنجليزي كامل ----------
   ٥ أسئلة على Grammar و٥ على Grammar ثانٍ، ثم Real Talk توصيل
   عمود أ بعمود ب (١٠ أو ١٥)، ثم أسئلة التعبير بصعوبة مختارة. */
var testRoot=document.getElementById("engTest");
if(testRoot){
  function ruleOptions(sel){
    return ALL_RULES.map(function(r){
      return '<option value="'+r.id+'"'+(r.id===sel?" selected":"")+'>'+esc(r.t)+" — "+esc(r.unit)+"</option>";
    }).join("");
  }
  function setup(){
    testRoot.innerHTML=
      '<p class="eng-hint">اختبار كامل: ٥ أسئلة على Grammar تختاره و٥ على Grammar ثانٍ، ثم Real Talk توصيل عمود أ بعمود ب، ثم ٣ أسئلة تعبير «اختر التعبير الصحيح».</p>'+
      '<label class="eng-field">الـ Grammar الأول<select id="tRule1" dir="ltr" lang="en">'+ruleOptions("passive")+'</select></label>'+
      '<label class="eng-field">الـ Grammar الثاني<select id="tRule2" dir="ltr" lang="en">'+ruleOptions("gerund")+'</select></label>'+
      '<p class="eng-field-label">Real Talk: عدد جمل التوصيل</p>'+
      chips("tRt",[["10","١٠ جمل"],["15","١٥ جملة"]],"10")+
      '<p class="eng-field-label">صعوبة أسئلة التعبير</p>'+
      chips("tDiff",[["easy","سهل"],["medium","متوسط"],["hard","صعب"]],"easy")+
      '<button class="eng-btn" type="button" id="tStart">ابدأ الاختبار الكامل</button>';
    testRoot.querySelector("#tStart").addEventListener("click",start);
  }
  function start(){
    var r1=ruleById(testRoot.querySelector("#tRule1").value);
    var r2=ruleById(testRoot.querySelector("#tRule2").value);
    if(r1.id===r2.id){
      var others=ALL_RULES.filter(function(r){return r.id!==r1.id;});
      r2=others[Math.floor(Math.random()*others.length)];
    }
    var rtCount=parseInt(chipValue(testRoot,"tRt"),10);
    var diff=chipValue(testRoot,"tDiff");
    var stages=[];
    r1.q.forEach(function(q,i){stages.push({kind:"grammar",rule:r1,q:q,n:i+1});});
    r2.q.forEach(function(q,i){stages.push({kind:"grammar",rule:r2,q:q,n:i+1});});
    stages.push({kind:"match",count:rtCount});
    for(var i=0;i<3;i++)stages.push({kind:"writing",round:i});
    var idx=0,results={g1:0,g2:0,match:0,writing:0},review=[];
    function sectionName(s){
      if(s.kind==="grammar")return (s.rule.id===r1.id?"القسم الأول":"القسم الثاني")+" · Grammar";
      if(s.kind==="match")return "القسم الثالث · Real Talk";
      return "القسم الرابع · التعبير (Writing) · "+DIFF_LABEL[diff];
    }
    function nextBtn(label,onClick){
      var b=document.createElement("button");b.type="button";b.className="eng-btn";
      b.textContent=label;b.addEventListener("click",onClick);return b;
    }
    function render(){
      if(idx>=stages.length)return finish();
      var s=stages[idx];
      testRoot.innerHTML="";
      var head=document.createElement("div");head.className="eng-test-head";
      head.innerHTML="<b>"+esc(sectionName(s))+"</b><span>خطوة "+(idx+1)+" من "+stages.length+"</span>";
      testRoot.appendChild(head);
      if(s.kind==="grammar"){
        var picked=null;
        testRoot.appendChild(questionBlock(s.q,
          "سؤال "+s.n+" من ٥ على "+s.rule.t,false,function(ok){picked=ok;btn.disabled=false;}));
        var btn=nextBtn(idx===9?"التالي: Real Talk":"السؤال التالي",function(){
          if(picked){if(s.rule.id===r1.id)results.g1++;else results.g2++;}
          review.push({ok:!!picked,html:'<span dir="ltr" lang="en">'+esc(s.q[0])+"</span> — الصحيحة: "+
            '<b dir="ltr" lang="en">'+esc(s.q[1][s.q[2]])+"</b> · "+esc(s.q[3])});
          idx++;render();
        });
        btn.disabled=true;testRoot.appendChild(btn);
      }else if(s.kind==="match"){
        var done=false;
        testRoot.appendChild(matchingBlock(s.count,function(score,total){
          if(done)return;done=true;results.match=score;
          review.push({ok:score===total,html:"Real Talk توصيل: "+score+" من "+total+" من أول محاولة."});
          testRoot.appendChild(nextBtn("التالي: أسئلة التعبير",function(){idx++;render();}));
        }));
      }else{
        var head2=document.createElement("p");head2.className="eng-hint";
        head2.textContent="سؤال تعبير "+(s.round+1)+" من ٣ · اختر التعبير الصحيح عن My City:";
        testRoot.appendChild(head2);
        var opts=writingOptions(diff,s.round);var chosen=null;
        opts.forEach(function(o,i){
          var card=essayCard(o.essay,"ABC"[i]);
          card.classList.add("eng-essay-pick");card.tabIndex=0;card.setAttribute("role","button");
          function pick(){
            chosen=o;
            testRoot.querySelectorAll(".eng-essay").forEach(function(c){c.classList.remove("sel");});
            card.classList.add("sel");btn.disabled=false;
          }
          card.addEventListener("click",pick);
          card.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();pick();}});
          testRoot.appendChild(card);
        });
        var btn=nextBtn(s.round>=2?"إنهاء وعرض النتيجة":"سؤال التعبير التالي",function(){
          if(chosen.kind==="correct")results.writing++;
          review.push({ok:chosen.kind==="correct",
            html:"سؤال تعبير "+(s.round+1)+": "+writingFeedback(chosen,opts)});
          idx++;render();
        });
        btn.disabled=true;testRoot.appendChild(btn);
      }
      window.scrollTo(0,0);
    }
    function finish(){
      var total=results.g1+results.g2+results.match+results.writing;
      var max=10+rtCount+3;
      testRoot.innerHTML='<h2>نتيجة الاختبار الكامل</h2>'+
        '<p class="eng-score">المجموع: '+total+' من '+max+'</p>'+
        '<ul class="eng-breakdown">'+
        '<li><span dir="ltr" lang="en">'+esc(r1.t)+'</span>: '+results.g1+' من ٥</li>'+
        '<li><span dir="ltr" lang="en">'+esc(r2.t)+'</span>: '+results.g2+' من ٥</li>'+
        '<li><span dir="ltr" lang="en">Real Talk</span> توصيل: '+results.match+' من '+rtCount+'</li>'+
        '<li>التعبير ('+DIFF_LABEL[diff]+'): '+results.writing+' من ٣</li></ul>'+
        '<h3>مراجعة الإجابات</h3>'+
        review.map(function(r){
          return '<div class="eng-review '+(r.ok?"ok":"bad")+'">'+(r.ok?"✓ ":"✗ ")+r.html+"</div>";
        }).join("")+
        '<button class="eng-btn" type="button" id="tAgain">اختبار جديد</button>';
      testRoot.querySelector("#tAgain").addEventListener("click",setup);
      window.scrollTo(0,0);
    }
    render();
  }
  setup();
}
})();
