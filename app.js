/* ============================================================
   Web Radio — app.js
   Vanilla ES6+, nessun framework, nessuna dipendenza esterna
   ============================================================ */

'use strict';

/* ── Costanti ─────────────────────────────────────────────── */
const MAX_RETRY        = 3;
const RETRY_DELAY_MS   = 5000;
const TOAST_DURATION   = 3000;
const LS_LAST_STATION  = 'radio-last-station';
const LS_VOLUME        = 'radio-volume';
const LS_VIBRATE       = 'radio-vibrate';

/* ── Stato globale ────────────────────────────────────────── */
const state = {
  stations:        [],           // array grezzo da stations.json
  filtered:        [],           // vista filtrata
  currentIdx:      null,         // indice stazione corrente
  playStatus:      'idle',       // 'idle' | 'playing' | 'buffering' | 'error'
  retryCount:      0,
  retryTimer:      null,
  volume:          parseFloat(localStorage.getItem(LS_VOLUME) ?? '1'),
  vibrateEnabled:  (localStorage.getItem(LS_VIBRATE) ?? 'true') === 'true',
};

/* ── Riferimenti DOM ──────────────────────────────────────── */
const $ = (id) => document.getElementById(id);

const audioEl          = $('audio-element');
const searchInput      = $('search');
const stationList      = $('station-list');
const playerBar        = $('player-bar');
const playerNameEl     = $('player-name');
const playerStatusEl   = $('player-status');
const playerStopBtn    = $('player-stop-btn');
const volumeSlider     = $('volume-slider');
const toastContainer   = $('toast-container');
const settingsBtn      = $('settings-btn');
const settingsOverlay  = $('settings-overlay');
const closeSettingsBtn = $('close-settings-btn');
const vibrateToggle    = $('vibrate-toggle');

/* ============================================================
   BOOTSTRAP
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  // Inizializza volume
  audioEl.volume     = state.volume;
  volumeSlider.value = state.volume;

  // Inizializza toggle
  vibrateToggle.checked = state.vibrateEnabled;

  setupAudioEvents();
  setupPlayerControls();
  setupSearchEvents();
  setupSettingsPanel();
  setupListDelegation();

  fetchStations();
  registerServiceWorker();
});

/* ============================================================
   SERVICE WORKER
   ============================================================ */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker
    .register('./sw.js')
    .then((reg) => console.info('[SW] registrato, scope:', reg.scope))
    .catch((err) => console.warn('[SW] registrazione fallita:', err));
}

/* ============================================================
   FETCH STAZIONI
   ============================================================ */
async function fetchStations() {
  showSkeleton(6);

  try {
    const res = await fetch('./stations.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    if (!Array.isArray(data) || data.length === 0) {
      renderEmpty('Nessuna stazione nel file stations.json');
      return;
    }

    state.stations = data.map((s, i) => ({
      idx:     i,
      name:    String(s.stazione || s.name || `Stazione ${i + 1}`).trim(),
      url:     String(s.url || '').trim(),
    })).filter((s) => s.url);

    state.filtered = [...state.stations];
    renderStations(state.filtered);
    updateStationCount();
    restoreLastStation();
  } catch (err) {
    console.error('[fetchStations]', err);
    renderEmpty('Impossibile caricare le stazioni.\nVerifica che stations.json sia presente e valido.');
  }
}

/* ============================================================
   RENDER
   ============================================================ */
function showSkeleton(count = 5) {
  stationList.innerHTML = Array.from({ length: count }, () =>
    `<div class="skeleton-card" aria-hidden="true"></div>`
  ).join('');
}

function renderEmpty(msg) {
  const lines = msg.split('\n').map((l) => `<p>${escapeHtml(l)}</p>`).join('');
  stationList.innerHTML = `
    <div class="empty-state">
      <span class="empty-icon">📻</span>
      <p class="empty-title">WEB RADIO</p>
      ${lines}
    </div>`;
}

function renderNoResults() {
  stationList.innerHTML = `
    <div class="empty-state">
      <span class="empty-icon">🔍</span>
      <p class="empty-title">NESSUN RISULTATO</p>
      <p>Nessuna stazione corrisponde alla ricerca</p>
    </div>`;
}

function renderStations(list) {
  if (list.length === 0) { renderNoResults(); return; }
  stationList.innerHTML = list.map((s) => buildCardHtml(s)).join('');
}

/** Event delegation unica, configurata una sola volta all'init */
function setupListDelegation() {
  stationList.addEventListener('click', onCardClick);
  stationList.addEventListener('keydown', onCardKeydown);
}

function buildCardHtml(s) {
  const isActive = s.idx === state.currentIdx;
  const cls = isActive ? ` is-active${state.playStatus === 'error' ? ' is-error' : ''}` : '';
  const eqHidden = (isActive && state.playStatus === 'playing') ? '' : 'hidden';
  const piHidden = (isActive && state.playStatus === 'playing') ? 'hidden' : '';
  const badgeCls = isActive
    ? (state.playStatus === 'playing'   ? 'live'
     : state.playStatus === 'buffering' ? 'buffer'
     : state.playStatus === 'error'     ? 'error'
     :                                    '')   // idle → nessun badge
    : '';
  const badgeText = isActive
    ? (state.playStatus === 'playing'   ? '<span class="live-dot"></span> LIVE'
     : state.playStatus === 'buffering' ? '⏳ BUFFER'
     : state.playStatus === 'error'     ? '✕ ERRORE'
     :                                    '')   // idle → nessun badge
    : '';
  const statusText = isActive
    ? (state.playStatus === 'playing'   ? 'in onda'
     : state.playStatus === 'buffering' ? 'connessione...'
     : state.playStatus === 'error'     ? 'errore stream'
     :                                    'in pausa')
    : 'pronta';

  return `
    <div class="station-card${cls}"
         id="card-${s.idx}"
         data-idx="${s.idx}"
         role="listitem"
         tabindex="0"
         aria-label="${escapeHtml(s.name)}${isActive ? ' — attiva' : ''}">
      <button class="card-play-btn"
              aria-label="${isActive && state.playStatus !== 'idle' ? 'Ferma' : 'Riproduci'} ${escapeHtml(s.name)}"
              tabindex="-1">
        <span class="play-icon play-icon--${isActive && state.playStatus !== 'idle' ? 'stop' : 'play'} ${piHidden}" aria-hidden="true">${isActive && state.playStatus !== 'idle' ? '■' : '▶'}</span>
        <span class="equalizer ${eqHidden}" aria-hidden="true">
          <span class="eq-bar"></span>
          <span class="eq-bar"></span>
        </span>
      </button>
      <div class="card-info">
        <div class="station-name">${escapeHtml(s.name)}</div>
        <div class="station-state">
          <span class="state-text">${statusText}</span>
        </div>
      </div>
      <div class="card-badge">
        ${isActive && badgeText ? `<span class="badge-live ${badgeCls}">${badgeText}</span>` : ''}
      </div>
    </div>`;
}

function refreshCard(idx) {
  const station = state.stations[idx];
  if (!station) return;
  const card = document.getElementById(`card-${idx}`);
  if (!card) return;
  const newHtml = buildCardHtml(station);
  const tmp = document.createElement('div');
  tmp.innerHTML = newHtml;
  const newCard = tmp.firstElementChild;
  card.replaceWith(newCard);
}

/* ── Event delegation click/keydown sulle card ─────────────── */
function onCardClick(e) {
  const card = e.target.closest('.station-card');
  if (!card) return;
  handleCardActivation(parseInt(card.dataset.idx, 10));
}

function onCardKeydown(e) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const card = e.target.closest('.station-card');
  if (!card) return;
  e.preventDefault();
  handleCardActivation(parseInt(card.dataset.idx, 10));
}

function handleCardActivation(idx) {
  if (isNaN(idx)) return;

  vibrate(50);

  // Pre-inizializza l'AudioContext durante il gesto utente sincrono.
  // Su iOS Safari il contesto non può essere ripreso da eventi asincroni
  // (es. 'playing'), quindi è necessario farlo qui.
  if (initAudioContext() && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }

  if (state.currentIdx === idx) {
    // Stessa stazione → toggle stop/play
    if (state.playStatus === 'idle' || state.playStatus === 'error') {
      startPlayback(idx);
    } else {
      stopPlayback();
    }
  } else {
    // Nuova stazione
    const prevIdx = state.currentIdx;
    stopPlayback(false); // stop silenzioso (no refresh del prev ancora)
    if (prevIdx !== null) refreshCard(prevIdx);
    startPlayback(idx);
  }
}

/* ============================================================
   PLAYBACK
   ============================================================ */
function startPlayback(idx) {
  const station = state.stations[idx];
  if (!station) return;

  // Pulizia eventuale retry pendente
  clearRetryTimer();

  state.currentIdx  = idx;
  state.retryCount  = 0;
  state.playStatus  = 'buffering';

  // Aggiorna UI prima del caricamento
  refreshCard(idx);
  showPlayerBar(station);
  updatePlayerStatus('buffering');

  // Avvia audio
  audioEl.src    = station.url;
  audioEl.volume = state.volume;
  audioEl.load();

  const playPromise = audioEl.play();
  if (playPromise) {
    playPromise.catch((err) => {
      // L'utente non ha ancora interagito (policy autoplay) — silente
      console.warn('[audio.play]', err.message);
    });
  }

  // Salva in localStorage
  localStorage.setItem(LS_LAST_STATION, String(idx));

  // Scroll automatico alla card
  scrollToCard(idx);
}

function stopPlayback(refreshUI = true) {
  clearRetryTimer();
  stopVU();

  audioEl.pause();
  audioEl.src = '';

  const prevIdx     = state.currentIdx;
  state.currentIdx  = null;
  state.playStatus  = 'idle';
  state.retryCount  = 0;

  if (refreshUI && prevIdx !== null) refreshCard(prevIdx);
  hidePlayerBar();
}

/* ── Retry automatico ────────────────────────────────────────── */
function scheduleRetry() {
  if (state.retryCount >= MAX_RETRY) {
    setPlayStatus('error');
    showToast('Impossibile connettersi allo stream', 'error');
    return;
  }
  state.retryCount++;
  showToast(`Nuovo tentativo (${state.retryCount}/${MAX_RETRY})…`, 'warning');
  state.retryTimer = setTimeout(() => {
    const idx = state.currentIdx;
    if (idx === null) return;
    audioEl.src = state.stations[idx].url;
    audioEl.load();
    audioEl.play().catch(() => {});
  }, RETRY_DELAY_MS);
}

function clearRetryTimer() {
  if (state.retryTimer) {
    clearTimeout(state.retryTimer);
    state.retryTimer = null;
  }
}

/* ── Aggiornamento stato ─────────────────────────────────────── */
function setPlayStatus(status) {
  state.playStatus = status;
  if (state.currentIdx !== null) refreshCard(state.currentIdx);
  updatePlayerStatus(status);
}

/* ============================================================
   EVENTI AUDIO
   ============================================================ */
function setupAudioEvents() {
  audioEl.addEventListener('playing', () => {
    state.retryCount = 0;
    clearRetryTimer();
    setPlayStatus('playing');
    startVU();
    if (state.currentIdx !== null) {
      const name = state.stations[state.currentIdx]?.name ?? '';
      showToast(`▶ ${name}`, 'success');
    }
  });

  audioEl.addEventListener('waiting', () => {
    setPlayStatus('buffering');
  });

  audioEl.addEventListener('stalled', () => {
    setPlayStatus('buffering');
    scheduleRetry();
  });

  audioEl.addEventListener('error', () => {
    // Ignora errori da src vuoto (stop intenzionale)
    if (!audioEl.src || audioEl.src === window.location.href) return;
    stopVU();
    setPlayStatus('error');
    scheduleRetry();
  });

  audioEl.addEventListener('pause', () => {
    // se pausa non intenzionale (es. policy ios)
    if (state.currentIdx !== null && state.playStatus === 'playing') {
      setPlayStatus('buffering');
    }
  });
}

/* ============================================================
   PLAYER BAR
   ============================================================ */
function showPlayerBar(station) {
  playerNameEl.textContent = station.name;
  playerBar.classList.remove('hidden');
}

function hidePlayerBar() {
  playerBar.classList.add('hidden');
}

function updatePlayerStatus(status) {
  const statusMap = {
    playing:   '▶ In onda',
    buffering: '⏳ Buffering…',
    error:     '❌ Errore stream',
    idle:      '',
  };
  playerStatusEl.textContent = statusMap[status] ?? '';
  playerStatusEl.className   = `${status === 'idle' ? '' : status}`;
}

function setupPlayerControls() {
  playerStopBtn.addEventListener('click', () => {
    vibrate(50);
    stopPlayback();
  });

  // 'input' per aggiornamento continuo; 'change' come fallback per
  // Safari/iOS che in alcuni casi scatena solo l'evento di fine trascinamento
  function applyVolume() {
    const vol = parseFloat(volumeSlider.value);
    state.volume   = vol;
    audioEl.volume = vol;
    localStorage.setItem(LS_VOLUME, String(vol));
  }
  volumeSlider.addEventListener('input',  applyVolume);
  volumeSlider.addEventListener('change', applyVolume);
}

/* ============================================================
   RICERCA
   ============================================================ */
function setupSearchEvents() {
  searchInput.addEventListener('input', () => {
    const q = searchInput.value.trim().toLowerCase();
    state.filtered = q
      ? state.stations.filter((s) => s.name.toLowerCase().includes(q))
      : [...state.stations];

    renderStations(state.filtered);
  });
}

/* ============================================================
   IMPOSTAZIONI
   ============================================================ */
function setupSettingsPanel() {
  settingsBtn.addEventListener('click', () => {
    settingsOverlay.classList.remove('hidden');
  });

  closeSettingsBtn.addEventListener('click', closeSettings);

  settingsOverlay.addEventListener('click', (e) => {
    if (e.target === settingsOverlay) closeSettings();
  });

  vibrateToggle.addEventListener('change', () => {
    state.vibrateEnabled = vibrateToggle.checked;
    localStorage.setItem(LS_VIBRATE, String(state.vibrateEnabled));
  });
}

function closeSettings() {
  settingsOverlay.classList.add('hidden');
}

/* ============================================================
   TOAST
   ============================================================ */
function showToast(msg, type = 'info') {
  const toast       = document.createElement('div');
  toast.className   = `toast ${type}`;
  toast.textContent = msg;
  toast.setAttribute('role', 'alert');
  toastContainer.appendChild(toast);

  setTimeout(() => toast.remove(), TOAST_DURATION + 300);
}

/* ============================================================
   VIBRATION
   ============================================================ */
function vibrate(ms = 50) {
  if (state.vibrateEnabled && navigator.vibrate) navigator.vibrate(ms);
}

/* ============================================================
   SCROLL AUTOMATICO ALLA CARD ATTIVA
   ============================================================ */
function scrollToCard(idx) {
  // Piccolo delay per permettere al DOM di aggiornarsi
  setTimeout(() => {
    const card = document.getElementById(`card-${idx}`);
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, 60);
}

/* ============================================================
   RIPRISTINO ULTIMA STAZIONE
   ============================================================ */
function restoreLastStation() {
  const saved = localStorage.getItem(LS_LAST_STATION);
  if (saved === null) return;
  const idx = parseInt(saved, 10);
  if (!isNaN(idx) && state.stations[idx]) {
    // Non avviare automaticamente (policy autoplay mobile),
    // mostra solo il player bar e seleziona la card
    state.currentIdx = idx;
    state.playStatus = 'idle';
    refreshCard(idx);
    showPlayerBar(state.stations[idx]);
    updatePlayerStatus('idle');
    playerStatusEl.textContent = '⏸ Tocca per riprendere';
    scrollToCard(idx);
  }
}

/* ============================================================
   WEB AUDIO / VU METER
   ============================================================ */
let audioCtx     = null;
let analyser     = null;
let vuSourceNode = null;
let vuRafId      = null;
let vuFreqData   = null;
const vuSmooth   = [0, 0]; // smoothed values per banda (0-1): [bass, treble]

// Fallback sintetico: attivato quando iOS Safari restituisce sempre zero
// dall'analyser (bug noto con stream HTTP e createMediaElementSource)
let vuZeroFrames    = 0;
let vuSyntheticMode = false;
let vuSyntheticT    = 0;

function initAudioContext() {
  if (audioCtx) return true;
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    analyser  = audioCtx.createAnalyser();
    analyser.fftSize               = 256;  // 128 bin
    analyser.smoothingTimeConstant = 0.55; // più reattivo
    vuSourceNode = audioCtx.createMediaElementSource(audioEl);
    vuSourceNode.connect(analyser);
    analyser.connect(audioCtx.destination);
    vuFreqData = new Uint8Array(analyser.frequencyBinCount); // 128
    return true;
  } catch (e) {
    console.warn('[VU] Web Audio API non disponibile:', e);
    audioCtx = null;
    return false;
  }
}

function startVU() {
  if (!initAudioContext()) return;
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

  stopVU(); // interrompe eventuale loop precedente
  vuZeroFrames    = 0;
  vuSyntheticMode = false;
  vuSyntheticT    = 0;

  function loop() {
    const card = state.currentIdx !== null
      ? document.getElementById(`card-${state.currentIdx}`)
      : null;

    if (card) {
      // Assicura che la classe eq-live sia sempre presente (sopravvive a refreshCard)
      const eq = card.querySelector('.equalizer');
      if (eq && !eq.classList.contains('eq-live')) eq.classList.add('eq-live');

      const bars = card.querySelectorAll('.eq-bar');
      if (bars.length === 2) {
        if (vuSyntheticMode) {
          // Animazione sintetica: simula un VU meter con onde pseudocasuali.
          // Usata su iOS/Safari quando createMediaElementSource non fornisce
          // dati reali dallo stream (analyser restituisce sempre zero).
          vuSyntheticT += 0.08;
          const v0 = 0.30 + 0.45 * Math.abs(Math.sin(vuSyntheticT * 1.30 + 0.5));
          const v1 = 0.25 + 0.50 * Math.abs(Math.sin(vuSyntheticT * 1.73 + 1.2));
          bars[0].style.height = Math.max(6, v0 * 100).toFixed(1) + '%';
          bars[1].style.height = Math.max(6, v1 * 100).toFixed(1) + '%';
        } else {
          analyser.getByteFrequencyData(vuFreqData);

          // Rileva se i dati sono sempre zero (bug iOS Safari con stream):
          // dopo ~1s di zeri si passa all'animazione sintetica
          let maxBin = 0;
          for (let i = 8; i < 70; i++) if (vuFreqData[i] > maxBin) maxBin = vuFreqData[i];
          if (maxBin === 0) {
            vuZeroFrames++;
            if (vuZeroFrames > 60) { // ~1s a 60 fps
              vuSyntheticMode = true;
              vuSyntheticT    = Math.random() * Math.PI * 2; // fase casuale
            }
          } else {
            vuZeroFrames = 0;
          }

          // Bande di frequenza con fftSize=256 (~172 Hz/bin a 44100 Hz):
          //  bar 0 — mid:    bin 8-22  (~1380-3800 Hz)  — usa il PICCO
          //  bar 1 — treble: bin 22-70 (~3800-12000 Hz) — usa il PICCO
          const bands = [
            vuPeakBins(8, 22),
            vuPeakBins(22, 70),
          ];
          for (let i = 0; i < 2; i++) {
            // Curva di potenza: amplifica i valori medi, comprime i picchi
            const boosted = Math.pow(bands[i], 0.6);
            // Salita veloce, discesa lenta (effetto VU naturale)
            const alpha = boosted > vuSmooth[i] ? 0.5 : 0.25;
            vuSmooth[i] += (boosted - vuSmooth[i]) * alpha;
            const pct = Math.max(6, (vuSmooth[i] * 100)).toFixed(1);
            bars[i].style.height = pct + '%';
          }
        }
      }
    }

    vuRafId = requestAnimationFrame(loop);
  }

  vuRafId = requestAnimationFrame(loop);
}

function stopVU() {
  if (vuRafId) {
    cancelAnimationFrame(vuRafId);
    vuRafId = null;
  }
  vuSmooth[0]     = vuSmooth[1] = 0;
  vuZeroFrames    = 0;
  vuSyntheticMode = false;

  // Rimuove classe eq-live e resetta altezze inline
  document.querySelectorAll('.equalizer.eq-live').forEach((el) => {
    el.classList.remove('eq-live');
    el.querySelectorAll('.eq-bar').forEach((b) => b.style.removeProperty('height'));
  });
}

/** Picco normalizzato (0-1) dei bin [start, end) */
function vuPeakBins(start, end) {
  let peak = 0;
  const cap = Math.min(end, vuFreqData.length);
  for (let i = start; i < cap; i++) if (vuFreqData[i] > peak) peak = vuFreqData[i];
  return peak / 255;
}

/* ============================================================
   UTIL
   ============================================================ */
function updateStationCount() {
  const el = document.getElementById('station-count');
  if (el) el.textContent = state.stations.length;
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
