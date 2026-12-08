'use strict';

const PopupAddressMenu = {
  create({ isBusy, getAddresses, onEdit, onMove, onDelete, onOpen }) {
    const { make, makeIcon } = PopupDom;
    let addressMenu = null;
    function closeAddressMenu(restoreFocus = true) {
      if (!addressMenu) return;
      const { menu, opener } = addressMenu;
      addressMenu = null;
      menu.remove();
      opener.setAttribute('aria-expanded', 'false');
      opener.removeAttribute('aria-controls');
      if (restoreFocus && opener.isConnected) opener.focus();
    }
    function openAddressMenu(address, opener) {
      if (isBusy()) return;
      const same = addressMenu?.opener === opener;
      closeAddressMenu(false);
      if (same) return;
      onOpen();
      const menu = make('div', 'address-menu');
      menu.id = 'address-menu';
      menu.setAttribute('role', 'menu');
      menu.setAttribute('aria-label', opener.getAttribute('aria-label'));
      const items = getAddresses().filter(item => item.region === address.region);
      const index = items.findIndex(item => item.id === address.id);
      const actions = [
        ['address_menu_edit', 'edit', () => onEdit(address), true],
        ['address_menu_move_up', 'arrow-up', () => onMove(address, -1), index > 0],
        ['address_menu_move_down', 'arrow-down', () => onMove(address, 1), index < items.length - 1],
        ['address_menu_delete', 'delete', () => onDelete(address), true]
      ];
      for (const [key, iconName, action, available] of actions) {
        if (!available) continue;
        const item = make('button', key === 'address_menu_delete' ? 'address-menu-delete' : '');
        const icon = makeIcon(iconName);
        item.append(icon, make('span', '', I18n.t(key)));
        item.type = 'button';
        item.setAttribute('role', 'menuitem');
        item.tabIndex = -1;
        item.addEventListener('click', () => { closeAddressMenu(); action(); });
        menu.append(item);
      }
      addressMenu = { menu, opener };
      opener.setAttribute('aria-expanded', 'true');
      opener.setAttribute('aria-controls', menu.id);
      document.body.append(menu);
      const bounds = opener.getBoundingClientRect();
      menu.style.left = `${Math.max(8, Math.min(bounds.right - menu.offsetWidth, window.innerWidth - menu.offsetWidth - 8))}px`;
      menu.style.top = `${Math.max(8, Math.min(bounds.bottom + 4, window.innerHeight - menu.offsetHeight - 8))}px`;
      menu.querySelector('button:not(:disabled)').focus();
    }
    document.addEventListener('pointerdown', event => {
      if (addressMenu && !addressMenu.menu.contains(event.target) && !addressMenu.opener.contains(event.target)) closeAddressMenu(false);
    });
    document.addEventListener('focusin', event => {
      if (addressMenu && !addressMenu.menu.contains(event.target) && event.target !== addressMenu.opener) closeAddressMenu(false);
    });
    document.addEventListener('keydown', event => {
      if (!addressMenu) return;
      if (event.key === 'Escape') { event.preventDefault(); closeAddressMenu(); return; }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const items = [...addressMenu.menu.querySelectorAll('button:not(:disabled)')];
      const index = items.indexOf(document.activeElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
        (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
      items[next].focus();
    });
    window.addEventListener('resize', () => closeAddressMenu(false));
    document.addEventListener('scroll', () => closeAddressMenu(false), true);

    return { open: openAddressMenu, close: closeAddressMenu };
  }
};
