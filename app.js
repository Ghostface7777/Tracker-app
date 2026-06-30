/* ══════════════════════════════════════════
   CONFIG
══════════════════════════════════════════ */
const PILLARS = [
  { id: 'sommeil',  icon: '😴', name: '6–7h de sommeil' },
  { id: 'internet', icon: '📵', name: 'Internet coupé à 22h30' },
  { id: 'pas',      icon: '🚶', name: '8 000 pas minimum' },
  { id: 'js',       icon: '💻', name: '1h JavaScript (le matin)' }
];

const SECONDARY = [
  { id: 'manger',  icon: '🍽️', name: 'Manger avant 20h' },
  { id: 'sucre',   icon: '🚫', name: 'Pas de sucre liquide' },
  { id: 'porno',   icon: '🔒', name: 'Pas de porno' },
  { id: 'lecture', icon: '📖', name: '20–30 min de lecture' }
];

const PILLAR_IDS   = PILLARS.map(h => h.id);
const SECONDARY_IDS = SECONDARY.map(h => h.id);
const ALL_IDS = PILLAR_IDS.concat(SECONDARY_IDS);

const STORAGE_KEY   = 'challenge_annuel_v1';
const AUTOSAVE_HOUR = 23;
const AUTOSAVE_MIN  = 30;

const MONTH_NAMES = [
  'Janvier','Février','Mars','Avril','Mai','Juin',
  'Juillet','Août','Septembre','Octobre','Novembre','Décembre'
];

/* ══════════════════════════════════════════
   ÉTAT GLOBAL — le mois actuellement affiché
══════════════════════════════════════════ */
const today = new Date();
let viewYear  = today.getFullYear();
let viewMonth = today.getMonth(); // 0 = janvier, 6 = juillet

let todayChecked = {};
let autosaveDone = false;
let toastTimer = null;
/* ══════════════════════════════════════════
   STOCKAGE — triple fallback
══════════════════════════════════════════ */
const DB = {
  _ls(op, data) {
    try {
      if (op === 'get') { const r = localStorage.getItem(STORAGE_KEY); return r ? JSON.parse(r) : null; }
      else { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); return true; }
    } catch(e) { return null; }
  },
  _ss(op, data) {
    try {
      if (op === 'get') { const r = sessionStorage.getItem(STORAGE_KEY); return r ? JSON.parse(r) : null; }
      else { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data)); return true; }
    } catch(e) { return null; }
  },
  _ck(op, data) {
    try {
      if (op === 'get') {
        const m = document.cookie.match(new RegExp('(?:^|; )' + STORAGE_KEY + '=([^;]*)'));
        return m ? JSON.parse(decodeURIComponent(m[1])) : null;
      } else {
        const exp = new Date(Date.now() + 365*24*3600*1000).toUTCString();
        document.cookie = STORAGE_KEY + '=' + encodeURIComponent(JSON.stringify(data)) + '; expires=' + exp + '; path=/; SameSite=Lax';
        return true;
      }
    } catch(e) { return null; }
  },
  load() { return this._ls('get') || this._ss('get') || this._ck('get') || {}; },
  save(d) { this._ls('set', d); this._ss('set', d); this._ck('set', d); }
};

/* ══════════════════════════════════════════
   UTILITAIRES DE DATE
══════════════════════════════════════════ */

// Clé unique pour identifier un jour, peu importe le mois/année
// Exemple : "2026-07-15"
function dayKey(year, month, day) {
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return year + '-' + mm + '-' + dd;
}

// Nombre de jours dans le mois affiché (28 à 31)
function daysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate();
}

// Jour de la semaine du 1er du mois, ajusté pour commencer un Lundi (0=Lu ... 6=Di)
function firstDayOffset(year, month) {
  const jsDay = new Date(year, month, 1).getDay(); // 0=Dimanche en JS
  return (jsDay + 6) % 7; // converti pour 0=Lundi
}

// Est-ce qu'on regarde le mois actuel (vrai "aujourd'hui") ?
function isCurrentMonth() {
  return viewYear === today.getFullYear() && viewMonth === today.getMonth();
}

// Le jour "aujourd'hui" dans le mois affiché, ou -1 si on n'est pas dans le mois actuel
function todayDayNumber() {
  return isCurrentMonth() ? today.getDate() : -1;
}
/* ══════════════════════════════════════════
   GÉNÉRATION DES HABITUDES (HTML créé par JS)
══════════════════════════════════════════ */
function renderHabitRows() {
  const pillarsContainer   = document.getElementById('pillars-container');
  const secondaryContainer = document.getElementById('secondary-container');

  pillarsContainer.innerHTML = PILLARS.map(h => habitRowHTML(h, true)).join('');
  secondaryContainer.innerHTML = SECONDARY.map(h => habitRowHTML(h, false)).join('');
}

function habitRowHTML(habit, isPillar) {
  const rowClass = isPillar ? 'pillar-row' : 'secondary-row';
  return `
    <div class="habit-row ${rowClass}" data-habit="${habit.id}" onclick="toggleHabit(this)">
      <div class="habit-icon">${habit.icon}</div>
      <div class="habit-name">${habit.name}</div>
      <div class="habit-streak" id="streak-${habit.id}">0j</div>
      <div class="habit-check">✓</div>
    </div>
  `;
}

/* ══════════════════════════════════════════
   INIT
══════════════════════════════════════════ */
function init() {
  renderHabitRows();
  loadViewedMonth();
  setInterval(checkAutosave, 30000);
}

// Charge les données du mois actuellement affiché (viewYear / viewMonth)
function loadViewedMonth() {
  todayChecked = {};
  autosaveDone = false;

  const state = DB.load();
  const tDay  = todayDayNumber();

  // Si on regarde le mois en cours, on recharge les cases cochées d'aujourd'hui
  if (tDay > 0) {
    const key   = dayKey(viewYear, viewMonth, tDay);
    const saved = state[key];
    if (saved) {
      ALL_IDS.forEach(h => { if (saved[h]) todayChecked[h] = true; });
      if (saved.autosaved) autosaveDone = true;
    }
  }

  renderMonthLabel();
  renderHabitChecks();
  renderCalendar();
  updateStats();
  checkAutosave();
}

// Remet visuellement les cases à jour selon todayChecked
function renderHabitChecks() {
  ALL_IDS.forEach(h => {
    const row = document.querySelector('[data-habit="' + h + '"]');
    if (row) row.classList.toggle('checked', !!todayChecked[h]);
  });
}

// Affiche le bon nom de mois en haut
function renderMonthLabel() {
  document.getElementById('month-title').textContent = MONTH_NAMES[viewMonth].toUpperCase();
  document.getElementById('month-label').textContent  = MONTH_NAMES[viewMonth] + ' ' + viewYear;
}
/* ══════════════════════════════════════════
   TOGGLE UNE HABITUDE
══════════════════════════════════════════ */
function toggleHabit(row) {
  // On ne peut cocher que si on regarde le mois actuel
  if (!isCurrentMonth()) {
    showToast('Tu ne peux modifier que la journée présente', false);
    return;
  }

  const h = row.dataset.habit;
  todayChecked[h] = !todayChecked[h];
  row.classList.toggle('checked', !!todayChecked[h]);

  if (todayChecked[h]) {
    const ripple = document.createElement('span');
    ripple.className = 'ripple-effect';
    const rect = row.getBoundingClientRect();
    ripple.style.left = '14px';
    ripple.style.top  = (rect.height / 2 - 30) + 'px';
    row.appendChild(ripple);
    setTimeout(() => ripple.remove(), 600);
  }

  updateStats();
}

/* ══════════════════════════════════════════
   SCORE PONDÉRÉ (piliers ×10, bonus ×5) — sur tout l'historique
══════════════════════════════════════════ */
function computeWeightedScore(state) {
  let possible = 0, earned = 0;
  Object.keys(state).forEach(key => {
    const day = state[key];
    if (!day) return;
    possible += PILLAR_IDS.length * 10 + SECONDARY_IDS.length * 5;
    PILLAR_IDS.forEach(h   => { if (day[h]) earned += 10; });
    SECONDARY_IDS.forEach(h => { if (day[h]) earned += 5; });
  });
  return possible > 0 ? Math.round((earned / possible) * 100) : 0;
}

/* ══════════════════════════════════════════
   MESSAGE CONTEXTUEL
══════════════════════════════════════════ */
function getContextMessage() {
  if (!isCurrentMonth()) {
    return { text: '📅 Tu consultes un mois passé. Reviens au mois actuel pour cocher.', cls: '' };
  }

  const hour        = new Date().getHours();
  const pillarCount = PILLAR_IDS.filter(h => todayChecked[h]).length;
  const totalCount  = ALL_IDS.filter(h => todayChecked[h]).length;

  if (totalCount === 8)               return { text: '🔥 Mode bête. Journée parfaite. Valide maintenant.', cls: 'accent' };
  if (pillarCount === 4 && hour < 20) return { text: '✅ Les 4 piliers sont faits. Le reste est bonus.', cls: 'accent' };
  if (pillarCount === 4)              return { text: '✅ Piliers complets — valide avant de dormir.', cls: '' };
  if (hour < 9 && totalCount === 0)   return { text: '☀️ Nouvelle journée. Commence par les piliers.', cls: '' };
  if (hour >= 21 && pillarCount < 4) {
    const mins = (23 - hour) * 60 + (30 - new Date().getMinutes());
    return { text: '⚠️ ' + (4 - pillarCount) + ' pilier(s) manquants — ' + mins + ' min avant 23h30.', cls: 'warn' };
  }
  if (totalCount > 0) return { text: pillarCount + '/4 piliers. ' + (4 - pillarCount) + ' restant(s) pour la journée parfaite.', cls: '' };
  return { text: 'Chaque habitude cochée est une décision sur qui tu deviens.', cls: '' };
}

/* ══════════════════════════════════════════
   UPDATE STATS
══════════════════════════════════════════ */
function updateStats() {
  const state = DB.load();
  const tDay  = todayDayNumber();

  // Streak piliers — on remonte jour par jour depuis aujourd'hui, peu importe le mois
  let streak = 0;
  let cursor = new Date(today);
  while (true) {
    const key = dayKey(cursor.getFullYear(), cursor.getMonth(), cursor.getDate());
    const day = state[key];
    if (day && day.pillarScore === 4) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    } else break;
  }

  // Jours parfaits + jours réussis, uniquement sur le mois affiché
  let perfectDays = 0, successDays = 0, daysCount = 0;
  const nbDays = daysInMonth(viewYear, viewMonth);
  const limit  = isCurrentMonth() ? tDay : nbDays;

  for (let d = 1; d <= limit; d++) {
    const key = dayKey(viewYear, viewMonth, d);
    const day = state[key];
    if (day) {
      daysCount++;
      if (day.score === 8) perfectDays++;
      if (day.pillarScore === 4) successDays++;
    }
  }

  const score = computeWeightedScore(state);

  // Affichage streak hero
  document.getElementById('stat-streak').textContent = streak;
  const flame = document.getElementById('streak-flame');
  flame.style.filter = streak >= 7
    ? 'drop-shadow(0 0 20px rgba(255,107,53,0.9))'
    : 'drop-shadow(0 0 14px rgba(255,107,53,0.65))';

  const subEl = document.getElementById('streak-sub');
  if (streak === 0) subEl.textContent = 'Lance ta première série';
  else if (streak < 3) subEl.textContent = 'Bonne lancée — continue';
  else if (streak < 7) subEl.textContent = 'Solide. Ne casse pas la chaîne.';
  else if (streak < 14) subEl.textContent = '🏆 Série impressionnante. Tu es lancé.';
  else subEl.textContent = '⚡ Mode machine. ' + streak + ' jours sans fléchir.';

  document.getElementById('stat-days').textContent  = perfectDays;
  document.getElementById('stat-score').textContent = score + '%';

  // Progression du mois affiché
  const dayIndex = isCurrentMonth() ? tDay : nbDays;
  document.getElementById('prog-label').textContent   = 'Jour ' + dayIndex + ' / ' + nbDays;
  document.getElementById('prog-success').textContent = successDays + ' réussi' + (successDays > 1 ? 's' : '');
  document.getElementById('prog-bar').style.width     = ((dayIndex / nbDays) * 100) + '%';

  // Compteurs sections (seulement pertinents si mois actuel)
  const pillarCount = PILLAR_IDS.filter(h => todayChecked[h]).length;
  const secCount    = SECONDARY_IDS.filter(h => todayChecked[h]).length;
  document.getElementById('pillar-count').textContent    = pillarCount + '/4';
  document.getElementById('secondary-count').textContent = secCount + '/4';

  // Streaks par habitude individuelle
  ALL_IDS.forEach(h => {
    let s = 0;
    let c = new Date(today);
    while (true) {
      const key = dayKey(c.getFullYear(), c.getMonth(), c.getDate());
      const day = state[key];
      if (day && day[h]) { s++; c.setDate(c.getDate() - 1); }
      else break;
    }
    const el = document.getElementById('streak-' + h);
    if (el) el.textContent = s > 0 ? s + 'j 🔥' : '—';
  });

  // Message contextuel
  const msg = getContextMessage();
  const msgEl = document.getElementById('context-msg');
  msgEl.textContent = msg.text;
  msgEl.className = 'context-message ' + (msg.cls || '');

  updateAlertBanner(pillarCount);
}

/* ══════════════════════════════════════════
   ALERT BANNER
══════════════════════════════════════════ */
function updateAlertBanner(pillarCount) {
  const banner = document.getElementById('alert-banner');
  if (!isCurrentMonth()) { banner.classList.remove('show'); return; }

  const now  = new Date();
  const hour = now.getHours();

  if (hour >= 21 && pillarCount < 4 && !autosaveDone) {
    const missing = 4 - pillarCount;
    const mins = (23 - hour) * 60 + (30 - now.getMinutes());
    if (mins > 0) {
      banner.textContent = '⚠️ ' + missing + ' pilier(s) non fait(s) · enregistrement auto dans ' + mins + ' min';
      banner.classList.add('show');
      return;
    }
  }
  banner.classList.remove('show');
}
/* ══════════════════════════════════════════
   SAUVEGARDER LA JOURNÉE
══════════════════════════════════════════ */
function saveDay() {
  if (!isCurrentMonth()) {
    showToast('Reviens au mois actuel pour valider', false);
    return;
  }

  const state = DB.load();
  const tDay  = todayDayNumber();
  const key   = dayKey(viewYear, viewMonth, tDay);

  const checkedCount = ALL_IDS.filter(h => todayChecked[h]).length;
  const pillarCount  = PILLAR_IDS.filter(h => todayChecked[h]).length;

  const entry = { score: checkedCount, pillarScore: pillarCount, autosaved: false };
  ALL_IDS.forEach(h => { entry[h] = !!todayChecked[h]; });
  state[key] = entry;
  DB.save(state);

  renderCalendar();
  updateStats();

  if (checkedCount === 8) {
    triggerCelebration();
  } else if (pillarCount === 4) {
    showToast('✅ 4 piliers OK — ' + checkedCount + '/8 total', true);
  } else if (checkedCount === 0) {
    showToast('⚠️ Rien de validé. Demain, reprends-toi.', false);
  } else {
    showToast('📝 ' + pillarCount + '/4 piliers sauvegardé', false);
  }

  const sNum = document.getElementById('stat-streak');
  sNum.classList.add('bump');
  setTimeout(() => sNum.classList.remove('bump'), 400);
}

/* ══════════════════════════════════════════
   AUTOSAVE 23h30
══════════════════════════════════════════ */
function checkAutosave() {
  if (!isCurrentMonth()) return;

  const now = new Date();
  const reached = now.getHours() > AUTOSAVE_HOUR ||
    (now.getHours() === AUTOSAVE_HOUR && now.getMinutes() >= AUTOSAVE_MIN);
  if (!reached || autosaveDone) return;

  const state = DB.load();
  const tDay  = todayDayNumber();
  const key   = dayKey(viewYear, viewMonth, tDay);
  const existing = state[key];
  if (existing && !existing.autosaved) return; // déjà validé manuellement

  const checkedCount = ALL_IDS.filter(h => todayChecked[h]).length;
  const pillarCount  = PILLAR_IDS.filter(h => todayChecked[h]).length;
  const entry = { score: checkedCount, pillarScore: pillarCount, autosaved: true };
  ALL_IDS.forEach(h => { entry[h] = !!todayChecked[h]; });
  state[key] = entry;
  DB.save(state);
  autosaveDone = true;

  renderCalendar();
  updateStats();
  showToast('⏱️ Enregistrement auto 23h30 — ' + checkedCount + '/8', false);
}

/* ══════════════════════════════════════════
   RESET
══════════════════════════════════════════ */
function resetDay() {
  if (!isCurrentMonth()) {
    showToast('Tu ne peux effacer que la journée présente', false);
    return;
  }
  if (!confirm('Effacer toute la journée d\'aujourd\'hui ?')) return;

  todayChecked = {};
  autosaveDone = false;
  ALL_IDS.forEach(h => {
    const row = document.querySelector('[data-habit="' + h + '"]');
    if (row) row.classList.remove('checked');
  });

  const state = DB.load();
  const key = dayKey(viewYear, viewMonth, todayDayNumber());
  delete state[key];
  DB.save(state);

  renderCalendar();
  updateStats();
  showToast('Reset effectué', false);
}

/* ══════════════════════════════════════════
   NAVIGATION ENTRE MOIS
══════════════════════════════════════════ */
function changeMonth(direction) {
  viewMonth += direction;
  if (viewMonth > 11) { viewMonth = 0; viewYear++; }
  if (viewMonth < 0)  { viewMonth = 11; viewYear--; }
  loadViewedMonth();
}
/* ══════════════════════════════════════════
   CONFETTIS — journée parfaite
══════════════════════════════════════════ */
function triggerCelebration() {
  showToast('🔥 JOURNÉE PARFAITE — inarrêtable !', true);

  const colors = ['#c8f135','#ff6b35','#ffffff','#ffcc00'];
  for (let i = 0; i < 50; i++) {
    const dot = document.createElement('div');
    const size = 6 + Math.random() * 8;
    dot.style.cssText = [
      'position:fixed',
      'width:' + size + 'px',
      'height:' + size + 'px',
      'border-radius:' + (Math.random() > 0.5 ? '50%' : '2px'),
      'background:' + colors[Math.floor(Math.random() * colors.length)],
      'left:' + (Math.random() * 100) + 'vw',
      'top:-12px',
      'z-index:9999',
      'pointer-events:none',
      'animation:fall ' + (0.8 + Math.random() * 1.2) + 's ease-in forwards',
      'animation-delay:' + (Math.random() * 0.4) + 's'
    ].join(';');
    document.body.appendChild(dot);
    setTimeout(() => dot.remove(), 2500);
  }
}

/* ══════════════════════════════════════════
   CALENDRIER — s'adapte à n'importe quel mois
══════════════════════════════════════════ */
function renderCalendar() {
  const state = DB.load();
  const grid  = document.getElementById('day-grid');
  grid.innerHTML = '';

  const dayNames = ['Lu','Ma','Me','Je','Ve','Sa','Di'];
  dayNames.forEach(n => {
    const lbl = document.createElement('div');
    lbl.className = 'day-label';
    lbl.textContent = n;
    grid.appendChild(lbl);
  });

  const nbDays  = daysInMonth(viewYear, viewMonth);
  const offset  = firstDayOffset(viewYear, viewMonth);
  const tDay    = todayDayNumber();

  for (let i = 0; i < offset; i++) {
    const blank = document.createElement('div');
    blank.className = 'day-cell future';
    blank.style.opacity = '0';
    grid.appendChild(blank);
  }

  for (let d = 1; d <= nbDays; d++) {
    const cell = document.createElement('div');
    cell.className = 'day-cell';
    cell.textContent = d;

    const key = dayKey(viewYear, viewMonth, d);
    const isToday = (d === tDay);

    if (isToday) {
      const score   = ALL_IDS.filter(h => todayChecked[h]).length;
      const pillars = PILLAR_IDS.filter(h => todayChecked[h]).length;
      const saved   = state[key];
      const effScore   = saved ? saved.score : score;
      const effPillars = saved ? saved.pillarScore : pillars;

      cell.classList.add('today');
      if (effScore === 8)        cell.classList.add('perfect');
      else if (effPillars === 4) cell.classList.add('pillars-ok');
      else if (effScore > 0)     cell.classList.add('partial');
    } else {
      const isFuture = isCurrentMonth() ? d > tDay : (viewYear > today.getFullYear() ||
        (viewYear === today.getFullYear() && viewMonth > today.getMonth()));

      const day = state[key];
      if (isFuture && !day) {
        cell.classList.add('future');
      } else if (!day) {
        cell.classList.add('missed');
      } else if (day.score === 8) {
        cell.classList.add('perfect');
      } else if (day.pillarScore === 4) {
        cell.classList.add('pillars-ok');
      } else if (day.score > 0) {
        cell.classList.add('partial');
      } else {
        cell.classList.add('failed');
      }
    }

    grid.appendChild(cell);
  }
}

/* ══════════════════════════════════════════
   TOAST
══════════════════════════════════════════ */
function showToast(msg, success) {
  const t = document.getElementById('toast');
  clearTimeout(toastTimer);
  t.textContent = msg;
  t.className = 'toast show' + (success ? ' success' : '');
  toastTimer = setTimeout(() => { t.className = 'toast'; }, 3000);
}

/* ══════════════════════════════════════════
   EXPORT JSON
══════════════════════════════════════════ */
function exportJSON() {
  const data = DB.load();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = 'challenge-annuel.json';
  a.click();
  URL.revokeObjectURL(url);
  showToast('📦 Export téléchargé', false);
}

/* ══════════════════════════════════════════
   DÉMARRAGE
══════════════════════════════════════════ */
init();