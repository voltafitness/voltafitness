 

























window.VoltaMarketplace = (function () {

  const PLATFORM_FEE_PERCENT = 0.10;  

   
  const SEED_COACHES = [];

   
  function user() {
    try {
      if (typeof currentUser === 'function') return currentUser();
      if (typeof store !== 'undefined' && store.session) return store.users[store.session];
      return null;
    } catch (e) { return null; }
  }

   
  function getCoachUsers() {
    try {
      if (typeof window.getCoachUsers === 'function') return window.getCoachUsers();
      return JSON.parse(localStorage.getItem('volta_coach_users') || '{}');
    } catch (e) { return {}; }
  }

   
  function saveCoachUsers(users) {
    try {
      localStorage.setItem('volta_coach_users', JSON.stringify(users));
    } catch (e) {}
  }

   
  function seedCoaches() {
    var coaches = getCoachUsers();
    var changed = false;
    Object.keys(coaches).forEach(function (key) {
      var coach = coaches[key] || {};
      var email = String(coach.email || key || '').toLowerCase();
      if (coach._seeded || /@volta\.coach$/.test(email)) {
        delete coaches[key];
        changed = true;
      }
    });
    // Clean the historical demo Google coach accounts. Real Firebase identities carry a UID.
    Object.keys(coaches).forEach(function (key) {
      var coach = coaches[key] || {};
      if (coach.google && !coach.firebaseUid && coach.pwdHash) {
        delete coaches[key];
        changed = true;
      }
    });
    if (changed) saveCoachUsers(coaches);
    return changed;
  }

  function getPublishedCoaches() {
    var coaches = getCoachUsers();
    var result = [];
    for (var email in coaches) {
      var c = coaches[email];
      if (c.isPublished) result.push(c);
    }
    return result;
  }

   
  function getCoach(email) {
    var coaches = getCoachUsers();
    return coaches[email] || null;
  }

   
  function filterCoaches(opts) {
    opts = opts || {};
    var coaches = getPublishedCoaches();
    if (opts.specialty) coaches = coaches.filter(function (c) { return c.specialty === opts.specialty; });
    if (opts.maxPrice) coaches = coaches.filter(function (c) { return c.pricePerMonth <= opts.maxPrice; });
    if (opts.minRating) coaches = coaches.filter(function (c) { return c.rating >= opts.minRating; });
    if (opts.search) {
      var q = opts.search.toLowerCase();
      coaches = coaches.filter(function (c) {
        return (c.fullName && c.fullName.toLowerCase().indexOf(q) !== -1) ||
               (c.bio && c.bio.toLowerCase().indexOf(q) !== -1) ||
               (c.specialty && c.specialty.toLowerCase().indexOf(q) !== -1) ||
               (c.location && c.location.toLowerCase().indexOf(q) !== -1);
      });
    }
     
    coaches.sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); });
    return coaches;
  }

   
  function hasHiredCoach(coachEmail) {
    try {
      var allAthletes = JSON.parse(localStorage.getItem('volta_coach_athletes') || '{}');
      var myEmail = (typeof store !== 'undefined' && store.session) ? store.session.toLowerCase() : '';
      var roster = allAthletes[coachEmail] || [];
      return roster.some(function (a) {
        return (a.email || '').toLowerCase() === myEmail && a.paid === true;
      });
    } catch (e) { return false; }
  }

   
  function hireCoach(coachEmail, cardData) {
    var coach = getCoach(coachEmail);
    if (!coach) return { success: false, error: 'Coach not found' };
    if (hasHiredCoach(coachEmail)) return { success: false, error: 'You have already hired this coach' };

    var u = user();
    if (!u) return { success: false, error: 'Please log in first' };

    var price = coach.pricePerMonth || 0;
    var platformFee = Math.round(price * PLATFORM_FEE_PERCENT * 100) / 100;
    var coachPayout = Math.round((price - platformFee) * 100) / 100;

     
    try {
      var allAthletes = JSON.parse(localStorage.getItem('volta_coach_athletes') || '{}');
      if (!allAthletes[coachEmail]) allAthletes[coachEmail] = [];
      var name = (u.profile && u.profile.name) ? u.profile.name : u.email.split('@')[0];
      var initials = name.split(' ').map(function (n) { return n.charAt(0); }).join('').toUpperCase().slice(0, 2);
      allAthletes[coachEmail].push({
        id: Date.now(),
        name: name,
        email: u.email,
        sport: (u.profile && u.profile.sport) || 'General Fitness',
        level: (u.survey && u.survey.level) || 'Beginner',
        notes: '',
        initials: initials,
        streak: 0,
        sessions: 0,
        status: 'new',
        addedAt: new Date().toISOString(),
        sessionLog: [],
        assignedPlan: null,
        lastSessionDate: null,
        goals: '',
        injuryNotes: '',
        phone: '',
         
        paid: true,
        paidAmount: price,
        platformFee: platformFee,
        coachPayout: coachPayout,
        paidAt: new Date().toISOString(),
        hiredViaMarketplace: true
      });
      localStorage.setItem('volta_coach_athletes', JSON.stringify(allAthletes));
      return { success: true, coach: coach, platformFee: platformFee, coachPayout: coachPayout };
    } catch (e) {
      return { success: false, error: e.message };
    }
  }

   
  function renderDirectory(containerId) {
    var container = document.getElementById(containerId);
    if (!container) return;
    var ar = (typeof store !== 'undefined' && store.lang === 'ar');

    var coaches = filterCoaches({});
    if (coaches.length === 0) {
      container.innerHTML = '<p style="color:var(--muted);text-align:center;padding:20px;">' + (ar ? 'لا توجد مدربون متاحون حالياً.' : 'No coaches available right now.') + '</p>';
      return;
    }

    var html = '<div class="coach-directory-grid">';
    coaches.forEach(function (c) {
      var stars = renderStars(c.rating);
      var alreadyHired = hasHiredCoach(c.email);
      var btnHtml = alreadyHired
        ? '<button class="btn ghost small" disabled style="width:100%;color:var(--green);border-color:var(--green);"><i class="fa-solid fa-check"></i> ' + (ar ? 'تم التوظيف' : 'Hired') + '</button>'
        : '<button class="btn primary small" style="width:100%;" onclick="VoltaMarketplace.openCoachProfile(\'' + c.email + '\')">' + (ar ? 'عرض الملف' : 'View Profile') + '</button>';

      html += '<div class="coach-card">' +
        '<div class="coach-card-header">' +
          '<div class="coach-card-avatar">' + (c.fullName || '?').charAt(0).toUpperCase() + '</div>' +
          '<div class="coach-card-info">' +
            '<b>' + esc(c.fullName) + '</b>' +
            '<small style="color:var(--muted);">' + esc(c.specialty) + '</small>' +
            '<div class="coach-card-rating">' + stars + ' <span style="font-size:.75rem;color:var(--muted);">' + c.rating + ' (' + c.reviewCount + ')</span></div>' +
          '</div>' +
        '</div>' +
        '<p class="coach-card-bio">' + esc(c.bio.slice(0, 120)) + (c.bio.length > 120 ? '...' : '') + '</p>' +
        '<div class="coach-card-meta">' +
          '<span><i class="fa-solid fa-certificate" style="color:var(--accent);"></i> ' + esc(c.cert) + '</span>' +
          '<span><i class="fa-solid fa-location-dot" style="color:var(--accent);"></i> ' + esc(c.location) + '</span>' +
          '<span><i class="fa-solid fa-clock" style="color:var(--accent);"></i> ' + c.yearsExperience + (ar ? ' سنوات' : ' yrs') + '</span>' +
        '</div>' +
        '<div class="coach-card-price">' +
          '<b style="font-size:1.3rem;color:var(--accent);">$' + c.pricePerMonth + '</b>' +
          '<small style="color:var(--muted);">' + (ar ? '/شهر' : '/mo') + '</small>' +
        '</div>' +
        btnHtml +
      '</div>';
    });
    html += '</div>';
    container.innerHTML = html;
  }

   
  function renderStars(rating) {
    var full = Math.floor(rating);
    var half = (rating - full) >= 0.5;
    var html = '';
    for (var i = 0; i < full; i++) html += '<i class="fa-solid fa-star" style="color:#ffc107;font-size:.75rem;"></i>';
    if (half) html += '<i class="fa-solid fa-star-half-stroke" style="color:#ffc107;font-size:.75rem;"></i>';
    for (var j = full + (half ? 1 : 0); j < 5; j++) html += '<i class="fa-regular fa-star" style="color:#ffc107;font-size:.75rem;"></i>';
    return html;
  }

   
  function esc(s) {
    if (!s) return '';
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

   
  function openCoachProfile(coachEmail) {
    var coach = getCoach(coachEmail);
    if (!coach) return;
    var ar = (typeof store !== 'undefined' && store.lang === 'ar');
    var alreadyHired = hasHiredCoach(coachEmail);

    var stars = renderStars(coach.rating);
    var languages = (coach.languages || []).join(', ');

    var html = `
      <div class="coach-profile-modal">
        <div class="coach-profile-header">
          <div class="coach-profile-avatar">${esc((coach.fullName || '?').charAt(0).toUpperCase())}</div>
          <div>
            <h2 style="margin:0;">${esc(coach.fullName)}</h2>
            <p style="color:var(--muted);margin:4px 0;">${esc(coach.specialty)}</p>
            <div>${stars} <span style="color:var(--muted);font-size:.85rem;">${coach.rating} (${coach.reviewCount} ${ar ? 'تقييم' : 'reviews'})</span></div>
          </div>
        </div>
        <div class="coach-profile-section">
          <h4>${ar ? 'نبذة' : 'About'}</h4>
          <p style="color:var(--muted);line-height:1.5;">${esc(coach.bio)}</p>
        </div>
        <div class="coach-profile-section">
          <h4>${ar ? 'التفاصيل' : 'Details'}</h4>
          <div class="coach-profile-details">
            <div><i class="fa-solid fa-certificate" style="color:var(--accent);"></i> <b>${ar ? 'الشهادة' : 'Certification'}:</b> ${esc(coach.cert)}</div>
            <div><i class="fa-solid fa-location-dot" style="color:var(--accent);"></i> <b>${ar ? 'الموقع' : 'Location'}:</b> ${esc(coach.location)}</div>
            <div><i class="fa-solid fa-clock" style="color:var(--accent);"></i> <b>${ar ? 'الخبرة' : 'Experience'}:</b> ${coach.yearsExperience} ${ar ? 'سنوات' : 'years'}</div>
            <div><i class="fa-solid fa-language" style="color:var(--accent);"></i> <b>${ar ? 'اللغات' : 'Languages'}:</b> ${esc(languages)}</div>
          </div>
        </div>
        <div class="coach-profile-pricing">
          <div>
            <b style="font-size:1.8rem;color:var(--accent);">$${coach.pricePerMonth}</b>
            <small style="color:var(--muted);">${ar ? '/شهر' : '/month'}</small>
          </div>
          <small style="color:var(--muted);">${ar ? 'يشمل خطط مخصصة، تتبع الجلسات، ودعم مباشر' : 'Includes custom plans, session tracking, and direct support'}</small>
        </div>
        ${alreadyHired
          ? '<button class="btn ghost" style="width:100%;color:var(--green);border-color:var(--green);" disabled><i class="fa-solid fa-check"></i> ' + (ar ? 'أنت عميل لهذا المدرب' : 'You are a client of this coach') + '</button>'
          : '<button class="btn primary" style="width:100%;padding:14px;font-size:1rem;" onclick="VoltaMarketplace.openPayment(\'' + coachEmail + '\')">' + (ar ? 'توظيف هذا المدرب' : 'Hire This Coach') + '</button>'
        }
        <p style="font-size:.75rem;color:var(--muted);text-align:center;margin-top:10px;">${ar ? 'رسوم المنصة 10% — المدرب يحصل على 90%' : '10% platform fee — coach receives 90%'}</p>
      </div>
    `;

    var modal = document.getElementById('coach-profile-modal');
    var body = document.getElementById('coach-profile-modal-body');
    if (body) body.innerHTML = html;
    if (modal && typeof openModal === 'function') openModal('coach-profile-modal');
  }

   
  function openPayment(coachEmail) {
    var coach = getCoach(coachEmail);
    if (!coach) return;
    var ar = (typeof store !== 'undefined' && store.lang === 'ar');
    if (!user()) {
      try { if (typeof showVoltaToast === 'function') showVoltaToast(ar ? 'سجّل الدخول أولاً.' : 'Please log in first.', 'info'); } catch (e) {}
      return;
    }
    try { if (typeof closeModal === 'function') closeModal('coach-profile-modal'); } catch (e) {}
    try { if (typeof showVoltaToast === 'function') showVoltaToast(ar ? 'الدفع لتوظيف المدربين غير متاح حالياً. يمكنك الاشتراك في Premium عبر فواتيرك.' : 'Coach hiring checkout is unavailable right now. Premium checkout is available from the Premium panel.', 'info'); } catch (e) {}
  }

  return {
    seedCoaches: seedCoaches,
    getPublishedCoaches: getPublishedCoaches,
    getCoach: getCoach,
    filterCoaches: filterCoaches,
    hasHiredCoach: hasHiredCoach,
    hireCoach: hireCoach,
    renderDirectory: renderDirectory,
    openCoachProfile: openCoachProfile,
    openPayment: openPayment,
    PLATFORM_FEE_PERCENT: PLATFORM_FEE_PERCENT
  };
})();
