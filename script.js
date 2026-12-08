/* ============================================================
   Congklak — logika permainan
   Papan 6 lubang kecil per pemain + 2 lubang besar (toko).
   Indeks papan (searah jarum jam):
     0-5  : lubang kecil Pemain 1 (baris bawah, kiri -> kanan)
     6    : lubang besar Pemain 1 (kanan)
     7-12 : lubang kecil Pemain 2 (baris atas, kanan -> kiri)
     13   : lubang besar Pemain 2 (kiri)
   Aturan:
     - Ambil semua biji dari lubang kecil sendiri, sebarkan satu per
       lubang searah jarum jam, lewati lubang besar lawan.
     - Biji terakhir di lubang besar sendiri -> giliran lagi.
     - Biji terakhir di lubang kecil sendiri yang sebelumnya kosong
       -> tangkap biji itu + biji di lubang lawan yang berhadapan.
     - Biji terakhir di lubang kecil berisi -> ambil & sebarkan lagi.
     - Sisi seorang pemain habis -> sisa biji disapu ke lubang besar
       pemiliknya, lalu permainan selesai.
   ============================================================ */

"use strict";

const SEEDS_PER_HOLE = 7;
const SMALL_X = [25.43, 35.3, 45.17, 55.04, 64.9, 74.77]; // % dari lebar papan (hasil ukur aset)
const TOP_Y = 18.9, BOTTOM_Y = 58.9;

const HOLES = [];
for (let i = 0; i < 6; i++) HOLES.push({ x: SMALL_X[i], y: BOTTOM_Y, player: 1, type: "small", num: i + 1 });
HOLES.push({ x: 87.08, y: 40.1, player: 1, type: "store", num: 0 });
for (let k = 0; k < 6; k++) HOLES.push({ x: SMALL_X[k], y: TOP_Y, player: 2, type: "small", num: k + 1 });
HOLES.push({ x: 13.14, y: 40.0, player: 2, type: "store", num: 0 });

const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- Elemen ---------- */
const $ = (id) => document.getElementById(id);
const holesEl = $("holes"), flySeed = $("flySeed"), handBadge = $("handBadge");
const bubble = $("bubble"), bubbleText = $("bubbleText"), hintText = $("hintText");
const chip1 = $("chip1"), chip2 = $("chip2"), char1 = $("char1"), char2 = $("char2");
const startOverlay = $("startOverlay"), endOverlay = $("endOverlay");

/* ---------- Suara (WebAudio) + suara bicara ---------- */
let audioCtx = null;
let soundOn = true;
try { soundOn = localStorage.getItem("congklak-sound") !== "off"; } catch (e) { /* abaikan */ }

function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
}
document.addEventListener("pointerdown", ensureAudio, { passive: true });

function tone(freq, dur, type = "triangle", delay = 0, vol = 0.2) {
  if (!soundOn || !audioCtx) return;
  const t0 = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator(), g = audioCtx.createGain();
  osc.type = type; osc.frequency.value = freq;
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g).connect(audioCtx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}
const sfxPickup = () => { tone(300, 0.12, "triangle", 0, 0.22); tone(190, 0.1, "sine", 0.03, 0.18); };
const sfxDrop = (step) => { tone(500 + (step % 10) * 35, 0.07, "square", 0, 0.07); tone(175, 0.05, "sine", 0, 0.13); };
const sfxCapture = () => [523, 659, 784].forEach((f, i) => tone(f, 0.17, "triangle", i * 0.09, 0.22));
const sfxExtra = () => [659, 988].forEach((f, i) => tone(f, 0.16, "triangle", i * 0.1, 0.22));
const sfxError = () => tone(160, 0.14, "sawtooth", 0, 0.08);
const sfxTurn = () => tone(440, 0.07, "sine", 0, 0.07);
const sfxWin = () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.22, "triangle", i * 0.13, 0.24));

function speak(text) {
  try {
    if (!soundOn || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "id-ID"; u.rate = 1.05; u.pitch = 1.15; u.volume = 0.9;
    window.speechSynthesis.speak(u);
  } catch (e) { /* suara bicara tidak tersedia */ }
}

/* ---------- Keadaan permainan ---------- */
let board = new Array(14).fill(0);
let current = 1;          // pemain yang sedang jalan: 1 atau 2
let busy = false;         // animasi penyebaran sedang berlangsung
let started = false;      // sudah menekan "Mulai Bermain"
let over = false;         // permainan selesai
let runId = 0;            // penanda sesi; diganti saat mulai ulang untuk membatalkan animasi
let lastStore = [0, 0];   // skor toko terakhir (untuk animasi pop)
let fastForward = false;  // true bila pemain mengklik papan untuk mempercepat animasi
let flyHandOrigin = -1;   // lubang asal biji yang sedang disebar (untuk tombol Selesai)
let flyHandCount = 0;     // biji yang masih di tangan saat animasi dibatalkan

const ownStore = (p) => (p === 1 ? 6 : 13);
const oppStore = (p) => (p === 1 ? 13 : 6);
const inOwnSmall = (p, i) => (p === 1 ? i >= 0 && i <= 5 : i >= 7 && i <= 12);
const ownerOf = (i) => (i <= 6 ? 1 : 2);
const sideEmpty = (p) => {
  for (let i = 0; i < 14; i++) if (inOwnSmall(p, i) && board[i] > 0) return false;
  return true;
};

/* ---------- Pembuatan lubang di papan ---------- */
const holeEls = [];
HOLES.forEach((h, i) => {
  const isStore = h.type === "store";
  const el = document.createElement(isStore ? "div" : "button");
  el.className = "hole" + (isStore ? " store" : "");
  el.style.left = h.x + "%";
  el.style.top = h.y + "%";
  if (!isStore) {
    el.type = "button";
    el.addEventListener("click", () => onHoleClick(i));
  }
  el.innerHTML = `<span class="hole-inner"></span><span class="hole-count"></span>`;
  holesEl.appendChild(el);
  holeEls.push(el);
});

/* Pola titik biji di dalam lubang (spiral sudut emas, deterministik) */
function seedPattern(n, holeIdx) {
  let html = "";
  const maxDots = n > 12 ? 12 : n;
  for (let j = 0; j < maxDots; j++) {
    const t = (j + 0.5) / maxDots;
    const r = 34 * Math.sqrt(t);
    const a = j * 2.399 + holeIdx * 0.7;
    const left = 50 + r * Math.cos(a);
    const top = 50 + r * Math.sin(a) * 0.92;
    const rot = (j * 47 + holeIdx * 31) % 360;
    html += `<span class="seed" style="left:${left.toFixed(1)}%;top:${top.toFixed(1)}%;--r:${rot}deg"></span>`;
  }
  return html;
}

function renderHole(i) {
  const h = HOLES[i], el = holeEls[i], n = board[i];
  const inner = el.querySelector(".hole-inner");
  inner.innerHTML = seedPattern(n, i);
  el.querySelector(".hole-count").textContent = h.type === "store" ? String(n) : (n > 0 ? String(n) : "");
  if (h.type === "small") {
    el.setAttribute("aria-label", `Lubang kecil Pemain ${h.player} nomor ${h.num}, berisi ${n} biji`);
  } else {
    el.setAttribute("aria-label", `Lubang besar Pemain ${h.player}, berisi ${n} biji`);
  }
}

function renderScores() {
  const s1 = board[6], s2 = board[13];
  $("scoreTop1").textContent = s1;
  $("scoreTop2").textContent = s2;
  const b1 = $("scoreSide1"), b2 = $("scoreSide2");
  b1.textContent = s1; b2.textContent = s2;
  if (s1 !== lastStore[0]) { popEl(b1); popEl($("scoreTop1")); }
  if (s2 !== lastStore[1]) { popEl(b2); popEl($("scoreTop2")); }
  lastStore = [s1, s2];
}
function popEl(el) {
  el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop");
  setTimeout(() => el.classList.remove("pop"), 500);
}

function renderAll() {
  for (let i = 0; i < 14; i++) renderHole(i);
  renderScores();
}

/* ---------- UI giliran ---------- */
function updateTurnUI() {
  const active = !over && started;
  chip1.classList.toggle("active", active && current === 1);
  chip2.classList.toggle("active", active && current === 2);
  char1.classList.toggle("active", active && current === 1);
  char2.classList.toggle("active", active && current === 2);
  char1.classList.toggle("inactive", active && current === 2);
  char2.classList.toggle("inactive", active && current === 1);

  HOLES.forEach((h, i) => {
    const playable = !busy && started && !over && h.type === "small" && h.player === current && board[i] > 0;
    holeEls[i].classList.toggle("playable", playable);
  });
}

function say(text, speakIt = false) {
  bubbleText.textContent = text;
  bubble.classList.remove("pop"); void bubble.offsetWidth; bubble.classList.add("pop");
  if (speakIt) speak(text.replace(/[^\p{L}\p{N} ,.!?]/gu, ""));
}
function setHint(text) { hintText.textContent = text; }

function announceTurn() {
  say(`Giliran Pemain ${current}! Pilih lubang kecilmu ya!`, true);
  setHint(`Pemain ${current}: ambil biji dan sebarkan searah jarum jam!`);
  sfxTurn();
}

/* ---------- Animasi ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, REDUCED ? Math.min(ms, 40) : ms));
const alive = (myRun) => myRun === runId;

async function moveFlyTo(i, myRun, handCount, moveMs = 210) {
  const h = HOLES[i];
  const dur = REDUCED ? 40 : (fastForward ? Math.min(moveMs, 40) : moveMs);
  flySeed.style.transitionDuration = dur + "ms";
  flySeed.style.left = h.x + "%";
  flySeed.style.top = h.y + "%";
  flySeed.classList.add("show");
  if (handCount !== undefined) handBadge.textContent = handCount;
  await sleep(dur);
  return alive(myRun);
}
/* Kecepatan animasi menyesuaikan jumlah biji: makin banyak, makin cepat */
function sowSpeed(hand) {
  if (hand > 14) return { move: 85, wait: 55 };
  if (hand > 7) return { move: 130, wait: 95 };
  return { move: 200, wait: 160 };
}
function hideFly() { flySeed.classList.remove("show"); }
function pulseHole(i) {
  const el = holeEls[i];
  el.classList.remove("drop"); void el.offsetWidth; el.classList.add("drop");
  setTimeout(() => el.classList.remove("drop"), 300);
}

/* ---------- Giliran bermain ---------- */
function onHoleClick(i) {
  if (busy || over || !started) return;
  ensureAudio();
  if (HOLES[i].player !== current || board[i] === 0) {
    const el = holeEls[i];
    el.classList.remove("wiggle"); void el.offsetWidth; el.classList.add("wiggle");
    sfxError();
    say(`Itu bukan lubangmu. Pilih lubang kecil Pemain ${current} yang ada bijinya ya!`);
    return;
  }
  playTurn(i);
}

async function playTurn(start) {
  const myRun = runId;
  const p = current;
  const myStoreIdx = ownStore(p), opStoreIdx = oppStore(p);
  busy = true;
  fastForward = false;
  updateTurnUI();
  setHint("Biji sedang disebar... (klik papan untuk mempercepat)");

  let pos = start;
  let hand = board[pos];
  board[pos] = 0;
  flyHandOrigin = pos; flyHandCount = hand;
  renderHole(pos); renderScores();
  sfxPickup();
  if (!await moveFlyTo(pos, myRun, hand)) return;
  await sleep(230); if (!alive(myRun)) return;

  let step = 0;
  while (true) {
    /* Sebarkan biji satu per satu searah jarum jam */
    while (hand > 0) {
      pos = (pos + 1) % 14;
      if (pos === opStoreIdx) pos = (pos + 1) % 14; // lewati lubang besar lawan
      const sp0 = sowSpeed(hand);
      const boost = fastForward ? 0.25 : step > 55 ? 0.4 : step > 28 ? 0.65 : 1;
      const sp = { move: Math.max(45, sp0.move * boost), wait: Math.max(35, sp0.wait * boost) };
      if (!await moveFlyTo(pos, myRun, hand - 1, sp.move)) return;
      hand--;
      flyHandCount = hand;
      board[pos]++;
      renderHole(pos); renderScores();
      pulseHole(pos);
      sfxDrop(step++);
      await sleep(sp.wait);
      if (!alive(myRun)) return;
    }
    flyHandCount = 0;

    if (sideEmpty(1) || sideEmpty(2)) { finishGame(); return; }

    /* Biji terakhir di lubang besar sendiri -> giliran lagi */
    if (pos === myStoreIdx) {
      sfxExtra();
      say(`Hore! Biji terakhir masuk lubang besar — Pemain ${p} jalan lagi!`, true);
      setHint(`Pemain ${p}: ambil biji dan sebarkan searah jarum jam!`);
      await sleep(600); if (!alive(myRun)) return;
      break;
    }

    /* Biji terakhir di lubang kecil sendiri yang tadinya kosong -> tangkap */
    if (inOwnSmall(p, pos) && board[pos] === 1) {
      const opp = 12 - pos;
      const captured = board[pos] + board[opp];
      holeEls[pos].classList.add("capture-glow");
      holeEls[opp].classList.add("capture-glow");
      sfxCapture();
      say(`Tangkap! ${captured} biji masuk ke lubang besarmu!`, true);
      if (!await moveFlyTo(myStoreIdx, myRun, captured)) return;
      await sleep(340); if (!alive(myRun)) return;
      board[myStoreIdx] += captured;
      board[pos] = 0; board[opp] = 0;
      renderHole(pos); renderHole(opp); renderHole(myStoreIdx); renderScores();
      holeEls[pos].classList.remove("capture-glow");
      holeEls[opp].classList.remove("capture-glow");
      if (sideEmpty(1) || sideEmpty(2)) { finishGame(); return; }
      current = p === 1 ? 2 : 1;
      break;
    }

    /* Biji terakhir di lubang kecil berisi -> ambil dan sebarkan lagi */
    if (pos !== 6 && pos !== 13 && board[pos] > 1) {
      hand = board[pos];
      board[pos] = 0;
      flyHandOrigin = pos; flyHandCount = hand;
      renderHole(pos); renderScores();
      sfxPickup();
      say("Terus! Ambil biji di lubang itu dan sebarkan lagi!");
      if (!await moveFlyTo(pos, myRun, hand)) return;
      await sleep(250); if (!alive(myRun)) return;
      continue;
    }

    /* Biji terakhir di lubang lawan yang kosong -> giliran selesai */
    current = p === 1 ? 2 : 1;
    break;
  }

  busy = false;
  hideFly();
  if (!over) { updateTurnUI(); announceTurn(); }
}

/* ---------- Selesai permainan ---------- */
function finishGame() {
  over = true; busy = false;
  /* Kembalikan biji yang masih di tangan (animasi dibatalkan via tombol Selesai) */
  if (flyHandCount > 0 && flyHandOrigin >= 0) {
    board[flyHandOrigin] += flyHandCount;
    flyHandCount = 0;
  }
  /* Kembalikan biji yang masih di tangan (animasi dibatalkan via tombol Selesai) */
  if (flyHandCount > 0 && flyHandOrigin >= 0) {
    board[flyHandOrigin] += flyHandCount;
    flyHandCount = 0;
  }
  for (let i = 0; i < 6; i++) { board[6] += board[i]; board[i] = 0; }
  for (let i = 7; i < 13; i++) { board[13] += board[i]; board[i] = 0; }
  renderAll();
  hideFly();
  updateTurnUI();

  const s1 = board[6], s2 = board[13];
  const winner = s1 > s2 ? 1 : s2 > s1 ? 2 : 0;
  if (winner === 0) {
    say(`Seri! Pemain 1: ${s1} biji, Pemain 2: ${s2} biji. Hebat keduanya!`, true);
    setHint("Permainan selesai — hasilnya seri!");
    tone(523, 0.2, "triangle", 0, 0.2); tone(659, 0.25, "triangle", 0.15, 0.2);
  } else {
    say(`Permainan selesai! Pemain ${winner} menang dengan ${winner === 1 ? s1 : s2} biji!`, true);
    setHint(`Pemain ${winner} menang! 🎉`);
    sfxWin();
    launchConfetti();
  }
  $("finalScore1").textContent = s1;
  $("finalScore2").textContent = s2;
  $("endTitle").textContent = winner === 0 ? "Seri! Kerja Sama yang Hebat!" : `Pemain ${winner} Menang!`;
  $("endText").textContent = winner === 0
    ? `Kedua pemain sama-sama mengumpulkan ${s1} biji. Seimbang!`
    : `Selamat, Pemain ${winner}! Biji terkumpul lebih banyak di lubang besar.`;
  $("trophy").textContent = winner === 0 ? "🤝" : "🏆";
  setTimeout(() => { endOverlay.hidden = false; }, REDUCED ? 150 : 1000);
}

/* ---------- Mulai / ulang ---------- */
function newGame() {
  runId++;
  board = new Array(14).fill(0);
  for (let i = 0; i < 6; i++) { board[i] = SEEDS_PER_HOLE; board[7 + i] = SEEDS_PER_HOLE; }
  lastStore = [0, 0];
  flyHandOrigin = -1; flyHandCount = 0;
  current = 1; busy = false; over = false; started = true;
  endOverlay.hidden = true;
  startOverlay.hidden = true;
  hideFly();
  renderAll();
  updateTurnUI();
  announceTurn();
}

function initBoard() {
  board = new Array(14).fill(0);
  for (let i = 0; i < 6; i++) { board[i] = SEEDS_PER_HOLE; board[7 + i] = SEEDS_PER_HOLE; }
  lastStore = [0, 0];
  renderAll();
  updateTurnUI();
}

/* ---------- Confetti ---------- */
function launchConfetti() {
  if (REDUCED) return;
  let ctx = null;
  const canvas = $("confetti");
  try {
    ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = window.innerWidth; canvas.height = window.innerHeight;
  } catch (e) { return; }
  const colors = ["#42a5f5", "#ef5350", "#ffca28", "#66bb6a", "#ab47bc", "#ff8a65"];
  const parts = Array.from({ length: 150 }, () => ({
    x: Math.random() * canvas.width,
    y: -20 - Math.random() * canvas.height * 0.4,
    w: 6 + Math.random() * 7, h: 9 + Math.random() * 9,
    vy: 2 + Math.random() * 3.2, vx: -1.4 + Math.random() * 2.8,
    rot: Math.random() * Math.PI, vr: -0.12 + Math.random() * 0.24,
    color: colors[(Math.random() * colors.length) | 0],
  }));
  const t0 = performance.now();
  (function frame(t) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let aliveCount = 0;
    for (const p of parts) {
      p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      if (p.y < canvas.height + 30) aliveCount++;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (aliveCount > 0 && t - t0 < 4500) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  })(t0);
}

/* ---------- Tombol-tombol ---------- */
function refreshStartOverlay() {
  const midGame = started && !over;
  $("continueBtn").hidden = !midGame;
  $("newGameBtn").hidden = !midGame;
  $("playBtn").textContent = midGame ? "▶ Mulai Bermain" : "▶ Mulai Bermain";
  $("playBtn").hidden = midGame;
  startOverlay.hidden = false;
}

$("playBtn").addEventListener("click", () => { ensureAudio(); newGame(); });
$("newGameBtn").addEventListener("click", () => { ensureAudio(); newGame(); });
$("continueBtn").addEventListener("click", () => { startOverlay.hidden = true; });
$("againBtn").addEventListener("click", () => { ensureAudio(); newGame(); });
$("closeEndBtn").addEventListener("click", () => { endOverlay.hidden = true; });

$("restartBtn").addEventListener("click", () => { ensureAudio(); newGame(); });
$("homeBtn").addEventListener("click", () => refreshStartOverlay());
$("finishBtn").addEventListener("click", () => {
  ensureAudio();
  if (over) { endOverlay.hidden = false; return; }
  if (!started) { refreshStartOverlay(); return; }
  if (busy) { runId++; busy = false; } // batalkan animasi yang sedang jalan
  document.querySelectorAll(".hole.capture-glow").forEach((el) => el.classList.remove("capture-glow"));
  say("Permainan selesai! Ayo hitung bijinya...", true);
  setTimeout(() => { if (!over) finishGame(); }, 450);
});

const soundBtn = $("soundBtn");
function refreshSoundIcon() {
  soundBtn.querySelector(".icon-sound-on").hidden = !soundOn;
  soundBtn.querySelector(".icon-sound-off").hidden = soundOn;
  soundBtn.setAttribute("aria-label", soundOn ? "Suara: nyala" : "Suara: mati");
}
soundBtn.addEventListener("click", () => {
  soundOn = !soundOn;
  try { localStorage.setItem("congklak-sound", soundOn ? "on" : "off"); } catch (e) { /* abaikan */ }
  if (!soundOn) { try { window.speechSynthesis.cancel(); } catch (e) { /* abaikan */ } }
  refreshSoundIcon();
  if (soundOn) { ensureAudio(); sfxExtra(); }
});

/* Klik papan saat animasi berjalan -> percepat animasi */
$("boardWrap").addEventListener("click", () => {
  if (busy && !fastForward) {
    fastForward = true;
    setHint("Dipercepat! 🏃");
  }
});

/* Klik di luar kartu overlay hasil = tutup */
endOverlay.addEventListener("click", (e) => { if (e.target === endOverlay) endOverlay.hidden = true; });

/* ---------- Mulai ---------- */
refreshSoundIcon();
initBoard();
refreshStartOverlay();
