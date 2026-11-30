(function () {
  'use strict';

  var SDK_LOCAL = 'js/vendor/firebasejs/10.12.2';
  var SDK_CDN = 'https://www.gstatic.com/firebasejs/10.12.2';
  var sdkPromise = null;
  var db = null;
  var interactiveAuth = false;
  var finishing = Object.create(null);
  var lastFinishedUid = null;
  var configLoadPromise = null;
  var AUTH_CONFIG_TIMEOUT_MS = 8000;
  var AUTH_SDK_TIMEOUT_MS = 12000;
  var AUTH_OPERATION_TIMEOUT_MS = 20000;
  var CLOUD_RESTORE_TIMEOUT_MS = 6000;

  function withTimeout(promise, ms, code, text) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        reject(Object.assign(new Error(text || 'Authentication timed out.'), { code: code || 'auth/timeout' }));
      }, ms);
      Promise.resolve(promise).then(function (value) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      }, function (error) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      });
    });
  }

  function isArabic() { try { return typeof store !== 'undefined' && store.lang === 'ar'; } catch (e) { return false; } }

  function isConfigured() {
    var config = typeof window !== 'undefined' ? window.VOLTA_FIREBASE_CONFIG : null;
    return !!(config && config.apiKey && config.authDomain && config.projectId && config.appId);
  }
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = src; script.async = true;
      var timer = setTimeout(function () { reject(Object.assign(new Error('Firebase SDK loading timed out.'), { code: 'auth/timeout' })); }, AUTH_SDK_TIMEOUT_MS);
      script.onload = function () { clearTimeout(timer); resolve(); };
      script.onerror = function () { clearTimeout(timer); reject(new Error('Firebase SDK could not be loaded.')); };
      document.head.appendChild(script);
    });
  }
  async function loadHostedWebConfig() {
    try {
      if (typeof window === 'undefined' || !window.location || !/^https?:$/.test(window.location.protocol)) return null;
      var response = await withTimeout(fetch(window.location.origin + '/__/firebase/init.json', { cache: 'no-store' }), AUTH_CONFIG_TIMEOUT_MS, 'auth/timeout', 'Firebase web configuration request timed out.');
      if (!response.ok) return null;
      var hosted = await response.json();
      if (!hosted || !hosted.apiKey || !hosted.projectId || !hosted.appId) return null;
      window.VOLTA_FIREBASE_CONFIG = {
        apiKey: hosted.apiKey,
        authDomain: hosted.authDomain || hosted.projectId + '.firebaseapp.com',
        projectId: hosted.projectId,
        storageBucket: hosted.storageBucket || '',
        messagingSenderId: hosted.messagingSenderId || '',
        appId: hosted.appId,
        measurementId: hosted.measurementId || ''
      };
      return window.VOLTA_FIREBASE_CONFIG;
    } catch (e) { return null; }
  }
  function loadBundledAndroidConfig() {
    if (configLoadPromise) return configLoadPromise;
    var source = typeof window !== 'undefined' && window.VOLTA_FIREBASE_CONFIG_SOURCE;
    if (!source || typeof fetch !== 'function') return Promise.resolve(window.VOLTA_FIREBASE_CONFIG);
    configLoadPromise = loadHostedWebConfig().then(function (hosted) {
      return hosted || withTimeout(fetch(source, { cache: 'no-store' }), AUTH_CONFIG_TIMEOUT_MS, 'auth/timeout', 'Bundled Firebase configuration request timed out.').then(function (response) {
        if (!response.ok) throw new Error('Bundled Firebase config could not be read.');
        return response.json();
      });
    }).then(function (raw) {
      if (raw && raw.apiKey && raw.projectId && raw.appId) return raw;
      var clients = raw && Array.isArray(raw.client) ? raw.client : [];
      var wanted = typeof window !== 'undefined' ? window.VOLTA_FIREBASE_ANDROID_PACKAGE : '';
      var client = clients.find(function (entry) {
        return !wanted || entry && entry.client_info && entry.client_info.android_client_info && entry.client_info.android_client_info.package_name === wanted;
      }) || clients[0];
      var info = client && client.client_info;
      var project = raw && raw.project_info;
      var key = client && client.api_key && client.api_key[0] && client.api_key[0].current_key;
      if (!info || !project || !key || !info.mobilesdk_app_id) throw new Error('Bundled Firebase config is incomplete.');
      window.VOLTA_FIREBASE_CONFIG = {
        apiKey: key,
        authDomain: project.project_id + '.firebaseapp.com',
        projectId: project.project_id,
        storageBucket: project.storage_bucket,
        messagingSenderId: String(project.project_number || ''),
        appId: info.mobilesdk_app_id,
        androidPackageName: info.android_client_info && info.android_client_info.package_name || wanted
      };
      return window.VOLTA_FIREBASE_CONFIG;
    }).catch(function () { return window.VOLTA_FIREBASE_CONFIG; });
    return configLoadPromise;
  }
  function loadSdkFile(name) {
    return loadScript(SDK_LOCAL + '/' + name).catch(function () { return loadScript(SDK_CDN + '/' + name); });
  }
  function ensureSdk() {
    if (sdkPromise) return sdkPromise;
    if (!isConfigured()) return Promise.reject(Object.assign(new Error('Firebase is not configured.'), { code: 'auth/not-configured' }));
    sdkPromise = withTimeout((async function () {
      await loadBundledAndroidConfig();
      if (!isConfigured()) throw Object.assign(new Error('Firebase is not configured.'), { code: 'auth/not-configured' });
      if (typeof firebase === 'undefined') {
        await loadSdkFile('firebase-app-compat.js');
        await loadSdkFile('firebase-auth-compat.js');
        try { await loadSdkFile('firebase-firestore-compat.js'); } catch (e) {}
      }
      if (!firebase.apps.length) firebase.initializeApp(window.VOLTA_FIREBASE_CONFIG);
      try { if (firebase.firestore) db = firebase.firestore(); } catch (e) {}
      var auth = firebase.auth();
      try { auth.languageCode = (typeof store !== 'undefined' && store.lang === 'ar') ? 'ar' : 'en'; } catch (e) {}
      return auth;
    })(), AUTH_SDK_TIMEOUT_MS, 'auth/timeout', 'Firebase authentication setup timed out.').catch(function (error) { sdkPromise = null; throw error; });
    return sdkPromise;
  }

  function message(text, ok, role) {
    try {
      var el = document.getElementById(role === 'coach' ? 'coach-msg' : 'auth-msg');
      if (el) { el.textContent = text; el.className = 'msg ' + (ok ? 'ok' : 'error'); }
    } catch (e) {}
  }
  function authErrorText(error, role) {
    var code = String(error && error.code || '');
    var arabic = false;
    try { arabic = typeof store !== 'undefined' && store.lang === 'ar'; } catch (e) {}
    if (code === 'auth/unauthorized-domain') return arabic ? 'أضف نطاق التطبيق إلى النطاقات المصرح بها في إعدادات Firebase.' : 'Add this app origin to Firebase Authentication → Settings → Authorized domains.';
    if (code === 'auth/operation-not-allowed') return arabic ? 'فعّل طريقة تسجيل الدخول المطلوبة في Firebase Authentication.' : 'Enable the requested sign-in method in Firebase Authentication.';
    if (code === 'auth/invalid-email') return arabic ? 'أدخل بريداً إلكترونياً صالحاً.' : 'Enter a valid email address.';
    if (code === 'auth/weak-password') return arabic ? 'كلمة المرور ضعيفة؛ استخدم كلمة مرور أقوى.' : 'That password is too weak. Choose a stronger password.';
    if (code === 'auth/email-already-in-use') return arabic ? 'يوجد حساب بهذا البريد بالفعل. سجّل الدخول بدلاً من ذلك.' : 'An account already uses that email. Please log in.';
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') return arabic ? 'البريد أو كلمة المرور غير صحيحة.' : 'The email or password is incorrect.';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/password-setup-cancelled') return '';
    if (code === 'auth/network-request-failed') return arabic ? 'تعذّر الاتصال بـ Firebase. تحقق من اتصال الإنترنت.' : 'Could not reach Firebase. Check the internet connection.';
    if (code === 'auth/timeout') return arabic ? 'انتهت مهلة تسجيل الدخول. حاول مرة أخرى.' : 'Google sign-in timed out. Please try again.';
    return role === 'coach'
      ? (arabic ? 'تعذّر تسجيل الدخول عبر Google.' : 'Google sign-in failed. Please try again.')
      : (arabic ? 'تعذّر تسجيل الدخول. حاول مرة أخرى.' : 'Sign-in failed. Please try again.');
  }

  function isGoogleUser(user) {
    try { return (user.providerData || []).some(function (provider) { return provider.providerId === 'google.com'; }); }
    catch (e) { return false; }
  }

  function hasPasswordProvider(user) {
    try { return (user.providerData || []).some(function (provider) { return provider.providerId === 'password'; }); }
    catch (e) { return false; }
  }

  function ensureGooglePassword(user) {
    if (!user || !isGoogleUser(user) || hasPasswordProvider(user)) return Promise.resolve(user);
    return new Promise(function (resolve, reject) {
      var existing = document.getElementById('volta-google-password-modal');
      if (existing) existing.remove();
      var modal = document.createElement('div');
      modal.id = 'volta-google-password-modal'; modal.className = 'modal-overlay active'; modal.style.zIndex = '10050';
      modal.innerHTML = '<div class="modal-content auth-card" role="dialog" aria-modal="true" aria-labelledby="volta-google-password-title">' +
        '<div class="card-title" id="volta-google-password-title"><i class="fa-solid fa-lock"></i> <span>' + (isArabic() ? 'أنشئ كلمة مرور' : 'Create a password') + '</span></div>' +
        '<p class="tagline">' + (isArabic() ? 'لأمان حسابك، أنشئ كلمة مرور لاستخدامها مع Google لاحقاً.' : 'For account security, create a password you can use with Google later.') + '</p>' +
        '<form id="volta-google-password-form"><label>' + (isArabic() ? 'كلمة المرور' : 'Password') + '</label><input id="volta-google-password" type="password" minlength="8" autocomplete="new-password" required><label>' + (isArabic() ? 'تأكيد كلمة المرور' : 'Confirm password') + '</label><input id="volta-google-password-confirm" type="password" minlength="8" autocomplete="new-password" required><p id="volta-google-password-msg" class="msg"></p><button class="btn primary" type="submit">' + (isArabic() ? 'حفظ والمتابعة' : 'Save and continue') + '</button><button class="btn ghost" id="volta-google-password-cancel" type="button">' + (isArabic() ? 'إلغاء' : 'Cancel') + '</button></form>' +
        '</div>';
      document.body.appendChild(modal);
      var form = modal.querySelector('#volta-google-password-form');
      var msg = modal.querySelector('#volta-google-password-msg');
      var cleanup = function () { modal.remove(); };
      modal.querySelector('#volta-google-password-cancel').addEventListener('click', function () { cleanup(); reject(Object.assign(new Error('Password setup was cancelled.'), { code: 'auth/password-setup-cancelled' })); });
      form.addEventListener('submit', async function (event) {
        event.preventDefault();
        var password = modal.querySelector('#volta-google-password').value;
        var confirm = modal.querySelector('#volta-google-password-confirm').value;
        if (password.length < 8) { msg.textContent = isArabic() ? 'استخدم 8 أحرف على الأقل.' : 'Use at least 8 characters.'; msg.className = 'msg error'; return; }
        if (password !== confirm) { msg.textContent = isArabic() ? 'كلمتا المرور غير متطابقتين.' : 'The passwords do not match.'; msg.className = 'msg error'; return; }
        var submit = form.querySelector('button[type="submit"]'); submit.disabled = true;
        try {
          var credential = firebase.auth.EmailAuthProvider.credential(user.email, password);
          try { await user.linkWithCredential(credential); }
          catch (linkError) {
            if (linkError && linkError.code === 'auth/provider-already-linked') await user.updatePassword(password);
            else throw linkError;
          }
          cleanup(); resolve(user);
        } catch (error) {
          submit.disabled = false;
          msg.textContent = authErrorText(error, 'athlete'); msg.className = 'msg error';
        }
      });
    });
  }

  async function finishAuthenticatedUser(user, options) {
    options = options || {};
    if (!user || !user.email) throw Object.assign(new Error('Firebase returned no email address.'), { code: 'auth/missing-email' });
    var email = String(user.email).trim().toLowerCase();
    if (!email) throw Object.assign(new Error('Firebase returned no email address.'), { code: 'auth/missing-email' });
    var uid = String(user.uid || email);
    if (finishing[email]) return finishing[email];
    finishing[email] = (async function () {
      if (!options.skipCloudRestore && !store.users[email]) {
        try {
          var cloudUser = await withTimeout(loadUserFromCloud(email), CLOUD_RESTORE_TIMEOUT_MS, 'auth/timeout', 'Cloud restore timed out; continuing with local account data.');
          if (cloudUser) saveUser(email, cloudUser);
        } catch (e) {}
      }
      var providerGoogle = isGoogleUser(user);
      ensureUserRecord(email, {
        password: null, verified: !!user.emailVerified, google: providerGoogle,
        displayName: user.displayName || null, firebaseUid: user.uid || null,
        firebaseProvider: providerGoogle ? 'google.com' : 'password'
      });
      var record = store.users[email];
      record.email = email;
      record.firebaseUid = user.uid || record.firebaseUid || null;
      record.firebaseProvider = providerGoogle ? 'google.com' : 'password';
      record.verified = !!user.emailVerified;
      record.google = providerGoogle;
      if (user.displayName && !record.pendingName) record.pendingName = user.displayName;
      saveUser(email, record);
      try { localStorage.setItem('volta_fb_on', '1'); } catch (e) {}
      try { localStorage.setItem('volta_fb_role', 'athlete'); } catch (e) {}
      lastFinishedUid = uid;
      store.session = email;
      loginSuccess(email);
      return record;
    })().finally(function () { delete finishing[email]; });
    return finishing[email];
  }

  async function signInWithGoogle(role) {
    role = role === 'coach' ? 'coach' : 'athlete';
    if (!isConfigured()) throw Object.assign(new Error('Firebase is not configured.'), { code: 'auth/not-configured' });
    interactiveAuth = true;
    try {
      var auth = await ensureSdk();
      try { await withTimeout(auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL), AUTH_OPERATION_TIMEOUT_MS, 'auth/timeout', 'Firebase persistence setup timed out.'); } catch (e) {}
      try { localStorage.setItem('volta_fb_role', role); } catch (e) {}
      var provider = new firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      var result;
      try {
        result = await withTimeout(auth.signInWithPopup(provider), AUTH_OPERATION_TIMEOUT_MS, 'auth/timeout', 'Google sign-in timed out.');
      } catch (error) {
        if (error && (error.code === 'auth/popup-blocked' || error.code === 'auth/operation-not-supported-in-this-environment')) {
          await auth.signInWithRedirect(provider);
          return null;
        }
        throw error;
      }
      var user = result && result.user;
      if (!user || !user.email) throw Object.assign(new Error('No email was returned by Google.'), { code: 'auth/missing-email' });
      try { localStorage.setItem('volta_fb_on', '1'); } catch (e) {}
      return user;
    } finally { interactiveAuth = false; }
  }

  async function signInAndEnter() {
    var user = await signInWithGoogle('athlete');
    if (user) { await ensureGooglePassword(user); return finishAuthenticatedUser(user); }
    return null;
  }

  async function createEmailAccount(email, password) {
    if (!isConfigured()) throw Object.assign(new Error('Firebase is not configured.'), { code: 'auth/not-configured' });
    interactiveAuth = true;
    try {
      var auth = await ensureSdk();
      try { await withTimeout(auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL), AUTH_OPERATION_TIMEOUT_MS, 'auth/timeout', 'Firebase persistence setup timed out.'); } catch (e) {}
      try { localStorage.setItem('volta_fb_role', 'athlete'); } catch (e) {}
      var result = await withTimeout(auth.createUserWithEmailAndPassword(String(email).trim(), password), AUTH_OPERATION_TIMEOUT_MS, 'auth/timeout', 'Account creation timed out.');
      var user = result && result.user;
      if (!user || !user.email) throw Object.assign(new Error('Firebase returned no email address.'), { code: 'auth/missing-email' });
      try { localStorage.setItem('volta_fb_on', '1'); } catch (e) {}
      return user;
    } finally { interactiveAuth = false; }
  }

  async function signInWithEmail(email, password) {
    if (!isConfigured()) throw Object.assign(new Error('Firebase is not configured.'), { code: 'auth/not-configured' });
    interactiveAuth = true;
    try {
      var auth = await ensureSdk();
      try { await withTimeout(auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL), AUTH_OPERATION_TIMEOUT_MS, 'auth/timeout', 'Firebase persistence setup timed out.'); } catch (e) {}
      try { localStorage.setItem('volta_fb_role', 'athlete'); } catch (e) {}
      var result = await withTimeout(auth.signInWithEmailAndPassword(String(email).trim(), password), AUTH_OPERATION_TIMEOUT_MS, 'auth/timeout', 'Email sign-in timed out.');
      var user = result && result.user;
      if (!user || !user.email) throw Object.assign(new Error('Firebase returned no email address.'), { code: 'auth/missing-email' });
      try { localStorage.setItem('volta_fb_on', '1'); } catch (e) {}
      return user;
    } finally { interactiveAuth = false; }
  }

  async function sendPasswordReset(email) {
    if (!isConfigured()) throw Object.assign(new Error('Firebase is not configured.'), { code: 'auth/not-configured' });
    var auth = await ensureSdk();
    return withTimeout(auth.sendPasswordResetEmail(String(email).trim()), AUTH_OPERATION_TIMEOUT_MS, 'auth/timeout', 'Password-reset request timed out.');
  }

  function currentUser() {
    try { return typeof firebase !== 'undefined' && firebase.apps.length ? firebase.auth().currentUser : null; }
    catch (e) { return null; }
  }
  async function waitForAuth(ms) {
    var existing = currentUser();
    if (existing) return existing;
    if (!isConfigured()) return null;
    try {
      var auth = await ensureSdk();
      if (auth.currentUser) return auth.currentUser;
      return await new Promise(function (resolve) {
        var settled = false;
        var unsub = null;
        var timer = setTimeout(function () {
          if (settled) return;
          settled = true;
          try { if (unsub) unsub(); } catch (e) {}
          resolve(auth.currentUser || null);
        }, ms || 1500);
        unsub = auth.onAuthStateChanged(function (user) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          try { if (unsub) unsub(); } catch (e) {}
          resolve(user || null);
        });
      });
    } catch (e) { return null; }
  }
  function currentEmail() {
    var user = currentUser();
    return user && user.email ? String(user.email).trim().toLowerCase() : '';
  }
  function fsUid() {
    try { var user = currentUser(); return user && user.uid ? user.uid : null; }
    catch (e) { return null; }
  }
  function fs() { return db; }
  async function idToken(forceRefresh) {
    try {
      var user = currentUser();
      if (!user || typeof user.getIdToken !== 'function') return '';
      return await user.getIdToken(!!forceRefresh);
    } catch (e) { return ''; }
  }
  function signOutIfAny() {
    try {
      if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length) firebase.auth().signOut().catch(function () {});
      localStorage.removeItem('volta_fb_on');
      localStorage.removeItem('volta_fb_role');
    } catch (e) {}
  }

  function routeReturningUser(user) {
    if (!user || !user.email || interactiveAuth || String(user.uid || user.email) === lastFinishedUid) return;
    var role = 'athlete';
    try { role = localStorage.getItem('volta_fb_role') || 'athlete'; } catch (e) {}
    if (role === 'coach' && typeof window.handleCoachFirebaseUser === 'function') {
      try { window.handleCoachFirebaseUser(user); } catch (e) {}
      lastFinishedUid = String(user.uid || user.email);
      return;
    }
    finishAuthenticatedUser(user).catch(function () {});
  }

  async function warmIfReturningUser() {
    try {
      if (!isConfigured()) return;
      var auth = await ensureSdk();
      try {
        var redirect = await auth.getRedirectResult();
        if (redirect && redirect.user) {
          var role = 'athlete';
          try { role = localStorage.getItem('volta_fb_role') || 'athlete'; } catch (e) {}
          if (role === 'coach' && typeof window.handleCoachFirebaseUser === 'function') window.handleCoachFirebaseUser(redirect.user);
          else await finishAuthenticatedUser(redirect.user);
        }
      } catch (error) {
        var redirectCode = String(error && error.code || '');
        if (redirectCode && redirectCode !== 'auth/no-auth-event') {
          message(authErrorText(error, 'athlete'), false, 'athlete');
        }
      }
      auth.onAuthStateChanged(function (user) {
        if (!user || !user.email) return;
        try { localStorage.setItem('volta_fb_on', '1'); } catch (e) {}
        var remembered = false;
        try { remembered = localStorage.getItem('volta_fb_role') !== null; } catch (e) {}
        if (remembered) routeReturningUser(user);
      });
    } catch (e) {}
  }

  window.VoltaGoogle = {
    isConfigured: isConfigured,
    ensureSdk: ensureSdk,
    signInWithGoogle: signInWithGoogle,
    signInAndEnter: signInAndEnter,
    createEmailAccount: createEmailAccount,
    signInWithEmail: signInWithEmail,
    sendPasswordReset: sendPasswordReset,
    finishAuthenticatedUser: finishAuthenticatedUser,
    ensureGooglePassword: ensureGooglePassword,
    currentUser: currentUser,
    waitForAuth: waitForAuth,
    currentEmail: currentEmail,
    fsUid: fsUid,
    fs: fs,
    idToken: idToken,
    signOutIfAny: signOutIfAny,
    authErrorText: authErrorText
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(warmIfReturningUser, 0); }, { once: true });
  else setTimeout(warmIfReturningUser, 0);
})();
