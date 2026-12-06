/*
  guide.js — "كتالوج فهم الموقع" (Site guide) section of Settings.

  Every topic describes only what exists in the app. Screenshots are NOT bundled: each topic has an image slot
  assets/guide/<id>.png. While the file does not exist a clearly labelled placeholder is shown, and the real
  screenshot appears automatically once the file is added (no code change).
*/
(function () {
  'use strict';

  var lang = function () { return (window.appSettings && window.appSettings.getLang && window.appSettings.getLang()) || 'ar'; };
  var tt = function (k, v) { return window.t ? window.t(k, v) : k; };
  var E = function (v) { return String(v == null ? '' : v).replace(/[&<>'"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]; }); };

  var TOPICS = [
    { id: 'overview', icon: '🧭',
      ar: ['نظرة عامة على الموقع', ['القائمة اليمنى: قائمة عملائك مع بحث بالاسم أو الهاتف، وزر «+ عميل».', 'عند اختيار عميل يظهر شريط الأشهر ثم التبويبات: ملخص الشهر، InBody وسجل التقدم، INBODY ANALYSIS، خطة المأكولات، الوجبات الأسبوعية والشهرية، التدريب.', 'الشريط العلوي: العملاء، لوحة الإدارة (للمسؤول)، أكلاتي، الإعدادات (وفيها تسجيل الخروج).']],
      en: ['Site overview', ['Left panel: your clients with search by name or phone, and the “+ Client” button.', 'Selecting a client shows the month bar, then the tabs: Month summary, InBody & progress, INBODY ANALYSIS, Food plan, Weekly and Monthly meals, Training.', 'Top bar: Clients, Admin panel (admin only), My foods, Settings (Logout is inside it).']] },
    { id: 'clients', icon: '👥',
      ar: ['العملاء', ['اضغط «+ عميل». الاسم وحده إلزامي؛ الهاتف والجنس وتاريخ الميلاد والملاحظات والإصابات وحسابات التواصل اختيارية.', 'يبدأ الشهر الأول للعميل (الشهر 1) من شهر تسجيله.', 'من رأس صفحة العميل: «تعديل» و«حذف». الحذف يحذف قياساته وخططه أيضًا.']],
      en: ['Clients', ['Press “+ Client”. Only the name is required; phone, gender, birth date, notes, injuries and social accounts are optional.', 'The client’s first month (Month 1) is the month he was registered.', 'In the client header: “Edit” and “Delete”. Deleting also removes his measurements and plans.']] },
    { id: 'months', icon: '📅',
      ar: ['المتابعة الشهرية', ['كل شهر له ملف مستقل: InBody، التقدم، خطة المأكولات، التدريب، الإصابات وملاحظات الشهر.', 'تنقّل بين الأشهر الموجودة بالأسهم أو القائمة، وابدأ الشهر التالي بزر «+ بدء الشهر N» (لا يمكن بدء شهر مستقبلي).', 'النقطة بجانب «ملخص الشهر» و«INBODY ANALYSIS»: زرقاء = ينقص قياس InBody أو خطة مأكولات أو خطة تدريب، وتتحول إلى خضراء عند اكتمالها. وبجانب أي إصابة مسجلة تظهر نقطة حمراء.', 'تبويب «ملخص الشهر» يقارن الشهر بأي شهر آخر.']],
      en: ['Monthly follow-up', ['Every month is a separate file: InBody, progress, food plan, training, injuries and month notes.', 'Move between existing months with the arrows or the list, and start the next one with “+ Start month N” (a future month cannot be started).', 'The dot beside “Month summary” and “INBODY ANALYSIS”: blue = an InBody measurement, food plan or training plan is still missing; it turns green when all exist. A red dot appears when an injury is registered.', 'The “Month summary” tab compares the month with any other month.']] },
    { id: 'inbody', icon: '📊',
      ar: ['تسجيل InBody', ['من تبويب «InBody وسجل التقدم» أدخل العمر والجنس والطول والوزن ونسبة الدهون والعضلات والمياه وBMR (والدهون الحشوية اختياريًا) والنشاط والهدف.', 'تاريخ القياس يجب أن يكون داخل الشهر المفتوح.', 'عند الحفظ تُحسب السعرات والبروتين والكارب والدهون المستهدفة.', 'يمكنك تعديل أي قياس أو حذف قياس واحد أو عدة قياسات.']],
      en: ['Recording InBody', ['In the “InBody & progress” tab enter age, gender, height, weight, body fat, muscle, water, BMR (visceral fat is optional), activity and goal.', 'The measurement date must be inside the open month.', 'Saving calculates the target calories, protein, carbs and fat.', 'You can edit any measurement or delete one or several.']] },
    { id: 'analysis', icon: '🔬',
      ar: ['INBODY ANALYSIS', ['يقيّم القياس الواحد: BMI ونطاق الوزن لطول العميل، الدهون حسب الجنس والعمر، المياه، BMR.', 'عند اختيار قياسين يشرح سبب التغير (دهون أم عضلات أم مياه) ومعدل التغير أسبوعيًا وهل هو مناسب وماذا يحتاج العميل.', 'قسم «المراجع» يوضح القواعد المستخدمة. التحليل أداة مساعدة وليس تشخيصًا طبيًا.']],
      en: ['INBODY ANALYSIS', ['Assesses one measurement: BMI and the healthy weight range for the client’s height, body fat by sex and age, water, BMR.', 'Choosing two measurements explains why things changed (fat, muscle or water), the weekly rate, whether it is appropriate and what the client needs.', 'The “References” section shows the rules used. The analysis is an aid, not a medical diagnosis.']] },
    { id: 'foodplan', icon: '🍽️',
      ar: ['خطة المأكولات', ['اكتب ما لدى العميل في المنزل: «+ إضافة مأكول» ثم اختر الصنف والكمية بالجرام أو بوحدته.', 'تظهر السعرات والبروتين والكارب والدهون والألياف والإجمالي تلقائيًا، وتُقارن بهدف InBody.', 'يمكن الإدخال الحر لمأكول غير موجود بالقائمة. من «أكلاتي» تضيف أكلاتك الخاصة (لا يراها غيرك).']],
      en: ['Food plan', ['Enter what the client has at home: “+ Add food”, then pick the food and the amount in grams or its unit.', 'Calories, protein, carbs, fat, fiber and the total appear automatically and are compared with the InBody target.', 'Free entry is available for a food that is not in the list. “My foods” holds your own foods (nobody else sees them).']] },
    { id: 'meals', icon: '🥗',
      ar: ['الوجبات الأسبوعية والشهرية', ['أنشئ جدولًا بعدد الأسابيع أو الأشهر وعدد الوجبات في اليوم، ثم افتح أي وجبة لإضافة الأصناف بالجرام.', '☆ بجانب اسم الوجبة تحفظها في «أكلاتي المفضلة»، وتضيفها لاحقًا بضغطة من قائمة المفضلة.', 'في الوجبة الفارغة يظهر مرة واحدة خيار «نفس أكلة الوجبة السابقة»، ثم يختفي.', 'حقل الاسم يقترح الأسماء التي استخدمتها سابقًا (مثل الإفطار والغداء).']],
      en: ['Weekly and monthly meals', ['Create a schedule with the number of weeks or months and meals per day, then open any meal to add foods in grams.', 'The ☆ beside the meal name saves it to “My favorite meals”; add it later with one click from the favorites list.', 'In an empty meal the “Same foods as the previous meal” option appears once, then disappears.', 'The name field suggests names you used before (like Breakfast and Lunch).']] },
    { id: 'training', icon: '🏋️',
      ar: ['خطة التدريب', ['اختر نظامًا جاهزًا (PPL، Upper/Lower، Full Body، Bro Split وغيرها) أو CUSTOM لتقسيمة خاصة.', 'عدّل اسم اليوم والعضلات، وأضف التمارين بزر «+ تمرين» بالمجموعات والعدّات.', 'يمكن نسخ خطة الشهر السابق، ولكل شهر خطته.']],
      en: ['Training plan', ['Pick a ready-made split (PPL, Upper/Lower, Full Body, Bro Split and more) or CUSTOM for your own.', 'Edit the day name and muscles, and add exercises with “+ Exercise” (sets and reps).', 'You can copy the previous month’s plan; every month has its own.']] },
    { id: 'injuries', icon: '🩹',
      ar: ['الإصابات', ['من نافذة العميل: «هل لدى العميل إصابة؟» ثم أضف إصابة من قائمة تضم 99 إصابة شائعة في 13 منطقة، أو اكتب إصابة غير مدرجة.', 'حدد الجهة وتاريخ الإصابة والشفاء (اختياري). «تم الشفاء» تنقلها إلى سجل الشفاء وتحتفظ بها.', 'النقطة الحمراء بجانب التحليل وخطة المأكولات تفتح قائمة إصابات الشهر.']],
      en: ['Injuries', ['In the client dialog: “Does the client have an injury?” then add one from a list of 99 common injuries in 13 regions, or type one that is not listed.', 'Set the side and the injury / healed dates (optional). “Mark healed” moves it to the healed history and keeps it.', 'The red dot beside Analysis and Food plan opens the month’s injuries.']] },
    { id: 'print', icon: '🖨️',
      ar: ['الطباعة والتقارير', ['أزرار «طباعة» في ملخص الشهر، والتحليل، وسجل التقدم، وخطة المأكولات، والتدريب، وجداول الوجبات.', 'يُنشأ تقرير A4 بدون عناصر الشاشة، باسم العميل والكابتن والتاريخ. اختر «حفظ كـ PDF» من نافذة الطباعة.']],
      en: ['Printing and reports', ['“Print” buttons in Month summary, Analysis, Progress, Food plan, Training and the meal schedules.', 'An A4 report is produced without screen elements, with the client, coach and date. Choose “Save as PDF” in the print dialog.']] },
    { id: 'settings', icon: '⚙️',
      ar: ['الإعدادات', ['الملف الشخصي: الاسم والهاتف. الحساب: تغيير البريد. الأمان: تغيير كلمة المرور (بعد إدخال الحالية). التواصل: حساباتك الاجتماعية.', 'المظهر: عربي/English وفاتح/داكن. تسجيل الخروج في آخر القائمة.', 'المسؤول يعيّن كلمة مرور جديدة للمدرب من لوحة الإدارة؛ لا أحد يستطيع قراءة كلمة مرور موجودة.']],
      en: ['Settings', ['Profile: name and phone. Account: change email. Security: change password (after entering the current one). Social: your accounts.', 'Appearance: Arabic/English and light/dark. Logout is at the end of the list.', 'The admin sets a new password for a trainer from the admin panel; no one can read an existing password.']] }
  ];

  function html() {
    var l = lang() === 'en' ? 'en' : 'ar';
    return '<p class="hint">' + E(tt('guide_intro')) + '</p><div class="guide-list">' + TOPICS.map(function (tp, i) {
      var d = tp[l];
      return '<details class="guide-topic"' + (i === 0 ? ' open' : '') + '><summary><span aria-hidden="true">' + tp.icon + '</span> ' + E(d[0]) + '</summary>' +
        '<figure class="guide-shot"><div class="guide-ph">' + E(tt('guide_ph', { name: d[0] })) + '<code>assets/guide/' + tp.id + '.png</code></div>' +
          '<img hidden data-guide-img src="assets/guide/' + tp.id + '.png" alt="' + E(d[0]) + '"></figure>' +
        '<ol>' + d[1].map(function (st) { return '<li>' + E(st) + '</li>'; }).join('') + '</ol></details>';
    }).join('') + '</div>';
  }

  function init(root) {
    // show a screenshot only when its file really exists
    root.querySelectorAll('[data-guide-img]').forEach(function (img) {
      img.addEventListener('load', function () {
        img.hidden = false;
        var ph = img.parentNode.querySelector('.guide-ph');
        if (ph) ph.hidden = true;
      });
    });
  }

  if (window.appSettings && window.appSettings.registerSection) {
    window.appSettings.registerSection({ id: 'guide', order: 60, label: 'guide_title', icon: '📖', authOnly: true, html: html, init: init });
  }

  if (window.appSettings && window.appSettings.extend) {
    window.appSettings.extend({
      ar: { guide_title: 'كتالوج فهم الموقع', guide_intro: 'شرح مختصر لاستخدام النظام خطوة بخطوة. افتح أي موضوع.', guide_ph: 'مكان لقطة شاشة: {name}' },
      en: { guide_title: 'Site guide', guide_intro: 'A short step-by-step explanation of the system. Open any topic.', guide_ph: 'Screenshot placeholder: {name}' }
    });
  }
})();
