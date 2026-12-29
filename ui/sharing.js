'use strict';

const PopupSharing = {
  create({ isBusy, show, status, scheduleNotice, onUnavailable }) {
    const { byId, make } = PopupDom;
    let sharingText = '';
    let shareTemplates = [];
    let shareTemplateIndex = 0;
    let shareRequest = 0;
    let shareQrTimer;
    let shareCopyTimer;
    let shareCopyRequest = 0;
    let sharedSchedule = null;
    let currentNotice = '';
    const drafts = new Map();

    function templatesFor({ address, region, schedule, date }, notice) {
      return drafts.get(notice) || [false, true].map(compact =>
        DtekSchedule.toText(address, region, schedule, { compact, date, notice }));
    }

    function shareSchedule(address, region, schedule, date) {
      if (isBusy()) return;
      const selection = { address, region, schedule, date };
      const notice = scheduleNotice(region.id, date);
      try {
        drafts.clear();
        shareTemplates = templatesFor(selection, notice);
        sharedSchedule = selection;
        currentNotice = notice;
        shareTemplateIndex = 0;
        sharingText = shareTemplates[0];
      } catch {
        status(I18n.t('schedule_share_schedule_missing_error'), true);
        return;
      }
      byId('share-text').value = sharingText;
      updateShareTemplateButtons();
      show('share', I18n.t('schedule_share_screen_title'));
      resizeShareText();
      updateShareQr();
    }
    function shareCopyStatus(message = '', error = false) {
      clearTimeout(shareCopyTimer);
      const notice = byId('share-copy-status');
      notice.textContent = message;
      notice.dataset.tone = error ? 'error' : 'neutral';
      notice.hidden = !message;
      if (message && !error) shareCopyTimer = setTimeout(() => shareCopyStatus(), 3000);
    }
    function updateShareTemplateButtons() {
      byId('share-template-previous').hidden = shareTemplateIndex === 0;
      byId('share-template-next').hidden = shareTemplateIndex >= shareTemplates.length - 1;
    }
    for (const [id, direction] of [['share-template-previous', -1], ['share-template-next', 1]]) {
      byId(id).addEventListener('click', () => {
        const next = shareTemplateIndex + direction;
        if (isBusy() || byId('share-view').hidden || next < 0 || next >= shareTemplates.length) return;
        shareTemplates[shareTemplateIndex] = byId('share-text').value;
        shareTemplateIndex = next;
        byId('share-text').value = shareTemplates[next];
        shareCopyRequest++;
        shareCopyStatus();
        updateShareTemplateButtons();
        resizeShareText();
        updateShareQr();
        byId(direction === 1 ? 'share-template-previous' : 'share-template-next').focus();
      });
    }
    function resizeShareText() {
      const input = byId('share-text');
      input.style.height = 'auto';
      input.style.height = `${input.scrollHeight}px`;
    }
    function updateShareQr(delay = 0) {
      sharingText = byId('share-text').value;
      const text = sharingText;
      const request = ++shareRequest;
      clearTimeout(shareQrTimer);
      byId('copy-shared-schedule').dataset.available = String(Boolean(text));
      byId('copy-shared-schedule').disabled = isBusy() || !text;
      if (!text || !delay) byId('share-qr').replaceChildren();
      byId('share-qr-status').textContent = text ? I18n.t('schedule_share_qr_generating_status') : I18n.t('schedule_share_qr_empty_text_hint');
      byId('share-qr-status').hidden = false;
      if (!text) return;
      if (delay) shareQrTimer = setTimeout(() => { void renderShareQr(text, request); }, delay);
      else void renderShareQr(text, request);
    }
    async function renderShareQr(text, request) {
      try {
        const { scheduleQrSvg } = await import('../schedule-sharing.mjs');
        if (request !== shareRequest) return;
        const frame = make('div', 'share-qr-frame');
        frame.innerHTML = scheduleQrSvg(text, { title: I18n.t('home_screen_title'), alt: I18n.t('schedule_share_qr_accessible_description') });
        for (const position of ['top-left', 'top-right', 'bottom-left', 'bottom-right']) {
          const corner = make('span', `qr-corner qr-corner-${position}`);
          corner.setAttribute('aria-hidden', 'true');
          frame.append(corner);
        }
        byId('share-qr').replaceChildren(frame);
        byId('share-qr-status').hidden = true;
      } catch {
        if (request !== shareRequest) return;
        byId('share-qr').replaceChildren();
        byId('share-qr-status').textContent = I18n.t('schedule_share_qr_generation_error');
      }
    }
    byId('share-message').addEventListener('click', event => {
      if (event.target === event.currentTarget) byId('share-text').focus();
    });
    byId('share-text').addEventListener('input', () => {
      shareCopyRequest++;
      shareCopyStatus();
      resizeShareText();
      status();
      updateShareQr(500);
    });
    byId('copy-shared-schedule').addEventListener('click', async () => {
      if (isBusy() || !sharingText || byId('share-view').hidden) return;
      const request = ++shareCopyRequest;
      const text = sharingText;
      const current = () => request === shareCopyRequest && !byId('share-view').hidden && sharingText === text;
      shareCopyStatus();
      try {
        await navigator.clipboard.writeText(text);
        if (current()) shareCopyStatus(I18n.t('schedule_share_copy_success'));
      } catch {
        if (current()) shareCopyStatus(I18n.t('schedule_share_copy_error'), true);
      }
    });
    function viewChanged(view) {
      shareCopyRequest++;
      shareCopyStatus();
      if (view !== 'share') {
        sharedSchedule = null;
        drafts.clear();
        sharingText = '';
        shareRequest++;
        clearTimeout(shareQrTimer);
      }
    }

    function refreshNotice() {
      if (!sharedSchedule) return;
      const notice = scheduleNotice(sharedSchedule.region.id, sharedSchedule.date);
      if (notice === currentNotice) return;
      if (!notice && !DtekSchedule.isValid(sharedSchedule.schedule)) { onUnavailable(); return; }
      const input = byId('share-text');
      shareTemplates[shareTemplateIndex] = input.value;
      drafts.set(currentNotice, shareTemplates);
      shareTemplates = templatesFor(sharedSchedule, notice);
      currentNotice = notice;
      input.value = shareTemplates[shareTemplateIndex];
      shareCopyRequest++;
      shareCopyStatus();
      resizeShareText();
      updateShareQr();
    }

    return { open: shareSchedule, viewChanged, refreshNotice };
  }
};
