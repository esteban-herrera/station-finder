(function () {
  'use strict';

  // ─── Config ────────────────────────────────────────────────────────────────

  const CONFIG = {
    SERVERS: [
      'https://de1.api.radio-browser.info/json',
      'https://nl1.api.radio-browser.info/json',
      'https://at1.api.radio-browser.info/json',
    ],
    PAGE_SIZE:    20,
    FILTER_LIMIT: 200,
    FETCH_TIMEOUT_MS: 8000,
  };

  // ─── State ─────────────────────────────────────────────────────────────────

  const state = {
    currentPage:  0,
    currentQuery: {},
    loading:      false,
    hasNext:      false,
  };

  // ─── API ───────────────────────────────────────────────────────────────────

  const API = {
    async fetchJSON(path, params) {
      const query = new URLSearchParams();
      for (const [k, v] of Object.entries(params || {})) {
        if (v !== '' && v !== null && v !== undefined) query.set(k, v);
      }
      const qs = query.toString() ? '?' + query.toString() : '';

      let lastError;
      for (const server of CONFIG.SERVERS) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), CONFIG.FETCH_TIMEOUT_MS);
        try {
          const res = await fetch(server + path + qs, {
            signal: controller.signal,
            headers: { 'User-Agent': 'StationFinder/1.0' },
          });
          clearTimeout(timer);
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return await res.json();
        } catch (err) {
          clearTimeout(timer);
          lastError = err;
          // Try next server
        }
      }
      throw lastError || new Error('All servers failed');
    },

    searchStations(query, offset) {
      return API.fetchJSON('/stations/search', {
        name:       query.name      || '',
        tag:        query.tag       || '',
        country:    query.country   || '',
        codec:      query.codec     || '',
        bitrateMin: query.bitrateMin || '',
        limit:      CONFIG.PAGE_SIZE + 1,
        offset:     offset,
        order:      'votes',
        reverse:    'true',
        hidebroken: 'true',
      });
    },

    fetchTags() {
      return API.fetchJSON('/tags', {
        order:   'stationcount',
        reverse: 'true',
        limit:   CONFIG.FILTER_LIMIT,
      });
    },

    fetchCountries() {
      return API.fetchJSON('/countries', {
        order:   'stationcount',
        reverse: 'true',
      });
    },

    fetchLanguages() {
      return API.fetchJSON('/languages', {
        order:   'stationcount',
        reverse: 'true',
        limit:   CONFIG.FILTER_LIMIT,
      });
    },
  };

  // ─── DOM ───────────────────────────────────────────────────────────────────

  const DOM = {
    searchInput:   null,
    genreSelect:   null,
    countrySelect: null,
    codecSelect:   null,
    bitrateSelect: null,
    searchBtn:     null,
    themeToggle:   null,
    themeLabel:    null,
    resultsList:   null,
    pagination:    null,
    prevBtn:       null,
    nextBtn:       null,
    pageIndicator: null,
    statusLoading: null,
    statusEmpty:   null,
    statusError:   null,
    errorMessage:  null,
    retryBtn:      null,

    init() {
      DOM.searchInput   = document.getElementById('search-input');
      DOM.genreSelect   = document.getElementById('genre-select');
      DOM.countrySelect = document.getElementById('country-select');
      DOM.codecSelect   = document.getElementById('codec-select');
      DOM.bitrateSelect = document.getElementById('bitrate-select');
      DOM.searchBtn     = document.getElementById('search-btn');
      DOM.resultsList   = document.getElementById('results-list');
      DOM.pagination    = document.getElementById('pagination');
      DOM.prevBtn       = document.getElementById('prev-btn');
      DOM.nextBtn       = document.getElementById('next-btn');
      DOM.pageIndicator = document.getElementById('page-indicator');
      DOM.statusLoading = document.getElementById('status-loading');
      DOM.statusEmpty   = document.getElementById('status-empty');
      DOM.statusError   = document.getElementById('status-error');
      DOM.errorMessage  = document.getElementById('error-message');
      DOM.retryBtn      = document.getElementById('retry-btn');
      DOM.themeToggle   = document.getElementById('theme-toggle');
      DOM.themeLabel    = document.getElementById('theme-label');
    },

    showState(which) {
      DOM.statusLoading.hidden = which !== 'loading';
      DOM.statusEmpty.hidden   = which !== 'empty';
      DOM.statusError.hidden   = which !== 'error';

      if (which === 'results') {
        DOM.resultsList.hidden = false;
      } else if (which === 'loading') {
        // Keep results visible during load to avoid layout jump;
        // clear them once new results arrive
      } else {
        DOM.resultsList.hidden = true;
        DOM.resultsList.innerHTML = '';
        DOM.pagination.hidden = true;
      }
    },

    renderResults(stations) {
      const frag = document.createDocumentFragment();

      for (const station of stations) {
        const li = document.createElement('li');
        li.className = 'station-card';

        // Primary row
        const primary = document.createElement('div');
        primary.className = 'station-primary';

        const nameEl = document.createElement('span');
        nameEl.className = 'station-name';
        nameEl.textContent = station.name || 'Unknown Station';

        const copyBtn = document.createElement('button');
        copyBtn.className = 'copy-btn';
        copyBtn.type = 'button';
        copyBtn.textContent = 'Copy URL';
        copyBtn.dataset.url = station.url_resolved || station.url || '';
        copyBtn.setAttribute('aria-label', 'Copy stream URL for ' + (station.name || 'station'));

        primary.appendChild(nameEl);
        primary.appendChild(copyBtn);

        // Meta row
        const meta = document.createElement('div');
        meta.className = 'station-meta';

        const countryEl = document.createElement('span');
        countryEl.className = 'station-country';
        countryEl.textContent = station.country || '';

        const tagsEl = document.createElement('span');
        tagsEl.className = 'station-tags';
        if (station.tags) {
          const tags = station.tags.split(',')
            .map(t => t.trim())
            .filter(t => t.length > 0)
            .slice(0, 4);
          tagsEl.textContent = tags.join(' · ');
        }

        const bitrateEl = document.createElement('span');
        bitrateEl.className = 'station-bitrate';
        const parts = [];
        if (station.bitrate) parts.push(station.bitrate + ' kbps');
        if (station.codec)   parts.push(station.codec.toUpperCase());
        bitrateEl.textContent = parts.join(' · ');

        meta.appendChild(countryEl);
        meta.appendChild(tagsEl);
        meta.appendChild(bitrateEl);

        li.appendChild(primary);
        li.appendChild(meta);
        frag.appendChild(li);
      }

      DOM.resultsList.innerHTML = '';
      DOM.resultsList.appendChild(frag);
      DOM.resultsList.hidden = false;
    },

    populateSelect(el, items, labelKey, valueKey) {
      const first = el.options[0]; // preserve "All X" option
      const sorted = items
        .filter(item => item[labelKey] && item[labelKey].trim())
        .sort((a, b) => a[labelKey].localeCompare(b[labelKey], undefined, { sensitivity: 'base' }));
      el.innerHTML = '';
      el.appendChild(first);
      for (const item of sorted) {
        const opt = document.createElement('option');
        opt.value = item[valueKey] || '';
        opt.textContent = item[labelKey] || item[valueKey] || '';
        el.appendChild(opt);
      }
    },

    updatePagination(page, hasNext) {
      const hasPrev = page > 0;
      DOM.prevBtn.disabled = !hasPrev;
      DOM.nextBtn.disabled = !hasNext;
      DOM.pageIndicator.textContent = 'Page ' + (page + 1);
      DOM.pagination.hidden = (!hasPrev && !hasNext);
    },
  };

  // ─── Clipboard ─────────────────────────────────────────────────────────────

  const Clipboard = {
    async copy(text, btn) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          Clipboard._execCommandFallback(text);
        }
      } catch (_err) {
        // clipboard.writeText may throw (permissions, non-HTTPS)
        Clipboard._execCommandFallback(text);
      }

      btn.textContent = 'Copied!';
      btn.classList.add('copied');
      setTimeout(() => {
        btn.textContent = 'Copy URL';
        btn.classList.remove('copied');
      }, 2000);
    },

    _execCommandFallback(text) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try { document.execCommand('copy'); } catch (_) {}
      document.body.removeChild(ta);
    },
  };

  // ─── Theme ─────────────────────────────────────────────────────────────────

  const Theme = {
    STORAGE_KEY: 'station-finder-theme',

    init() {
      const saved = localStorage.getItem(Theme.STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') {
        document.documentElement.dataset.theme = saved;
      }
      Theme._update();
      DOM.themeToggle.addEventListener('click', Theme.toggle);
    },

    toggle() {
      const next = Theme._isDark() ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      localStorage.setItem(Theme.STORAGE_KEY, next);
      Theme._update();
    },

    _isDark() {
      const t = document.documentElement.dataset.theme;
      if (t === 'dark')  return true;
      if (t === 'light') return false;
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    },

    _update() {
      const isDark = Theme._isDark();
      DOM.themeToggle.setAttribute('aria-checked', String(isDark));
      DOM.themeLabel.textContent = isDark ? '☀︎' : '☽';
    },
  };

  // ─── Helpers ───────────────────────────────────────────────────────────────

  function setSelectDefault(el, substring) {
    for (const opt of Array.from(el.options)) {
      if (opt.value.toLowerCase().includes(substring.toLowerCase())) {
        el.value = opt.value;
        return;
      }
    }
  }

  // ─── App ───────────────────────────────────────────────────────────────────

  const App = {
    async init() {
      DOM.init();
      Theme.init();

      // Event bindings
      DOM.searchBtn.addEventListener('click', App.search);
      DOM.searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') App.search();
      });
      DOM.prevBtn.addEventListener('click', () => App.changePage(-1));
      DOM.nextBtn.addEventListener('click', () => App.changePage(+1));
      DOM.retryBtn.addEventListener('click', App.loadPage);

      // Event delegation for copy buttons
      DOM.resultsList.addEventListener('click', (e) => {
        const btn = e.target.closest('.copy-btn');
        if (!btn) return;
        const url = btn.dataset.url;
        if (url) Clipboard.copy(url, btn);
      });

      // Load filter dropdowns concurrently; degrade gracefully if any fail
      const [tagsResult, countriesResult] = await Promise.allSettled([
        API.fetchTags(),
        API.fetchCountries(),
      ]);

      if (tagsResult.status === 'fulfilled') {
        DOM.populateSelect(DOM.genreSelect, tagsResult.value, 'name', 'name');
      }
      if (countriesResult.status === 'fulfilled') {
        DOM.populateSelect(DOM.countrySelect, countriesResult.value, 'name', 'name');
        setSelectDefault(DOM.countrySelect, 'The United States of America');
      }

      // Initial search using default filter values
      await App.search();
    },

    search() {
      if (state.loading) return;
      state.currentPage = 0;
      state.currentQuery = {
        name:       DOM.searchInput.value.trim(),
        tag:        DOM.genreSelect.value,
        country:    DOM.countrySelect.value,
        codec:      DOM.codecSelect.value,
        bitrateMin: DOM.bitrateSelect.value,
      };
      App.loadPage();
    },

    async loadPage() {
      if (state.loading) return;
      state.loading = true;
      DOM.searchBtn.disabled = true;
      DOM.showState('loading');

      const offset = state.currentPage * CONFIG.PAGE_SIZE;

      try {
        const raw = await API.searchStations(state.currentQuery, offset);
        const hasNext = raw.length > CONFIG.PAGE_SIZE;
        const stations = hasNext ? raw.slice(0, CONFIG.PAGE_SIZE) : raw;
        state.hasNext = hasNext;

        if (stations.length === 0) {
          DOM.showState('empty');
          DOM.pagination.hidden = true;
        } else {
          DOM.renderResults(stations);
          DOM.showState('results');
          DOM.updatePagination(state.currentPage, hasNext);
        }
      } catch (err) {
        DOM.errorMessage.textContent = 'Could not reach radio-browser.info. Check your connection and try again.';
        DOM.showState('error');
      } finally {
        state.loading = false;
        DOM.searchBtn.disabled = false;
      }
    },

    changePage(direction) {
      state.currentPage += direction;
      App.loadPage();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
  };

  document.addEventListener('DOMContentLoaded', App.init);

})();
