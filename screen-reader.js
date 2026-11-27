// Accessible Screen Text Reader (Text-to-Speech) widget for all portal pages.
(function () {
  if (window.__SCIT_SCREEN_READER__) return;
  window.__SCIT_SCREEN_READER__ = true;

  const SUPPORTED = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  const BLOCK_SELECTOR = 'h1, h2, h3, h4, h5, h6, p, li, tr, label, .ticker, .notice, .eyebrow';
  const NESTED_BLOCK_SELECTOR = 'h1, h2, h3, h4, h5, h6, p, ul, ol, table, .ticker, .notice';
  const TAP_CANDIDATE_SELECTOR = 'h1, h2, h3, h4, h5, h6, p, li, td, th, label, .ticker, .notice, .eyebrow, .content, a';

  function init() {
    if (!document.body) return;

    injectPageStyles();

    const host = document.createElement('div');
    host.id = 'sr-reader-host';
    document.body.appendChild(host);

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = getTemplate();

    const refs = {
      launcher: shadow.getElementById('sr-launcher'),
      launcherDot: shadow.getElementById('sr-launcher-dot'),
      panel: shadow.getElementById('sr-panel'),
      closeBtn: shadow.getElementById('sr-close'),
      status: shadow.getElementById('sr-status'),
      playBtn: shadow.getElementById('sr-play'),
      stopBtn: shadow.getElementById('sr-stop'),
      prevBtn: shadow.getElementById('sr-prev'),
      nextBtn: shadow.getElementById('sr-next'),
      tapBtn: shadow.getElementById('sr-tap'),
      selBtn: shadow.getElementById('sr-selection-btn'),
      voiceSelect: shadow.getElementById('sr-voice'),
      speedGroup: shadow.getElementById('sr-speed-group'),
      selPill: shadow.getElementById('sr-sel-pill')
    };

    const state = {
      open: false,
      mode: 'idle', // 'idle' | 'page' | 'single'
      paused: false,
      tapMode: false,
      rate: loadStoredNumber('scit_sr_rate', 1),
      voiceUri: loadStoredString('scit_sr_voice', 'auto'),
      blocks: [],
      index: 0,
      token: 0,
      voices: [],
      activeEl: null,
      hoverEl: null,
      pendingSelectionText: ''
    };

    function setStatus(text) {
      refs.status.textContent = text;
    }

    function updateUI() {
      refs.panel.hidden = !state.open;
      refs.launcher.setAttribute('aria-expanded', String(state.open));

      const isSpeaking = state.mode !== 'idle';
      refs.launcherDot.hidden = !isSpeaking;
      refs.launcher.classList.toggle('is-speaking', isSpeaking && !state.paused);

      if (state.mode === 'idle') {
        refs.playBtn.textContent = '▶ Read Page';
        refs.playBtn.setAttribute('aria-label', 'Read full page');
      } else if (state.paused) {
        refs.playBtn.textContent = '▶ Resume';
        refs.playBtn.setAttribute('aria-label', 'Resume reading');
      } else {
        refs.playBtn.textContent = '⏸ Pause';
        refs.playBtn.setAttribute('aria-label', 'Pause reading');
      }

      refs.stopBtn.disabled = !isSpeaking;
      const isPageMode = state.mode === 'page' && state.blocks.length > 0;
      refs.prevBtn.disabled = !isPageMode || state.index <= 0;
      refs.nextBtn.disabled = !isPageMode || state.index >= state.blocks.length - 1;

      refs.tapBtn.classList.toggle('is-active', state.tapMode);
      refs.tapBtn.setAttribute('aria-pressed', String(state.tapMode));
      refs.tapBtn.textContent = state.tapMode ? '👆 Tap & Read: ON' : '👆 Tap & Read';
      document.body.classList.toggle('sr-tap-mode', state.tapMode);

      refs.speedGroup.querySelectorAll('button').forEach((btn) => {
        const val = Number(btn.dataset.rate);
        const active = Math.abs(val - state.rate) < 0.01;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    }

    function clearHighlight() {
      if (state.activeEl) {
        state.activeEl.classList.remove('sr-reading-active');
        state.activeEl = null;
      }
    }

    function highlightElement(el) {
      clearHighlight();
      if (!el || !el.isConnected) return;
      state.activeEl = el;
      el.classList.add('sr-reading-active');
      const rect = el.getBoundingClientRect();
      if (rect.top < 72 || rect.bottom > window.innerHeight - 80) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }

    function populateVoices() {
      if (!SUPPORTED) return;
      const raw = window.speechSynthesis.getVoices() || [];
      // Sort Hindi and English voices to the top for convenience.
      const score = (v) => {
        const lang = (v.lang || '').toLowerCase();
        if (lang.startsWith('hi')) return 0;
        if (lang === 'en-in') return 1;
        if (lang.startsWith('en')) return 2;
        return 3;
      };
      state.voices = [...raw].sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name));

      const currentVal = state.voiceUri;
      refs.voiceSelect.innerHTML = '';

      const autoOpt = document.createElement('option');
      autoOpt.value = 'auto';
      autoOpt.textContent = 'Auto (Hindi / English)';
      refs.voiceSelect.appendChild(autoOpt);

      state.voices.forEach((voice) => {
        const opt = document.createElement('option');
        opt.value = voice.voiceURI;
        opt.textContent = `${voice.name} (${voice.lang})`;
        refs.voiceSelect.appendChild(opt);
      });

      const hasSaved = [...refs.voiceSelect.options].some((o) => o.value === currentVal);
      refs.voiceSelect.value = hasSaved ? currentVal : 'auto';
      state.voiceUri = refs.voiceSelect.value;
    }

    function pickVoiceForText(text) {
      const isHindi = /[\u0900-\u097F]/.test(text);
      if (state.voiceUri !== 'auto') {
        const chosen = state.voices.find((v) => v.voiceURI === state.voiceUri);
        if (chosen) return { voice: chosen, lang: chosen.lang };
      }

      if (isHindi) {
        const hiVoice =
          state.voices.find((v) => /^hi[-_]IN/i.test(v.lang)) ||
          state.voices.find((v) => /^hi/i.test(v.lang));
        return { voice: hiVoice || null, lang: hiVoice ? hiVoice.lang : 'hi-IN' };
      }

      const enVoice =
        state.voices.find((v) => /^en[-_]IN/i.test(v.lang)) ||
        state.voices.find((v) => /^en[-_]GB/i.test(v.lang)) ||
        state.voices.find((v) => /^en[-_]US/i.test(v.lang)) ||
        state.voices.find((v) => /^en/i.test(v.lang));
      return { voice: enVoice || null, lang: enVoice ? enVoice.lang : 'en-IN' };
    }

    function splitIntoChunks(text, maxLen) {
      const clean = (text || '').replace(/\s+/g, ' ').trim();
      if (!clean) return [];
      if (clean.length <= maxLen) return [clean];

      const sentences = clean.split(/(?<=[.!?।])\s+|\n+/);
      const chunks = [];
      let current = '';

      sentences.forEach((part) => {
        const piece = part.trim();
        if (!piece) return;
        if (current && current.length + piece.length + 1 > maxLen) {
          chunks.push(current);
          current = piece;
        } else {
          current = current ? `${current} ${piece}` : piece;
        }
      });
      if (current) chunks.push(current);

      // Break any single overly long chunk on commas or spaces.
      const finalChunks = [];
      chunks.forEach((chunk) => {
        if (chunk.length <= maxLen) {
          finalChunks.push(chunk);
          return;
        }
        const words = chunk.split(/\s+/);
        let buf = '';
        words.forEach((w) => {
          if (buf && buf.length + w.length + 1 > maxLen) {
            finalChunks.push(buf);
            buf = w;
          } else {
            buf = buf ? `${buf} ${w}` : w;
          }
        });
        if (buf) finalChunks.push(buf);
      });

      return finalChunks;
    }

    function stopSpeech(keepStatus) {
      state.token += 1;
      state.mode = 'idle';
      state.paused = false;
      state.blocks = [];
      state.index = 0;
      clearHighlight();
      if (SUPPORTED) {
        try {
          window.speechSynthesis.cancel();
        } catch (_) {
          // Ignore cancel errors in restricted environments.
        }
      }
      if (!keepStatus) {
        setStatus(
          state.tapMode
            ? 'Tap any text on the page to hear it.'
            : 'Ready — Click Read Page, Tap & Read, or select text.'
        );
      }
      updateUI();
    }

    function speakTextChunks(text, onDone, onError) {
      if (!SUPPORTED) {
        setStatus('Text-to-speech is not supported in this browser.');
        return;
      }

      const chunks = splitIntoChunks(text, 200);
      if (!chunks.length) {
        if (onDone) onDone();
        return;
      }

      const myToken = ++state.token;
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}

      let chunkIdx = 0;

      function speakNextChunk() {
        if (myToken !== state.token) return;
        if (chunkIdx >= chunks.length) {
          if (onDone) onDone();
          return;
        }

        const chunk = chunks[chunkIdx++];
        const utterance = new SpeechSynthesisUtterance(chunk);
        const picked = pickVoiceForText(chunk);
        if (picked.voice) utterance.voice = picked.voice;
        utterance.lang = picked.lang;
        utterance.rate = state.rate;
        utterance.pitch = 1;

        utterance.onend = () => {
          if (myToken !== state.token) return;
          speakNextChunk();
        };

        utterance.onerror = (event) => {
          if (myToken !== state.token) return;
          if (event && (event.error === 'canceled' || event.error === 'interrupted')) return;
          if (onError) onError(event);
        };

        window.speechSynthesis.speak(utterance);
      }

      speakNextChunk();
    }

    function readSingleText(text, sourceEl) {
      if (!SUPPORTED) {
        setStatus('Text-to-speech is not supported in this browser.');
        return;
      }
      const clean = (text || '').replace(/\s+/g, ' ').trim();
      if (!clean) return;

      state.mode = 'single';
      state.paused = false;
      state.blocks = [];
      state.index = 0;

      if (sourceEl) highlightElement(sourceEl);
      else clearHighlight();

      const preview = clean.length > 48 ? clean.slice(0, 48) + '…' : clean;
      setStatus(`Reading: "${preview}"`);
      updateUI();

      speakTextChunks(
        clean,
        () => {
          state.mode = 'idle';
          state.paused = false;
          clearHighlight();
          setStatus(
            state.tapMode
              ? 'Tap any text on the page to hear it.'
              : 'Finished reading selection.'
          );
          updateUI();
        },
        () => {
          stopSpeech(true);
          setStatus('Unable to play audio on this device.');
        }
      );
    }

    function speakCurrentPageBlock() {
      if (state.mode !== 'page' || !state.blocks.length) return;
      if (state.index < 0 || state.index >= state.blocks.length) {
        stopSpeech(true);
        setStatus('Finished reading page.');
        return;
      }

      const item = state.blocks[state.index];
      state.paused = false;
      highlightElement(item.el);
      setStatus(`Reading ${state.index + 1} of ${state.blocks.length}`);
      updateUI();

      speakTextChunks(
        item.text,
        () => {
          if (state.mode !== 'page') return;
          state.index += 1;
          if (state.index < state.blocks.length) {
            speakCurrentPageBlock();
          } else {
            stopSpeech(true);
            setStatus('Finished reading page.');
          }
        },
        () => {
          stopSpeech(true);
          setStatus('Unable to play audio on this device.');
        }
      );
    }

    function startPageRead() {
      if (!SUPPORTED) {
        setStatus('Text-to-speech is not supported in this browser.');
        return;
      }
      const root = document.querySelector('main') || document.body;
      const blocks = collectReadableBlocks(root);
      if (!blocks.length) {
        setStatus('No readable text found on this screen.');
        return;
      }
      state.mode = 'page';
      state.paused = false;
      state.blocks = blocks;
      state.index = 0;
      speakCurrentPageBlock();
    }

    function togglePlayPause() {
      if (!SUPPORTED) {
        setStatus('Text-to-speech is not supported in this browser.');
        return;
      }
      if (state.mode === 'idle') {
        startPageRead();
        return;
      }
      if (state.paused) {
        state.paused = false;
        try {
          window.speechSynthesis.resume();
        } catch (_) {}
        setStatus(
          state.mode === 'page'
            ? `Reading ${state.index + 1} of ${state.blocks.length}`
            : 'Resumed reading…'
        );
        updateUI();
      } else {
        state.paused = true;
        try {
          window.speechSynthesis.pause();
        } catch (_) {}
        setStatus('Paused');
        updateUI();
      }
    }

    function stepPage(delta) {
      if (state.mode !== 'page' || !state.blocks.length) return;
      const nextIndex = state.index + delta;
      if (nextIndex < 0 || nextIndex >= state.blocks.length) return;
      state.index = nextIndex;
      speakCurrentPageBlock();
    }

    function toggleTapMode() {
      state.tapMode = !state.tapMode;
      if (!state.tapMode && state.hoverEl) {
        state.hoverEl.classList.remove('sr-tap-hover');
        state.hoverEl = null;
      }
      if (state.mode === 'idle') {
        setStatus(
          state.tapMode
            ? 'Tap & Read ON — Click any text on screen.'
            : 'Ready — Click Read Page, Tap & Read, or select text.'
        );
      }
      updateUI();
    }

    function getSelectedText() {
      const sel = window.getSelection();
      return sel ? sel.toString().replace(/\s+/g, ' ').trim() : '';
    }

    function hideSelectionPill() {
      refs.selPill.hidden = true;
      state.pendingSelectionText = '';
    }

    function checkSelectionPill() {
      const sel = window.getSelection();
      const text = sel ? sel.toString().replace(/\s+/g, ' ').trim() : '';
      if (!text || text.length < 2 || !sel.rangeCount) {
        hideSelectionPill();
        return;
      }
      const anchorNode = sel.anchorNode;
      if (anchorNode && host.contains(anchorNode)) {
        hideSelectionPill();
        return;
      }

      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) {
        hideSelectionPill();
        return;
      }

      state.pendingSelectionText = text;
      refs.selPill.hidden = false;

      const pillWidth = 140;
      const pillHeight = 36;
      let left = rect.left + rect.width / 2 - pillWidth / 2;
      left = Math.max(10, Math.min(left, window.innerWidth - pillWidth - 10));

      let top = rect.top - pillHeight - 8;
      if (top < 10) top = Math.min(rect.bottom + 8, window.innerHeight - pillHeight - 10);

      refs.selPill.style.left = `${Math.round(left)}px`;
      refs.selPill.style.top = `${Math.round(top)}px`;
    }

    // Event bindings inside Shadow DOM
    refs.launcher.addEventListener('click', () => {
      state.open = !state.open;
      updateUI();
    });

    refs.closeBtn.addEventListener('click', () => {
      state.open = false;
      updateUI();
    });

    refs.playBtn.addEventListener('click', togglePlayPause);
    refs.stopBtn.addEventListener('click', () => stopSpeech(false));
    refs.prevBtn.addEventListener('click', () => stepPage(-1));
    refs.nextBtn.addEventListener('click', () => stepPage(1));
    refs.tapBtn.addEventListener('click', toggleTapMode);

    refs.selBtn.addEventListener('click', () => {
      const text = getSelectedText() || state.pendingSelectionText;
      if (!text) {
        setStatus('Select any text on the screen first.');
        return;
      }
      hideSelectionPill();
      readSingleText(text, null);
    });

    refs.selPill.addEventListener('mousedown', (e) => {
      // Prevent clearing text selection before click runs.
      e.preventDefault();
    });

    refs.selPill.addEventListener('click', () => {
      const text = state.pendingSelectionText || getSelectedText();
      hideSelectionPill();
      if (text) {
        state.open = true;
        readSingleText(text, null);
      }
    });

    refs.voiceSelect.addEventListener('change', () => {
      state.voiceUri = refs.voiceSelect.value;
      saveStored('scit_sr_voice', state.voiceUri);
      if (state.mode === 'page' && !state.paused) {
        speakCurrentPageBlock();
      }
    });

    refs.speedGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-rate]');
      if (!btn) return;
      state.rate = Number(btn.dataset.rate) || 1;
      saveStored('scit_sr_rate', String(state.rate));
      updateUI();
      if (state.mode === 'page' && !state.paused) {
        speakCurrentPageBlock();
      }
    });

    // Tap & Read document listeners
    document.addEventListener(
      'mouseover',
      (e) => {
        if (!state.tapMode) return;
        if (host.contains(e.target)) return;
        const target = findTapTarget(e.target);
        if (state.hoverEl && state.hoverEl !== target) {
          state.hoverEl.classList.remove('sr-tap-hover');
        }
        state.hoverEl = target;
        if (target) target.classList.add('sr-tap-hover');
      },
      true
    );

    document.addEventListener(
      'click',
      (e) => {
        if (!state.tapMode) return;
        if (host.contains(e.target)) return;
        const target = findTapTarget(e.target);
        if (!target) return;
        e.preventDefault();
        e.stopPropagation();
        const text = extractElementText(target);
        if (text) {
          readSingleText(text, target);
        }
      },
      true
    );

    // Text selection listener
    let selTimer;
    const scheduleSelectionCheck = () => {
      clearTimeout(selTimer);
      selTimer = setTimeout(checkSelectionPill, 140);
    };
    document.addEventListener('mouseup', scheduleSelectionCheck);
    document.addEventListener('keyup', scheduleSelectionCheck);
    document.addEventListener('touchend', scheduleSelectionCheck);
    window.addEventListener('scroll', hideSelectionPill, { passive: true });

    // Keyboard shortcuts: Alt+R toggles read/pause, Escape stops
    document.addEventListener('keydown', (e) => {
      if (e.altKey && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        state.open = true;
        togglePlayPause();
      } else if (e.key === 'Escape' && (state.mode !== 'idle' || state.tapMode)) {
        if (state.tapMode) state.tapMode = false;
        if (state.hoverEl) {
          state.hoverEl.classList.remove('sr-tap-hover');
          state.hoverEl = null;
        }
        stopSpeech(false);
      }
    });

    window.addEventListener('pagehide', () => stopSpeech(true));

    if (SUPPORTED) {
      populateVoices();
      if ('onvoiceschanged' in window.speechSynthesis) {
        window.speechSynthesis.addEventListener('voiceschanged', populateVoices);
      }
    } else {
      setStatus('Text-to-speech is not supported in this browser.');
    }

    updateUI();
  }

  function isElementHidden(el) {
    if (!el || el.nodeType !== 1) return true;
    if (el.id === 'sr-reader-host') return true;
    if (el.closest('[hidden]') || el.closest('[aria-hidden="true"]')) return true;
    const style = window.getComputedStyle(el);
    if (style.display === 'none') return true;
    // Allow .typing elements on job pages (they start with visibility: hidden before scroll).
    if (style.visibility === 'hidden' && !el.classList.contains('typing')) return true;
    return false;
  }

  function extractElementText(el) {
    if (!el) return '';
    if (el.tagName === 'TR') {
      const cells = [...el.children]
        .filter((c) => (c.tagName === 'TH' || c.tagName === 'TD') && !isElementHidden(c))
        .map((c) => c.textContent.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      return cells.join(', ');
    }
    return (el.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function collectReadableBlocks(root) {
    const results = [];
    const seen = new Set();

    function walk(node) {
      if (!node || node.nodeType !== 1) return;
      const tag = node.tagName;
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'TEMPLATE', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tag)) {
        return;
      }
      if (isElementHidden(node)) return;

      if (tag === 'TR') {
        // If row contains nested lists or sub-tables, recurse into cells instead of duplicating.
        if (node.querySelector('ul, ol, table')) {
          [...node.children].forEach(walk);
          return;
        }
        const text = extractElementText(node);
        if (text && !seen.has(node)) {
          seen.add(node);
          results.push({ el: node, text });
        }
        return;
      }

      if (node.matches(BLOCK_SELECTOR)) {
        const hasNestedBlock = !!node.querySelector(NESTED_BLOCK_SELECTOR);
        if (!hasNestedBlock) {
          const text = extractElementText(node);
          if (text && !seen.has(node)) {
            seen.add(node);
            results.push({ el: node, text });
          }
          return;
        }
      }

      [...node.children].forEach(walk);
    }

    walk(root);
    return results;
  }

  function findTapTarget(el) {
    if (!el || el.nodeType !== 1) return null;
    const match = el.closest(TAP_CANDIDATE_SELECTOR);
    if (!match || isElementHidden(match)) return null;
    // If user clicked a link inside an <li>, prefer reading the full <li> item if concise.
    if (match.tagName === 'A' && match.parentElement && match.parentElement.tagName === 'LI') {
      return match.parentElement;
    }
    return match;
  }

  function loadStoredString(key, fallback) {
    try {
      return localStorage.getItem(key) || fallback;
    } catch (_) {
      return fallback;
    }
  }

  function loadStoredNumber(key, fallback) {
    try {
      const val = Number(localStorage.getItem(key));
      return Number.isFinite(val) && val > 0 ? val : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveStored(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (_) {}
  }

  function injectPageStyles() {
    if (document.getElementById('sr-page-styles')) return;
    const style = document.createElement('style');
    style.id = 'sr-page-styles';
    style.textContent = `
      .sr-reading-active {
        outline: 3px solid #087e8b !important;
        outline-offset: 3px;
        background-color: rgba(8, 126, 139, 0.12) !important;
        border-radius: 6px;
        transition: background-color 0.2s ease;
      }
      .sr-tap-hover {
        outline: 2px dashed #1769aa !important;
        outline-offset: 2px;
        background-color: rgba(23, 105, 170, 0.08) !important;
        cursor: pointer !important;
        border-radius: 4px;
      }
      body.sr-tap-mode {
        cursor: pointer;
      }
    `;
    document.head.appendChild(style);
  }

  function getTemplate() {
    return `
      <style>
        :host {
          all: initial;
          font-family: Arial, "Noto Sans Devanagari", system-ui, -apple-system, sans-serif;
          color: #172538;
        }
        * {
          box-sizing: border-box;
        }
        .sr-launcher {
          position: fixed;
          left: 18px;
          bottom: 18px;
          z-index: 99998;
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 10px 15px;
          border: 1px solid rgba(255, 255, 255, 0.22);
          border-radius: 999px;
          background: linear-gradient(135deg, #12345b, #087e8b);
          color: #ffffff;
          font: 700 13.5px/1 Arial, "Noto Sans Devanagari", sans-serif;
          cursor: pointer;
          box-shadow: 0 8px 22px rgba(11, 36, 64, 0.28);
          transition: transform 0.15s ease, box-shadow 0.15s ease;
        }
        .sr-launcher:hover {
          transform: translateY(-2px);
          box-shadow: 0 10px 26px rgba(11, 36, 64, 0.36);
        }
        .sr-launcher.is-speaking {
          background: linear-gradient(135deg, #087e8b, #0b610b);
        }
        .sr-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #4ade80;
          box-shadow: 0 0 0 3px rgba(74, 222, 128, 0.28);
        }
        .sr-panel {
          position: fixed;
          left: 18px;
          bottom: 68px;
          z-index: 99999;
          width: min(325px, calc(100vw - 32px));
          background: #ffffff;
          border: 1px solid #d5e0ea;
          border-radius: 14px;
          box-shadow: 0 14px 36px rgba(16, 42, 67, 0.22);
          overflow: hidden;
        }
        .sr-panel[hidden], .sr-sel-pill[hidden], .sr-dot[hidden] {
          display: none;
        }
        .sr-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 11px 14px;
          background: #12345b;
          color: #ffffff;
          font-size: 14px;
          font-weight: 700;
        }
        .sr-close {
          border: 0;
          background: rgba(255, 255, 255, 0.15);
          color: #ffffff;
          width: 26px;
          height: 26px;
          border-radius: 6px;
          cursor: pointer;
          font-size: 14px;
          line-height: 1;
        }
        .sr-close:hover {
          background: rgba(255, 255, 255, 0.28);
        }
        .sr-body {
          padding: 12px 14px 14px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .sr-status {
          padding: 8px 10px;
          border-radius: 8px;
          background: #f1f6fb;
          border: 1px solid #dce6f0;
          font-size: 12.5px;
          color: #2c435c;
          min-height: 34px;
          display: flex;
          align-items: center;
        }
        .sr-row {
          display: flex;
          gap: 6px;
        }
        .sr-btn {
          flex: 1;
          border: 1px solid #cbd9e6;
          border-radius: 8px;
          padding: 8px 10px;
          background: #f7fafd;
          color: #172538;
          font: 700 12.5px/1.2 Arial, "Noto Sans Devanagari", sans-serif;
          cursor: pointer;
          transition: background 0.15s ease, border-color 0.15s ease;
        }
        .sr-btn:hover:not(:disabled) {
          background: #e9f2fb;
          border-color: #93b4d4;
        }
        .sr-btn:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }
        .sr-btn-primary {
          background: #087e8b;
          border-color: #087e8b;
          color: #ffffff;
          flex: 1.5;
        }
        .sr-btn-primary:hover:not(:disabled) {
          background: #066670;
          border-color: #066670;
        }
        .sr-btn-stop {
          background: #fff1f1;
          border-color: #f3c4c4;
          color: #b42318;
        }
        .sr-btn-stop:hover:not(:disabled) {
          background: #fee2e2;
        }
        .sr-btn.is-active {
          background: #12345b;
          border-color: #12345b;
          color: #ffffff;
        }
        .sr-btn-small {
          flex: 0 0 auto;
          padding: 8px 10px;
        }
        .sr-label {
          display: block;
          font-size: 11.5px;
          font-weight: 700;
          color: #526579;
          margin-bottom: 4px;
        }
        .sr-speed-group {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 5px;
        }
        .sr-speed-group button {
          border: 1px solid #cbd9e6;
          border-radius: 6px;
          padding: 6px 4px;
          background: #f7fafd;
          color: #172538;
          font: 700 12px/1 Arial, sans-serif;
          cursor: pointer;
        }
        .sr-speed-group button.is-active {
          background: #1769aa;
          border-color: #1769aa;
          color: #ffffff;
        }
        .sr-select {
          width: 100%;
          padding: 7px 8px;
          border: 1px solid #cbd9e6;
          border-radius: 8px;
          background: #ffffff;
          color: #172538;
          font: 12.5px/1.3 Arial, "Noto Sans Devanagari", sans-serif;
        }
        .sr-hint {
          font-size: 11px;
          color: #66758a;
          text-align: center;
          padding-top: 2px;
        }
        .sr-sel-pill {
          position: fixed;
          z-index: 100000;
          padding: 7px 12px;
          border: 0;
          border-radius: 999px;
          background: #12345b;
          color: #ffffff;
          font: 700 12.5px/1 Arial, "Noto Sans Devanagari", sans-serif;
          cursor: pointer;
          box-shadow: 0 6px 18px rgba(11, 36, 64, 0.32);
          white-space: nowrap;
        }
        .sr-sel-pill:hover {
          background: #087e8b;
        }
      </style>

      <button type="button" class="sr-launcher" id="sr-launcher" aria-expanded="false" aria-controls="sr-panel" title="Open Screen Text Reader (Alt+R)">
        <span>🔊 Read Screen</span>
        <span class="sr-dot" id="sr-launcher-dot" hidden></span>
      </button>

      <section class="sr-panel" id="sr-panel" role="region" aria-label="Screen Text Reader Controls" hidden>
        <div class="sr-head">
          <span>🔊 Screen Text Reader</span>
          <button type="button" class="sr-close" id="sr-close" aria-label="Minimize Screen Reader">✕</button>
        </div>
        <div class="sr-body">
          <div class="sr-status" id="sr-status" role="status" aria-live="polite">Ready — Click Read Page, Tap &amp; Read, or select text.</div>

          <div class="sr-row">
            <button type="button" class="sr-btn sr-btn-small" id="sr-prev" title="Previous block" disabled>⏮</button>
            <button type="button" class="sr-btn sr-btn-primary" id="sr-play">▶ Read Page</button>
            <button type="button" class="sr-btn sr-btn-small" id="sr-next" title="Next block" disabled>⏭</button>
            <button type="button" class="sr-btn sr-btn-stop sr-btn-small" id="sr-stop" title="Stop reading" disabled>⏹</button>
          </div>

          <div class="sr-row">
            <button type="button" class="sr-btn" id="sr-tap" aria-pressed="false" title="Click any text on the page to hear it read aloud">👆 Tap &amp; Read</button>
            <button type="button" class="sr-btn" id="sr-selection-btn" title="Read currently highlighted text">✂ Read Selection</button>
          </div>

          <div>
            <span class="sr-label">Speed</span>
            <div class="sr-speed-group" id="sr-speed-group">
              <button type="button" data-rate="0.75">0.75×</button>
              <button type="button" data-rate="1">1×</button>
              <button type="button" data-rate="1.25">1.25×</button>
              <button type="button" data-rate="1.5">1.5×</button>
            </div>
          </div>

          <div>
            <label class="sr-label" for="sr-voice">Voice / Language</label>
            <select class="sr-select" id="sr-voice"></select>
          </div>

          <div class="sr-hint">Shortcuts: Alt+R (Read/Pause) · Esc (Stop)</div>
        </div>
      </section>

      <button type="button" class="sr-sel-pill" id="sr-sel-pill" hidden>🔊 Read Selected</button>
    `;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
