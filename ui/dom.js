'use strict';

const PopupDom = (() => {
  const byId = id => document.getElementById(id);
  function make(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }
  function makeIcon(name) {
    const icon = make('span', `ui-icon icon-${name}`);
    icon.setAttribute('aria-hidden', 'true');
    return icon;
  }
  function initSelectPointers() {
    for (const select of document.querySelectorAll('select')) {
      select.addEventListener('pointermove', event => {
        const bounds = select.getBoundingClientRect();
        select.classList.toggle('over-select-arrow', event.target === select &&
          event.clientX >= bounds.right - 30 && event.clientX <= bounds.right - 6 &&
          event.clientY >= bounds.top + (bounds.height - 24) / 2 && event.clientY <= bounds.top + (bounds.height + 24) / 2);
      });
      select.addEventListener('pointerleave', () => select.classList.remove('over-select-arrow'));
    }
  }
  return { byId, make, makeIcon, initSelectPointers };
})();
