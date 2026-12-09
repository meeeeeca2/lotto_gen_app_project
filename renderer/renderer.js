'use strict';

// Lotto Keeper — renderer UI logic.
// Uses window.api (preload IPC) and window.Lotto (pure domain logic).
// Store shape (persisted via IPC):
//   { rounds: { [roundNo]: { date, games: [{id, numbers:[6]}], winning: {numbers:[6], bonus} | null } },
//     settings: { activeRound, activeDate } }

(function () {
  const { ballColor, generateSet, validateSet, computeRank, rankLabel } = window.Lotto;

  // ---- App state ----
  let store = { rounds: {}, settings: {} };
  let currentGen = null; // last generated/pending set in 번호 생성

  // ---- DOM helpers ----
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function uid() {
    return 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function makeBall(n, opts) {
    opts = opts || {};
    const el = document.createElement('span');
    el.className = 'ball';
    if (opts.placeholder) {
      el.classList.add('placeholder');
      el.textContent = opts.text || '';
      return el;
    }
    const { bg, fg } = ballColor(n);
    el.style.background = bg;
    el.style.color = fg;
    el.textContent = String(n);
    return el;
  }

  // ---- Slot machine roll animation (번호 생성) ----
  let slotRolling = false;

  function makeSlotBall() {
    const el = document.createElement('span');
    el.className = 'ball slot-ball rolling';
    const win = document.createElement('span');
    win.className = 'slot-window';
    const strip = document.createElement('span');
    strip.className = 'slot-strip';
    const cells = 20;
    for (let i = 0; i < cells; i++) {
      const cell = document.createElement('span');
      cell.className = 'slot-cell';
      cell.textContent = String(1 + Math.floor(Math.random() * 45));
      // 볼 중심을 축으로 원통 표면에 배치: 각 셀을 i*(360/cells)도 회전 후 반지름만큼 밀어냄
      const angle = (360 / cells) * i;
      cell.style.transform = 'rotateX(' + angle + 'deg) translateZ(23px)';
      strip.appendChild(cell);
    }
    win.appendChild(strip);
    el.appendChild(win);
    return el;
  }

  function lockSlotBall(el, n) {
    const { bg, fg } = ballColor(n);
    el.classList.remove('rolling');
    el.classList.add('locking');
    el.style.background = bg;
    el.style.color = fg;
    const win = el.querySelector('.slot-window');
    if (win) win.remove();
    el.textContent = String(n);
    setTimeout(() => el.classList.remove('locking'), 400);
  }

  // Draw 6 slot balls and roll them; each locks left-to-right revealing numbers.
  function rollSlotBalls(numbers) {
    genBalls.innerHTML = '';
    const balls = numbers.map(() => {
      const b = makeSlotBall();
      genBalls.appendChild(b);
      return b;
    });
    balls.forEach((b, i) => {
      const delay = 900 + i * 280 + Math.random() * 200;
      setTimeout(() => lockSlotBall(b, numbers[i]), delay);
    });
    setTimeout(() => {
      slotRolling = false;
      btnRegenerate.disabled = false;
      btnSaveGen.disabled = false;
    }, 900 + 5 * 280 + 500);
  }

  function renderBalls(container, numbers, opts) {
    opts = opts || {};
    container.innerHTML = '';
    if (!numbers || numbers.length === 0) {
      for (let i = 0; i < 6; i++) {
        container.appendChild(makeBall(0, { placeholder: true }));
      }
      return;
    }
    numbers.forEach((n) => container.appendChild(makeBall(n)));
    if (opts.bonus != null) {
      const sep = document.createElement('span');
      sep.className = 'ball bonus-sep';
      sep.textContent = '+';
      container.appendChild(sep);
      container.appendChild(makeBall(opts.bonus));
    }
  }

  // ---- Persistence ----
  async function persist() {
    await window.api.saveStore(store);
  }

  // ---- Active round helpers ----
  function activeRound() {
    const v = $('#active-round').value.trim();
    return v === '' ? null : Number(v);
  }
  function activeDate() {
    return $('#active-date').value || '';
  }

  // 이번 주(또는 가장 가까운 다가오는) 토요일을 로컬 자정 기준 Date로 반환.
  // 오늘이 토요일이면 오늘.
  function upcomingSaturday() {
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const day = d.getDay(); // 0=일 ... 6=토
    const add = (6 - day + 7) % 7; // 토요일까지 남은 일수 (오늘이 토면 0)
    d.setDate(d.getDate() + add);
    return d;
  }
  // 'YYYY-MM-DD' 문자열
  function fmtDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  // 해당 토요일의 로또 회차 번호. 기준: 1회 추첨일 2002-12-07(토).
  function roundForSaturday(sat) {
    const base = new Date(2002, 11, 7); // 2002-12-07 로컬 자정
    const ms = 7 * 24 * 3600 * 1000;
    return Math.floor((sat - base) / ms) + 1;
  }

  function ensureRound(roundNo, date) {
    if (!store.rounds[roundNo]) {
      store.rounds[roundNo] = { date: date || '', games: [], winning: null };
    } else if (date && !store.rounds[roundNo].date) {
      store.rounds[roundNo].date = date;
    }
    return store.rounds[roundNo];
  }

  // ===================================================================
  //  A) 번호 생성
  // ===================================================================
  const genBalls = $('#gen-balls');
  const btnGenerate = $('#btn-generate');
  const btnRegenerate = $('#btn-regenerate');
  const btnSaveGen = $('#btn-save-gen');
  const manualInputsWrap = $('#manual-inputs');
  const btnSaveManual = $('#btn-save-manual');
  const manualError = $('#manual-error');
  const genError = $('#gen-error');

  function doGenerate() {
    currentGen = generateSet();
    if (slotRolling) return;
    btnRegenerate.disabled = true;
    btnSaveGen.disabled = true;
    slotRolling = true;
    rollSlotBalls(currentGen);
  }

  btnGenerate.addEventListener('click', doGenerate);
  btnRegenerate.addEventListener('click', doGenerate);

  btnSaveGen.addEventListener('click', async () => {
    if (!currentGen) return;
    genError.textContent = '';
    const r = activeRound();
    if (r == null) {
      genError.textContent = '먼저 좌측 하단에 현재 회차를 입력하세요.';
      return;
    }
    saveGame(r, currentGen);
    currentGen = null;
    renderBalls(genBalls, null);
    btnRegenerate.disabled = true;
    btnSaveGen.disabled = true;
  });

  // Manual input cells
  function buildNumInputs(container, count, values) {
    container.innerHTML = '';
    const inputs = [];
    for (let i = 0; i < count; i++) {
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.min = '1';
      inp.max = '45';
      inp.className = 'num-input';
      inp.inputMode = 'numeric';
      if (values && values[i] != null) inp.value = values[i];
      // Auto-advance focus when 2 digits / >4 typed.
      inp.addEventListener('input', () => {
        if (inp.value.length >= 2 && i < count - 1) inputs[i + 1].focus();
      });
      // Paste a full set into the first cell -> distribute.
      inp.addEventListener('paste', (e) => {
        const text = (e.clipboardData || window.clipboardData).getData('text');
        const parts = text.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
        if (parts.length >= 2) {
          e.preventDefault();
          for (let k = 0; k < count; k++) inputs[k].value = parts[k] != null ? parts[k] : '';
        }
      });
      container.appendChild(inp);
      inputs.push(inp);
    }
    return inputs;
  }

  const manualInputs = buildNumInputs(manualInputsWrap, 6);

  btnSaveManual.addEventListener('click', async () => {
    manualError.textContent = '';
    const r = activeRound();
    if (r == null) {
      manualError.textContent = '먼저 좌측 하단에 현재 회차를 입력하세요.';
      return;
    }
    const vals = manualInputs.map((i) => i.value.trim()).filter((v) => v !== '');
    const res = validateSet(vals.map(Number));
    if (!res.ok) {
      manualError.textContent = res.error;
      return;
    }
    saveGame(r, res.numbers);
    manualInputs.forEach((i) => (i.value = ''));
  });

  async function saveGame(roundNo, numbers) {
    const round = ensureRound(roundNo, activeDate());
    round.games.push({ id: uid(), numbers: numbers.slice() });
    await persist();
    renderGames();
    flashSaved();
  }

  function flashSaved() {
    // Brief inline confirmation reusing celebrate overlay (no confetti).
    showCelebrateMessage('보관함에 저장했어요', 1100, false);
  }

  // ===================================================================
  //  B) 내 번호 (보관함)
  // ===================================================================
  const gamesList = $('#games-list');
  const gamesEmpty = $('#games-empty');

  function sortedRoundNos() {
    return Object.keys(store.rounds)
      .map(Number)
      .sort((a, b) => b - a); // newest round first
  }

  function renderGames() {
    gamesList.innerHTML = '';
    const rounds = sortedRoundNos().filter((r) => store.rounds[r].games.length > 0);
    if (rounds.length === 0) {
      gamesEmpty.classList.remove('hidden');
      return;
    }
    gamesEmpty.classList.add('hidden');

    rounds.forEach((roundNo) => {
      const data = store.rounds[roundNo];
      const group = document.createElement('div');
      group.className = 'round-group';

      const head = document.createElement('div');
      head.className = 'round-group-head';
      const no = document.createElement('span');
      no.className = 'round-no';
      no.textContent = roundNo + '회';
      head.appendChild(no);
      if (data.date) {
        const dt = document.createElement('span');
        dt.className = 'round-date';
        dt.textContent = data.date;
        head.appendChild(dt);
      }
      group.appendChild(head);

      data.games.forEach((game) => {
        group.appendChild(buildGameRow(roundNo, game, data.winning));
      });

      gamesList.appendChild(group);
    });
  }

  function buildGameRow(roundNo, game, winning) {
    const row = document.createElement('div');
    row.className = 'game-row';

    const balls = document.createElement('div');
    balls.className = 'ball-row game-balls';
    renderBalls(balls, game.numbers);
    row.appendChild(balls);

    const rank = computeRank(game.numbers, winning);
    row.appendChild(buildRankBadge(rank));

    const actions = document.createElement('div');
    actions.className = 'game-actions';

    const editBtn = document.createElement('button');
    editBtn.className = 'icon-btn';
    editBtn.textContent = '수정';
    editBtn.addEventListener('click', () => openEdit(roundNo, game.id));
    actions.appendChild(editBtn);

    const delBtn = document.createElement('button');
    delBtn.className = 'icon-btn danger';
    delBtn.textContent = '삭제';
    delBtn.addEventListener('click', () => confirmDelete(roundNo, game.id));
    actions.appendChild(delBtn);

    row.appendChild(actions);
    return row;
  }

  function buildRankBadge(rank) {
    const badge = document.createElement('span');
    badge.className = 'rank-badge';
    badge.textContent = rankLabel(rank);
    if (rank === null) badge.classList.add('pending');
    else if (rank === 0) badge.classList.add('lose');
    else if (rank <= 2) badge.classList.add('win-top');
    else badge.classList.add('win');
    return badge;
  }

  // ---- Delete (in-app confirm dialog, no native confirm) ----
  const confirmModal = $('#confirm');
  const confirmText = $('#confirm-text');
  const confirmOk = $('#confirm-ok');
  const confirmCancel = $('#confirm-cancel');
  let pendingDelete = null;

  function confirmDelete(roundNo, gameId) {
    pendingDelete = { roundNo, gameId };
    confirmText.textContent = '이 번호를 삭제할까요? 되돌릴 수 없습니다.';
    confirmModal.classList.remove('hidden');
  }
  confirmCancel.addEventListener('click', () => {
    pendingDelete = null;
    confirmModal.classList.add('hidden');
  });
  confirmOk.addEventListener('click', async () => {
    if (pendingDelete) {
      const { roundNo, gameId } = pendingDelete;
      const round = store.rounds[roundNo];
      if (round) round.games = round.games.filter((g) => g.id !== gameId);
      await persist();
      renderGames();
      renderCheckResults();
    }
    pendingDelete = null;
    confirmModal.classList.add('hidden');
  });

  // ---- Edit ----
  const editModal = $('#edit');
  const editInputsWrap = $('#edit-inputs');
  const editError = $('#edit-error');
  const editCancel = $('#edit-cancel');
  const editSave = $('#edit-save');
  let editInputs = [];
  let pendingEdit = null;

  function openEdit(roundNo, gameId) {
    const round = store.rounds[roundNo];
    const game = round && round.games.find((g) => g.id === gameId);
    if (!game) return;
    pendingEdit = { roundNo, gameId };
    editError.textContent = '';
    editInputs = buildNumInputs(editInputsWrap, 6, game.numbers);
    editModal.classList.remove('hidden');
  }
  editCancel.addEventListener('click', () => {
    pendingEdit = null;
    editModal.classList.add('hidden');
  });
  editSave.addEventListener('click', async () => {
    if (!pendingEdit) return;
    editError.textContent = '';
    const vals = editInputs.map((i) => i.value.trim()).filter((v) => v !== '');
    const res = validateSet(vals.map(Number));
    if (!res.ok) {
      editError.textContent = res.error;
      return;
    }
    const round = store.rounds[pendingEdit.roundNo];
    const game = round && round.games.find((g) => g.id === pendingEdit.gameId);
    if (game) game.numbers = res.numbers;
    await persist();
    renderGames();
    renderCheckResults();
    pendingEdit = null;
    editModal.classList.add('hidden');
  });

  // ===================================================================
  //  C) 당첨 확인
  // ===================================================================
  const winInputsWrap = $('#win-inputs');
  const winBonus = $('#win-bonus');
  const checkRoundLabel = $('#check-round-label');
  const btnSaveWin = $('#btn-save-win');
  const btnFetchOnline = $('#btn-fetch-online');
  const checkError = $('#check-error');
  const checkStatus = $('#check-status');
  const checkResults = $('#check-results');

  const winInputs = buildNumInputs(winInputsWrap, 6);

  function syncCheckRoundLabel() {
    const r = activeRound();
    checkRoundLabel.textContent = r == null ? '-' : r + '회';
    // Pre-fill winning data if it already exists for this round.
    if (r != null && store.rounds[r] && store.rounds[r].winning) {
      const w = store.rounds[r].winning;
      winInputs.forEach((inp, i) => (inp.value = w.numbers[i] != null ? w.numbers[i] : ''));
      winBonus.value = w.bonus != null ? w.bonus : '';
    } else {
      // No winning data for this round — clear inputs so a previous round's
      // numbers can't be accidentally saved to this round.
      winInputs.forEach((inp) => (inp.value = ''));
      winBonus.value = '';
    }
  }

  btnSaveWin.addEventListener('click', async () => {
    checkError.textContent = '';
    checkStatus.textContent = '';
    const r = activeRound();
    if (r == null) {
      checkError.textContent = '먼저 좌측 하단에 현재 회차를 입력하세요.';
      return;
    }
    const vals = winInputs.map((i) => i.value.trim()).filter((v) => v !== '');
    const res = validateSet(vals.map(Number));
    if (!res.ok) {
      checkError.textContent = '당첨번호: ' + res.error;
      return;
    }
    const bonus = Number(winBonus.value);
    if (!Number.isInteger(bonus) || bonus < 1 || bonus > 45) {
      checkError.textContent = '보너스 번호(1~45)를 입력하세요.';
      return;
    }
    if (res.numbers.includes(bonus)) {
      checkError.textContent = '보너스 번호는 당첨번호 6개와 달라야 합니다.';
      return;
    }
    const round = ensureRound(r, activeDate());
    round.winning = { numbers: res.numbers, bonus };
    await persist();
    renderGames();
    score(r);
  });

  // Online fetch — only on explicit user click. Calls dormant IPC.
  btnFetchOnline.addEventListener('click', async () => {
    checkError.textContent = '';
    const r = activeRound();
    if (r == null) {
      checkError.textContent = '먼저 좌측 하단에 현재 회차를 입력하세요.';
      return;
    }
    checkStatus.textContent = '동행복권에서 ' + r + '회 당첨번호를 불러오는 중...';
    btnFetchOnline.disabled = true;
    try {
      const data = await window.api.fetchOnline(r);
      winInputs.forEach((inp, i) => (inp.value = data.numbers[i]));
      winBonus.value = data.bonus;
      if (data.date) $('#active-date').value = normalizeDate(data.date);
      checkStatus.textContent =
        r + '회 당첨번호를 불러왔습니다. "당첨번호 저장 & 채점"을 눌러 확정하세요.';
    } catch (err) {
      checkStatus.textContent = '';
      checkError.textContent = '불러오기 실패: ' + (err && err.message ? err.message : err);
    } finally {
      btnFetchOnline.disabled = false;
    }
  });

  function normalizeDate(s) {
    // dhlottery returns "2024-01-06"-ish; keep yyyy-mm-dd for <input type=date>.
    const m = String(s).match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
    if (!m) return '';
    const pad = (x) => (x.length === 1 ? '0' + x : x);
    return m[1] + '-' + pad(m[2]) + '-' + pad(m[3]);
  }

  let lastCelebratedSig = null;
  function score(roundNo) {
    const round = store.rounds[roundNo];
    if (!round || !round.winning) return;
    let best = 0; // 0 = none, else lowest rank number (1 best)
    let bestExists = false;
    round.games.forEach((g) => {
      const rank = computeRank(g.numbers, round.winning);
      if (rank && rank >= 1) {
        bestExists = true;
        if (best === 0 || rank < best) best = rank;
      }
    });
    renderCheckResults();
    if (bestExists) {
      // Guard: avoid re-firing confetti when re-saving the identical
      // winning numbers for the same round (no new result to celebrate).
      const sig = roundNo + ':' + round.winning.numbers.join(',') + '+' + round.winning.bonus;
      if (sig !== lastCelebratedSig) {
        lastCelebratedSig = sig;
        celebrate(best);
      } else {
        checkStatus.textContent = '채점 완료 — 이미 당첨 확인한 회차입니다.';
      }
    } else {
      checkStatus.textContent = '채점 완료 — 이번 회차 당첨 내역이 없습니다.';
    }
  }

  function renderCheckResults() {
    checkResults.innerHTML = '';
    const r = activeRound();
    if (r == null) return;
    const round = store.rounds[r];
    if (!round) return;
    if (!round.winning) return;

    const w = round.winning;
    const summary = document.createElement('div');
    summary.className = 'card';
    const title = document.createElement('h2');
    title.className = 'card-title';
    title.textContent = r + '회 당첨번호';
    summary.appendChild(title);
    const wb = document.createElement('div');
    wb.className = 'ball-row';
    wb.style.marginTop = '10px';
    renderBalls(wb, w.numbers, { bonus: w.bonus });
    summary.appendChild(wb);
    checkResults.appendChild(summary);

    if (round.games.length === 0) {
      const none = document.createElement('p');
      none.className = 'muted';
      none.textContent = '이 회차에 보관한 번호가 없습니다.';
      checkResults.appendChild(none);
      return;
    }

    // Tally
    const counts = {};
    round.games.forEach((g) => {
      const rank = computeRank(g.numbers, w);
      counts[rank] = (counts[rank] || 0) + 1;
    });
    const sum = document.createElement('div');
    sum.className = 'check-summary';
    const winCount = round.games.filter((g) => computeRank(g.numbers, w) >= 1).length;
    sum.innerHTML =
      '총 ' + round.games.length + '게임 중 <strong>' + winCount + '게임</strong> 당첨';
    checkResults.appendChild(sum);

    round.games
      .slice()
      .sort((a, b) => {
        const ra = computeRank(a.numbers, w);
        const rb = computeRank(b.numbers, w);
        const va = ra === 0 ? 99 : ra;
        const vb = rb === 0 ? 99 : rb;
        return va - vb;
      })
      .forEach((g) => {
        const row = document.createElement('div');
        row.className = 'game-row';
        const balls = document.createElement('div');
        balls.className = 'ball-row game-balls';
        renderBalls(balls, g.numbers);
        row.appendChild(balls);
        row.appendChild(buildRankBadge(computeRank(g.numbers, w)));
        checkResults.appendChild(row);
      });
  }

  // ===================================================================
  //  D) 축하 (confetti + gentle message)
  // ===================================================================
  const celebrateEl = $('#celebrate');
  const celebrateMsg = $('#celebrate-msg');
  let celebrateTimer = null;

  function showCelebrateMessage(text, ms, withConfetti) {
    celebrateMsg.textContent = text;
    celebrateEl.classList.remove('hidden');
    // retrigger pop animation
    celebrateMsg.style.animation = 'none';
    void celebrateMsg.offsetWidth;
    celebrateMsg.style.animation = '';
    if (celebrateTimer) clearTimeout(celebrateTimer);
    celebrateTimer = setTimeout(() => celebrateEl.classList.add('hidden'), ms);
    if (withConfetti && typeof window.confetti === 'function') {
      fireConfetti();
    }
  }

  function fireConfetti() {
    const colors = ['#fbc400', '#69c8f2', '#ff7272', '#aab0b6', '#b0d840', '#185fa5'];
    const end = Date.now() + 1400;
    (function frame() {
      window.confetti({
        particleCount: 4,
        angle: 60,
        spread: 60,
        origin: { x: 0 },
        colors,
      });
      window.confetti({
        particleCount: 4,
        angle: 120,
        spread: 60,
        origin: { x: 1 },
        colors,
      });
      if (Date.now() < end) requestAnimationFrame(frame);
    })();
    // initial burst
    window.confetti({ particleCount: 90, spread: 75, origin: { y: 0.6 }, colors });
  }

  function celebrate(bestRank) {
    const msg =
      bestRank === 1
        ? '🎉 1등 당첨! 축하합니다!'
        : bestRank + '등 당첨! 축하합니다 🎉';
    showCelebrateMessage(msg, 2600, true);
  }

  // ===================================================================
  //  Navigation
  // ===================================================================
  function showView(name) {
    $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
    $$('.view').forEach((v) => v.classList.toggle('hidden', v.dataset.view !== name));
    if (name === 'games') renderGames();
    if (name === 'check') {
      syncCheckRoundLabel();
      renderCheckResults();
    }
  }
  $$('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => showView(btn.dataset.view));
  });

  // ===================================================================
  //  Active round persistence
  // ===================================================================
  $('#active-round').addEventListener('change', async () => {
    store.settings.activeRound = $('#active-round').value;
    await persist();
    syncCheckRoundLabel();
    renderCheckResults();
  });
  $('#active-date').addEventListener('change', async () => {
    store.settings.activeDate = $('#active-date').value;
    await persist();
  });

  // ===================================================================
  //  Legend (settings)
  // ===================================================================
  function renderLegend() {
    const legend = $('#legend');
    legend.innerHTML = '';
    const ranges = [
      { label: '1 ~ 10', sample: 5 },
      { label: '11 ~ 20', sample: 15 },
      { label: '21 ~ 30', sample: 25 },
      { label: '31 ~ 40', sample: 35 },
      { label: '41 ~ 45', sample: 43 },
    ];
    ranges.forEach((r) => {
      const row = document.createElement('div');
      row.className = 'legend-row';
      row.appendChild(makeBall(r.sample));
      const lab = document.createElement('span');
      lab.className = 'legend-label';
      lab.textContent = r.label;
      row.appendChild(lab);
      legend.appendChild(row);
    });
  }

  // ===================================================================
  //  Init
  // ===================================================================
  async function init() {
    store = await window.api.loadStore();
    if (!store.rounds) store.rounds = {};
    if (!store.settings) store.settings = {};

    // 저장된 설정이 없으면 '이번 주 토요일 추첨'으로 default 채우기.
    let filledDefault = false;
    const sat = upcomingSaturday();
    if (store.settings.activeRound == null || store.settings.activeRound === '') {
      store.settings.activeRound = roundForSaturday(sat);
      filledDefault = true;
    }
    if (!store.settings.activeDate) {
      store.settings.activeDate = fmtDate(sat);
      filledDefault = true;
    }

    $('#active-round').value = store.settings.activeRound;
    $('#active-date').value = store.settings.activeDate;

    if (filledDefault) {
      await persist();
    }
    renderBalls(genBalls, null);
    renderLegend();
    renderGames();
    syncCheckRoundLabel();
    showView('generate');
  }

  let inited = false;
  function bootOnce() {
    if (inited) return;
    inited = true;
    init();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootOnce);
  } else {
    bootOnce();
  }
})();
