'use strict';

// Pure lotto domain logic — no DOM, no Electron. Used by the renderer.
// Exposed on window.Lotto so renderer.js can call it.

(function () {
  // Ball color rule by number range.
  const COLOR_RULES = [
    { min: 1, max: 10, bg: '#fbc400', fg: '#5f4a00' },
    { min: 11, max: 20, bg: '#69c8f2', fg: '#0c447c' },
    { min: 21, max: 30, bg: '#ff7272', fg: '#791f1f' },
    { min: 31, max: 40, bg: '#aab0b6', fg: '#2c2c2a' },
    { min: 41, max: 45, bg: '#b0d840', fg: '#27500a' },
  ];

  function ballColor(n) {
    for (const r of COLOR_RULES) {
      if (n >= r.min && n <= r.max) return { bg: r.bg, fg: r.fg };
    }
    return { bg: '#e3e4e8', fg: '#1c1d21' };
  }

  // Generate 6 distinct numbers from 1..45, sorted ascending.
  function generateSet() {
    const pool = [];
    for (let i = 1; i <= 45; i++) pool.push(i);
    // Fisher-Yates partial shuffle.
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, 6).sort((a, b) => a - b);
  }

  // Validate an array of 6 numbers. Returns { ok, error, numbers }.
  function validateSet(arr) {
    if (!Array.isArray(arr) || arr.length !== 6) {
      return { ok: false, error: '6개의 숫자가 필요합니다.' };
    }
    const nums = arr.map((x) => Number(x));
    for (const n of nums) {
      if (!Number.isInteger(n) || n < 1 || n > 45) {
        return { ok: false, error: '1~45 사이의 정수만 입력하세요.' };
      }
    }
    if (new Set(nums).size !== 6) {
      return { ok: false, error: '중복된 숫자가 있습니다.' };
    }
    return { ok: true, numbers: nums.slice().sort((a, b) => a - b) };
  }

  // Compute rank of a saved game against the winning set.
  // winning = { numbers: [6], bonus: n }
  // Returns one of: 1..5 (등수), 0 (미당첨), or null (미추첨 / no winning data).
  function computeRank(gameNumbers, winning) {
    if (!winning || !Array.isArray(winning.numbers) || winning.numbers.length !== 6) {
      return null;
    }
    const winSet = new Set(winning.numbers);
    let matches = 0;
    for (const n of gameNumbers) if (winSet.has(n)) matches++;
    const bonusMatch = gameNumbers.includes(winning.bonus);

    if (matches === 6) return 1;
    if (matches === 5 && bonusMatch) return 2;
    if (matches === 5) return 3;
    if (matches === 4) return 4;
    if (matches === 3) return 5;
    return 0;
  }

  function rankLabel(rank) {
    if (rank === null) return '미추첨';
    if (rank === 0) return '미당첨';
    return rank + '등';
  }

  window.Lotto = {
    ballColor,
    generateSet,
    validateSet,
    computeRank,
    rankLabel,
  };
})();
