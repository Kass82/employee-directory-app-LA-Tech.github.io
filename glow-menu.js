/* Plain-web adaptation of the supplied spoonyvu glow-menu reference. */
(() => {
  'use strict';
  const nav = document.getElementById('primary-navigation');
  if (!nav?.classList.contains('glow-menu')) return;
  const icons = {
    home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
    directory: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    departments: '<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m3 10v-3a6 6 0 0 0-2-4"/>',
    about: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.1"/>',
    contact: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',
    messages: '<path d="M21 11a8 8 0 0 1-8 8H8l-5 3V11a9 9 0 0 1 18 0Z"/><path d="M8 11h8m-8 4h5"/>',
    account: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>'
  };
  function decorate() {
    for (const link of nav.querySelectorAll(':scope > a:not(.glow-item)')) {
      const label = link.textContent.trim();
      const href = link.getAttribute('href') || '';
      const kind = href.includes('messaging.html') ? 'messages' : href.startsWith('admin.html') ? 'account'
        : href === '#directory' ? 'directory' : href === '#Departments' ? 'departments'
        : href === '#About' ? 'about' : href === '#Contact' ? 'contact' : 'home';
      link.classList.add('glow-item');
      link.dataset.glow = kind;
      const front = document.createElement('span');
      front.className = 'glow-face glow-front';
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('viewBox', '0 0 24 24');
      icon.setAttribute('aria-hidden', 'true');
      icon.setAttribute('fill', 'none');
      icon.setAttribute('stroke', 'currentColor');
      icon.setAttribute('stroke-width', '1.8');
      icon.setAttribute('stroke-linecap', 'round');
      icon.setAttribute('stroke-linejoin', 'round');
      // Only fixed icon paths from the map above are used as markup.
      icon.innerHTML = icons[kind];
      const text = document.createElement('span');
      text.textContent = label;
      front.append(icon, text);
      const back = front.cloneNode(true);
      back.className = 'glow-face glow-back';
      back.setAttribute('aria-hidden', 'true');
      link.replaceChildren(front, back);
    }
  }
  decorate();
  // Messages may be inserted by the existing invitation-aware navigation.
  new MutationObserver(decorate).observe(nav, {childList: true});
})();
