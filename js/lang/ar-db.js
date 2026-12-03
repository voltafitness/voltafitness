 


























window.VOLTA_AR_DB = (function () {
  'use strict';

   
  var phrases = {
     
    'AI-Generated Meals': 'وجبات مولّدة بالذكاء الاصطناعي',
    'Regenerate Another Diet Plan': 'إعادة توليد خطة غذائية أخرى',
    'Generating…': 'جارٍ التوليد…',
    'More info': 'معلومات أكثر',
    'Log this meal': 'سجّل هذه الوجبة',
    'Logged': 'تم التسجيل',
    'Add to Meal Log': 'إضافة إلى سجل الوجبات',
    'Log Meal': 'تسجيل وجبة',
    "Today's Meal Log": 'سجل الوجبات اليومي',
    'AI Meal Scanner': 'ماسح الوجبات بالذكاء الاصطناعي',
    'Ingredients': 'المكونات',
    'Ingredients:': 'المكونات:',
    'Unknown meal': 'وجبة غير معروفة',
     
    'DIET PLAN': 'الخطة الغذائية',
    'WORKOUT PLAN': 'خطة التمرين',
    'KCAL / DAY': 'سعرة / يوم',
    'PROTEIN': 'بروتين',
    'CARBS': 'كارب',
    'FAT': 'دهون',
    'BREAKFAST': 'الفطور',
    'LUNCH': 'الغداء',
    'DINNER': 'العشاء',
    'SNACK': 'وجبة خفيفة',
    'WATER / DAY': 'لتر ماء / يوم',
    '2.5L WATER / DAY': 'الهدف اليومي من الماء: 2.5 لتر',
     
    'Top sport': 'الرياضة الأبرز',
    'Total sessions': 'إجمالي الجلسات',
    'Total minutes': 'إجمالي الدقائق',
    'Minutes this week': 'دقائق هذا الأسبوع',
    'Explore All Sports': 'استكشف جميع الرياضات',
    'Recommended': 'موصى به',
    'See More': 'عرض المزيد',
    'See more': 'عرض المزيد',
    'See Less': 'عرض أقل',
    'See less': 'عرض أقل',
    'more': 'المزيد',
     
    'kcal': 'سعرة',
    'kcal/day': 'سعرة/يوم',
    'min': 'د',
    'MIN': 'د',
    'KCAL': 'سعرة',
    'PROTEIN ': 'بروتين',
     
    'Energy level': 'مستوى الطاقة',
    'Drag to set your energy': 'اسحب لضبط طاقتك',
    'Morph my workout': 'حوّل تمريني',
    'Need to relax instead?': 'بحاجة للاسترخاء بدلاً من ذلك؟',
    'Start Meditation Session': 'ابدأ جلسة تأمل',
     
    'Check my recovery': 'افحص استشفائي',
    'Logged today — one session per day': 'تم التسجيل اليوم — جلسة واحدة يوميًا',
     
    'Light': 'فاتح',
    'Dark': 'داكن',
    'On': 'تشغيل',
    'Off': 'إيقاف',
    'Metric': 'متري',
    'Imperial': 'إمبراطوري',
    'English': 'الإنجليزية',
    'Male': 'ذكر',
    'Female': 'أنثى',
    'Lose weight': 'فقدان الوزن',
    'Build muscle': 'بناء العضلات',
    'Improve endurance': 'تحسين التحمل',
    'Stay healthy': 'الحفاظ على الصحة',
    'Improve flexibility': 'تحسين المرونة',
    'Sports performance': 'الأداء الرياضي',
    'Beginner': 'مبتدئ',
    'Intermediate': 'متوسط',
    'Advanced': 'متقدم',
    'None': 'لا يوجد',
    'Knees': 'الركبتان',
    'Lower back': 'أسفل الظهر',
    'Shoulders': 'الأكتاف',
    '1-2 days': '1-2 يوم',
    '3-4 days': '3-4 أيام',
    '5+ days': '5+ أيام',
    'Everyday': 'يومياً',
    '15 minutes': '15 دقيقة',
    '30 minutes': '30 دقيقة',
    '45 minutes': '45 دقيقة',
    'Home': 'المنزل',
    'Gym': 'صالة الجيم',
    'Outdoors': 'في الهواء الطلق',
    'Mixed': 'مختلط',
    '1 meal': 'وجبة واحدة',
    '2 meals': 'وجبتان',
    '3 meals': '3 وجبات',
    '3+ meals': 'أكثر من 3 وجبات',
    'Less than 5h': 'أقل من 5 ساعات',
    '5-6 hours': '5-6 ساعات',
    '7-8 hours': '7-8 ساعات',
    'More than 8h': 'أكثر من 8 ساعات',
    'Low': 'منخفض',
    'Moderate': 'متوسط',
    'High': 'مرتفع',
    'Very High': 'مرتفع جداً',
    'Vegetarian': 'نباتي (مع ألبان/بيض)',
    'Vegan': 'نباتي صرف',
    'Gluten-free': 'خالي من الجلوتين',
    'Keto': 'كيتو',
    'Halal': 'حلال',
    'Diabetes': 'السكري',
    'Hypertension': 'ضغط الدم',
    'Asthma': 'الربو',
    'Heart condition': 'حالة قلبية',
    'Rarely drink water': 'نادراً ما أشرب الماء',
    '1-2L per day': '1-2 لتر يومياً',
    '2-3L per day': '2-3 لتر يومياً',
    '3L+ per day': 'أكثر من 3 لتر يومياً',
    'Morning': 'الصباح',
    'Afternoon': 'بعد الظهر',
    'Evening': 'المساء',
    'Night': 'الليل',
    'Poor': 'ضعيف',
    'Average': 'متوسط',
    'Good': 'جيد',
    'Excellent': 'ممتاز',
    'Daily Workouts': 'التمارين اليومية',
    'Daily Exercise': 'التمرين اليومي',
    'How to perform': 'خطوات الأداء',
    'Coaching Tips': 'نصائح',
    'Workout Music': 'موسيقى التمرين',
    'My Spotify': 'قوائمي',
    'Favorite Spotify Playlists': 'قوائم Spotify المفضلة',
    'Tap photo to change picture': 'اضغط على الصورة لتغييرها',
    'Use initials': 'استخدام الأحرف الأولى',
     
    "Coach's Recommendation": 'توصية المدرب',
    "COACH'S RECOMMENDATION": 'توصية المدرب',
    'Based on your goal': 'بناءً على هدفك',
    'we recommend these sports:': 'نوصي بهذه الرياضات:'
  };

   
  var workouts = {
    'Push-Ups': 'تمرين الضغط',
    'Bench Press': 'ضغط الصدر بالبار',
    'Incline Dumbbell Press': 'ضغط مائل بالدمبل',
    'Dumbbell Fly': 'تفتيح بالدمبل',
    'Decline Push-Ups': 'ضغط هابط',
    'Cable Crossover': 'تفتيح بالكيبل',
    'Diamond Push-Ups': 'ضغط الماس',
    'Chest Dips': 'غطط الصدر',
    'Machine Chest Press': 'ضغط صدر بالجهاز',
    'Wide Push-Ups': 'ضغط واسع',
    'Incline Barbell Press': 'ضغط مائل بالبار',
    'Pec Deck Machine': 'جهاز تفتيح الصدر',
    'Explosive Push-Ups': 'ضغط انفجاري',
    'Dumbbell Pullover': 'بول أوفر بالدمبل',
    'Staggered Push-Ups': 'ضغط متدرج',
    'Pull-Ups': 'العقلة',
    'Bent-Over Barbell Rows': 'تجديف بالبار منحنيًا',
    'Dumbbell Rows': 'تجديف بالدمبل',
    'Lat Pulldown': 'سحب أمامي',
    'Seated Cable Row': 'تجديف جالس بالكيبل',
    'T-Bar Row': 'تجديف تي-بار',
    'Inverted Rows': 'تجديف مقلوب',
    'Deadlift': 'الرفعة المميتة',
    'Face Pulls': 'سحب الوجه',
    'Chin-Ups': 'العقلة بقبضة معاكسة',
    'Single-Arm Lat Pulldown': 'سحب أمامي بذراع واحدة',
    'Superman': 'تمرين سوبرمان',
    'Pendlay Row': 'تجديف بنديلاي',
    'TRX Rows': 'تجديف بالـ TRX',
    'Reverse Fly': 'تفتيح خلفي',
    'Bodyweight Squats': 'قرفصاء بوزن الجسم',
    'Barbell Squats': 'قرفصاء بالبار',
    'Lunges': 'الطعنات',
    'Romanian Deadlift': 'الرفعة الرومانية',
    'Leg Press': 'ضغط الأرجل',
    'Bulgarian Split Squats': 'قرفصاء بلغارية',
    'Goblet Squats': 'قرفصاء الكوب',
    'Calf Raises': 'رفع السمانة',
    'Leg Extensions': 'فرد الأرجل',
    'Hamstring Curls': 'ثني أوتار الركبة',
    'Jump Squats': 'قرفصاء بالقفز',
    'Step-Ups': 'صعود الصندوق',
    'Walking Lunges': 'طعنات متحركة',
    'Sumo Squats': 'قرفصاء السومو',
    'Wall Sits': 'جلوس على الحائط',
    'Dumbbell Shoulder Press': 'ضغط كتف بالدمبل',
    'Lateral Raises': 'رفرفة جانبية',
    'Front Raises': 'رفرفة أمامية',
    'Military Press': 'الضغط العسكري',
    'Arnold Press': 'ضغط أرنولد',
    'Pike Push-Ups': 'ضغط بايك',
    'Rear Delt Fly': 'تفتيح الكتف الخلفي',
    'Overhead Press': 'ضغط من فوق الرأس',
    'Cable Lateral Raises': 'رفرفة جانبية بالكيبل',
    'Upright Rows': 'تجديف عمودي',
    'Handstand Hold': 'ثبات الوقوف على اليدين',
    'Dumbbell Shrugs': 'هز الكتفين بالدمبل',
    'Face Pull to Press': 'سحب الوجه ثم الضغط',
    'Landmine Press': 'ضغط اللاندماين',
    'Wall Walks': 'مشي على الحائط',
    'Bicep Curls': 'تمرين البايسبس',
    'Tricep Dips': 'غطط الترايسبس',
    'Hammer Curls': 'تمرين المطرقة',
    'Tricep Pushdowns': 'دفع الترايسبس للأسفل',
    'Skull Crushers': 'سكال كراشر',
    'Preacher Curls': 'بايسبس على المنصة المائلة',
    'Concentration Curls': 'تمرين التركيز',
    'Close-Grip Bench Press': 'ضغط الصدر بقبضة ضيقة',
    'Cable Hammer Curls': 'مطرقة بالكيبل',
    'Overhead Tricep Extension': 'فرد الترايسبس فوق الرأس',
    '21s Bicep Curls': 'بايسبس 21',
    'Reverse Curls': 'تمرين بالقبضة المعاكسة',
    'Diamond Push-Ups Tricep Focus': 'ضغط الماس للترايسبس',
    'Rope Tricep Extensions': 'فرد الترايسبس بالحبل',
    'Spider Curls': 'تمرين سبايدر',
    'Plank': 'البلانك',
    'Crunches': 'تمرين البطن',
    'Russian Twists': 'الالتواء الروسي',
    'Leg Raises': 'رفع الأرجل',
    'Mountain Climbers': 'متسلق الجبال',
    'Bicycle Crunches': 'تمرين الدراجة',
    'Dead Bug': 'تمرين الحشرة الميتة',
    'Hanging Leg Raises': 'رفع الأرجل معلقًا',
    'Side Plank': 'البلانك الجانبي',
    'Bird Dog': 'تمرين الطائر والكلب',
    'Flutter Kicks': 'رفرفة الأرجل',
    'Hollow Body Hold': 'ثبات الجسم المجوف',
    'V-Ups': 'تمرين الخامس',
    'Cable Woodchoppers': 'قطع الحطب بالكيبل',
    'Ab Wheel Rollout': 'مدعلة البطن بالعجلة',
    'Running': 'الجري',
    'Cycling': 'ركوب الدراجات',
    'Jump Rope': 'نط الحبل',
    'Burpees': 'تمارين البيربي',
    'Rowing Machine': 'جهاز التجديف',
    'Swimming': 'السباحة',
    'Stair Climber': 'صعود الدرج',
    'High Knees': 'رفع الركبتين',
    'Box Jumps': 'القفز على الصندوق',
    'Sprint Intervals': 'جري السرعة المتقطع'
  };

   
   
   
  var meals = {};
  var mealRecords = {};
  try {
    var pack = window.VOLTA_LANG_PACKS && window.VOLTA_LANG_PACKS.ar;
    if (pack && pack.meals) {
      Object.keys(pack.meals).forEach(function (en) {
        var rec = pack.meals[en];
        if (rec && rec.name) { meals[en] = rec.name; mealRecords[en] = rec; }
      });
    }
  } catch (e) {}

   
  var regex = [
    { re: /^(\d+)\s+MIN$/i, ar: '$1 د' },
    { re: /^(\d+)\s+MINS$/i, ar: '$1 د' },
    { re: /^(\d+)\s+MIN(UTES)?$/i, ar: '$1 دقيقة' },
    { re: /^(\d+)\s+KCAL$/i, ar: '$1 سعرة' },
    { re: /^≈\s*(\d+)\s+KCAL$/i, ar: '≈$1 سعرة' },
    { re: /^(\d+)\s+KCAL\s*\/\s*DAY$/i, ar: '$1 سعرة / يوم' },
    { re: /^(\d+(?:\.\d+)?)L\s+WATER\s*\/\s*DAY$/i, ar: 'الهدف اليومي من الماء: $1 لتر' },
    { re: /^\+(\d+)\s+more$/i, ar: '+$1 المزيد' },
    { re: /^P:\s*(\d+)g$/i, ar: 'ب: $1غ' },
    { re: /^C:\s*(\d+)g$/i, ar: 'ك: $1غ' },
    { re: /^F:\s*(\d+)g$/i, ar: 'د: $1غ' }
  ];

   
  var all = {};
  function merge(obj) {
    try {
      Object.keys(obj).forEach(function (k) {
        if (!k) return;
        var v = obj[k];
        if (typeof v === 'string' && v) all[k] = v;
      });
    } catch (e) {}
  }
  merge(workouts);
  merge(meals);
  merge(phrases);
  try {
    var wContent = window.VOLTA_AR_WORKOUT_CONTENT;
    if (wContent) {
      if (wContent.names) merge(wContent.names);
      if (wContent.muscles) merge(wContent.muscles);
      if (wContent.equips) merge(wContent.equips);
      if (wContent.phrases) merge(wContent.phrases);
    }
  } catch (e) {}

  var rev = {};
  Object.keys(all).forEach(function (en) {
    var ar = all[en];
    if (!rev[ar]) rev[ar] = en;    
  });

   
  var lower = {};
  Object.keys(all).forEach(function (en) {
    var k = en.toLowerCase();
    if (!lower[k]) lower[k] = en;
  });

   
   
   
  function mergeInto(obj) {
    try {
      Object.keys(obj).forEach(function (k) {
        var v = obj[k];
        if (typeof v === 'string' && v && k) {
          all[k] = v;
          if (!rev[v]) rev[v] = k;
          var lk = k.toLowerCase();
          if (!lower[lk]) lower[lk] = k;
        }
      });
    } catch (e) {}
  }

  return {
    version: 1,
    _mergeInto: mergeInto,
    phrases: phrases,
    workouts: workouts,
    meals: meals,
    mealRecords: mealRecords,
    regex: regex,
    all: all,
    rev: rev,
    lower: lower,
     
     
    lookup: function (text) {
      if (!text) return null;
      var key = String(text).replace(/\s+/g, ' ').trim();
      if (!key) return null;
      if (all[key]) return all[key];
      var lk = key.toLowerCase();
      return (lower[lk] && all[lower[lk]]) || null;
    },
     
    reverse: function (text) {
      if (!text) return null;
      var key = String(text).replace(/\s+/g, ' ').trim();
      if (!key) return null;
      return rev[key] || null;
    }
  };
})();
