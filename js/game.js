'use strict';
const W = 360, H = 640, CELL = 60, MAP_TOP = 60, MAP_BOT = 468;
const px = c => 30 + c * 60, py = r => 80 + r * 54;
const SPACING = 22, BASE_SPEED = 0.85 * CELL;
const DEG = Math.PI / 180;

const TYPES = {
  grunt:    { name: '下っ端',   color: '#ffffff', cost: 50,  spd: 1,    cap: 1, sus: 1,    skill: null,       desc: '安くて数で押す。特別な力はない' },
  strong:   { name: '力持ち',   color: '#ff4d4d', cost: 120, spd: 0.75, cap: 3, sus: 0.7,  skill: null,       desc: 'お宝を3つ運べる。足が遅く、見つかりやすい' },
  hacker:   { name: 'ハッカー', color: '#4de1ff', cost: 150, spd: 1,    cap: 1, sus: 1,    skill: 'hack',     cd: 12, desc: '近くの監視カメラとレーザー柵を数秒止める' },
  lock:     { name: '鍵師',     color: '#ffd34d', cost: 140, spd: 1,    cap: 1, sus: 1,    skill: 'unlock',   cd: 6,  desc: '近くの鍵のかかった扉を開けて近道を作る' },
  disguise: { name: '変装名人', color: '#c07bff', cost: 170, spd: 1,    cap: 1, sus: 1,    skill: 'disguise', cd: 14, desc: 'しばらく警備員に見られても怪しまれない' },
  decoy:    { name: 'おとり',   color: '#ff9a3c', cost: 120, spd: 1,    cap: 1, sus: 1,    skill: 'decoy',    cd: 12, desc: 'その場で騒いで近くの警備員と犬を引きつける' },
};
const TYPE_KEYS = Object.keys(TYPES);
const UPG_TEXT = {
  grunt: '見つかるまでの時間 +20%', strong: 'Lv3で運べる量 +1／見つかりにくく',
  hacker: '止める時間 +1秒・待ち時間 -15%', lock: '届く範囲 +・待ち時間 -15%',
  disguise: '変装時間 +1.5秒・待ち時間 -15%', decoy: '引きつける時間 +1秒・待ち時間 -15%',
};
const MAX_TEAM = 6;
const budgetOf = i => 300 + i * 40;
const lootValue = i => 60 + i * 10;
const upgCost = lv => 150 * lv;

// ---------- セーブ ----------
const save = { money: 0, lv: {}, stars: Array(LEVELS.length).fill(0), teams: {} };
TYPE_KEYS.forEach(k => save.lv[k] = 1);
try {
  const s = JSON.parse(localStorage.getItem('sneak_parade_save') || 'null');
  if (s) { Object.assign(save, s); TYPE_KEYS.forEach(k => save.lv[k] = save.lv[k] || 1); }
} catch (e) {}
function persist() { try { localStorage.setItem('sneak_parade_save', JSON.stringify(save)); } catch (e) {} }
const unlockedUpTo = () => { let i = 0; while (i < LEVELS.length - 1 && save.stars[i] > 0) i++; return i; };

// ---------- 画面 ----------
const app = document.getElementById('app');
const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
const ui = document.getElementById('ui');
let scale = 1, dpr = 1;
function resize() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const w = Math.min(vw, vh * W / H), h = w * H / W;
  app.style.width = w + 'px'; app.style.height = h + 'px';
  app.style.setProperty('--u', (w / W) + 'px');
  dpr = Math.min(window.devicePixelRatio || 1, 3);
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  scale = w / W;
}
window.addEventListener('resize', resize); resize();

// ---------- 便利関数 ----------
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angNorm = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1) : 0;
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}
const P = c => ({ x: px(c[0]), y: py(c[1]) });

// ---------- ステージ構築 ----------
let G = null; // 今のステージの状態

function buildStage(idx) {
  const L = LEVELS[idx];
  const nodes = {};
  for (const k in L.N) nodes[k] = { id: k, x: px(L.N[k][0]), y: py(L.N[k][1]), nb: [], sw: 0 };
  const edges = [];
  for (const tok of L.E.trim().split(/\s+/)) {
    const locked = tok.includes('=');
    const [a, b] = tok.split(/[-=]/);
    const e = { a, b, locked, door: locked, len: dist(nodes[a], nodes[b]) };
    edges.push(e);
    nodes[a].nb.push({ to: b, e }); nodes[b].nb.push({ to: a, e });
  }
  for (const k in nodes) {
    const n = nodes[k];
    n.nb.sort((p, q) => Math.atan2(nodes[p.to].y - n.y, nodes[p.to].x - n.x) - Math.atan2(nodes[q.to].y - n.y, nodes[q.to].x - n.x));
  }
  const sec = L.sec.map(s => {
    const o = { t: s.t, hidden: !!s.hidden, revealed: !s.hidden, esc: !!s.esc };
    if (s.t === 'cam') {
      Object.assign(o, P(s.p), { base: s.a * DEG, sw: s.sw * DEG, per: s.per, r: (s.r || 1.5) * CELL, fov: 40 * DEG, ph: Math.random() * s.per, offUntil: 0, ang: s.a * DEG });
    } else if (s.t === 'guard' || s.t === 'dog') {
      const path = s.path.map(P);
      const dog = s.t === 'dog';
      Object.assign(o, { path, idx: 1 % path.length, x: path[0].x, y: path[0].y, sp: s.sp * CELL, r: (dog ? 1.1 : 1.2) * CELL, fov: (dog ? 60 : 55) * DEG, mode: 'patrol', wait: 0, invT: 0, target: null, chase: null, alertT: 0 });
      o.ang = Math.atan2(path[o.idx].y - o.y, path[o.idx].x - o.x);
    } else if (s.t === 'ir') {
      Object.assign(o, { a: P(s.a), b: P(s.b) });
    } else if (s.t === 'laser') {
      Object.assign(o, { a: P(s.a), b: P(s.b), on: s.on, off: s.off, ph: s.ph || 0 });
    }
    return o;
  });
  return { idx, L, nodes, edges, sec };
}

function segCross(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}
function edgeCost(st, e) {
  let c = e.len;
  for (const s of st.sec) if (s.t === 'ir' && !s.hidden && !s.esc && segCross(st.nodes[e.a], st.nodes[e.b], s.a, s.b)) c += 5000;
  return c;
}
function shortestTo(st, target) {
  const d = {}; for (const k in st.nodes) d[k] = Infinity;
  d[target] = 0; const q = [target];
  // 小さなグラフなので単純な緩和で十分
  for (let it = 0; it < 50; it++) {
    let ch = false;
    for (const e of st.edges) {
      if (e.locked) continue;
      const w = edgeCost(st, e);
      if (d[e.a] + w < d[e.b]) { d[e.b] = d[e.a] + w; ch = true; }
      if (d[e.b] + w < d[e.a]) { d[e.a] = d[e.b] + w; ch = true; }
    }
    if (!ch) break;
  }
  return d;
}
function setDefaultSwitches(st, target) {
  const d = shortestTo(st, target);
  for (const k in st.nodes) {
    const n = st.nodes[k];
    if (n.nb.length < 3) continue;
    let best = 0, bv = Infinity;
    n.nb.forEach((x, i) => { const v = (x.e.locked ? 1e6 : 0) + edgeCost(st, x.e) + d[x.to]; if (v < bv) { bv = v; best = i; } });
    n.sw = best;
  }
}

// ---------- 潜入開始 ----------
function startHeist(idx, team) {
  const st = buildStage(idx);
  setDefaultSwitches(st, 'V');
  const members = team.map((k, i) => {
    const T = TYPES[k], lv = save.lv[k];
    return {
      id: i, k, T, lv, off: i * SPACING, alive: true, exited: false, carry: 0,
      cap: T.cap + (k === 'strong' && lv >= 3 ? 1 : 0),
      susT: 1.1 * T.sus * (1 + 0.2 * (lv - 1)), sus: 0, cdEnd: 0, disgUntil: 0,
      visitedVault: false, x: st.nodes.S.x, y: st.nodes.S.y, d: -i * SPACING, prevD: -1e9, touching: new Set(),
    };
  });
  G = Object.assign(st, {
    phase: 'play', team, members, t: 0, time: 0,
    trail: [{ x: st.nodes.S.x, y: st.nodes.S.y, d: 0 }],
    head: { from: null, at: 'S', to: null, prog: 0 }, D: 0, waiting: false, headDone: false, exitD: Infinity,
    escape: false, vaultD: Infinity, vaultLoot: st.L.loot, drops: [], lootOut: 0,
    alert: 0, lastAlarm: -99, alarms: 0, caught: 0,
    stopHeld: false, stopPointer: null, slowUntil: 0, flash: 0, toasts: [], fx: [], ended: false, pickedFirst: false,
  });
  chooseNext();
  Audio2.startBgm(false);
  Audio2.setAlert(0);
}

// 先頭が次に進む通路を選ぶ
function chooseNext() {
  const h = G.head, n = G.nodes[h.at];
  if (h.at === 'V' && !G.escape) startEscape();
  if (h.at === 'S' && G.escape) { G.headDone = true; G.exitD = G.D; h.to = null; return; }
  let pick = null;
  if (n.nb.length === 1) pick = n.nb[0];
  else if (n.nb.length === 2) pick = n.nb.find(x => x.to !== h.from) || n.nb[0];
  else {
    pick = n.nb[n.sw % n.nb.length];
    if (pick.to === h.from) pick = n.nb.find(x => x.to !== h.from && !x.e.locked) || n.nb.find(x => x.to !== h.from);
  }
  if (h.at === 'V') pick = n.nb.find(x => x.to === h.from) || n.nb[0];
  if (pick.e.locked) { G.waiting = true; h.to = pick.to; h.edge = pick.e; return; }
  G.waiting = false; h.to = pick.to; h.edge = pick.e; h.prog = 0;
}

function startEscape() {
  G.escape = true; G.vaultD = G.D;
  setDefaultSwitches(G, 'S');
  toast('帰り道は警戒が強まる！', '#ff8a8a');
}

function headPos() {
  const h = G.head;
  if (!h.to || G.waiting || G.headDone) return G.nodes[h.at];
  const a = G.nodes[h.at], b = G.nodes[h.to], t = h.prog / h.edge.len;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}
function posAt(d) {
  const tr = G.trail;
  if (d <= 0) return { x: tr[0].x, y: tr[0].y };
  const last = tr[tr.length - 1];
  if (d >= last.d) {
    const hp = headPos();
    const span = G.D - last.d;
    if (span <= 0.001) return { x: hp.x, y: hp.y };
    const t = clamp((d - last.d) / span, 0, 1);
    return { x: last.x + (hp.x - last.x) * t, y: last.y + (hp.y - last.y) * t };
  }
  let lo = 0, hi = tr.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tr[m].d <= d) lo = m; else hi = m; }
  const a = tr[lo], b = tr[hi], t = (d - a.d) / ((b.d - a.d) || 1);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

const activeMembers = () => G.members.filter(m => m.alive && !m.exited);
const visibleMembers = () => G.members.filter(m => m.alive && !m.exited && m.d > 0);

function toast(text, color) { G.toasts.push({ text, color: color || '#cfeaff', t: 0 }); }

function raiseAlert(amount, x, y, why) {
  G.alert = Math.min(100, G.alert + amount);
  G.lastAlarm = G.t; G.alarms++; G.flash = 1;
  Audio2.sfx('alarm');
  if (why) toast(why, '#ff6b6b');
  if (G.alert >= 100) endHeist(false, '警戒度が満タンになり、館が封鎖された');
}

function catchMember(m, why) {
  (window.__log || (window.__log = [])).push(why + '@' + Math.round(m.x) + ',' + Math.round(m.y));
  if (!m.alive || m.exited) return;
  m.alive = false; G.caught++;
  G.fx.push({ k: 'spot', x: m.x, y: m.y, t: 0, color: m.T.color });
  if (m.carry > 0) { G.drops.push({ d: m.d, x: m.x, y: m.y, n: m.carry }); m.carry = 0; }
  Audio2.sfx('caught');
  raiseAlert(25, m.x, m.y, `${m.T.name}が${why}に見つかった！`);
}

// ---------- 更新 ----------
function update(dtReal) {
  if (!G || G.phase !== 'play' || G.ended || G.paused) return;
  const slow = G.time < G.slowUntil;
  const dt = dtReal * (slow ? 0.25 : 1);
  G.time += dtReal; G.t += dt;
  const esc = G.escape;

  // 列の移動
  const act = activeMembers();
  const moving = !G.stopHeld && !G.waiting;
  const speed = BASE_SPEED * Math.min(1, ...act.map(m => m.T.spd));
  if (G.waiting) {
    const e = G.head.edge;
    if (!e.locked) { chooseNextFromWait(); }
    else {
      // スイッチが切り替えられたら選び直す
      const keep = G.head.to; chooseNext(); if (G.head.to !== keep && !G.waiting) {}
    }
  }
  if (moving && act.length) {
    if (G.headDone) G.D += speed * dt;
    else {
      let rest = speed * dt;
      let guard = 0;
      while (rest > 0 && !G.waiting && !G.headDone && guard++ < 10) {
        const h = G.head, left = h.edge.len - h.prog;
        if (rest < left) { h.prog += rest; G.D += rest; rest = 0; }
        else {
          G.D += left; rest -= left;
          const n = G.nodes[h.to];
          G.trail.push({ x: n.x, y: n.y, d: G.D });
          h.from = h.at; h.at = h.to; h.prog = 0;
          chooseNext();
        }
      }
      if (G.headDone) G.D += rest;
    }
  }
  // メンバー位置（捕まった人の分は詰める）
  let rank = 0;
  for (const m of G.members) {
    if (!m.alive || m.exited) continue;
    const target = rank * SPACING; rank++;
    if (!G.stopHeld && m.off > target) m.off = Math.max(target, m.off - 34 * dt);
    m.prevD = m.d; m.d = G.D - m.off;
    const p = posAt(m.d); m.x = p.x; m.y = p.y;
    // 金庫でお宝を持つ
    if (G.escape && !m.visitedVault && m.d >= G.vaultD) {
      m.visitedVault = true;
      const take = Math.min(m.cap - m.carry, G.vaultLoot);
      if (take > 0) {
        m.carry += take; G.vaultLoot -= take;
        Audio2.sfx('pickup');
        if (!G.pickedFirst) { G.pickedFirst = true; G.slowUntil = G.time + 0.9; Audio2.setFast(true); }
      }
    }
    // 落ちたお宝を拾う
    for (const dr of G.drops) {
      if (dr.n > 0 && m.prevD < dr.d && m.d >= dr.d && m.carry < m.cap) {
        const take = Math.min(m.cap - m.carry, dr.n); m.carry += take; dr.n -= take; Audio2.sfx('pickup');
      }
    }
    // 脱出
    if (G.headDone && m.d >= G.exitD) {
      m.exited = true; G.lootOut += m.carry; Audio2.sfx('exit');
    }
  }
  G.drops = G.drops.filter(d => d.n > 0);

  // 警備の更新
  for (const s of G.sec) {
    if (s.esc && !esc) continue;
    if (s.t === 'cam') {
      const tt = G.t * (esc ? 1.6 : 1) + s.ph;
      s.ang = s.base + s.sw * Math.sin(tt / s.per * Math.PI * 2);
    } else if (s.t === 'guard' || s.t === 'dog') updateAgent(s, dt, esc);
  }

  // 近づくと暗がりの警備が見える
  const vis = visibleMembers();
  for (const s of G.sec) {
    if (s.revealed || (s.esc && !esc)) continue;
    const sp = s.t === 'ir' || s.t === 'laser' ? { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 } : s;
    if (vis.some(m => dist(m, sp) < 2.2 * CELL)) { s.revealed = true; Audio2.sfx('reveal'); toast('暗がりに警備を発見', '#9fd8ff'); }
  }

  // 見つかる判定
  const seen = new Set();
  for (const s of G.sec) {
    if (s.esc && !esc) continue;
    if (s.t === 'cam') {
      if (G.t < s.offUntil) continue;
      for (const m of vis) if (inCone(s, m)) seen.add(m);
    } else if (s.t === 'guard') {
      for (const m of vis) if (G.t >= m.disgUntil && inCone(s, m)) seen.add(m);
    } else if (s.t === 'dog') {
      if (s.mode === 'chase' || s.mode === 'alert') continue;
      for (const m of vis) if (inCone(s, m)) { s.mode = 'alert'; s.alertT = 0.8; s.chase = m; Audio2.sfx('bark'); break; }
    } else if (s.t === 'ir' || (s.t === 'laser' && laserOn(s))) {
      for (const m of vis) {
        const touch = segDist(m, s.a, s.b) < 6;
        if (touch && !m.touching.has(s)) {
          m.touching.add(s); s.revealed = true;
          if (!(G.t < (s.coolUntil || 0))) { s.coolUntil = G.t + 5; raiseAlert(30, m.x, m.y, s.t === 'ir' ? '赤外線センサーに触れた！' : 'レーザーに触れた！'); }
        }
        else if (!touch) m.touching.delete(s);
      }
    }
    if (G.ended) return;
  }
  for (const m of vis) {
    if (seen.has(m)) {
      m.sus += dt / m.susT;
      if (m.sus >= 1) {
        const who = [...G.sec].find(s => (s.t === 'cam' || s.t === 'guard') && !(s.esc && !esc) && inCone(s, m));
        catchMember(m, who && who.t === 'cam' ? '監視カメラ' : '警備員');
        if (G.ended) return;
      }
    } else m.sus = Math.max(0, m.sus - dt * 1.5);
  }

  // 警戒度は、しばらく見つからなければ少しずつ下がる
  if (G.t - G.lastAlarm > 4) G.alert = Math.max(0, G.alert - 3 * dt);
  Audio2.setAlert(G.alert);
  G.flash = Math.max(0, G.flash - dtReal * 0.9);
  G.toasts.forEach(t => t.t += dtReal); G.toasts = G.toasts.filter(t => t.t < 2.4);
  G.fx.forEach(f => f.t += dtReal); G.fx = G.fx.filter(f => f.t < 1.2);

  // 終了判定
  if (G.members.every(m => !m.alive || m.exited)) {
    if (G.lootOut > 0) endHeist(true);
    else endHeist(false, G.members.some(m => m.exited) ? 'お宝を持ち帰れなかった' : '全員捕まってしまった');
  }
}

function chooseNextFromWait() {
  const h = G.head; G.waiting = false; h.prog = 0;
  if (h.edge.locked) G.waiting = true;
}

function inCone(s, m) {
  const dx = m.x - s.x, dy = m.y - s.y, d = Math.hypot(dx, dy);
  if (d > s.r) return false;
  if (d < 10) return true;
  return Math.abs(angNorm(Math.atan2(dy, dx) - s.ang)) <= s.fov / 2;
}
function laserOn(s) {
  if (G && G.t < (s.offUntil || 0)) return false;
  const per = s.on + s.off, tt = ((G ? G.t : 0) * ((G && G.escape) ? 1.3 : 1) + s.ph) % per;
  return tt < s.on;
}

function turnTo(a, target, dt, rate) {
  const d = angNorm(target - a.ang);
  a.ang = angNorm(a.ang + clamp(d, -rate * dt, rate * dt));
}
function moveTo(a, tx, ty, sp, dt) {
  const dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy);
  if (d < 0.5) return true;
  const s = Math.min(d, sp * dt);
  a.x += dx / d * s; a.y += dy / d * s;
  turnTo(a, Math.atan2(dy, dx), dt, 6);
  return d - s < 0.5;
}
function updateAgent(a, dt, esc) {
  const sp = a.sp * (esc ? 1.3 : 1);
  if (a.mode === 'patrol') {
    if (a.wait > 0) { a.wait -= dt; const nx = a.path[a.idx]; turnTo(a, Math.atan2(nx.y - a.y, nx.x - a.x), dt, 3); return; }
    const p = a.path[a.idx];
    if (moveTo(a, p.x, p.y, sp, dt)) { a.idx = (a.idx + 1) % a.path.length; a.wait = 0.7; }
  } else if (a.mode === 'inv') {
    if (moveTo(a, a.target.x, a.target.y, sp * 1.4, dt)) {
      a.invT -= dt; a.ang += Math.sin(G.t * 3) * dt * 2.5;
      if (a.invT <= 0) a.mode = 'return';
    }
  } else if (a.mode === 'return') {
    const p = a.path[a.idx];
    if (moveTo(a, p.x, p.y, sp, dt)) a.mode = 'patrol';
  } else if (a.mode === 'alert') {
    a.alertT -= dt;
    if (a.chase) turnTo(a, Math.atan2(a.chase.y - a.y, a.chase.x - a.x), dt, 10);
    if (a.alertT <= 0) a.mode = 'chase';
  } else if (a.mode === 'chase') {
    const m = a.chase;
    if (!m || !m.alive || m.exited) { a.mode = 'return'; a.chase = null; return; }
    moveTo(a, m.x, m.y, 2.2 * CELL, dt);
    if (dist(a, m) < 12) { a.chase = null; a.mode = 'return'; catchMember(m, '番犬'); }
  }
}

// ---------- スキル ----------
function useSkill(m) {
  if (!m.alive || m.exited || !m.T.skill || m.d <= 0) return;
  if (G.t < m.cdEnd) return;
  const lv = m.lv, cd = m.T.cd * Math.pow(0.85, lv - 1);
  const esc = G.escape;
  if (m.T.skill === 'hack') {
    const near = s => s.t === 'cam' ? dist(s, m) < 2.3 * CELL : s.t === 'laser' && segDist(m, s.a, s.b) < 2.3 * CELL;
    const tg = G.sec.filter(s => (s.t === 'cam' || s.t === 'laser') && !(s.esc && !esc) && near(s));
    if (!tg.length) { toast('近くにカメラもレーザーもない'); return; }
    tg.forEach(s => { s.offUntil = G.t + 4 + (lv - 1); s.revealed = true; });
    const nc = tg.filter(s => s.t === 'cam').length, nl = tg.length - nc;
    toast([nc ? `カメラ${nc}台` : '', nl ? `レーザー${nl}本` : ''].filter(Boolean).join('と') + 'を停止', TYPES.hacker.color);
  } else if (m.T.skill === 'unlock') {
    const r = (1.8 + 0.4 * (lv - 1)) * CELL;
    const ds = G.edges.filter(e => e.locked && dist(m, { x: (G.nodes[e.a].x + G.nodes[e.b].x) / 2, y: (G.nodes[e.a].y + G.nodes[e.b].y) / 2 }) < r);
    if (!ds.length) { toast('近くに鍵のかかった扉がない'); return; }
    ds.forEach(e => e.locked = false);
    Audio2.sfx('unlock'); toast('扉が開いた', TYPES.lock.color);
  } else if (m.T.skill === 'disguise') {
    m.disgUntil = G.t + 5 + 1.5 * (lv - 1);
    toast('変装中…', TYPES.disguise.color);
  } else if (m.T.skill === 'decoy') {
    const r = 2.8 * CELL;
    const ag = G.sec.filter(s => (s.t === 'guard' || s.t === 'dog') && !(s.esc && !esc) && dist(s, m) < r);
    ag.forEach(s => { s.mode = 'inv'; s.target = { x: m.x, y: m.y }; s.invT = 3.5 + (lv - 1); s.chase = null; });
    G.fx.push({ k: 'ring', x: m.x, y: m.y, t: 0, color: TYPES.decoy.color });
    toast(ag.length ? `${ag.length}体を引きつけた` : '誰もいない…', TYPES.decoy.color);
  }
  Audio2.sfx('skill');
  m.cdEnd = G.t + cd;
}

// ---------- 描画 ----------
const COL = { bg: '#04070f', floor: '#0a1328', corr: '#101d3d', corrEdge: '#1f3366', light: '200,232,255', gold: '#ffd34d' };
function drawMap(st, opts) {
  const c = ctx;
  // 床
  c.fillStyle = COL.bg; c.fillRect(0, MAP_TOP, W, MAP_BOT - MAP_TOP);
  c.strokeStyle = 'rgba(80,120,200,0.07)'; c.lineWidth = 1;
  for (let x = 0; x <= W; x += 30) { c.beginPath(); c.moveTo(x, MAP_TOP); c.lineTo(x, MAP_BOT); c.stroke(); }
  for (let y = MAP_TOP; y <= MAP_BOT; y += 30) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  // 通路
  c.lineCap = 'round';
  for (const pass of [0, 1]) for (const e of st.edges) {
    const a = st.nodes[e.a], b = st.nodes[e.b];
    c.strokeStyle = pass ? COL.corr : COL.corrEdge; c.lineWidth = pass ? 22 : 26;
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
  }
  // 扉
  for (const e of st.edges) if (e.door) {
    const a = st.nodes[e.a], b = st.nodes[e.b], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    c.save(); c.translate(mx, my); c.rotate(ang + Math.PI / 2);
    if (e.locked) {
      c.fillStyle = '#2a2206'; c.strokeStyle = COL.gold; c.lineWidth = 2;
      c.fillRect(-13, -4, 26, 8); c.strokeRect(-13, -4, 26, 8);
      c.rotate(-(ang + Math.PI / 2));
      c.fillStyle = COL.gold; c.beginPath(); c.arc(0, -1, 3.2, 0, 7); c.fill(); c.fillRect(-1.2, 0, 2.4, 5);
    } else {
      c.strokeStyle = 'rgba(255,211,77,0.5)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-13, 0); c.lineTo(-13, -10); c.moveTo(13, 0); c.lineTo(13, -10); c.stroke();
    }
    c.restore();
  }
  // 入口と金庫
  const S = st.nodes.S, V = st.nodes.V;
  c.fillStyle = '#9fd8ff'; c.font = 'bold 10px ' + FONT; c.textAlign = 'center';
  c.fillText('入口', S.x, Math.min(S.y + 20, MAP_BOT - 2));
  c.save(); c.shadowColor = COL.gold; c.shadowBlur = 14;
  c.fillStyle = '#1a1405'; c.strokeStyle = COL.gold; c.lineWidth = 2;
  c.beginPath(); c.rect(V.x - 14, V.y - 12, 28, 24); c.fill(); c.stroke(); c.restore();
  c.strokeStyle = COL.gold; c.lineWidth = 1.5; c.beginPath(); c.arc(V.x, V.y, 6, 0, 7); c.stroke();
  const vl = opts && opts.vaultLoot != null ? opts.vaultLoot : st.L.loot;
  c.fillStyle = COL.gold; c.font = 'bold 10px ' + FONT;
  c.fillText('お宝×' + vl, V.x + (V.x > 250 ? -48 : 48), V.y + 4);
}

function drawSwitches(st, active) {
  const c = ctx;
  for (const k in st.nodes) {
    const n = st.nodes[k];
    if (n.nb.length < 3) continue;
    const sel = st.nodes[n.nb[n.sw % n.nb.length].to];
    const ang = Math.atan2(sel.y - n.y, sel.x - n.x);
    c.save(); c.translate(n.x, n.y);
    c.fillStyle = 'rgba(8,16,36,0.9)'; c.strokeStyle = active ? '#cfeaff' : 'rgba(207,234,255,0.6)'; c.lineWidth = 2;
    c.beginPath(); c.arc(0, 0, 11, 0, 7); c.fill(); c.stroke();
    c.rotate(ang);
    c.fillStyle = '#cfeaff';
    c.beginPath(); c.moveTo(16, 0); c.lineTo(5, -6); c.lineTo(5, 6); c.closePath(); c.fill();
    c.beginPath(); c.arc(0, 0, 3.5, 0, 7); c.fill();
    c.restore();
  }
}

function cone(x, y, ang, fov, r, alpha, disabled) {
  const c = ctx;
  const g = c.createRadialGradient(x, y, 2, x, y, r);
  if (disabled) { g.addColorStop(0, 'rgba(120,130,150,0.12)'); g.addColorStop(1, 'rgba(120,130,150,0)'); }
  else { g.addColorStop(0, `rgba(${COL.light},${0.42 * alpha})`); g.addColorStop(1, `rgba(${COL.light},${0.08 * alpha})`); }
  c.fillStyle = g;
  c.beginPath(); c.moveTo(x, y); c.arc(x, y, r, ang - fov / 2, ang + fov / 2); c.closePath(); c.fill();
  if (!disabled) { c.strokeStyle = `rgba(${COL.light},${0.35 * alpha})`; c.lineWidth = 1; c.stroke(); }
}

function drawSecurity(st, scoutMode) {
  const c = ctx, t = G && st === G ? G.t : performance.now() / 1000;
  const esc = !scoutMode && G && G.escape;
  for (const s of st.sec) {
    if (s.esc && !esc) continue;
    if (!s.revealed) continue;
    if (s.t === 'ir') {
      c.save(); c.strokeStyle = 'rgba(160,210,255,0.55)'; c.lineWidth = 1.5; c.setLineDash([3, 3]);
      c.beginPath(); c.moveTo(s.a.x, s.a.y); c.lineTo(s.b.x, s.b.y); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#9fd8ff'; [s.a, s.b].forEach(p => { c.fillRect(p.x - 3, p.y - 3, 6, 6); }); c.restore();
    } else if (s.t === 'laser') {
      const on = scoutMode ? ((t + s.ph) % (s.on + s.off)) < s.on : laserOn(s);
      c.save();
      if (on) { c.shadowColor = '#bfe6ff'; c.shadowBlur = 12; c.strokeStyle = '#e8f6ff'; c.lineWidth = 3; }
      else { c.strokeStyle = 'rgba(160,210,255,0.15)'; c.lineWidth = 1; }
      c.beginPath(); c.moveTo(s.a.x, s.a.y); c.lineTo(s.b.x, s.b.y); c.stroke(); c.restore();
      c.fillStyle = '#5a7fb0'; [s.a, s.b].forEach(p => { c.beginPath(); c.arc(p.x, p.y, 3.5, 0, 7); c.fill(); });
    }
  }
  for (const s of st.sec) {
    if (s.esc && !esc) continue;
    if (!s.revealed) continue;
    if (s.t === 'cam') {
      let ang = s.ang;
      if (scoutMode) ang = s.base + s.sw * Math.sin((t + s.ph) / s.per * Math.PI * 2);
      const off = !scoutMode && G.t < s.offUntil;
      cone(s.x, s.y, ang, s.fov, s.r, 1, off);
      c.save(); c.translate(s.x, s.y); c.rotate(ang);
      c.fillStyle = '#1a2a55'; c.strokeStyle = '#cfeaff'; c.lineWidth = 1.5;
      c.fillRect(-9, -5, 14, 10); c.strokeRect(-9, -5, 14, 10);
      c.fillStyle = off ? '#555' : '#ff3b3b'; c.beginPath(); c.arc(5, 0, 2.2, 0, 7); c.fill();
      c.restore();
      if (off) { c.fillStyle = '#9aa'; c.font = 'bold 8px ' + FONT; c.textAlign = 'center'; c.fillText('OFF', s.x, s.y - 9); }
    } else if (s.t === 'guard' || s.t === 'dog') {
      const dog = s.t === 'dog';
      cone(s.x, s.y, s.ang, s.fov, s.r, s.mode === 'chase' ? 0.5 : 1);
      c.save(); c.translate(s.x, s.y); c.rotate(s.ang);
      if (dog) {
        c.fillStyle = '#1b2a50'; c.strokeStyle = '#9fd8ff'; c.lineWidth = 1.5;
        c.beginPath(); c.ellipse(0, 0, 9, 5, 0, 0, 7); c.fill(); c.stroke();
        c.beginPath(); c.arc(9, 0, 4, 0, 7); c.fill(); c.stroke();
      } else {
        c.fillStyle = '#16244a'; c.strokeStyle = '#cfeaff'; c.lineWidth = 1.5;
        c.beginPath(); c.ellipse(0, 0, 7, 10, 0, 0, 7); c.fill(); c.stroke();
        c.fillStyle = '#2b3f78'; c.beginPath(); c.arc(0, 0, 5, 0, 7); c.fill();
        c.fillStyle = '#e8f6ff'; c.fillRect(6, 4, 6, 3);
      }
      c.restore();
      if (s.mode === 'alert' || s.mode === 'chase') { c.fillStyle = '#ff5b5b'; c.font = 'bold 14px ' + FONT; c.textAlign = 'center'; c.fillText('!', s.x, s.y - 12); }
      else if (s.mode === 'inv') { c.fillStyle = '#ffb36b'; c.font = 'bold 12px ' + FONT; c.textAlign = 'center'; c.fillText('?', s.x, s.y - 12); }
    }
  }
}

function drawMember(m) {
  const c = ctx;
  c.save(); c.translate(m.x, m.y);
  const disg = G.t < m.disgUntil;
  c.globalAlpha = disg ? 0.7 : 1;
  c.fillStyle = '#000';
  c.strokeStyle = m.T.color; c.lineWidth = 1.6;
  c.beginPath(); c.ellipse(0, 2, 8, 6.5, 0, 0, 7); c.fill(); c.stroke();
  c.beginPath(); c.arc(0, -4, 5, 0, 7); c.fill();
  c.strokeStyle = m.T.color; c.lineWidth = 1.2; c.beginPath(); c.arc(0, -4, 5, Math.PI * 0.15, Math.PI * 0.85); c.stroke();
  if (disg) { c.strokeStyle = '#c07bff'; c.setLineDash([2, 2]); c.beginPath(); c.arc(0, 0, 13, 0, 7); c.stroke(); c.setLineDash([]); }
  c.globalAlpha = 1;
  if (m.carry > 0) {
    c.fillStyle = COL.gold; c.shadowColor = COL.gold; c.shadowBlur = 8;
    for (let i = 0; i < m.carry; i++) { c.beginPath(); c.arc(-4 + i * 4, 9, 2.6, 0, 7); c.fill(); }
    c.shadowBlur = 0;
  }
  if (m.sus > 0.02) {
    c.strokeStyle = '#ff5b5b'; c.lineWidth = 2.5;
    c.beginPath(); c.arc(0, 0, 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * m.sus); c.stroke();
  }
  c.restore();
}

const FONT = '"Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif';
const R = {}; // ボタンの当たり判定
function drawHud() {
  const c = ctx;
  c.fillStyle = '#03050c'; c.fillRect(0, 0, W, MAP_TOP);
  c.strokeStyle = 'rgba(159,216,255,0.25)'; c.beginPath(); c.moveTo(0, MAP_TOP - 0.5); c.lineTo(W, MAP_TOP - 0.5); c.stroke();
  c.textAlign = 'left'; c.fillStyle = '#9fd8ff'; c.font = '10px ' + FONT;
  c.fillText(`${AREAS[G.L.area]} ${G.idx % 3 + 1}　${G.L.name}`, 12, 18);
  c.fillStyle = '#cfeaff'; c.font = 'bold 11px ' + FONT; c.fillText('警戒度', 12, 40);
  const bx = 54, bw = 128;
  c.fillStyle = '#101a30'; c.fillRect(bx, 31, bw, 12);
  const a = G.alert / 100;
  c.fillStyle = a > 0.7 ? '#ff4d4d' : a > 0.4 ? '#ffb340' : '#6fd0ff';
  c.fillRect(bx, 31, bw * a, 12);
  c.strokeStyle = 'rgba(207,234,255,0.5)'; c.strokeRect(bx + 0.5, 31.5, bw - 1, 11);
  c.textAlign = 'right'; c.fillStyle = COL.gold; c.font = 'bold 12px ' + FONT;
  const carried = G.members.reduce((s, m) => s + (m.alive && !m.exited ? m.carry : 0), 0);
  c.fillText(`お宝 ${G.lootOut}/${G.L.loot}` + (carried ? `（運搬${carried}）` : ''), 304, 41);
  if (G.escape) { c.fillStyle = '#ff8a8a'; c.font = 'bold 10px ' + FONT; c.fillText('脱出中', 304, 18); }
  // 一時停止
  R.pause = { x: 314, y: 10, w: 38, h: 38 };
  c.strokeStyle = '#cfeaff'; c.lineWidth = 1.5; c.strokeRect(318.5, 14.5, 30, 30);
  c.fillStyle = '#cfeaff'; c.fillRect(328, 22, 3.5, 15); c.fillRect(335.5, 22, 3.5, 15);
}

function drawControls() {
  const c = ctx;
  c.fillStyle = '#03050c'; c.fillRect(0, MAP_BOT, W, H - MAP_BOT);
  c.strokeStyle = 'rgba(159,216,255,0.25)'; c.beginPath(); c.moveTo(0, MAP_BOT + 0.5); c.lineTo(W, MAP_BOT + 0.5); c.stroke();
  R.chips = [];
  const n = G.members.length, cw = 54, gap = 4, x0 = (W - (n * cw + (n - 1) * gap)) / 2;
  G.members.forEach((m, i) => {
    const x = x0 + i * (cw + gap), y = 476, h = 64;
    R.chips.push({ x, y, w: cw, h, m });
    const ready = m.alive && !m.exited && m.T.skill && G.t >= m.cdEnd && m.d > 0;
    c.fillStyle = ready ? '#0e1a38' : '#070c1a'; c.fillRect(x, y, cw, h);
    c.strokeStyle = m.alive ? m.T.color : '#444'; c.lineWidth = ready ? 2 : 1; c.globalAlpha = ready ? 1 : 0.6;
    c.strokeRect(x + 0.5, y + 0.5, cw - 1, h - 1); c.globalAlpha = 1;
    // シルエット
    c.fillStyle = '#000'; c.strokeStyle = m.alive ? m.T.color : '#444'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(x + cw / 2, y + 16, 7, 0, 7); c.fill(); c.stroke();
    c.textAlign = 'center'; c.font = 'bold 10px ' + FONT;
    c.fillStyle = m.alive ? '#e8f6ff' : '#666'; c.fillText(m.T.name, x + cw / 2, y + 38);
    c.font = '9px ' + FONT;
    let sub = m.T.skill ? 'スキル' : '−';
    if (!m.alive) sub = '捕まった'; else if (m.exited) sub = '脱出！'; else if (m.T.skill && G.t < m.cdEnd) sub = Math.ceil(m.cdEnd - G.t) + '秒';
    c.fillStyle = !m.alive ? '#ff6b6b' : m.exited ? '#8fffb0' : (ready ? m.T.color : '#7a8aa8');
    c.fillText(sub, x + cw / 2, y + 54);
    if (m.alive && !m.exited && m.T.skill && G.t < m.cdEnd) {
      const f = (m.cdEnd - G.t) / (m.T.cd * Math.pow(0.85, m.lv - 1));
      c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(x + 1, y + 1, cw - 2, (h - 2) * clamp(f, 0, 1));
    }
  });
  // 止まれ
  R.stop = { x: 16, y: 552, w: 328, h: 76 };
  const held = G.stopHeld;
  c.fillStyle = held ? '#1d3a7a' : '#0b1430'; c.fillRect(16, 552, 328, 76);
  c.save(); if (held) { c.shadowColor = '#9fd8ff'; c.shadowBlur = 16; }
  c.strokeStyle = '#cfeaff'; c.lineWidth = 2; c.strokeRect(17, 553, 326, 74); c.restore();
  c.fillStyle = '#e8f6ff'; c.font = 'bold 22px ' + FONT; c.textAlign = 'center';
  c.fillText(held ? '停止中…' : '止まれ', W / 2, 596);
  c.font = '9px ' + FONT; c.fillStyle = '#7f9cc8';
  c.fillText(held ? '離すと進む' : '押している間、全員が止まる', W / 2, 614);
  if (G.waiting && !G.stopHeld) {
    c.fillStyle = COL.gold; c.font = 'bold 10px ' + FONT; c.fillText('扉が閉まっている：鍵師のスキルか、分かれ道を切り替えて', W / 2, 546);
  }
}

function drawFx() {
  const c = ctx;
  for (const f of G.fx) {
    if (f.k === 'spot') {
      const a = 1 - f.t / 1.2;
      const g = c.createLinearGradient(f.x, MAP_TOP, f.x, f.y);
      g.addColorStop(0, `rgba(255,255,255,0)`); g.addColorStop(1, `rgba(255,255,255,${0.5 * a})`);
      c.fillStyle = g; c.beginPath(); c.moveTo(f.x - 4, MAP_TOP); c.lineTo(f.x + 4, MAP_TOP); c.lineTo(f.x + 22, f.y + 8); c.lineTo(f.x - 22, f.y + 8); c.closePath(); c.fill();
      c.fillStyle = `rgba(255,255,255,${0.6 * a})`; c.beginPath(); c.ellipse(f.x, f.y + 4, 20, 7, 0, 0, 7); c.fill();
      c.globalAlpha = a; c.fillStyle = '#000'; c.strokeStyle = f.color; c.lineWidth = 1.5;
      c.beginPath(); c.ellipse(f.x, f.y + 2 - f.t * 10, 8, 6.5, 0, 0, 7); c.fill(); c.stroke(); c.globalAlpha = 1;
    } else if (f.k === 'ring') {
      c.strokeStyle = f.color; c.globalAlpha = 1 - f.t / 1.2; c.lineWidth = 2;
      c.beginPath(); c.arc(f.x, f.y, 10 + f.t * 140, 0, 7); c.stroke(); c.globalAlpha = 1;
    }
  }
}

function drawOverlay() {
  const c = ctx;
  if (G.flash > 0) {
    const a = G.flash * (0.6 + 0.4 * Math.sin(G.time * 18));
    const g = c.createRadialGradient(W / 2, H / 2, 160, W / 2, H / 2, 380);
    g.addColorStop(0, 'rgba(255,0,0,0)'); g.addColorStop(1, `rgba(255,30,40,${0.55 * a})`);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  if (G.time < G.slowUntil) {
    c.fillStyle = 'rgba(255,211,77,0.08)'; c.fillRect(0, MAP_TOP, W, MAP_BOT - MAP_TOP);
  }
  G.toasts.forEach((t, i) => {
    const a = Math.min(1, (2.4 - t.t) * 2);
    c.globalAlpha = a; c.font = 'bold 13px ' + FONT; c.textAlign = 'center';
    const y = 90 + i * 22;
    const w = c.measureText(t.text).width + 20;
    c.fillStyle = 'rgba(3,6,16,0.85)'; c.fillRect(W / 2 - w / 2, y - 15, w, 21);
    c.fillStyle = t.color; c.fillText(t.text, W / 2, y); c.globalAlpha = 1;
  });
}

function drawDrops() {
  const c = ctx;
  for (const d of G.drops) {
    c.fillStyle = COL.gold; c.shadowColor = COL.gold; c.shadowBlur = 10;
    c.beginPath(); c.arc(d.x, d.y, 4, 0, 7); c.fill(); c.shadowBlur = 0;
    c.font = 'bold 9px ' + FONT; c.textAlign = 'center'; c.fillText('×' + d.n, d.x, d.y - 7);
  }
}

// ---------- 下見の描画 ----------
let scoutSt = null;
function drawScout() {
  const c = ctx;
  c.fillStyle = '#03050c'; c.fillRect(0, 0, W, H);
  drawMap(scoutSt);
  drawSecurity(scoutSt, true);
  drawSwitches(scoutSt, false);
  // 暗がり
  const g = c.createRadialGradient(W / 2, 260, 120, W / 2, 260, 330);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.55)');
  c.fillStyle = g; c.fillRect(0, MAP_TOP, W, MAP_BOT - MAP_TOP);
}

// ---------- タイトル背景 ----------
function drawTitleBg(t) {
  const c = ctx;
  const g = c.createRadialGradient(W / 2, 200, 10, W / 2, 260, 420);
  g.addColorStop(0, '#16264f'); g.addColorStop(1, '#02040a');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // スポットライト
  const sx = W / 2 + Math.sin(t * 0.6) * 90;
  c.fillStyle = 'rgba(200,232,255,0.10)';
  c.beginPath(); c.moveTo(sx - 10, 0); c.lineTo(sx + 10, 0); c.lineTo(sx + 120, 470); c.lineTo(sx - 120, 470); c.closePath(); c.fill();
  // 行進
  const cols = ['#ffffff', '#ff4d4d', '#4de1ff', '#ffd34d', '#c07bff', '#ff9a3c'];
  for (let i = 0; i < 6; i++) {
    const x = ((t * 34 + i * 46) % 460) - 50, y = 430;
    c.save(); c.translate(x, y + Math.abs(Math.sin(t * 6 + i)) * -2);
    c.fillStyle = '#000';
    c.beginPath(); c.arc(0, -40, 11, 0, 7); c.fill();
    c.beginPath(); c.moveTo(-15, -26); c.quadraticCurveTo(0, -32, 15, -26); c.lineTo(18, 14); c.lineTo(-18, 14); c.closePath(); c.fill();
    c.fillStyle = cols[i]; c.fillRect(-17, -8, 34, 3);
    c.restore();
  }
  c.fillStyle = 'rgba(159,216,255,0.4)'; c.fillRect(0, 445, W, 2);
}

// ---------- ループ ----------
let mode = 'title', last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
  if (mode === 'play' && G) {
    update(dt);
    ctx.fillStyle = '#03050c'; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.beginPath(); ctx.rect(0, MAP_TOP, W, MAP_BOT - MAP_TOP); ctx.clip();
    drawMap(G, { vaultLoot: G.vaultLoot });
    drawSecurity(G, false);
    drawSwitches(G, true);
    drawDrops();
    visibleMembers().slice().reverse().forEach(drawMember);
    drawFx();
    ctx.restore();
    drawHud(); drawControls(); drawOverlay();
  } else if (mode === 'scout' && scoutSt) {
    for (const s of scoutSt.sec) if ((s.t === 'guard' || s.t === 'dog') && !s.esc) updateAgent(s, dt, false);
    drawScout();
  } else {
    drawTitleBg(now / 1000);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- 入力 ----------
function toLocal(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
}
const inR = (p, r) => r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
cv.addEventListener('pointerdown', e => {
  Audio2.init();
  const p = toLocal(e);
  if (mode === 'scout' && scoutSt) { tapSwitch(scoutSt, p); return; }
  if (mode !== 'play' || !G || G.ended) return;
  e.preventDefault();
  if (inR(p, R.pause)) { openPause(); return; }
  if (inR(p, R.stop)) {
    G.stopHeld = true; G.stopPointer = e.pointerId; Audio2.sfx('stop');
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    return;
  }
  for (const ch of (R.chips || [])) if (inR(p, ch)) { useSkill(ch.m); return; }
  if (p.y > MAP_TOP && p.y < MAP_BOT) tapSwitch(G, p);
});
function releaseStop(e) {
  if (G && G.stopHeld && e.pointerId === G.stopPointer) { G.stopHeld = false; G.stopPointer = null; Audio2.sfx('go'); }
}
cv.addEventListener('pointerup', releaseStop);
cv.addEventListener('pointercancel', releaseStop);
cv.addEventListener('lostpointercapture', releaseStop);

function tapSwitch(st, p) {
  let best = null, bd = 30;
  for (const k in st.nodes) {
    const n = st.nodes[k];
    if (n.nb.length < 3) continue;
    const d = dist(n, p); if (d < bd) { bd = d; best = n; }
  }
  if (best) { best.sw = (best.sw + 1) % best.nb.length; Audio2.sfx('click'); }
}

// ---------- 画面（DOM） ----------
const h = (html) => { ui.innerHTML = html; };
const stars = n => '★'.repeat(n) + '☆'.repeat(3 - n);

function showTitle() {
  mode = 'title'; G = null; Audio2.stopBgm();
  h(`<div class="screen title">
      <div class="logo"><div class="en">SNEAK PARADE</div><div class="ja">スニーク・パレード</div></div>
      <div class="tag">怪盗団を一列に送り込み、金庫のお宝を持ち帰れ。</div>
      <button class="btn big" id="b-start">はじめる</button>
      <button class="btn ghost small" id="b-mute">${Audio2.muted ? '音：オフ' : '音：オン'}</button>
    </div>`);
  document.getElementById('b-start').onclick = () => { Audio2.init(); Audio2.sfx('tap'); showSelect('stage'); };
  document.getElementById('b-mute').onclick = (e) => { Audio2.init(); e.target.textContent = Audio2.toggleMute() ? '音：オフ' : '音：オン'; };
}

function showSelect(tab) {
  mode = 'menu'; G = null; Audio2.stopBgm();
  const up = unlockedUpTo();
  let body = '';
  if (tab === 'stage') {
    AREAS.forEach((a, ai) => {
      body += `<div class="area">${ai + 1}. ${a}</div><div class="stages">`;
      for (let j = 0; j < 3; j++) {
        const i = ai * 3 + j, lock = i > up;
        body += `<button class="stage ${lock ? 'locked' : ''}" data-i="${i}" ${lock ? 'disabled' : ''}>
          <div class="sn">${ai + 1}-${j + 1}</div><div class="nm">${lock ? '？？？' : LEVELS[i].name}</div>
          <div class="st">${lock ? '🔒' : stars(save.stars[i])}</div></button>`;
      }
      body += '</div>';
    });
  } else {
    body += '<div class="upg-list">';
    TYPE_KEYS.forEach(k => {
      const T = TYPES[k], lv = save.lv[k], max = lv >= 3, cost = upgCost(lv);
      body += `<div class="upg" style="--c:${T.color}">
        <div class="ul"><div class="un">${T.name} <span class="lv">Lv${lv}</span></div><div class="ud">${T.desc}</div><div class="ue">強化：${UPG_TEXT[k]}</div></div>
        <button class="btn small" data-k="${k}" ${max || save.money < cost ? 'disabled' : ''}>${max ? '最大' : '¥' + cost}</button></div>`;
    });
    body += '</div>';
  }
  h(`<div class="screen menu">
      <div class="topbar"><button class="btn ghost small" id="b-back">‹ タイトル</button><div class="money">所持金 ¥${save.money}</div></div>
      <div class="tabs"><button class="tab ${tab === 'stage' ? 'on' : ''}" id="t-stage">ステージ</button><button class="tab ${tab === 'upg' ? 'on' : ''}" id="t-upg">強化</button></div>
      <div class="scroll">${body}</div>
    </div>`);
  document.getElementById('b-back').onclick = showTitle;
  document.getElementById('t-stage').onclick = () => showSelect('stage');
  document.getElementById('t-upg').onclick = () => showSelect('upg');
  ui.querySelectorAll('.stage:not(.locked)').forEach(b => b.onclick = () => { Audio2.sfx('tap'); showScout(+b.dataset.i); });
  ui.querySelectorAll('.upg button[data-k]').forEach(b => b.onclick = () => {
    const k = b.dataset.k, cost = upgCost(save.lv[k]);
    if (save.money >= cost && save.lv[k] < 3) { save.money -= cost; save.lv[k]++; persist(); Audio2.sfx('pickup'); showSelect('upg'); }
  });
}

function showScout(idx) {
  mode = 'scout'; G = null;
  scoutSt = buildStage(idx);
  setDefaultSwitches(scoutSt, 'V');
  const L = LEVELS[idx];
  const hiddenN = L.sec.filter(s => s.hidden).length, escN = L.sec.filter(s => s.esc).length;
  h(`<div class="screen scout">
      <div class="scout-top"><div class="sn">${AREAS[L.area]} ${idx % 3 + 1}／下見</div><div class="nm">${L.name}</div></div>
      <div class="scout-panel">
        <div class="hint">${L.hint}</div>
        <div class="info">お宝 ${L.loot}個　${hiddenN ? `／ 暗がりに見えない警備が ${hiddenN}つ` : ''}${escN ? `／ 帰り道に巡回が増える` : ''}</div>
        <div class="info dim">◎をタップすると進む方向を変えられます（潜入中も変えられます）</div>
        <div class="row"><button class="btn ghost" id="b-back">戻る</button><button class="btn" id="b-form">編成へ</button></div>
      </div>
    </div>`);
  document.getElementById('b-back').onclick = () => showSelect('stage');
  document.getElementById('b-form').onclick = () => { Audio2.sfx('tap'); showForm(idx); };
}

function showForm(idx) {
  mode = 'scout';
  const budget = budgetOf(idx);
  let team = (save.teams[idx] || ['grunt', 'grunt']).slice();
  const cost = () => team.reduce((s, k) => s + TYPES[k].cost, 0);
  while (cost() > budget && team.length) team.pop();
  let drag = null;

  function render() {
    const rest = budget - cost();
    const roster = TYPE_KEYS.map(k => {
      const T = TYPES[k], ok = rest >= T.cost && team.length < MAX_TEAM;
      return `<button class="rost" data-k="${k}" style="--c:${T.color}" ${ok ? '' : 'disabled'}>
        <div class="rn">${T.name}<span class="lv">Lv${save.lv[k]}</span></div><div class="rc">¥${T.cost}</div><div class="rd">${T.desc}</div></button>`;
    }).join('');
    const list = team.map((k, i) => {
      const T = TYPES[k];
      return `<div class="mem ${drag && drag.i === i ? 'drag' : ''}" data-i="${i}" style="--c:${T.color}">
        <span class="grip">≡</span><span class="no">${i + 1}</span><span class="mn">${T.name}</span>
        <span class="mt">${T.skill ? 'スキルあり' : ''}</span><button class="x" data-x="${i}">×</button></div>`;
    }).join('') || '<div class="empty">下からメンバーを選んでください</div>';
    h(`<div class="screen form">
        <div class="topbar"><div class="ttl">編成　${LEVELS[idx].name}</div><div class="money">予算 ¥${rest} / ¥${budget}</div></div>
        <div class="sub">並び順（先頭が一番前。ドラッグで並べ替え）</div>
        <div class="team" id="team">${list}</div>
        <div class="sub">メンバーを追加（最大${MAX_TEAM}人）</div>
        <div class="roster">${roster}</div>
        <div class="row"><button class="btn ghost" id="b-back">下見に戻る</button><button class="btn" id="b-go" ${team.length ? '' : 'disabled'}>潜入開始</button></div>
      </div>`);
    ui.querySelectorAll('.rost').forEach(b => b.onclick = () => { if (b.disabled) return; team.push(b.dataset.k); Audio2.sfx('tap'); render(); });
    ui.querySelectorAll('.x').forEach(b => {
      b.onpointerdown = e => e.stopPropagation();
      b.onclick = () => { team.splice(+b.dataset.x, 1); Audio2.sfx('tap'); render(); };
    });
    document.getElementById('b-back').onclick = () => showScout(idx);
    document.getElementById('b-go').onclick = () => {
      if (!team.length) return;
      save.teams[idx] = team.slice(); persist();
      Audio2.sfx('go');
      beginPlay(idx, team);
    };
    const el = document.getElementById('team');
    el.onpointerdown = e => {
      const item = e.target.closest('.mem'); if (!item) return;
      e.preventDefault();
      drag = { i: +item.dataset.i, id: e.pointerId };
      el.setPointerCapture(e.pointerId);
      item.classList.add('drag');
    };
    el.onpointermove = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const items = [...el.querySelectorAll('.mem')];
      let to = drag.i;
      items.forEach((it, i) => { const r = it.getBoundingClientRect(); if (e.clientY > r.top && e.clientY < r.bottom) to = i; });
      if (e.clientY < items[0].getBoundingClientRect().top) to = 0;
      if (e.clientY > items[items.length - 1].getBoundingClientRect().bottom) to = items.length - 1;
      if (to !== drag.i) {
        const [k] = team.splice(drag.i, 1); team.splice(to, 0, k); drag.i = to;
        items.forEach((it, i) => {
          const kk = team[i], T = TYPES[kk];
          it.style.setProperty('--c', T.color);
          it.querySelector('.mn').textContent = T.name;
          it.querySelector('.mt').textContent = T.skill ? 'スキルあり' : '';
          it.classList.toggle('drag', i === to);
        });
      }
    };
    const endDrag = e => { if (drag && e.pointerId === drag.id) { drag = null; render(); } };
    el.onpointerup = endDrag; el.onpointercancel = endDrag;
  }
  render();
}

function beginPlay(idx, team) {
  h('');
  startHeist(idx, team);
  mode = 'play';
}

function openPause() {
  if (!G) return;
  G.paused = true; G.stopHeld = false;
  h(`<div class="screen modal"><div class="card">
      <div class="ttl">一時停止</div>
      <button class="btn" id="p-resume">再開</button>
      <button class="btn ghost" id="p-retry">やり直す</button>
      <button class="btn ghost" id="p-quit">撤退する</button>
      <button class="btn ghost small" id="p-mute">${Audio2.muted ? '音：オフ' : '音：オン'}</button>
    </div></div>`);
  document.getElementById('p-resume').onclick = () => { G.paused = false; last = performance.now(); h(''); };
  document.getElementById('p-retry').onclick = () => { const i = G.idx, t = G.team; beginPlay(i, t); };
  document.getElementById('p-quit').onclick = () => { G.paused = false; endHeist(false, '撤退した'); };
  document.getElementById('p-mute').onclick = (e) => { e.target.textContent = Audio2.toggleMute() ? '音：オフ' : '音：オン'; };
}

function endHeist(win, reason) {
  if (!G || G.ended) return;
  G.ended = true;
  Audio2.stopBgm();
  const idx = G.idx, L = G.L;
  const c1 = G.lootOut === L.loot, c2 = G.caught === 0, c3 = G.alarms === 0;
  let st = 0, reward = 0;
  if (win) {
    st = 1 + (c1 ? 1 : 0) + (c1 && c2 && c3 ? 1 : 0);
    reward = G.lootOut * lootValue(idx) + st * 40;
    save.money += reward;
    save.stars[idx] = Math.max(save.stars[idx], st);
    persist();
  }
  Audio2.sfx(win ? 'win' : 'lose');
  const team = G.team;
  setTimeout(() => {
    const hasNext = win && idx + 1 < LEVELS.length;
    h(`<div class="screen result ${win ? 'win' : 'lose'}"><div class="card">
        <div class="ttl">${win ? '盗み出し成功' : '失敗'}</div>
        ${win ? `<div class="stars">${stars(st)}</div>` : `<div class="reason">${reason}</div>`}
        <ul class="conds">
          <li class="${c1 ? 'ok' : ''}">${c1 ? '✓' : '✗'} お宝を全部持ち帰る（${G.lootOut}/${L.loot}）</li>
          <li class="${c2 ? 'ok' : ''}">${c2 ? '✓' : '✗'} 誰も捕まらない（捕まった ${G.caught}人）</li>
          <li class="${c3 ? 'ok' : ''}">${c3 ? '✓' : '✗'} 警報を一度も鳴らさない（${G.alarms}回）</li>
        </ul>
        ${win ? `<div class="reward">報酬 ¥${reward}　<span class="dim">所持金 ¥${save.money}</span></div>` : ''}
        ${hasNext ? '<button class="btn" id="r-next">次のステージへ</button>' : ''}
        ${win && idx + 1 >= LEVELS.length ? '<div class="reward">地下金庫を制覇！怪盗団の伝説が完成した。</div>' : ''}
        <button class="btn ${hasNext ? 'ghost' : ''}" id="r-retry">もう一度</button>
        <button class="btn ghost" id="r-upg">強化する</button>
        <button class="btn ghost" id="r-sel">ステージ選択</button>
      </div></div>`);
    if (hasNext) document.getElementById('r-next').onclick = () => showScout(idx + 1);
    document.getElementById('r-retry').onclick = () => beginPlay(idx, team);
    document.getElementById('r-upg').onclick = () => showSelect('upg');
    document.getElementById('r-sel').onclick = () => showSelect('stage');
  }, win ? 600 : 900);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'play' && G && !G.ended && !G.paused) openPause();
});

showTitle();
// テスト用
window.__SP = { get G() { return G; }, startHeist: (i, t) => { beginPlay(i, t); }, update, useSkill, TYPES, save, posAt, inCone, laserOn, segDist, LEVELS };
