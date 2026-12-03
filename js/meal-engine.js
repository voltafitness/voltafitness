window.VoltaMealEngine = (function () {
  'use strict';

  var DB = window.VOLTA_COUNTRY_MEALS || {};
  var ALIAS = window.VOLTA_COUNTRY_ALIAS || {};
  var FALLBACK_POOL = 'International';
  var GF_ING = /\b(wheat|barley|rye|bulgur|couscous|semolina|pita|pasta|noodle|bread|tortilla|wrap|breadcrumb|malt|flour|soy sauce|oatmeal|rolled oats|croissant|bagel|pretzel|freekeh|dough)\b/i;
  var KETO_STARCH = /\b(rice|pasta|bread|potato|oat|oatmeal|sugar|honey|syrup|juice|banana|mango|date|dates|flour|noodle|bulgur|couscous)\b/i;
  var NON_HALAL = /\b(pork|ham|bacon|lard|prosciutto|pepperoni|salami|wine|beer|rum|vodka|whiskey|liqueur|mirin|sake)\b/i;
  var HEAVY_DINNER = /\b(kofta|kafta|kebab|kabob|shawarma|burger|pizza|fried|deep[- ]?fried|biryani|kabsa|machboos|ribs|steak|meatloaf|casserole|hawawshi|lasagna|feteer|pie|wings|barbecue|bbq)\b/i;
  var EGYPT_UNSUITABLE = /\b(tofu|tufo|quinoa)\b/i;
  var SLOT_SHARE = { breakfast: 0.12, lunch: 0.18, dinner: 0.12, snack: 0.08 };

  function merge(source) {
    if (!source || typeof source !== 'object') return;
    Object.keys(source).forEach(function (key) {
      DB[key] = (DB[key] || []).concat(Array.isArray(source[key]) ? source[key] : []);
    });
  }
  merge(window.VOLTA_COUNTRY_MEALS_V60);
  merge(window.VOLTA_COUNTRY_SNACKS_V64);
  if (Array.isArray(window.VOLTA_EGYPTIAN_TRADITIONAL_200)) {
    DB.Egyptian = (DB.Egyptian || []).concat(window.VOLTA_EGYPTIAN_TRADITIONAL_200.map(function (meal) {
      return Object.assign({}, meal, { nameEn: meal.nameEn || meal.name || '' });
    }));
  }
  if (Array.isArray(window.VOLTA_EGYPTIAN_DRIVE_200)) {
    DB.Egyptian = (DB.Egyptian || []).concat(window.VOLTA_EGYPTIAN_DRIVE_200.map(function (meal) {
      return Object.assign({}, meal, { nameEn: meal.nameEn || meal.name || '' });
    }));
  }

  // Treat serving/presentation variants as one food (e.g. "Orange and cinnamon cup — Roasted"
  // and "Orange and cinnamon cup — Family bowl") while preserving distinct base dishes.
  function canonicalMealKey(name) {
    return String(name || '').toLowerCase()
      .replace(/\s+[–—-]\s+.*$/, '')
      .replace(/\([^)]*\)\s*$/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  Object.keys(DB).forEach(function (key) {
    var seen = Object.create(null);
    DB[key] = (DB[key] || []).filter(function (meal) {
      var id = canonicalMealKey(meal && (meal.nameEn || meal.name));
      if (!id || seen[id]) return false;
      seen[id] = true;
      return true;
    });
  });

  function hashStr(value) {
    var s = String(value || ''), h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function isoToName(code) {
    try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(String(code).toUpperCase()) || ''; }
    catch (e) { return ''; }
  }
  function normalizedCountryName(country) {
    var name = String(country || '').trim();
    if (/^ISO:/i.test(name)) name = isoToName(name.slice(4)) || name;
    if (/^misr$/i.test(name)) name = 'Egypt';
    return name;
  }
  var COUNTRY_REGION_POOL = {
    Albania:'Eastern European', Andorra:'Spanish', Belarus:'Eastern European', Bosnia:'Eastern European', Bulgaria:'Eastern European', Croatia:'Eastern European', Czechia:'Eastern European', Estonia:'German', Finland:'German', Hungary:'Eastern European', Iceland:'German', Ireland:'British', Kosovo:'Eastern European', Latvia:'German', Lithuania:'German', Luxembourg:'French', Moldova:'Eastern European', Montenegro:'Eastern European', Norway:'German', Poland:'Eastern European', Romania:'Eastern European', Serbia:'Eastern European', Slovakia:'Eastern European', Slovenia:'Eastern European', Sweden:'German', Switzerland:'German', Ukraine:'Eastern European',
    Angola:'WestAfrican', Benin:'WestAfrican', Botswana:'EastAfrican', Cameroon:'WestAfrican', Congo:'WestAfrican', Eswatini:'EastAfrican', Gabon:'WestAfrican', Gambia:'WestAfrican', Ghana:'WestAfrican', Guinea:'WestAfrican', Lesotho:'EastAfrican', Liberia:'WestAfrican', Malawi:'EastAfrican', Mauritius:'EastAfrican', Mozambique:'Brazilian', Namibia:'EastAfrican', Nigeria:'WestAfrican', Rwanda:'EastAfrican', Senegal:'WestAfrican', Seychelles:'EastAfrican', Tanzania:'EastAfrican', Togo:'WestAfrican', Zambia:'EastAfrican', Zimbabwe:'EastAfrican',
    Argentina:'Brazilian', Bolivia:'Brazilian', Chile:'Brazilian', Colombia:'Brazilian', CostaRica:'Mexican', Cuba:'Mexican', Ecuador:'Brazilian', Guatemala:'Mexican', Haiti:'Mexican', Jamaica:'Mexican', Peru:'Brazilian', Uruguay:'Brazilian', Venezuela:'Brazilian', Fiji:'American', Samoa:'American',
    Bahrain:'Gulf', Brunei:'Indonesian', Kazakhstan:'Eastern European', Kyrgyzstan:'Eastern European', Mongolia:'Chinese', Myanmar:'Thai', Oman:'Gulf', Qatar:'Gulf', Singapore:'Indonesian', Tajikistan:'Persian', Turkmenistan:'Persian', Uzbekistan:'Persian', Israel:'Levantine', Palestine:'Levantine', Yemen:'Gulf'
  };
  function cuisineForCountry(country) {
    var c = normalizedCountryName(country);
    if (!c) return FALLBACK_POOL;
    var low = c.toLowerCase();
    if (low === 'egypt') return DB.Egyptian ? 'Egyptian' : FALLBACK_POOL;
    for (var pool in ALIAS) {
      var names = ALIAS[pool] || [];
      for (var i = 0; i < names.length; i++) if (String(names[i]).toLowerCase() === low) return DB[pool] ? pool : FALLBACK_POOL;
    }
    for (var pool2 in ALIAS) {
      var aliases = ALIAS[pool2] || [];
      for (var j = 0; j < aliases.length; j++) {
        var alias = String(aliases[j]).toLowerCase();
        if (alias.length >= 4 && (low.indexOf(alias) !== -1 || alias.indexOf(low) !== -1)) return DB[pool2] ? pool2 : FALLBACK_POOL;
      }
    }
    if (DB[c]) return c;
    var compact = c.replace(/[\s_-]+/g, '');
    if (COUNTRY_REGION_POOL[compact] && DB[COUNTRY_REGION_POOL[compact]]) return COUNTRY_REGION_POOL[compact];
    // Unknown country names still receive a regional catalog before International.
    var first = compact.charAt(0).toUpperCase();
    var broad = first <= 'F' ? 'Eastern European' : first <= 'L' ? 'Chinese' : first <= 'R' ? 'WestAfrican' : 'EastAfrican';
    if (DB[broad]) return broad;
    return DB[FALLBACK_POOL] ? FALLBACK_POOL : Object.keys(DB)[0];
  }
  var GENERATED = Object.create(null);
  var EGYPTIAN_TRADITIONAL = {
    breakfast: [['Fava bean ful with olive oil and vegetables','فول مدمس بزيت الزيتون والخضار'], ['Baked taameya with tahini salad','طعمية مخبوزة مع سلطة الطحينة'], ['Baladi bread with light white cheese','خبز بلدي مع جبن أبيض خفيف'], ['Shakshuka with herbs','شكشوكة بالأعشاب'], ['Egyptian yogurt and dates bowl','وعاء الزبادي المصري والتمر'], ['Fava bean eggs plate','طبق الفول والبيض'], ['Aish baladi with labneh and cucumber','عيش بلدي مع اللبنة والخيار'], ['Healthy basbousa oat cup','كوب البسبوسة الصحية بالشوفان']],
    lunch: [['Molokhia with grilled chicken and rice','ملوخية مع دجاج مشوي وأرز'], ['Koshari light lentil bowl','وعاء كشري خفيف بالعدس'], ['Baked fish with Egyptian salad','سمك مخبوز مع السلطة المصرية'], ['Okra stew with lean beef','بامية باللحم قليل الدهن'], ['Mahshi vegetables with yogurt','محشي خضار مع الزبادي'], ['Egyptian lentil soup and salad','شوربة عدس مصرية مع سلطة'], ['Chicken shish tawook with baladi salad','شيش طاووق مع سلطة بلدي'], ['Fattah light yogurt version','فتة خفيفة بالزبادي']],
    dinner: [['Light Egyptian lentil soup','شوربة عدس مصرية خفيفة'], ['Baladi bread sandwich with light ful and tomato','ساندويتش عيش بلدي بفول خفيف وطماطم'], ['Baladi bread sandwich with cottage cheese and cucumber','ساندويتش عيش بلدي بجبن قريش وخيار'], ['Baked taameya sandwich with salad','ساندويتش طعمية مخبوزة مع سلطة'], ['Light chicken shawarma baladi sandwich','ساندويتش شاورما دجاج خفيف بالعيش البلدي'], ['Tuna and lemon baladi sandwich','ساندويتش تونة وليمون بالعيش البلدي'], ['Egg and tomato baladi sandwich','ساندويتش بيض وطماطم بالعيش البلدي'], ['Roasted eggplant and tahini sandwich','ساندويتش باذنجان مشوي وطحينة'], ['Yogurt cucumber salad with grilled fish','سلطة زبادي وخيار مع سمك مشوي'], ['Warm molokhia broth with chicken','مرق ملوخية دافئ مع دجاج'], ['Fava bean salad with lemon','سلطة فول بالليمون'], ['Cottage cheese with tomato and cucumber','جبن قريش مع الطماطم والخيار']],
    snack: [['Dates and walnuts','تمر وجوز'], ['Roasted chickpeas with cumin','حمص محمص بالكمون'], ['Guava with light cheese','جوافة مع جبن خفيف'], ['Egyptian yogurt with mint','زبادي مصري بالنعناع'], ['Cucumber and carrot sticks with tahini','أصابع الخيار والجزر مع الطحينة'], ['Orange and cinnamon cup','كوب البرتقال والقرفة'], ['Baked taameya bites','لقيمات طعمية مخبوزة'], ['Hummus with vegetables','حمص مع خضار']]
  };
  var GENERATED_BASES = {
    breakfast: [
      ['Protein oats bowl','وعاء شوفان بالبروتين'], ['Herb egg plate','طبق البيض بالأعشاب'], ['Chickpea breakfast skillet','مقلاة حمص للفطور'], ['Yogurt fruit cup','كوب الزبادي والفواكه'], ['Savory quinoa breakfast','كينوا مالحة للفطور'], ['Date walnut porridge','عصيدة التمر والجوز'], ['Vegetable frittata','فريتاتا الخضار'], ['Coconut chia cup','كوب الشيا بجوز الهند'], ['Lentil breakfast soup','شوربة العدس للفطور'], ['Wholegrain pancake stack','كعكة فطائر الحبوب الكاملة']],
    lunch: [
      ['Roasted grain power bowl','وعاء الحبوب والخضار المشوية'], ['Lemon herb chicken plate','طبق الدجاج بالليمون والأعشاب'], ['Lentil vegetable stew','يخنة العدس والخضار'], ['Tuna bean salad','سلطة التونة والفاصوليا'], ['Chickpea tahini bowl','وعاء الحمص والطحينة'], ['Turkey rice plate','طبق الأرز والديك الرومي'], ['Tofu vegetable stir-fry','توفو بالخضار على الطريقة السريعة'], ['Fish quinoa plate','طبق السمك والكينوا'], ['Beef pepper skillet','مقلاة اللحم والفلفل'], ['Stuffed vegetable plate','طبق الخضار المحشوة']],
    dinner: [
      ['Grilled herb protein plate','طبق البروتين المشوي بالأعشاب'], ['Baked fish with greens','سمك مخبوز مع الخضار الورقية'], ['Turkey vegetable skillet','مقلاة الديك الرومي والخضار'], ['Lentil tomato bowl','وعاء العدس والطماطم'], ['Tofu mushroom plate','طبق التوفو والفطر'], ['Chicken cauliflower bowl','وعاء الدجاج والقرنبيط'], ['Bean vegetable casserole','طاجن الفاصوليا والخضار'], ['Lean beef herb bowl','وعاء اللحم قليل الدهن والأعشاب'], ['Eggplant chickpea plate','طبق الباذنجان والحمص'], ['Salmon greens plate','طبق السلمون والخضار الورقية']],
    snack: [
      ['Date almond bites','لقيمات التمر واللوز'], ['Hummus vegetable cups','أكواب الخضار والحمص'], ['Greek yogurt berries','زبادي يوناني بالتوت'], ['Roasted chickpeas','حمص محمص'], ['Cucumber labneh cups','أكواب الخيار واللبنة'], ['Apple tahini slices','شرائح التفاح والطحينة'], ['Protein seed balls','كرات البذور بالبروتين'], ['Cottage cheese cup','كوب الجبن القريش'], ['Walnut cocoa bites','لقيمات الجوز والكاكاو'], ['Edamame snack bowl','وعاء إدامامي خفيف']]
  };
  var VARIANTS = [
    ['Classic','كلاسيكي'], ['Spiced','متبل'], ['Lemon herb','بالليمون والأعشاب'], ['Smoky','مدخن'], ['Green herb','بالأعشاب الخضراء'], ['Roasted','مشوي'], ['Garlic','بالثوم'], ['Chili lime','بالليمون والفلفل'], ['Tahini','بالطحينة'], ['Family bowl','وعاء عائلي'], ['Light','خفيف'], ['High protein','عالي البروتين'], ['Quick','سريع'], ['Mediterranean','متوسطي'], ['Coconut','بجوز الهند'], ['Tomato herb','بالطماطم والأعشاب'], ['Sesame','بالسمسم'], ['Ginger','بالزنجبيل'], ['Curry','بالكاري'], ['Warm spice','بالتوابل الدافئة']
  ];
  function generatedCategory(pref) {
    var p = String(pref || 'None').toLowerCase().replace(/[_-]+/g, ' ');
    if (!p || p === 'none' || p === 'general') return 'general';
    if (p === 'fat loss' || p === 'weight loss' || p === 'lose weight') return 'fat loss';
    if (p === 'build muscle' || p === 'muscle' || p === 'muscle gain') return 'build muscle';
    if (p === 'vegetarian') return 'vegetarian';
    if (p === 'vegan') return 'vegan';
    if (p === 'halal') return 'halal';
    if (p === 'keto') return 'keto';
    return p;
  }
  function generatedCountryMeals(country, pref) {
    var name = normalizedCountryName(country) || 'International';
    var isEgyptian = /^(Egypt|Misr)$/i.test(name);
    if (isEgyptian && Array.isArray(DB.Egyptian) && DB.Egyptian.length >= 150) return [];
    var category = generatedCategory(pref), key = name.toLowerCase() + '|' + category;
    if (GENERATED[key]) return GENERATED[key];
    var out = [], mealTypes = ['breakfast','lunch','dinner','snack'];
    var cuisine = cuisineForCountry(name);
    for (var typeIndex = 0; typeIndex < mealTypes.length; typeIndex++) {
      var type = mealTypes[typeIndex], bases = isEgyptian ? EGYPTIAN_TRADITIONAL[type] : GENERATED_BASES[type];
      for (var i = 0; i < 50; i++) {
        var base = bases[i % bases.length], variant = VARIANTS[i % VARIANTS.length];
        var isPlant = /chickpea|lentil|tofu|bean|vegetable|hummus|edamame|eggplant|oats|chia/i.test(base[0]);
        var keto = category === 'keto', vegan = category === 'vegan', vegetarian = category === 'vegetarian';
        var kcal = type === 'snack' ? 140 + (i % 6) * 25 : type === 'breakfast' ? 300 + (i % 7) * 35 : 430 + (i % 8) * 42;
        if (/^(Egypt|Misr)$/i.test(name) && type === 'dinner') kcal = 260 + (i % 6) * 28;
        var carbs = keto ? 8 + (i % 6) : vegan ? 30 + (i % 9) * 3 : 24 + (i % 12) * 4;
        var protein = category === 'build muscle' ? 32 + (i % 8) * 3 : 14 + (i % 10) * 2;
        if (vegan || vegetarian || isPlant) protein = Math.max(10, protein - 3);
        var fat = Math.max(5, Math.round((kcal - protein * 4 - carbs * 4) / 9));
        if (/^(Egypt|Misr)$/i.test(name) && type === 'dinner') fat = Math.min(fat, 18);
        var catArMap = { general: 'متوازنة', 'fat loss': 'خسارة الوزن', 'build muscle': 'بناء العضلات', vegetarian: 'نباتي', vegan: 'نباتي صرف', halal: 'حلال', keto: 'كيتو', 'gluten-free': 'خالية من الغلوتين' };
        var catAr = catArMap[category] || 'متوازنة';
        var cuiAr = isEgyptian ? 'المطبخ المصري' : 'المطبخ العالمي';
        var en = base[0] + ' — ' + variant[0];
        var ar = base[1] + ' — ' + variant[1];
        out.push({ name: en, nameEn: en, nameAr: ar, desc: 'Flexible ' + category + ' meal inspired by ' + cuisine + ' flavors.', descEn: 'Flexible ' + category + ' meal inspired by ' + cuisine + ' flavors.', descAr: 'وجبة مرنة ضمن فئة ' + catAr + ' مستوحاة من نكهات ' + cuiAr + '.', kcal: kcal, p: protein, c: carbs, f: fat, fiber: 4 + (i % 5), diet: vegan ? 'vegan' : vegetarian ? 'vegetarian' : keto ? 'keto' : category, mealType: type, cuisine: cuisine, category: category, tags: [category, variant[0]], ingredients: [], ingredientsAr: [], recipe: [], recipeAr: [], image: '' });
      }
    }
    GENERATED[key] = out;
    return out;
  }
  function mealText(m) {
    return [m && m.name, m && m.desc, m && m.cuisine, (m && m.ingredients || []).join(' '), (m && m.tags || []).join(' ')].join(' ');
  }
  function allowedByDiet(m, pref) {
    if (!m) return false;
    var p = String(pref || 'None').toLowerCase();
    var diet = String(m.diet || '').toLowerCase();
    var tags = (m.tags || []).map(function (t) { return String(t).toLowerCase(); });
    var blob = mealText(m);
    if (p === 'vegan') return diet === 'vegan' || tags.indexOf('vgn') !== -1;
    if (p === 'vegetarian') return diet === 'vegetarian' || diet === 'vegan' || tags.indexOf('vgt') !== -1 || tags.indexOf('vgn') !== -1;
    if (p === 'keto') return diet === 'keto' || m.category === 'keto' || tags.indexOf('keto') !== -1 || ((Number(m.c) || 0) <= 20 && !KETO_STARCH.test(blob));
    if (p === 'fat loss' || p === 'weight loss' || p === 'lose weight') return m.category === 'fat loss' || diet === 'fat loss' || tags.indexOf('loss') !== -1 || (Number(m.kcal) || 0) <= 550;
    if (p === 'build muscle' || p === 'muscle' || p === 'muscle gain') return m.category === 'build muscle' || diet === 'build muscle' || tags.indexOf('mus') !== -1 || (Number(m.p) || 0) >= 25;
    if (p === 'halal') return !NON_HALAL.test(blob) && (m.category === 'halal' || diet === 'halal' || tags.indexOf('hal') !== -1 || diet === 'vegan' || diet === 'vegetarian' || diet === 'keto' || !diet);
    if (p === 'gluten-free') {
      if (tags.indexOf('allergen: gluten') !== -1) return false;
      return diet === 'gluten-free' || tags.indexOf('gf') !== -1 || tags.indexOf('gluten free') !== -1 || !GF_ING.test(blob);
    }
    return true;
  }
  function lightDinner(m) {
    if (!m || HEAVY_DINNER.test(mealText(m))) return false;
    var kcal = Number(m.kcal) || 0, fat = Number(m.f) || 0;
    return (!kcal || kcal <= 650) && (!fat || fat <= 35);
  }
  function slotAllowed(m, type) {
    return String(m && m.mealType || '').toLowerCase() === type && (type !== 'dinner' || lightDinner(m));
  }
  function uniquePool(country, dietPref, type) {
    var cuisine = cuisineForCountry(country);
    var isEgyptian = /^(Egypt|Misr)$/i.test(normalizedCountryName(country));
    var generated = generatedCountryMeals(country, dietPref);
    var primary = (DB[cuisine] || []).concat(generated).filter(function (m) {
      return allowedByDiet(m, dietPref) && (!type || slotAllowed(m, type)) && (!isEgyptian || !EGYPT_UNSUITABLE.test(mealText(m)));
    });
    var seen = Object.create(null);
    primary.forEach(function (m) { seen[String(m.name || '').toLowerCase()] = true; });
    var fallback = (isEgyptian ? [] : (DB[FALLBACK_POOL] || [])).filter(function (m) {
      var key = String(m.name || '').toLowerCase();
      if (!key || seen[key] || !allowedByDiet(m, dietPref) || (type && !slotAllowed(m, type))) return false;
      seen[key] = true;
      return true;
    });
    return primary.concat(fallback);
  }
  function familyKey(name) {
    return String(name || '').replace(/^(Vegan |Vegetarian )/i, '').replace(/ — (Keto|High-Protein|Light)$/i, '').replace(/ (Bowl|Wrap|Bites)$/i, '').toLowerCase();
  }
  function toAppMeal(m) {
    return {
      name: m.name || '', nameEn: m.nameEn || m.name || '', nameAr: m.nameAr || '',
      desc: m.desc || '', descEn: m.descEn || m.desc || '', descAr: m.descAr || '',
      baseName: m.name || '', kcal: Number(m.kcal) || 0, p: Number(m.p) || 0,
      c: Number(m.c) || 0, f: Number(m.f) || 0, fiber: Number(m.fiber) || 0,
      diet: m.diet || '', mealType: String(m.mealType || '').toLowerCase(),
      cuisine: m.cuisine || '', tags: (m.tags || []).slice(),
      ingredients: (m.ingredients || []).slice(),
      ingredientsEn: (m.ingredientsEn || m.ingredients || []).slice(),
      ingredientsAr: (m.ingredientsAr || []).slice(),
      recipe: (m.recipe || []).slice(),
      recipeEn: (m.recipeEn || m.recipe || []).slice(),
      recipeAr: (m.recipeAr || []).slice(),
      image: m.image || '', engine: true
    };
  }
  function choose(pool, type, targetKcal, count, rand, used) {
    var candidates = pool.filter(function (m) { return slotAllowed(m, type); });
    var scored = candidates.map(function (m) {
      var kcal = Number(m.kcal) || 0;
      var fit = targetKcal && kcal ? Math.abs(kcal - targetKcal) / targetKcal : 0;
      var light = (type === 'dinner' || type === 'snack') && typeof window.mealLightness === 'function' ? window.mealLightness(m) : 0;
      return { meal: m, score: fit - light * 0.025 + rand() * 0.025 };
    }).sort(function (a, b) { return a.score - b.score; });
    var out = [], families = Object.create(null);
    function add(item, relaxFamily) {
      var m = item.meal, name = String(m.name || ''), family = familyKey(name);
      if (!name || used[name] || (!relaxFamily && families[family])) return;
      used[name] = true; families[family] = true; out.push(m);
    }
    for (var i = 0; i < scored.length && out.length < count; i++) add(scored[i], false);
    for (var j = 0; j < scored.length && out.length < count; j++) add(scored[j], true);
    return out;
  }
  function selectForType(type, opts) {
    opts = opts || {};
    type = String(type || '').toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(SLOT_SHARE, type)) return [];
    var country = opts.country || '', pref = opts.dietPref || 'None';
    var pool = uniquePool(country, pref, type);
    var count = Math.max(1, Math.min(6, Number(opts.count) || 3));
    var rand = rng(hashStr([opts.email || '', opts.day || new Date().toDateString(), country, pref, type, opts.seed || 0].join('|')));
    return choose(pool, type, Number(opts.targetKcal) || 0, count, rand, Object.create(null)).map(toAppMeal);
  }
  function generateDay(opts) {
    opts = opts || {};
    var country = opts.country || '', pref = opts.dietPref || 'None';
    var targets = opts.targets || {}, dailyKcal = Math.max(800, Math.min(6000, Number(targets.kcal) || 2000));
    var pool = uniquePool(country, pref, '');
    var random = rng(hashStr([opts.email || '', new Date(opts.day || Date.now()).toDateString(), country, pref, dailyKcal, targets.p || 0, targets.c || 0, targets.f || 0, opts.seed || 0].join('|')));
    var used = Object.create(null), out = [];
    ['breakfast', 'lunch', 'dinner', 'snack'].forEach(function (type) {
      var picks = choose(pool, type, dailyKcal * SLOT_SHARE[type], 2, random, used);
      picks.forEach(function (m) {
        var result = toAppMeal(m);
        result.slotTargetCalories = Math.round(dailyKcal * SLOT_SHARE[type]);
        out.push(result);
      });
    });
    return out;
  }
  function buildRecord(opts) {
    opts = opts || {};
    var meals = generateDay(opts);
    var loc = opts.loc || {};
    return {
      day: new Date(opts.day || Date.now()).toDateString(), email: opts.email || '',
      diet: opts.dietPref || 'None', lang: opts.lang === 'ar' ? 'ar' : 'en',
      translations: {}, country: loc.country || opts.country || '', city: loc.city || opts.city || '',
      source: 'catalog', at: Date.now(), seed: opts.seed || 0,
      contextKey: opts.contextKey || '', meals: meals
    };
  }
  var KEYWORDS = {
    green: ['salad', 'greens', 'spinach', 'veg', 'kale', 'cucumber', 'avocado', 'zucchini', 'herb', 'cabbage', 'lettuce', 'broccoli'],
    red: ['tomato', 'chili', 'berries', 'salsa', 'pepper', 'watermelon', 'strawberry', 'curry'],
    yellow: ['curry', 'sweet potato', 'egg', 'mango', 'corn', 'pumpkin', 'cheese', 'pineapple', 'turmeric', 'banana'],
    brown: ['rice', 'chicken', 'beef', 'meat', 'stir', 'roast', 'potato', 'burger', 'steak', 'oats', 'quinoa', 'lentil', 'bean', 'chickpea', 'shawarma', 'kebab', 'kofta'],
    white: ['yogurt', 'oat', 'milk', 'rice', 'tofu', 'cottage', 'chia', 'pancake', 'cream', 'fish', 'cod', 'potato', 'pasta', 'labneh', 'mushroom', 'hummus'],
    dark: ['chocolate', 'coffee', 'beef', 'salmon', 'tuna', 'soy', 'date', 'prune', 'walnut', 'cocoa']
  };
  function matchProfile(profile, opts) {
    opts = opts || {};
    var pool = uniquePool(opts.country, opts.dietPref, '');
    var keys = KEYWORDS[(profile && profile.dominant) || 'brown'] || [];
    var now = (typeof opts.hour === 'number') ? opts.hour : new Date().getHours();
    var type = now >= 5 && now < 11 ? 'breakfast' : now >= 11 && now < 15 ? 'lunch' : now >= 16 && now < 22 ? 'dinner' : 'snack';
    var out = pool.map(function (meal) {
      var text = mealText(meal).toLowerCase(), score = meal.mealType === type ? 2 : 0;
      keys.forEach(function (key) { if (text.indexOf(key) !== -1) score += 3; });
      return { meal: meal, score: score };
    }).sort(function (a, b) { return b.score - a.score; }).slice(0, 10).map(function (x) { return toAppMeal(x.meal); });
    return { candidates: out, cuisine: cuisineForCountry(opts.country) };
  }
  function search(query, opts) {
    opts = opts || {};
    var q = String(query || '').toLowerCase().trim();
    if (!q) return [];
    return uniquePool(opts.country, opts.dietPref, '').filter(function (m) { return mealText(m).toLowerCase().indexOf(q) !== -1; }).slice(0, 12).map(toAppMeal);
  }
  function catalog(country, dietPref, maxNames) {
    var pool = uniquePool(country, dietPref, ''), names = [], seen = Object.create(null);
    for (var i = 0; i < pool.length && names.length < (maxNames || 90); i++) {
      var name = pool[i].name;
      if (!name || seen[name]) continue;
      seen[name] = true; names.push(name);
    }
    return { cuisine: cuisineForCountry(country), count: pool.length, names: names };
  }
  function nutritionTags(meal, opts) {
    opts = opts || {};
    var m = meal || {}, kcal = Number(m.kcal) || 0, protein = Number(m.p) || 0;
    var carbs = Number(m.c) || 0, fiber = Number(m.fiber) || 0, tags = [];
    if (carbs > 0 && carbs <= 20) tags.push('Lower carb');
    if (opts.targetKcal && kcal > 0) {
      var ratio = kcal / Number(opts.targetKcal);
      if (ratio <= 0.85) tags.push('Light');
    }
    var pref = String(opts.dietPref || '').toLowerCase();
    if (pref && pref !== 'none' && allowedByDiet(m, pref)) {
      var label = pref === 'gluten-free' ? 'Gluten-free' : pref.charAt(0).toUpperCase() + pref.slice(1);
      if (tags.indexOf(label) === -1) tags.push(label);
    }
    return tags.slice(0, 4);
  }
  function allMeals() {
    var out = [];
    Object.keys(DB).forEach(function (key) { (DB[key] || []).forEach(function (m) { out.push(m); }); });
    return out;
  }
  return {
    cuisineForCountry: cuisineForCountry, poolNames: function () { return Object.keys(DB); },
    generateDay: generateDay, buildRecord: buildRecord, matchProfile: matchProfile,
    search: search, catalog: catalog, selectForType: selectForType,
    listCandidates: function (country, dietPref, type) { return uniquePool(country, dietPref, type).map(toAppMeal); },
    allowedByDiet: allowedByDiet, isLightDinner: lightDinner, nutritionTags: nutritionTags,
    toAppMeal: toAppMeal, allMeals: allMeals, FALLBACK_POOL: FALLBACK_POOL,
    TOTAL: Object.keys(DB).reduce(function (sum, key) { return sum + (DB[key] || []).length; }, 0)
  };
})();
