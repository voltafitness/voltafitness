(function () {
  'use strict';

  function pad(value) { return String(value).padStart(2, '0'); }
  function clamp(value, min, max) {
    const number = Number.parseInt(value, 10);
    return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : min;
  }
  function readTime(value) {
    const match = /^(\d{1,2}):(\d{1,2})$/.exec(String(value || '09:00'));
    return { hour: clamp(match ? match[1] : 9, 0, 23), minute: clamp(match ? match[2] : 0, 0, 59) };
  }

  let source;
  let display;
  let dialog;
  let hourInput;
  let minuteInput;
  let periodSelect;
  let repeatToggle;
  let daysWrap;
  let previousFocus;

  function formatTime(hour, minute) { return pad(clamp(hour, 0, 23)) + ':' + pad(clamp(minute, 0, 59)); }
  function updateDisplay(hour, minute) {
    const hour24 = clamp(hour, 0, 23);
    const h = pad((hour24 % 12) || 12);
    const m = pad(clamp(minute, 0, 59));
    const period = hour24 >= 12 ? 'PM' : 'AM';
    if (source) source.value = pad(hour24) + ':' + m;
    if (display) {
      const hEl = display.querySelector('[data-time-hour]');
      const mEl = display.querySelector('[data-time-minute]');
      const pEl = display.querySelector('[data-time-period]');
      if (hEl) hEl.textContent = h;
      if (mEl) mEl.textContent = m;
      if (pEl) pEl.textContent = period;
      display.setAttribute('aria-label', 'Reminder time: ' + h + ':' + m + ' ' + period);
    }
  }
  function syncInputs() {
    const parts = readTime(source && source.value);
    if (hourInput) hourInput.value = pad((parts.hour % 12) || 12);
    if (minuteInput) minuteInput.value = pad(parts.minute);
    if (periodSelect) periodSelect.value = parts.hour >= 12 ? 'PM' : 'AM';
    updateDisplay(parts.hour, parts.minute);

    const repEl = document.getElementById('rem-repeat');
    const isRepeat = !!(repEl && (repEl.checked || repEl.value === '1' || repEl.value === 'true'));
    if (repeatToggle) repeatToggle.checked = isRepeat;
    if (daysWrap) daysWrap.style.display = isRepeat ? 'block' : 'none';

    let days = [];
    try {
      const daysEl = document.getElementById('rem-repeat-days');
      if (daysEl && daysEl.value) days = JSON.parse(daysEl.value);
    } catch (e) { days = []; }
    if (!Array.isArray(days) || days.length === 0) days = [0, 1, 2, 3, 4, 5, 6];

    if (dialog) {
      dialog.querySelectorAll('.vtp-day-btn').forEach(function (btn) {
        const d = parseInt(btn.getAttribute('data-day'), 10);
        if (days.includes(d)) btn.classList.add('selected');
        else btn.classList.remove('selected');
      });
    }
  }
  function close() {
    if (!dialog) return;
    dialog.classList.remove('active');
    dialog.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (previousFocus && previousFocus.focus) previousFocus.focus();
  }
  function open() {
    if (!dialog) createDialog();
    previousFocus = document.activeElement;
    syncInputs();
    dialog.classList.add('active');
    dialog.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    setTimeout(function () { if (hourInput) hourInput.focus(); }, 30);
  }
  function createDialog() {
    dialog = document.createElement('div');
    dialog.className = 'volta-time-picker-overlay';
    dialog.id = 'volta-time-picker-dialog';
    dialog.setAttribute('role', 'presentation');
    dialog.setAttribute('aria-hidden', 'true');
    dialog.innerHTML =
      '<section class="volta-time-picker" role="dialog" aria-modal="true" aria-labelledby="volta-time-picker-title">' +
        '<h3 id="volta-time-picker-title" data-ar="اختر وقت التذكير">Choose reminder time</h3>' +
        '<p class="volta-time-picker-hint" data-ar="حدّد الساعة والدقيقة">Set the hour and minute</p>' +
        '<div class="volta-time-picker-fields">' +
          '<label class="volta-time-unit"><span data-ar="الساعات">Hours</span>' +
            '<span class="volta-time-stepper"><button type="button" data-step="hour" data-delta="-1" aria-label="Decrease hours">−</button>' +
            '<input id="volta-time-hour" type="number" inputmode="numeric" min="1" max="12" step="1" aria-label="Hours, 1 to 12">' +
            '<button type="button" data-step="hour" data-delta="1" aria-label="Increase hours">+</button></span></label>' +
          '<span class="volta-time-colon" aria-hidden="true">:</span>' +
          '<label class="volta-time-unit"><span data-ar="الدقائق">Minutes</span>' +
            '<span class="volta-time-stepper"><button type="button" data-step="minute" data-delta="-1" aria-label="Decrease minutes">−</button>' +
            '<input id="volta-time-minute" type="number" inputmode="numeric" min="0" max="59" step="1" aria-label="Minutes, 0 to 59">' +
            '<button type="button" data-step="minute" data-delta="1" aria-label="Increase minutes">+</button></span></label>' +
        '</div>' +
        '<label class="volta-time-period"><span data-ar="الفترة">Period</span><select id="volta-time-period" aria-label="AM or PM"><option value="AM">AM</option><option value="PM">PM</option></select></label>' +
        '<div class="vtp-repeat-section">' +
          '<div class="vtp-repeat-header">' +
            '<label for="vtp-repeat-toggle" class="vtp-repeat-label">' +
              '<i class="fa-solid fa-arrows-rotate" style="color:var(--accent);"></i>' +
              '<span data-ar="تكرار المنبه">Repeat Alarm</span>' +
            '</label>' +
            '<input type="checkbox" id="vtp-repeat-toggle" class="vtp-repeat-checkbox" />' +
          '</div>' +
          '<div id="vtp-days-wrap" class="vtp-days-wrap" style="display:none;">' +
            '<div class="vtp-days-title" data-ar="اختر الأيام">Repeat on:</div>' +
            '<div class="vtp-days-row">' +
              '<button type="button" class="vtp-day-btn" data-day="0" data-ar="أحد">Sun</button>' +
              '<button type="button" class="vtp-day-btn" data-day="1" data-ar="إثنين">Mon</button>' +
              '<button type="button" class="vtp-day-btn" data-day="2" data-ar="ثلاثاء">Tue</button>' +
              '<button type="button" class="vtp-day-btn" data-day="3" data-ar="أربعاء">Wed</button>' +
              '<button type="button" class="vtp-day-btn" data-day="4" data-ar="خميس">Thu</button>' +
              '<button type="button" class="vtp-day-btn" data-day="5" data-ar="جمعة">Fri</button>' +
              '<button type="button" class="vtp-day-btn" data-day="6" data-ar="سبت">Sat</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="volta-time-picker-actions"><button type="button" class="btn ghost" data-time-cancel data-ar="إلغاء">Cancel</button>' +
          '<button type="button" class="btn primary" data-time-save data-ar="تم">Done</button></div>' +
      '</section>';
    document.body.appendChild(dialog);
    hourInput = dialog.querySelector('#volta-time-hour');
    minuteInput = dialog.querySelector('#volta-time-minute');
    periodSelect = dialog.querySelector('#volta-time-period');
    repeatToggle = dialog.querySelector('#vtp-repeat-toggle');
    daysWrap = dialog.querySelector('#vtp-days-wrap');

    if (repeatToggle) {
      repeatToggle.addEventListener('change', function () {
        if (daysWrap) daysWrap.style.display = this.checked ? 'block' : 'none';
        if (this.checked) {
          const anySelected = dialog.querySelector('.vtp-day-btn.selected');
          if (!anySelected) {
            dialog.querySelectorAll('.vtp-day-btn').forEach(function (b) { b.classList.add('selected'); });
          }
        }
      });
    }

    dialog.addEventListener('click', function (event) {
      if (event.target === dialog || event.target.closest('[data-time-cancel]')) { close(); return; }
      const dayBtn = event.target.closest('.vtp-day-btn');
      if (dayBtn) {
        dayBtn.classList.toggle('selected');
        return;
      }
      const step = event.target.closest('[data-step]');
      if (step) {
        const input = step.dataset.step === 'hour' ? hourInput : minuteInput;
        const max = step.dataset.step === 'hour' ? 12 : 59;
        const min = step.dataset.step === 'hour' ? 1 : 0;
        const delta = Number(step.dataset.delta || 0);
        const current = clamp(input.value, min, max);
        input.value = pad(((current - min + delta + (max - min + 1)) % (max - min + 1)) + min);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
        return;
      }
      if (event.target.closest('[data-time-save]')) {
        const selectedHour = clamp(hourInput.value, 1, 12);
        const h = (selectedHour % 12) + (periodSelect && periodSelect.value === 'PM' ? 12 : 0);
        const m = clamp(minuteInput.value, 0, 59);
        updateDisplay(h, m);

        // Update repeat state
        const isRepeat = !!(repeatToggle && repeatToggle.checked);
        const repEl = document.getElementById('rem-repeat');
        const daysEl = document.getElementById('rem-repeat-days');
        const sumEl = document.getElementById('rem-repeat-summary');
        const selectedDays = [];

        if (isRepeat) {
          dialog.querySelectorAll('.vtp-day-btn.selected').forEach(function (b) {
            selectedDays.push(parseInt(b.getAttribute('data-day'), 10));
          });
          if (selectedDays.length === 0) {
            selectedDays.push(0, 1, 2, 3, 4, 5, 6);
          }
        }

        if (repEl) repEl.value = isRepeat ? '1' : '0';
        if (daysEl) daysEl.value = JSON.stringify(selectedDays);

        if (sumEl) {
          if (isRepeat) {
            const ar = (localStorage.getItem('vfit_lang') === 'ar');
            const dayNamesEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
            const dayNamesAr = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
            let label = '';
            if (selectedDays.length === 7) label = ar ? 'يومياً' : 'Daily';
            else if (selectedDays.length === 5 && [1, 2, 3, 4, 5].every(function (d) { return selectedDays.includes(d); })) label = ar ? 'أيام الأسبوع' : 'Weekdays';
            else if (selectedDays.length === 2 && [0, 6].every(function (d) { return selectedDays.includes(d); })) label = ar ? 'عطلة نهاية الأسبوع' : 'Weekends';
            else label = selectedDays.slice().sort(function (a, b) { return a - b; }).map(function (d) { return ar ? dayNamesAr[d] : dayNamesEn[d]; }).join(', ');

            sumEl.innerHTML = '<i class="fa-solid fa-arrows-rotate"></i> ' + (ar ? 'يتكرر في: ' : 'Repeats: ') + label;
            sumEl.style.display = 'block';
          } else {
            sumEl.style.display = 'none';
          }
        }

        if (source) source.dispatchEvent(new Event('change', { bubbles: true }));
        close();
      }
    });
    hourInput.addEventListener('input', function () { this.value = String(this.value).slice(0, 2); });
    minuteInput.addEventListener('input', function () { this.value = String(this.value).slice(0, 2); });
    dialog.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') { event.preventDefault(); close(); }
    });
    try { if (typeof applyTranslations === 'function') applyTranslations(); } catch (e) {}
  }

  function attach() {
    source = document.getElementById('rem-time');
    display = document.getElementById('rem-time-display');
    if (!source || !display || display.__timePickerReady) return;
    display.__timePickerReady = true;
    display.addEventListener('click', open);
    source.value = source.value || '09:00';
    const value = readTime(source.value);
    updateDisplay(value.hour, value.minute);
  }

  if (typeof window !== 'undefined') {
    window.VoltaTimePicker = { attach: attach, parse: readTime, format: formatTime };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach);
  else attach();
})();
