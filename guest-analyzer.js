
(function () {
  'use strict';
  var mounted = false;
  var A = window.InbodyAnalysis;
  var $ = function (id) { return document.getElementById(id); };
  var tr = function (key, vars) { return window.t ? window.t(key, vars) : key; };
  var esc = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]);
    });
  };
  function mount() {
    if (mounted || !document.body.dataset.guestAllowed || !A) return;
    mounted = true;
    var app = document.createElement('main');
    app.id = 'guestAnalyzerApp';
    app.innerHTML = `
      <header class="ga-top">
        <div><div class="ga-brand">Nutrition PT Assistant</div>
          <p class="ga-sub">حلّل قياسات InBody وافهم مؤشرات جسمك — مجانًا وبدون إنشاء حساب.</p>
        </div>
        <a class="ga-login" href="login.html">دخول المدربين</a>
      </header>
      <section class="ga-card">
        <h2>تحليل InBody مجاني</h2>
        <p class="ga-note">أدخل بيانات القياس للحصول على قراءة للمؤشرات الأساسية. بياناتك لا تُحفظ ولا تُرسل إلى قاعدة بيانات الموقع.</p>
        <form id="gaForm">
          <div class="ga-grid">
            <label>العمر (سنة)<input name="age" type="number" min="1" max="120" required placeholder="مثال: 25"></label>
            <label>النوع<select name="gender" required><option value="">اختر</option><option value="male">ذكر</option><option value="female">أنثى</option></select></label>
            <label>الطول (سم)<input name="height" type="number" min="50" max="250" step="0.1" required placeholder="175"></label>
            <label>الوزن (كجم)<input name="weight" type="number" min="20" max="300" step="0.1" required placeholder="80"></label>
            <label>نسبة الدهون (%)<input name="body_fat" type="number" min="1" max="70" step="0.1" required placeholder="22"></label>
            <label>كتلة العضلات (كجم)<input name="muscle_mass" type="number" min="1" max="150" step="0.1" required placeholder="35"></label>
            <label>مياه الجسم (%)<input name="body_water" type="number" min="1" max="100" step="0.1" required placeholder="55"></label>
            <label>معدل الحرق BMR (kcal)<input name="bmr" type="number" min="500" max="5000" step="1" placeholder="اختياري"></label>
            <label>الدهون الحشوية (اختياري)<input name="visceral_fat" type="number" min="1" max="30" step="1" placeholder="مثال: 8"></label>
            <label>هدفك<select name="goal"><option value="lose">خسارة الدهون</option><option value="maintain" selected>المحافظة</option><option value="gain">زيادة الوزن</option></select></label>
          </div>
          <div class="ga-actions"><button class="ga-primary" type="submit">حلّل القياسات</button><button class="ga-clear" id="gaClear" type="reset">مسح البيانات</button></div>
          <div class="ga-error" id="gaError" role="alert"></div>
        </form>
      </section>
      <section class="ga-card ga-results" id="gaResults" hidden aria-live="polite">
        <div class="ga-results-head"><h2>نتيجة التحليل</h2><span class="ga-status" id="gaStatus"></span></div>
        <div class="ga-metrics" id="gaMetrics"></div>
        <h3>ملاحظات التحليل</h3><ul class="ga-findings" id="gaFindings"></ul>
        <p class="ga-disclaimer">النتيجة تقديرية وتعتمد على دقة القياسات والجهاز المستخدم. هذه الأداة للمعلومات العامة وليست تشخيصًا طبيًا أو بديلًا عن مختص.</p>
      </section>
      <footer class="ga-footer">Nutrition PT Assistant · Public Analyzer</footer>`;
    var oldMain = document.querySelector('body > main.container');
    if (oldMain) oldMain.hidden = true;
    document.body.appendChild(app);

    $('gaForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      $('gaError').textContent = '';
      var fd = new FormData(ev.currentTarget);
      var rec = {};
      ['age','height','weight','body_fat','muscle_mass','body_water','bmr','visceral_fat'].forEach(function (k) {
        var raw = fd.get(k);
        rec[k] = raw === '' || raw == null ? null : Number(raw);
      });
      rec.gender = fd.get('gender');
      rec.goal = fd.get('goal');
      rec.measured_at = new Date().toISOString().slice(0,10);
      rec.activity = 1.4;
      if (!rec.age || !rec.height || !rec.weight || !rec.body_fat || !rec.muscle_mass || !rec.body_water || !rec.gender) {
        $('gaError').textContent = 'راجع البيانات المطلوبة وأدخل قيمًا صحيحة.';
        return;
      }
      if (Object.keys(rec).some(function (k) { return typeof rec[k] === 'number' && rec[k] !== null && !isFinite(rec[k]); })) {
        $('gaError').textContent = 'تأكد أن كل الأرقام صحيحة.';
        return;
      }
      var result = A.assess(rec);
      var d = result.rec;
      var metrics = [
        ['الوزن', d.weight.toFixed(1), 'كجم'],
        ['BMI', d.bmi.toFixed(1), ''],
        ['نسبة الدهون', d.bf.toFixed(1), '%'],
        ['كتلة الدهون', result.fatMass.toFixed(1), 'كجم'],
        ['الكتلة الخالية من الدهون', result.leanMass.toFixed(1), 'كجم'],
        ['كتلة العضلات', d.muscle.toFixed(1), 'كجم'],
        ['مياه الجسم', d.waterPct.toFixed(1), '%'],
        ['BMR', Math.round(d.bmr), 'kcal'],
        ['الوزن الصحي التقديري', result.range ? result.range.min.toFixed(1)+' – '+result.range.max.toFixed(1) : '—', 'كجم']
      ];
      $('gaMetrics').innerHTML = metrics.map(function (m) {
        return '<div class="ga-metric"><small>'+esc(m[0])+'</small><strong>'+esc(m[1])+'</strong><em>'+esc(m[2])+'</em></div>';
      }).join('');
      var status = {good:'مؤشرات جيدة',watch:'يحتاج متابعة',bad:'يحتاج اهتمام',none:'بيانات غير كافية'};
      $('gaStatus').textContent = status[result.overall] || status.none;
      var notes = (result.findings || []).map(function (f) {
        var txt = A.text(f, tr);
        return txt || '';
      }).filter(Boolean);
      if (result.goalNote) notes.push(A.text(result.goalNote, tr));
      (result.warns || []).forEach(function (w) { notes.push(A.text(w, tr)); });
      $('gaFindings').innerHTML = notes.length ? notes.map(function (x) { return '<li>'+esc(x)+'</li>'; }).join('') : '<li>لا توجد ملاحظات إضافية.</li>';
      $('gaResults').hidden = false;
      $('gaResults').scrollIntoView({behavior:'smooth',block:'start'});
    });
    $('gaClear').addEventListener('click', function () {
      $('gaResults').hidden = true;
      $('gaError').textContent = '';
    });
  }
  window.addEventListener('guest:ready', mount);
  if (document.readyState !== 'loading' && document.body.dataset.guestAllowed) {
    // auth.js emits guest:ready after resolving session; do not mount early.
  }
})();
