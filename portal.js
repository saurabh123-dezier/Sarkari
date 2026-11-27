// Shared rendering, search, clock, navigation, and back-to-top utilities for the portal.
(function () {
  const MAX_HOME_ITEMS = 20;

  function createUpdateListItem(item) {
    const li = document.createElement('li');
    li.dataset.terms = item.terms || item.title || '';

    const link = document.createElement('a');
    link.href = item.href || '#info';
    if (item.href && item.href !== '#info') {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    link.appendChild(document.createTextNode(item.title || ''));

    if (item.tag) {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = item.tag;
      link.appendChild(document.createTextNode(' '));
      link.appendChild(tag);
    }

    li.appendChild(link);
    return li;
  }

  function renderCategoryList(ulElement, items, limit) {
    if (!ulElement || !Array.isArray(items)) return 0;
    const visibleItems = typeof limit === 'number' ? items.slice(0, limit) : items;
    const fragment = document.createDocumentFragment();
    visibleItems.forEach((item) => fragment.appendChild(createUpdateListItem(item)));
    ulElement.innerHTML = '';
    ulElement.appendChild(fragment);
    return visibleItems.length;
  }

  function initHeaderAndFooter() {
    const now = new Date();
    const todayEl = document.getElementById('today');
    if (todayEl) {
      todayEl.textContent = now.toLocaleDateString('en-IN', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
    }

    const digitalClock = document.getElementById('digitalClock');
    if (digitalClock) {
      const updateClock = () => {
        digitalClock.textContent = new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false
        });
      };
      updateClock();
      setInterval(updateClock, 1000);
    }

    const yearEl = document.getElementById('year');
    if (yearEl) {
      yearEl.textContent = now.getFullYear();
    }
  }

  function initNavigationAndScroll() {
    const menu = document.getElementById('menu');
    const nav = document.getElementById('navLinks');
    if (menu && nav) {
      menu.addEventListener('click', () => {
        const open = nav.classList.toggle('open');
        menu.setAttribute('aria-expanded', open);
      });
      nav.querySelectorAll('a').forEach((a) =>
        a.addEventListener('click', () => {
          nav.classList.remove('open');
          menu.setAttribute('aria-expanded', 'false');
        })
      );
    }

    const back = document.getElementById('back');
    if (back) {
      window.addEventListener('scroll', () => back.classList.toggle('show', window.scrollY > 350));
      back.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    }
  }

  function initSearchFilter() {
    const search = document.getElementById('searchInput');
    const searchForm = document.getElementById('searchForm');
    const entries = [...document.querySelectorAll('.panel li')];
    const panels = [...document.querySelectorAll('.panel')];
    const empty = document.getElementById('empty');

    if (!search || !panels.length) return;

    function filter() {
      const q = search.value.trim().toLocaleLowerCase('en');
      let count = 0;
      entries.forEach((item) => {
        const text = (item.textContent + ' ' + (item.dataset.terms || '')).toLocaleLowerCase('en');
        const show = !q || text.includes(q);
        item.hidden = !show;
        if (show) count++;
      });
      panels.forEach((panel) => {
        panel.hidden = !panel.querySelector('li:not([hidden])');
      });
      if (empty) {
        empty.style.display = count ? 'none' : 'block';
      }
    }

    search.addEventListener('input', filter);
    if (searchForm) {
      searchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        filter();
        const updatesEl = document.getElementById('updates');
        if (updatesEl) {
          updatesEl.scrollIntoView({ behavior: 'smooth' });
        }
      });
    }
  }

  function initToast() {
    const toast = document.getElementById('toast');
    if (!toast) return;
    let timer;
    document.querySelectorAll('.panel a[href="#info"]').forEach((a) =>
      a.addEventListener('click', (e) => {
        e.preventDefault();
        toast.classList.add('show');
        clearTimeout(timer);
        timer = setTimeout(() => toast.classList.remove('show'), 2400);
      })
    );
  }

  function renderPortalLists() {
    const data = window.PORTAL_DATA;
    if (!data) return;

    const lists = document.querySelectorAll('[data-category]');
    lists.forEach((ul) => {
      const category = ul.dataset.category;
      const items = data[category];
      if (!Array.isArray(items)) return;

      const limitAttr = ul.dataset.limit;
      const limit = limitAttr === 'all' ? undefined : Number(limitAttr) || MAX_HOME_ITEMS;
      const renderedCount = renderCategoryList(ul, items, limit);

      const countTargetId = ul.dataset.countTarget;
      if (countTargetId) {
        const countEl = document.getElementById(countTargetId);
        if (countEl) {
          countEl.textContent = `${renderedCount} Updates`;
        }
      }
    });
  }

  initHeaderAndFooter();
  initNavigationAndScroll();
  renderPortalLists();
  initSearchFilter();
  initToast();
})();
