'use strict';

const PopupCalendar = {
  create({ isBusy, onChange, clearStatus }) {
    const { byId, make } = PopupDom;
    function dateStatus(message = '') {
      const notice = byId('date-feedback');
      notice.textContent = message;
      notice.hidden = !message;
    }
    let selectedDate = DtekSchedule.dateKey();
    let dateDraft = false;
    let calendarDate = selectedDate;
    let calendarOpener;
    let restoringCalendarFocus = false;
    function selectDate(date) {
      if (isBusy()) return;
      if (!DtekSchedule.validDate(date)) {
        byId('schedule-date').value = I18n.formatDate(selectedDate);
        return;
      }
      dateDraft = false;
      byId('schedule-date').removeAttribute('aria-invalid');
      dateStatus();
      selectedDate = date;
      closeCalendar(false);
      onChange();
      clearStatus();
    }
    function commitTypedDate() {
      if (isBusy() || !dateDraft) return;
      const input = byId('schedule-date');
      const date = I18n.parseDate(input.value);
      if (!DtekSchedule.validDate(date)) {
        input.setAttribute('aria-invalid', 'true');
        dateStatus(I18n.t('date_input_invalid_error', [I18n.datePlaceholder]));
        return;
      }
      selectDate(date);
    }
    const dateInput = byId('schedule-date');
    let activeDatePart = null;
    let pointingAtDate = false;
    function datePartAtCaret(position = dateInput.selectionStart) {
      return [...dateInput.value.matchAll(/\d+/g)].slice(0, 3).find(part =>
        position >= part.index && position <= part.index + part[0].length);
    }
    function selectDatePart(onFocus = false) {
      if (document.activeElement !== dateInput || pointingAtDate || (!onFocus && dateInput.selectionStart !== dateInput.selectionEnd)) return;
      const part = datePartAtCaret(onFocus ? 0 : dateInput.selectionStart);
      if (!part) return;
      if (onFocus || activeDatePart !== part.index) {
        activeDatePart = part.index;
        dateInput.setSelectionRange(part.index, part.index + part[0].length);
      }
    }
    dateInput.addEventListener('pointerdown', () => { pointingAtDate = true; });
    document.addEventListener('pointerup', () => {
      if (!pointingAtDate) return;
      pointingAtDate = false;
      selectDatePart();
    });
    document.addEventListener('pointercancel', () => { pointingAtDate = false; });
    dateInput.addEventListener('blur', () => { activeDatePart = null; pointingAtDate = false; });
    document.addEventListener('selectionchange', () => selectDatePart());
    dateInput.addEventListener('input', () => {
      dateDraft = true;
      // Editing can move component boundaries; keep typing from triggering selection.
      activeDatePart = datePartAtCaret()?.index ?? null;
    });
    byId('schedule-date').addEventListener('change', commitTypedDate);
    byId('schedule-date').addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        commitTypedDate();
      } else if (event.key === 'Escape') {
        dateDraft = false;
        byId('schedule-date').value = I18n.formatDate(selectedDate);
        byId('schedule-date').removeAttribute('aria-invalid');
        dateStatus();
        clearStatus();
      } else if (event.altKey && event.key === 'ArrowDown') {
        event.preventDefault();
        toggleCalendar(event);
      }
    });
    byId('date-previous').addEventListener('click', () => selectDate(DtekSchedule.shiftDate(selectedDate, -1)));
    byId('date-next').addEventListener('click', () => selectDate(DtekSchedule.shiftDate(selectedDate, 1)));
    byId('date-today').addEventListener('click', () => selectDate(DtekSchedule.dateKey()));
    byId('date-tomorrow').addEventListener('click', () => selectDate(DtekSchedule.shiftDate(DtekSchedule.dateKey(), 1)));
    function localizeMonthOptions() {
      byId('calendar-month').replaceChildren();
      for (let index = 0; index < 12; index++) {
        const name = new Intl.DateTimeFormat(I18n.locale, { month: 'long', timeZone: 'UTC' })
          .format(new Date(Date.UTC(2024, index, 1)));
        const option = make('option', '', name);
        option.value = index + 1;
        byId('calendar-month').append(option);
      }
    }
    localizeMonthOptions();
    const calendarKey = (year, month, day) => `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const calendarDay = key => new Date(key + 'T12:00:00Z');
    const daysInMonth = (year, month) => {
      const date = calendarDay(calendarKey(year, month, 1));
      date.setUTCMonth(date.getUTCMonth() + 1, 0);
      return date.getUTCDate();
    };
    function closeCalendar(restoreFocus = true) {
      byId('date-calendar').hidden = true;
      for (const id of ['schedule-date', 'date-picker-toggle', 'date-other']) byId(id).setAttribute('aria-expanded', 'false');
      if (restoreFocus) {
        restoringCalendarFocus = true;
        try { calendarOpener?.focus(); }
        finally { restoringCalendarFocus = false; }
      }
    }
    function positionCalendar() {
      const panel = byId('date-calendar');
      if (panel.hidden) return;
      const viewport = document.documentElement;
      const anchor = byId('schedule-date-control').getBoundingClientRect();
      const gap = 3;
      const inset = 16;
      const below = Math.max(0, viewport.clientHeight - anchor.bottom - gap - inset);
      const above = Math.max(0, anchor.top - gap - inset);
      const openAbove = below < Math.min(panel.scrollHeight + 2, 220) && above > below;
      const available = openAbove ? above : below;
      panel.style.maxHeight = `${available}px`;
      const bounds = panel.getBoundingClientRect();
      panel.style.top = `${openAbove ? anchor.top - gap - bounds.height : anchor.bottom + gap}px`;
      panel.style.left = `${Math.max(inset, Math.min((anchor.left + anchor.right - bounds.width) / 2, viewport.clientWidth - bounds.width - inset))}px`;
    }
    function renderCalendar(focus = false) {
      const [year, month] = calendarDate.split('-').map(Number);
      byId('calendar-month').value = month;
      byId('calendar-year').value = year;
      byId('calendar-previous').disabled = year === 1 && month === 1;
      byId('calendar-next').disabled = year === 9999 && month === 12;
      byId('calendar-year-previous').disabled = year === 1;
      byId('calendar-year-next').disabled = year === 9999;
      const grid = byId('calendar-grid');
      grid.setAttribute('aria-label', new Intl.DateTimeFormat(I18n.locale, {
        month: 'long', year: 'numeric', timeZone: 'UTC'
      }).format(calendarDay(calendarKey(year, month, 1))));
      grid.replaceChildren();
      const headers = make('div');
      headers.setAttribute('role', 'row');
      for (let index = 0; index < 7; index++) {
        const name = new Intl.DateTimeFormat(I18n.locale, { weekday: 'short', timeZone: 'UTC' })
          .format(new Date(Date.UTC(2024, 0, 7 + (I18n.firstWeekday + index) % 7)));
        const header = make('span', '', name);
        header.setAttribute('role', 'columnheader');
        headers.append(header);
      }
      grid.append(headers);
      const offset = (calendarDay(calendarKey(year, month, 1)).getUTCDay() - I18n.firstWeekday + 7) % 7;
      const count = daysInMonth(year, month);
      const today = DtekSchedule.dateKey();
      let row;
      let focused;
      for (let slot = 0; slot < Math.ceil((offset + count) / 7) * 7; slot++) {
        if (slot % 7 === 0) {
          row = make('div');
          row.setAttribute('role', 'row');
          grid.append(row);
        }
        const cell = make('div');
        cell.setAttribute('role', 'gridcell');
        row.append(cell);
        const day = slot - offset + 1;
        if (day < 1 || day > count) continue;
        const key = calendarKey(year, month, day);
        cell.setAttribute('aria-selected', String(key === selectedDate));
        const button = make('button', 'calendar-day', day);
        button.type = 'button';
        button.dataset.date = key;
        button.tabIndex = key === calendarDate ? 0 : -1;
        button.setAttribute('aria-label', new Intl.DateTimeFormat(I18n.locale, {
          timeZone: 'UTC', dateStyle: 'full'
        }).format(calendarDay(key)));
        if (key === today) button.setAttribute('aria-current', 'date');
        button.addEventListener('click', () => { selectDate(key); closeCalendar(); });
        button.addEventListener('focus', () => {
          calendarDate = key;
          for (const item of grid.querySelectorAll('button')) item.tabIndex = item === button ? 0 : -1;
        });
        button.addEventListener('keydown', event => calendarKeydown(event, key));
        cell.append(button);
        if (key === calendarDate) focused = button;
      }
      positionCalendar();
      if (focus) focused?.focus();
    }
    function moveCalendarMonth(offset, focus = false) {
      const [year, month, day] = calendarDate.split('-').map(Number);
      const index = (year - 1) * 12 + month - 1 + offset;
      if (index < 0 || index >= 9999 * 12) return;
      const nextYear = Math.floor(index / 12) + 1;
      const nextMonth = index % 12 + 1;
      calendarDate = calendarKey(nextYear, nextMonth, Math.min(day, daysInMonth(nextYear, nextMonth)));
      renderCalendar(focus);
    }
    function calendarKeydown(event, key) {
      const weekday = (calendarDay(key).getUTCDay() - I18n.firstWeekday + 7) % 7;
      const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday };
      if (Object.hasOwn(offsets, event.key)) {
        event.preventDefault();
        calendarDate = DtekSchedule.shiftDate(key, offsets[event.key]) || key;
        renderCalendar(true);
      } else if (event.key === 'PageUp' || event.key === 'PageDown') {
        event.preventDefault();
        moveCalendarMonth((event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1), true);
      }
    }
    function openCalendar(opener, focusDays = true) {
      if (isBusy() || !byId('date-calendar').hidden) return;
      calendarOpener = opener;
      calendarDate = selectedDate;
      byId('date-calendar').hidden = false;
      for (const id of ['schedule-date', 'date-picker-toggle', 'date-other']) byId(id).setAttribute('aria-expanded', 'true');
      renderCalendar(focusDays);
    }
    function toggleCalendar(event) {
      if (isBusy()) return;
      if (!byId('date-calendar').hidden) { closeCalendar(); return; }
      if (event.currentTarget === byId('date-picker-toggle')) {
        dateInput.focus();
        selectDatePart(true);
        openCalendar(dateInput, false);
        return;
      }
      openCalendar(event.currentTarget);
    }
    byId('schedule-date').addEventListener('focus', () => {
      selectDatePart(true);
      if (!restoringCalendarFocus) openCalendar(byId('schedule-date'), false);
    });
    byId('schedule-date-control').addEventListener('click', event => {
      if (isBusy() || event.target.closest('#date-picker-toggle')) return;
      byId('schedule-date').focus();
      openCalendar(byId('schedule-date'), false);
    });
    byId('date-other').setAttribute('aria-controls', 'date-calendar');
    byId('date-other').setAttribute('aria-expanded', 'false');
    byId('date-other').addEventListener('click', toggleCalendar);
    byId('date-picker-toggle').addEventListener('click', toggleCalendar);
    byId('calendar-previous').addEventListener('click', () => moveCalendarMonth(-1));
    byId('calendar-next').addEventListener('click', () => moveCalendarMonth(1));
    byId('calendar-year-previous').addEventListener('click', () => moveCalendarMonth(-12));
    byId('calendar-year-next').addEventListener('click', () => moveCalendarMonth(12));
    function changeCalendarMonth() {
      const year = Number(byId('calendar-year').value);
      const month = Number(byId('calendar-month').value);
      if (!Number.isInteger(year) || year < 1 || year > 9999) { renderCalendar(); return; }
      const day = Number(calendarDate.slice(-2));
      calendarDate = calendarKey(year, month, Math.min(day, daysInMonth(year, month)));
      renderCalendar();
    }
    byId('calendar-month').addEventListener('change', changeCalendarMonth);
    byId('calendar-year').addEventListener('change', changeCalendarMonth);
    document.defaultView?.addEventListener('resize', positionCalendar);
    document.addEventListener('scroll', event => {
      if (!byId('date-calendar').contains(event.target)) positionCalendar();
    }, true);
    document.addEventListener('keydown', event => {
      if (event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey && !byId('date-calendar').hidden) {
        const controls = [...byId('date-calendar').querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)')]
          .filter(control => control.tabIndex >= 0);
        let target;
        if (!event.shiftKey && (event.target === dateInput || event.target === byId('date-picker-toggle'))) target = controls[0];
        else if (event.shiftKey && event.target === controls[0]) target = byId('date-picker-toggle');
        else if (!event.shiftKey && event.target === controls.at(-1) && !byId('date-next').disabled) target = byId('date-next');
        if (target) {
          event.preventDefault();
          target.focus();
        }
      }
      if (event.key === 'Escape' && !byId('date-calendar').hidden) {
        event.preventDefault();
        closeCalendar();
      }
    });
    document.addEventListener('click', event => {
      if (!byId('date-calendar').hidden && !event.target.closest('#date-calendar, #schedule-date-control, #date-other')) closeCalendar(false);
    });
    document.addEventListener('focusin', event => {
      if (!byId('date-calendar').hidden && !event.target.closest('#date-calendar, #schedule-date-control, #date-other')) closeCalendar(false);
    });
    function renderControls() {
      if (!dateDraft) byId('schedule-date').value = I18n.formatDate(selectedDate);
      const today = DtekSchedule.dateKey();
      const shortcut = selectedDate === today ? 'today' : selectedDate === DtekSchedule.shiftDate(today, 1) ? 'tomorrow' : 'other';
      for (const name of ['today', 'tomorrow', 'other']) {
        byId('date-' + name).setAttribute('aria-pressed', String(name === shortcut));
      }
      for (const [id, offset] of [['date-previous', -1], ['date-next', 1]]) {
        const available = DtekSchedule.shiftDate(selectedDate, offset) !== null;
        byId(id).dataset.available = String(available);
        byId(id).disabled = isBusy() || !available;
      }
    }
    function localize() {
      localizeMonthOptions();
      dateDraft = false;
    }

    return { get value() { return selectedDate; }, close: closeCalendar, render: renderControls, localize };
  }
};
