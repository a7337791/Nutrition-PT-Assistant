/*
  settings.js — shared by login.html, index.html and admin.html.
  Loaded in <head> BEFORE every other script so that:
    - the saved theme / language are applied before the first paint,
    - window.t() and window.appSettings exist for auth.js, script.js, admin.js, login.js.

  Storage: localStorage ("app.theme", "app.lang") — per device, no database changes.
  Language changes fire  window "lang:changed"  so pages can re-render dynamic content.
  Static HTML text is translated through  data-i18n / data-i18n-ph / data-i18n-aria.
*/
(function () {
  'use strict';

  var KEY_THEME = 'app.theme';
  var KEY_LANG = 'app.lang';
  var LANGS = ['ar', 'en'];
  var THEMES = ['light', 'dark'];

  var DICT = {
    ar: {
      /* ---- settings ---- */
      settings: 'الإعدادات',
      appearance: 'المظهر',
      theme_light: 'فاتح',
      theme_dark: 'داكن',
      language: 'اللغة',
      close: 'إغلاق',
      settings_hint: 'يتم حفظ الإعدادات على هذا الجهاز فقط.',

      /* ---- common ---- */
      loading: 'جاري التحميل...',
      saving: 'جاري الحفظ...',
      deleting: 'جاري الحذف...',
      updating: 'جاري التحديث...',
      edit: 'تعديل',
      delete: 'حذف',
      cancel: 'إلغاء',
      add: 'إضافة',
      kcal: 'kcal',
      err_generic: 'حدث خطأ غير متوقع.',

      /* ---- index: static ---- */
      hero_sub: 'أداة عملية للمدرب لبناء الأنظمة الغذائية ومتابعة عملاء الـPT بدون ورق وحسابات متكررة.',
      clients: 'العملاء',
      add_client_btn: '+ عميل',
      search_ph: 'ابحث باسم العميل أو الهاتف...',
      pick_client_title: 'ابدأ باختيار عميل',
      step1_t: 'أضف عميلًا',
      step1_p: 'الاسم والهاتف والهدف من زر «+ عميل».',
      step2_t: 'سجّل الـInBody',
      step2_p: 'أدخل القياسات ليحسب التطبيق احتياجه.',
      step3_t: 'ابنِ الخطة',
      step3_p: 'وجبات وتمارين ومتابعة شهرية في مكان واحد.',
      pick_client_text: 'أضف عميلًا ثم سجل الـInBody وابنِ له خطة غذائية من نفس المكان.',
      inbody_title: 'تحليل الجسم (InBody)',
      inbody_hint: 'القيم المدخلة مأخوذة من جهاز الـInBody.',
      age: 'العمر',
      gender: 'الجنس',
      choose: 'اختر',
      male: 'ذكر',
      female: 'أنثى',
      height: 'الطول (سم)',
      weight: 'الوزن (كجم)',
      body_fat: 'دهون الجسم %',
      muscle_mass: 'كتلة العضلات (كجم)',
      body_water: 'مياه الجسم %',
      activity: 'النشاط',
      act_1_2: 'قليل جدًا',
      act_1_375: 'خفيف',
      act_1_55: 'متوسط',
      act_1_725: 'عالي',
      act_1_9: 'عالي جدًا',
      goal: 'الهدف',
      goal_lose: 'خسارة الدهون',
      goal_maintain: 'المحافظة',
      goal_gain: 'زيادة الوزن/العضلات',
      measured_at: 'تاريخ القياس',
      save_inbody: 'حفظ التحليل وحساب الاحتياجات',
      clear: 'مسح',
      progress_title: 'سجل التقدم',
      plan_builder: 'بناء الخطة الغذائية',
      plan_notice: 'القيم الغذائية لكل 100 جم ومصدرها USDA FoodData Central. راجعها قبل الاستخدام المهني.',
      plan_name: 'اسم الخطة',
      target_calories: 'السعرات المستهدفة',
      target_protein: 'البروتين (g)',
      target_carbs: 'الكارب (g)',
      target_fat: 'الدهون (g)',
      plan_status: 'حالة الخطة',
      status_draft: 'مسودة',
      status_active: 'نشطة',
      status_archived: 'مؤرشفة',
      trainer_notes: 'ملاحظات المدرب',
      add_meal: '+ إضافة وجبة',
      save_plan: 'حفظ الخطة',
      apply_inbody: 'ملء من آخر InBody',
      targets_from_inbody: 'تم ملء الأهداف تلقائيًا من قياس InBody بتاريخ {date}.',
      no_inbody_for_targets: 'لا يوجد قياس InBody لهذا العميل بعد.',
      targets_applied: 'تم ملء الأهداف من آخر قياس InBody.',
      full_name: 'الاسم الكامل',
      phone: 'الهاتف',
      unspecified: 'غير محدد',
      birth_date: 'تاريخ الميلاد',
      notes_optional: 'ملاحظات (اختياري)',
      save_client: 'حفظ العميل',
      dialog_add_client: 'إضافة عميل',
      dialog_edit_client: 'تعديل العميل',

      /* ---- index: dynamic ---- */
      no_phone: 'بدون هاتف',
      no_clients: 'لا يوجد عملاء بعد.',
      no_results: 'لا توجد نتائج مطابقة.',
      client_meta_default: 'بيانات العميل',
      mode_new: 'قياس جديد',
      mode_new_from_last: 'قياس جديد (مبني على آخر قياس)',
      mode_edit: 'تعديل قياس بتاريخ {date}',
      m_tdee: 'TDEE',
      m_calories: 'السعرات',
      m_protein: 'البروتين',
      m_carbs: 'الكارب',
      m_fat: 'الدهون',
      th_date: 'التاريخ',
      th_weight: 'الوزن (كجم)',
      th_fat: 'الدهون',
      th_muscle: 'العضلات (كجم)',
      th_water: 'المياه',
      th_goal: 'الهدف',
      no_records: 'لا توجد قياسات محفوظة لهذا العميل.',
      select_record: 'تحديد القياس',
      select_all: 'تحديد كل القياسات',
      selected_count: 'المحدد: {n}',
      delete_selected: 'حذف المحدد',
      clear_selection: 'إلغاء التحديد',
      confirm_delete_record: 'حذف هذا القياس نهائيًا؟ لا يمكن التراجع عن ذلك.',
      confirm_delete_records: 'حذف {n} قياسات نهائيًا؟ لا يمكن التراجع عن ذلك.',
      record_deleted: 'تم حذف القياس.',
      records_deleted: 'تم حذف {n} قياسات.',
      err_delete_none: 'لم يتم حذف أي قياس. قد لا تملك الصلاحية.',
      no_meals: 'لم تضف وجبات. اضغط «إضافة وجبة».',
      meal_n: 'وجبة {n}',
      meal_name_aria: 'اسم الوجبة',
      remove_meal: 'حذف الوجبة',
      remove_item_aria: 'حذف الصنف',
      grams_aria: 'الجرامات',
      default_plan_title: 'خطة غذائية',
      food_categories: 'تصنيفات الطعام',
      food_search_ph: 'ابحث عن طعام بالاسم...',
      pick_category_hint: 'اختر تصنيفًا لعرض الأطعمة، أو ابحث بالاسم.',
      no_foods: 'لا توجد أطعمة مطابقة.',
      picked_none: 'لم تختر طعامًا بعد',
      grams_ph: 'جرام',
      grams_input_aria: 'الكمية بالجرام',
      foods_source: 'القيم لكل 100 جم — المصدر: USDA FoodData Central.',
      cat_protein: 'بروتين',
      cat_carbs: 'نشويات',
      cat_fats: 'دهون',
      cat_dairy: 'ألبان',
      cat_legumes: 'بقوليات',
      cat_vegetables: 'خضروات',
      cat_fruits: 'فواكه',
      cat_other: 'أخرى',

      cat_seeds: 'بذور',

      /* ---- tabs / progress indicators / meal planner ---- */
      tabs_aria: 'أقسام العميل',
      tab_plan: 'الخطة الغذائية',
      tab_daily: 'الوجبات اليومية',
      tab_weekly: 'الوجبات الأسبوعية',
      tab_monthly: 'الوجبات الشهرية',
      tab_progress: 'سجل التقدم',
      new_measurement: '+ قياس جديد',

      st_good: 'جيد / تحسن',
      st_watch: 'ثابت / يحتاج متابعة',
      st_bad: 'تراجع / يحتاج تدخل',
      st_none: 'لا توجد مقارنة',
      overall_good: 'الحالة العامة جيدة: المؤشرات الأساسية تسير في اتجاه هدف العميل ({goal}).',
      overall_watch: 'الحالة العامة تحتاج متابعة: لا يوجد تغيّر واضح مقارنة بالقياس السابق.',
      overall_bad: 'الحالة العامة تحتاج تدخل: أحد المؤشرات الأساسية يسير عكس هدف العميل ({goal}).',
      overall_none: 'سجّل قياسًا ثانيًا لبدء المقارنة بين القياسات.',
      ind_weight: 'الوزن',
      ind_fat: 'دهون الجسم',
      ind_muscle: 'الكتلة العضلية',
      ind_water: 'مياه الجسم',
      ind_bmr: 'معدل الحرق BMR',
      ind_calories: 'السعرات المستهدفة',
      since_date: 'منذ {date}',
      since_first: 'منذ أول قياس: {v}',
      one_record_only: 'قياس واحد فقط — لا توجد مقارنة بعد',
      cal_no_plan: 'لم تُبنَ خطة غذائية للمقارنة بالهدف.',
      cal_plan_vs_target: 'الخطة: {plan} kcal مقابل الهدف: {target} kcal',

      mp_hint_daily: 'أضف الوجبات لكل يوم مباشرة. اختر عدد الأيام وعدد الوجبات في اليوم.',
      mp_hint_weekly: 'حدد عدد الأسابيع، وسيُنشأ لكل أسبوع 7 أيام تضيف لكل يوم منها وجباته.',
      mp_hint_monthly: 'حدد المدة بالشهور (30 يومًا لكل شهر) وستُنشأ الأيام تلقائيًا، ثم أضف الوجبات لكل يوم.',
      mp_schedule_aria: 'اختيار الجدول',
      mp_new_schedule: '+ جدول جديد',
      mp_delete_schedule: 'حذف الجدول',
      mp_confirm_delete_schedule: 'حذف الجدول «{title}» بكل وجباته نهائيًا؟ لا يمكن التراجع عن ذلك.',
      mp_schedule_deleted: 'تم حذف الجدول.',
      mp_sched_name: 'اسم الجدول',
      mp_default_title_daily: 'جدول وجبات يومي',
      mp_default_title_weekly: 'جدول وجبات أسبوعي',
      mp_default_title_monthly: 'جدول وجبات شهري',
      mp_len_daily: 'عدد الأيام',
      mp_len_weekly: 'عدد الأسابيع',
      mp_len_monthly: 'المدة بالشهور',
      mp_per_day: 'عدد الوجبات في اليوم',
      mp_start_date: 'تاريخ البداية (اختياري)',
      mp_create_btn: 'إنشاء الجدول',
      mp_creating: 'جاري الإنشاء...',
      mp_created: 'تم إنشاء الجدول.',
      mp_err_range: 'أدخل رقمًا صحيحًا بين {min} و{max}.',
      mp_err_schema: 'جداول قسم الوجبات غير موجودة في قاعدة البيانات. شغّل ملف schema.sql المحدّث كاملًا من SQL Editor ثم أعد تحميل الصفحة.',
      mp_stat_days: '{n} يوم',
      mp_stat_meals: '{a} / {b} وجبة مكتملة',
      mp_stat_avg: 'متوسط اليوم: {n} kcal',
      mp_week_days: 'الأيام {a}–{b}',
      mp_add_meal: '+ وجبة',
      mp_no_meals_day: 'لا توجد وجبات في هذا اليوم.',
      mp_empty_meal: 'فارغة — اضغط للإضافة',
      mp_new_meal: 'وجبة جديدة',
      mp_meal_details: 'تفاصيل الوجبة',
      mp_meal_name: 'اسم الوجبة',
      mp_meal_notes: 'ملاحظات (اختياري)',
      mp_no_items: 'لم تضف أصنافًا بعد. اختر تصنيفًا ثم أضف الأطعمة.',
      mp_save_meal: 'حفظ الوجبة',
      mp_meal_saved: 'تم حفظ الوجبة.',
      mp_meal_deleted: 'تم حذف الوجبة.',
      mp_confirm_delete_meal: 'حذف هذه الوجبة نهائيًا؟',
      err_save_none: 'لم يتم الحفظ. قد لا تملك الصلاحية.',
      ordinals: 'الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر',
      day_ord: 'اليوم {o}',
      day_n: 'اليوم {n}',
      week_ord: 'الأسبوع {o}',
      week_n: 'الأسبوع {n}',

      /* ---- index: messages ---- */
      err_bmr: 'يجب إدخال قيمة BMR صحيحة.',
      err_activity: 'يجب اختيار مستوى النشاط.',
      err_weight: 'يجب إدخال الوزن.',
      err_pick_client: 'اختر عميلًا أولًا.',
      inbody_saved: 'تم حفظ تحليل الـInBody وحساب الاحتياجات.',
      err_pick_food: 'اختر طعامًا أولًا.',
      err_grams: 'أدخل كمية صحيحة بالجرام.',
      err_trainer: 'لم يتم تحميل بيانات المدرب. أعد تسجيل الدخول.',
      plan_saved: 'تم حفظ الخطة الغذائية بنجاح.',
      err_client_name: 'اكتب اسم العميل.',
      client_updated: 'تم تحديث بيانات العميل بنجاح.',
      client_added: 'تمت إضافة العميل «{name}» بنجاح.',
      confirm_delete_client: 'حذف العميل سيحذف قياسات الـInBody والخطط الغذائية المرتبطة به. هل أنت متأكد؟',
      client_deleted: 'تم حذف العميل.',
      err_user_load: 'لم يتم تحميل بيانات المستخدم.',

      /* ---- auth bar / auth.js ---- */
      role_admin_sys: 'مسؤول النظام',
      role_trainer_bar: 'مدرب PT',
      role_trainer: 'مدرب',
      role_admin: 'مسؤول',
      admin_panel: 'لوحة الإدارة',
      logout: 'تسجيل الخروج',
      retry: 'إعادة المحاولة',
      err_profile_missing: 'لم يتم العثور على ملف المستخدم في قاعدة البيانات.',
      err_inactive: 'هذا الحساب غير مفعل حاليًا. تواصل مع المسؤول.',
      err_admin_only: 'هذه الصفحة مخصصة للمسؤول فقط.',
      err_session_check: 'تعذر التحقق من الجلسة. تحقق من الاتصال بالإنترنت.',
      err_profile_load: 'تعذر تحميل بيانات الحساب. تحقق من الاتصال ثم أعد المحاولة.',

      /* ---- login ---- */
      login_title: 'دخول المدرب | Nutrition PT Assistant',
      login_h1: 'تسجيل دخول المدرب',
      login_sub: 'هذا النظام مخصص للحسابات التي ينشئها مسؤول النظام.',
      email: 'البريد الإلكتروني',
      password: 'كلمة المرور',
      login_btn: 'دخول',
      logging_in: 'جاري الدخول...',
      err_login_invalid: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
      err_email_unconfirmed: 'البريد الإلكتروني غير مؤكد. تواصل مع المسؤول.',
      err_network: 'تعذر الاتصال بالخادم. تحقق من الإنترنت.',
      err_rate: 'محاولات كثيرة. انتظر قليلًا ثم أعد المحاولة.',
      err_login_generic: 'تعذر تسجيل الدخول.',
      err_no_service: 'تعذر الاتصال بخدمة الدخول. راجع config.js وتأكد من الاتصال بالإنترنت.',
      err_enter_creds: 'أدخل البريد الإلكتروني وكلمة المرور.',
      err_no_session: 'تعذر إنشاء جلسة الدخول.',

      /* ---- admin ---- */
      admin_title: 'إدارة المدربين | Nutrition PT Assistant',
      admin_h1: 'إدارة المدربين',
      admin_sub: 'أنشئ حسابات المدربين وتحكم في تفعيلها. هذا النظام لا يدير مدفوعات أو اشتراكات الجيم.',
      back_to: 'العودة إلى',
      add_trainer: 'إضافة مدرب',
      trainer_name: 'اسم المدرب',
      email_short: 'البريد',
      create_account: 'إنشاء الحساب',
      creating: 'جاري الإنشاء...',
      trainers: 'المدربون',
      refresh: '↻ تحديث',
      th_name: 'الاسم',
      th_email: 'البريد',
      th_role: 'الدور',
      th_status: 'الحالة',
      th_created: 'الإنشاء',
      th_action: 'إجراء',
      no_name: 'بدون اسم',
      status_on: 'مفعل',
      status_off: 'متوقف',
      admin_account: 'حساب مسؤول',
      deactivate: 'إيقاف',
      activate: 'تفعيل',
      no_trainers: 'لا يوجد مدربون حاليًا.',
      err_load_trainers: 'تعذر تحميل المدربين.',
      err_supabase: 'Supabase غير مضبوط في config.js',
      err_session_expired: 'انتهت الجلسة. يرجى تسجيل الدخول مرة أخرى.',
      err_op_failed: 'فشل تنفيذ العملية ({status}).',
      err_name_email_req: 'الاسم والبريد الإلكتروني مطلوبان.',
      err_pass_min: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.',
      trainer_created: 'تم إنشاء حساب المدرب بنجاح ✅',
      err_create: 'فشل إنشاء الحساب.',
      err_user_missing: 'المستخدم غير موجود.',
      trainer_disabled: 'تم إيقاف المدرب.',
      trainer_enabled: 'تم تفعيل المدرب.',
      confirm_delete_trainer: 'حذف حساب المدرب؟ سيتم حذف عملائه وبياناتهم المرتبطة.',
      trainer_deleted: 'تم حذف حساب المدرب.',
      err_op: 'فشل تنفيذ العملية.'
    },

    en: {
      settings: 'Settings',
      appearance: 'Appearance',
      theme_light: 'Light',
      theme_dark: 'Dark',
      language: 'Language',
      close: 'Close',
      settings_hint: 'Settings are saved on this device only.',

      loading: 'Loading...',
      saving: 'Saving...',
      deleting: 'Deleting...',
      updating: 'Updating...',
      edit: 'Edit',
      delete: 'Delete',
      cancel: 'Cancel',
      add: 'Add',
      kcal: 'kcal',
      err_generic: 'An unexpected error occurred.',

      hero_sub: 'A practical tool for trainers to build meal plans and follow PT clients without paperwork or repeated calculations.',
      clients: 'Clients',
      add_client_btn: '+ Client',
      search_ph: 'Search by client name or phone...',
      pick_client_title: 'Start by selecting a client',
      step1_t: 'Add a client',
      step1_p: 'Name, phone and goal from the "+ Client" button.',
      step2_t: 'Record the InBody',
      step2_p: 'Enter the measurements and the app works out their needs.',
      step3_t: 'Build the plan',
      step3_p: 'Meals, training and monthly follow-up in one place.',
      pick_client_text: 'Add a client, record their InBody, and build a meal plan from the same place.',
      inbody_title: 'Body analysis (InBody)',
      inbody_hint: 'Values are taken from the InBody device.',
      age: 'Age',
      gender: 'Gender',
      choose: 'Select',
      male: 'Male',
      female: 'Female',
      height: 'Height (cm)',
      weight: 'Weight (kg)',
      body_fat: 'Body fat %',
      muscle_mass: 'Muscle mass (kg)',
      body_water: 'Body water %',
      activity: 'Activity',
      act_1_2: 'Sedentary',
      act_1_375: 'Light',
      act_1_55: 'Moderate',
      act_1_725: 'High',
      act_1_9: 'Very high',
      goal: 'Goal',
      goal_lose: 'Fat loss',
      goal_maintain: 'Maintenance',
      goal_gain: 'Weight / muscle gain',
      measured_at: 'Measurement date',
      save_inbody: 'Save analysis & calculate needs',
      clear: 'Clear',
      progress_title: 'Progress history',
      plan_builder: 'Meal plan builder',
      plan_notice: 'Nutrition values are per 100 g, sourced from USDA FoodData Central. Review them before professional use.',
      plan_name: 'Plan name',
      target_calories: 'Target calories',
      target_protein: 'Protein (g)',
      target_carbs: 'Carbs (g)',
      target_fat: 'Fat (g)',
      plan_status: 'Plan status',
      status_draft: 'Draft',
      status_active: 'Active',
      status_archived: 'Archived',
      trainer_notes: 'Trainer notes',
      add_meal: '+ Add meal',
      save_plan: 'Save plan',
      apply_inbody: 'Fill from latest InBody',
      targets_from_inbody: 'Targets were filled automatically from the InBody measurement of {date}.',
      no_inbody_for_targets: 'This client has no InBody measurement yet.',
      targets_applied: 'Targets filled from the latest InBody measurement.',
      full_name: 'Full name',
      phone: 'Phone',
      unspecified: 'Unspecified',
      birth_date: 'Date of birth',
      notes_optional: 'Notes (optional)',
      save_client: 'Save client',
      dialog_add_client: 'Add client',
      dialog_edit_client: 'Edit client',

      no_phone: 'No phone',
      no_clients: 'No clients yet.',
      no_results: 'No matching results.',
      client_meta_default: 'Client details',
      mode_new: 'New measurement',
      mode_new_from_last: 'New measurement (based on the last one)',
      mode_edit: 'Editing measurement of {date}',
      m_tdee: 'TDEE',
      m_calories: 'Calories',
      m_protein: 'Protein',
      m_carbs: 'Carbs',
      m_fat: 'Fat',
      th_date: 'Date',
      th_weight: 'Weight (kg)',
      th_fat: 'Body fat',
      th_muscle: 'Muscle (kg)',
      th_water: 'Water',
      th_goal: 'Goal',
      no_records: 'No saved measurements for this client.',
      select_record: 'Select measurement',
      select_all: 'Select all measurements',
      selected_count: 'Selected: {n}',
      delete_selected: 'Delete selected',
      clear_selection: 'Clear selection',
      confirm_delete_record: 'Delete this measurement permanently? This cannot be undone.',
      confirm_delete_records: 'Delete {n} measurements permanently? This cannot be undone.',
      record_deleted: 'Measurement deleted.',
      records_deleted: '{n} measurements deleted.',
      err_delete_none: 'No measurement was deleted. You may not have permission.',
      no_meals: 'No meals yet. Click “Add meal”.',
      meal_n: 'Meal {n}',
      meal_name_aria: 'Meal name',
      remove_meal: 'Delete meal',
      remove_item_aria: 'Remove item',
      grams_aria: 'Grams',
      default_plan_title: 'Meal plan',
      food_categories: 'Food categories',
      food_search_ph: 'Search foods by name...',
      pick_category_hint: 'Choose a category to see its foods, or search by name.',
      no_foods: 'No matching foods.',
      picked_none: 'No food selected yet',
      grams_ph: 'grams',
      grams_input_aria: 'Amount in grams',
      foods_source: 'Values per 100 g — source: USDA FoodData Central.',
      cat_protein: 'Protein',
      cat_carbs: 'Carbs',
      cat_fats: 'Fats',
      cat_dairy: 'Dairy',
      cat_legumes: 'Legumes',
      cat_vegetables: 'Vegetables',
      cat_fruits: 'Fruits',
      cat_other: 'Other',

      cat_seeds: 'Seeds',

      /* ---- tabs / progress indicators / meal planner ---- */
      tabs_aria: 'Client sections',
      tab_plan: 'Meal plan',
      tab_daily: 'Daily meals',
      tab_weekly: 'Weekly meals',
      tab_monthly: 'Monthly meals',
      tab_progress: 'Progress',
      new_measurement: '+ New measurement',

      st_good: 'Good / improving',
      st_watch: 'Stable / needs follow-up',
      st_bad: 'Declining / needs intervention',
      st_none: 'Nothing to compare',
      overall_good: 'Overall good: the core indicators are moving toward the client goal ({goal}).',
      overall_watch: 'Overall needs follow-up: no clear change compared with the previous measurement.',
      overall_bad: 'Overall needs intervention: a core indicator is moving against the client goal ({goal}).',
      overall_none: 'Record a second measurement to start comparing.',
      ind_weight: 'Weight',
      ind_fat: 'Body fat',
      ind_muscle: 'Muscle mass',
      ind_water: 'Body water',
      ind_bmr: 'BMR',
      ind_calories: 'Calorie target',
      since_date: 'since {date}',
      since_first: 'Since first measurement: {v}',
      one_record_only: 'One measurement only — nothing to compare yet',
      cal_no_plan: 'No meal plan yet to compare with the target.',
      cal_plan_vs_target: 'Plan: {plan} kcal vs target: {target} kcal',

      mp_hint_daily: 'Add meals for each day directly. Choose the number of days and meals per day.',
      mp_hint_weekly: 'Choose the number of weeks; each week gets 7 days and you add meals to every day.',
      mp_hint_monthly: 'Choose the duration in months (30 days each); days are created automatically, then add meals to each day.',
      mp_schedule_aria: 'Select schedule',
      mp_new_schedule: '+ New schedule',
      mp_delete_schedule: 'Delete schedule',
      mp_confirm_delete_schedule: 'Permanently delete the schedule “{title}” and all its meals? This cannot be undone.',
      mp_schedule_deleted: 'Schedule deleted.',
      mp_sched_name: 'Schedule name',
      mp_default_title_daily: 'Daily meal schedule',
      mp_default_title_weekly: 'Weekly meal schedule',
      mp_default_title_monthly: 'Monthly meal schedule',
      mp_len_daily: 'Number of days',
      mp_len_weekly: 'Number of weeks',
      mp_len_monthly: 'Duration in months',
      mp_per_day: 'Meals per day',
      mp_start_date: 'Start date (optional)',
      mp_create_btn: 'Create schedule',
      mp_creating: 'Creating...',
      mp_created: 'Schedule created.',
      mp_err_range: 'Enter a whole number between {min} and {max}.',
      mp_err_schema: 'The meal planner tables are missing in the database. Run the updated schema.sql in full from the SQL Editor, then reload the page.',
      mp_stat_days: '{n} days',
      mp_stat_meals: '{a} / {b} meals completed',
      mp_stat_avg: 'Daily average: {n} kcal',
      mp_week_days: 'Days {a}–{b}',
      mp_add_meal: '+ Meal',
      mp_no_meals_day: 'No meals on this day.',
      mp_empty_meal: 'Empty — click to add',
      mp_new_meal: 'New meal',
      mp_meal_details: 'Meal details',
      mp_meal_name: 'Meal name',
      mp_meal_notes: 'Notes (optional)',
      mp_no_items: 'No foods added yet. Choose a category, then add foods.',
      mp_save_meal: 'Save meal',
      mp_meal_saved: 'Meal saved.',
      mp_meal_deleted: 'Meal deleted.',
      mp_confirm_delete_meal: 'Delete this meal permanently?',
      err_save_none: 'Nothing was saved. You may not have permission.',
      ordinals: '',
      day_ord: 'Day {o}',
      day_n: 'Day {n}',
      week_ord: 'Week {o}',
      week_n: 'Week {n}',

      err_bmr: 'Enter a valid BMR value.',
      err_activity: 'Select an activity level.',
      err_weight: 'Enter the weight.',
      err_pick_client: 'Select a client first.',
      inbody_saved: 'InBody analysis saved and needs calculated.',
      err_pick_food: 'Select a food first.',
      err_grams: 'Enter a valid amount in grams.',
      err_trainer: 'Trainer data was not loaded. Please sign in again.',
      plan_saved: 'Meal plan saved successfully.',
      err_client_name: 'Enter the client name.',
      client_updated: 'Client details updated successfully.',
      client_added: 'Client “{name}” was added successfully.',
      confirm_delete_client: 'Deleting the client also deletes their InBody records and meal plans. Are you sure?',
      client_deleted: 'Client deleted.',
      err_user_load: 'User data was not loaded.',

      role_admin_sys: 'System admin',
      role_trainer_bar: 'PT trainer',
      role_trainer: 'Trainer',
      role_admin: 'Admin',
      admin_panel: 'Admin panel',
      logout: 'Sign out',
      retry: 'Retry',
      err_profile_missing: 'The user profile was not found in the database.',
      err_inactive: 'This account is currently disabled. Contact the administrator.',
      err_admin_only: 'This page is for administrators only.',
      err_session_check: 'Could not verify the session. Check your internet connection.',
      err_profile_load: 'Could not load account data. Check your connection and try again.',

      login_title: 'Trainer sign in | Nutrition PT Assistant',
      login_h1: 'Trainer sign in',
      login_sub: 'This system is for accounts created by the system administrator.',
      email: 'Email',
      password: 'Password',
      login_btn: 'Sign in',
      logging_in: 'Signing in...',
      err_login_invalid: 'Incorrect email or password.',
      err_email_unconfirmed: 'The email is not confirmed. Contact the administrator.',
      err_network: 'Could not reach the server. Check your internet connection.',
      err_rate: 'Too many attempts. Wait a moment and try again.',
      err_login_generic: 'Could not sign in.',
      err_no_service: 'Could not reach the sign-in service. Check config.js and your connection.',
      err_enter_creds: 'Enter your email and password.',
      err_no_session: 'Could not create a sign-in session.',

      admin_title: 'Trainer management | Nutrition PT Assistant',
      admin_h1: 'Trainer management',
      admin_sub: 'Create trainer accounts and control their activation. This system does not manage gym payments or subscriptions.',
      back_to: 'Back to',
      add_trainer: 'Add trainer',
      trainer_name: 'Trainer name',
      email_short: 'Email',
      create_account: 'Create account',
      creating: 'Creating...',
      trainers: 'Trainers',
      refresh: '↻ Refresh',
      th_name: 'Name',
      th_email: 'Email',
      th_role: 'Role',
      th_status: 'Status',
      th_created: 'Created',
      th_action: 'Action',
      no_name: 'No name',
      status_on: 'Active',
      status_off: 'Disabled',
      admin_account: 'Admin account',
      deactivate: 'Disable',
      activate: 'Enable',
      no_trainers: 'No trainers yet.',
      err_load_trainers: 'Could not load trainers.',
      err_supabase: 'Supabase is not configured in config.js',
      err_session_expired: 'Session expired. Please sign in again.',
      err_op_failed: 'Operation failed ({status}).',
      err_name_email_req: 'Name and email are required.',
      err_pass_min: 'Password must be at least 8 characters.',
      trainer_created: 'Trainer account created successfully ✅',
      err_create: 'Could not create the account.',
      err_user_missing: 'User not found.',
      trainer_disabled: 'Trainer disabled.',
      trainer_enabled: 'Trainer enabled.',
      confirm_delete_trainer: 'Delete this trainer account? Their clients and related data will be deleted.',
      trainer_deleted: 'Trainer account deleted.',
      err_op: 'Operation failed.'
    }
  };

  /* ---------- storage helpers ---------- */

  function read(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function write(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* ignore */ }
  }

  var lang = read(KEY_LANG);
  if (LANGS.indexOf(lang) === -1) lang = 'ar';

  var theme = read(KEY_THEME);
  if (THEMES.indexOf(theme) === -1) theme = 'dark';

  /* ---------- translation ---------- */

  function t(key, vars) {
    var text = (DICT[lang] || DICT.ar)[key];
    if (text === undefined) text = DICT.ar[key];
    if (text === undefined) return key;

    if (vars) {
      text = text.replace(/\{(\w+)\}/g, function (match, name) {
        return vars[name] !== undefined ? vars[name] : match;
      });
    }

    return text;
  }

  // Lets feature files (analysis.js, foods.js, print.js ...) register their own messages
  // instead of growing this file. Later registrations override earlier ones.
  function extend(messages) {
    Object.keys(messages || {}).forEach(function (code) {
      DICT[code] = DICT[code] || {};
      Object.keys(messages[code]).forEach(function (key) { DICT[code][key] = messages[code][key]; });
    });

    if (document.readyState !== 'loading') applyStatic(document);
  }

  function applyStatic(root) {
    var scope = root || document;

    scope.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.getAttribute('data-i18n'));
    });

    scope.querySelectorAll('[data-i18n-ph]').forEach(function (el) {
      el.setAttribute('placeholder', t(el.getAttribute('data-i18n-ph')));
    });

    scope.querySelectorAll('[data-i18n-aria]').forEach(function (el) {
      el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
    });
  }

  function applyDocumentAttrs() {
    var root = document.documentElement;
    root.setAttribute('lang', lang);
    root.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    root.setAttribute('data-theme', theme);
  }

  /* ---------- icons ---------- */

  var ICON_ATTRS = 'width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

  var GEAR =
    '<svg ' + ICON_ATTRS + '><circle cx="12" cy="12" r="3"/>' +
    '<path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';

  var SUN =
    '<svg ' + ICON_ATTRS + '><circle cx="12" cy="12" r="4"/>' +
    '<path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';

  var MOON =
    '<svg ' + ICON_ATTRS + '><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

  /* ---------- settings dialog ---------- */

  var dialog = null;
  var fab = null;

  function segButton(attr, value, pressed, html) {
    return '<button type="button" data-' + attr + '="' + value + '" aria-pressed="' + (pressed ? 'true' : 'false') + '">' + html + '</button>';
  }

  /* Sections are registered by other files (account.js, guide.js). Order: lower = higher in the list. */
  var sections = [];
  var activeSection = 'appearance';

  function registerSection(def) {
    sections = sections.filter(function (x) { return x.id !== def.id; });
    sections.push(def);
    sections.sort(function (a, b) { return (a.order || 50) - (b.order || 50); });
    if (dialog && dialog.open) renderDialog();
  }

  function visibleSections() {
    return sections.filter(function (x) { return !x.authOnly || !!window.currentProfile; });
  }

  function appearanceHTML() {
    return '' +
      '<div class="setting-row">' +
        '<span class="setting-label">' + t('appearance') + '</span>' +
        '<div class="seg" role="group" aria-label="' + t('appearance') + '">' +
          segButton('theme-set', 'light', theme === 'light', SUN + '<span>' + t('theme_light') + '</span>') +
          segButton('theme-set', 'dark', theme === 'dark', MOON + '<span>' + t('theme_dark') + '</span>') +
        '</div>' +
      '</div>' +
      '<div class="setting-row">' +
        '<span class="setting-label">' + t('language') + '</span>' +
        '<div class="seg" role="group" aria-label="' + t('language') + '">' +
          segButton('lang-set', 'ar', lang === 'ar', '<span lang="ar">العربية</span>') +
          segButton('lang-set', 'en', lang === 'en', '<span lang="en">English</span>') +
        '</div>' +
      '</div>' +
      '<p class="hint">' + t('settings_hint') + '</p>';
  }

  registerSection({ id: 'appearance', order: 50, label: 'settings_appearance', icon: '🎨', html: appearanceHTML });

  function renderDialog() {
    if (!dialog) return;

    var list = visibleSections();
    if (!list.some(function (x) { return x.id === activeSection; })) activeSection = list[0].id;
    var cur = list.filter(function (x) { return x.id === activeSection; })[0];

    var nav = list.map(function (x) {
      return '<button type="button" role="tab" class="settings-nav-btn' + (x.id === activeSection ? ' active' : '') + (x.danger ? ' danger' : '') +
        '" data-settings-section="' + x.id + '" aria-selected="' + (x.id === activeSection) + '">' +
        '<span aria-hidden="true">' + (x.icon || '•') + '</span><span>' + t(x.label) + '</span></button>';
    }).join('');

    dialog.innerHTML =
      '<div class="card dialog-card settings-card' + (list.length > 1 ? ' settings-wide' : '') + '">' +
        '<div class="section-head">' +
          '<h2>' + t('settings') + '</h2>' +
          '<button type="button" class="icon-button" data-settings-close aria-label="' + t('close') + '">×</button>' +
        '</div>' +
        '<div class="settings-layout">' +
          (list.length > 1 ? '<nav class="settings-nav" role="tablist" aria-label="' + t('settings') + '">' + nav + '</nav>' : '') +
          '<div class="settings-body" id="settingsBody" role="tabpanel">' + cur.html() + '</div>' +
        '</div>' +
      '</div>';

    if (cur.init) cur.init(dialog.querySelector('#settingsBody'));
  }

  function ensureDialog() {
    if (dialog) return dialog;

    dialog = document.createElement('dialog');
    dialog.id = 'settingsDialog';
    dialog.className = 'dialog';

    dialog.addEventListener('click', function (event) {
      if (event.target === dialog) {
        dialog.close();
        return;
      }

      var el = event.target.closest ? event.target : null;
      if (!el) return;

      if (el.closest('[data-settings-close]')) {
        dialog.close();
        return;
      }

      var sectionBtn = el.closest('[data-settings-section]');
      if (sectionBtn) {
        activeSection = sectionBtn.getAttribute('data-settings-section');
        renderDialog();
        var again2 = dialog.querySelector('[data-settings-section="' + activeSection + '"]');
        if (again2) again2.focus();
        return;
      }

      var themeBtn = el.closest('[data-theme-set]');
      if (themeBtn) {
        setTheme(themeBtn.getAttribute('data-theme-set'));
        var again = dialog.querySelector('[data-theme-set="' + theme + '"]');
        if (again) again.focus();
        return;
      }

      var langBtn = el.closest('[data-lang-set]');
      if (langBtn) {
        setLang(langBtn.getAttribute('data-lang-set'));
        var focusLang = dialog.querySelector('[data-lang-set="' + lang + '"]');
        if (focusLang) focusLang.focus();
      }
    });

    document.body.appendChild(dialog);
    renderDialog();

    return dialog;
  }

  function open(sectionId) {
    var d = ensureDialog();
    if (typeof sectionId === 'string') activeSection = sectionId;
    renderDialog();
    if (!d.open) d.showModal();
  }

  function close() {
    if (dialog && dialog.open) dialog.close();
  }

  /* ---------- setters ---------- */

  function setTheme(next) {
    if (THEMES.indexOf(next) === -1 || next === theme) return;

    theme = next;
    write(KEY_THEME, theme);
    document.documentElement.setAttribute('data-theme', theme);
    renderDialog();

    window.dispatchEvent(new CustomEvent('theme:changed', { detail: { theme: theme } }));
  }

  function setLang(next) {
    if (LANGS.indexOf(next) === -1 || next === lang) return;

    lang = next;
    write(KEY_LANG, lang);

    applyDocumentAttrs();
    applyStatic(document);
    updateFab();
    renderDialog();

    window.dispatchEvent(new CustomEvent('lang:changed', { detail: { lang: lang } }));
  }

  /* ---------- floating button (login page only; other pages use the top bar) ---------- */

  function updateFab() {
    if (!fab) return;
    fab.setAttribute('aria-label', t('settings'));
    fab.setAttribute('title', t('settings'));
  }

  function createFab() {
    if (fab || document.body.getAttribute('data-login-page') !== 'true') return;

    fab = document.createElement('button');
    fab.type = 'button';
    fab.className = 'settings-fab';
    fab.innerHTML = GEAR;
    fab.addEventListener('click', function () { open(); });

    document.body.appendChild(fab);
    updateFab();
  }

  /* ---------- boot ---------- */

  applyDocumentAttrs();

  window.t = t;

  window.appSettings = {
    open: open,
    close: close,
    refresh: function () { if (dialog && dialog.open) renderDialog(); },
    getLang: function () { return lang; },
    getTheme: function () { return theme; },
    setLang: setLang,
    setTheme: setTheme,
    extend: extend,
    registerSection: registerSection,
    gearIcon: GEAR
  };

  document.addEventListener('DOMContentLoaded', function () {
    applyStatic(document);
    createFab();
  });
})();
