import { LAW_CSS, LAW_NAMES } from './laws.js';
import { HOME_TIME } from './lawsystem.js';
import { MUT } from './mutations.js';

export class Hud {
  constructor() {
    const el = document.createElement('div');
    el.id = 'hud';
    el.innerHTML = `
      <div class="reticle"></div>
      <div class="target" id="hudTarget"></div>
      <div class="slots" id="hudSlots"></div>
      <div class="toast" id="hudToast"></div><div class="powers" id="hudPowers"></div><div class="tip" id="hudTip"></div>
      <div class="alert" id="hudAlert">SPOTTED</div>
      <div class="alarm" id="hudAlarm">ALARM</div>
      <div class="vig" id="hudVig"></div><div class="marks" id="hudMarks"></div><div class="pops" id="hudPops"></div>
      <div class="banner" id="hudBanner"></div><div class="disc" id="hudDisc"></div>
      <div class="caught" id="hudCaught"><div>CAUGHT<small>Your laws flew home.</small></div></div>
      <div class="hints">WASD move · Shift run · <b>C</b> sneak (slide when running) · Space jump (grabs low ledges) · Mouse look · <b>LMB / E</b> steal · <b>Tab</b> which law · <b>F</b> use power · <b>1 2 3</b> pick card · <b>RMB / Q</b> give back</div>
      <div class="stats" id="hudStats"></div>
      <div class="pulse" id="hudPulse"></div>
      <div class="run" id="hudRun"></div><div class="count" id="hudCount"></div>
      <div class="pause" id="hudPause"></div>`;
    document.body.appendChild(el);
    this.target = el.querySelector('#hudTarget');
    this.slotsEl = el.querySelector('#hudSlots');
    this.toastEl = el.querySelector('#hudToast');
    this.powersEl = el.querySelector('#hudPowers'); this.tipEl = el.querySelector('#hudTip'); this.tipT = 0; this.tipsSeen = new Set();
    this.alertEl = el.querySelector('#hudAlert');
    this.statsEl = el.querySelector('#hudStats');
    this.caughtEl = el.querySelector('#hudCaught');
    this.alarmEl = el.querySelector('#hudAlarm');
    this.vig = el.querySelector('#hudVig'); this.marksEl = el.querySelector('#hudMarks'); this.popsEl = el.querySelector('#hudPops'); this.markPool = [];
    this.bannerEl = el.querySelector('#hudBanner'); this.discEl = el.querySelector('#hudDisc'); this.discT = 0;
    this.bannerT = 0;
    this.pauseEl = el.querySelector('#hudPause');
    this.runEl = el.querySelector('#hudRun');
    this.pulseEl = el.querySelector('#hudPulse');
    this.menu = 'title'; this.started = false; this.menuData = null;
    this.renderMenu();
    this.toastT = 0;
    this.showStats = /[?&]debug/.test(location.search);
    this.statsEl.style.display = this.showStats ? 'block' : 'none';
    this._lastTarget = null;
  }
  caughtFlash(msg = 'CAUGHT') { this.caughtEl.firstChild.firstChild.textContent = msg; this.caughtEl.style.transition = 'none'; this.caughtEl.style.opacity = '1'; requestAnimationFrame(() => requestAnimationFrame(() => { this.caughtEl.style.transition = 'opacity 1.6s ease-out .5s'; this.caughtEl.style.opacity = '0'; })); }
  /** a quick wash of the law's colour at the screen edges when a law is taken or returned */
  pulse(law) {
    const c = LAW_CSS[law], e = this.pulseEl;
    e.style.transition = 'none'; e.style.opacity = '1';
    e.style.background = `radial-gradient(ellipse at center, transparent 45%, ${c}55 100%)`;
    requestAnimationFrame(() => requestAnimationFrame(() => { e.style.transition = 'opacity .7s ease-out'; e.style.opacity = '0'; }));
  }
  get isPaused() { return this.menu !== null; }
  setPaused(p) {
    if (this.menu === 'results') return;
    if (p) this.menu = this.started ? 'pause' : 'title';
    else { this.menu = null; this.started = true; }
    this.renderMenu();
  }
  showResults(data) { this.menu = 'results'; this.menuData = data; this.renderMenu(); }
  setRun(time, haul, relics) { this.runEl.innerHTML = `<b>${time}</b><span>Haul <b>${haul}</b></span><span>Relics <b>${relics}</b></span>`; }
  renderMenu() {
    const el = this.pauseEl;
    el.style.display = this.menu ? 'flex' : 'none';
    el.dataset.menu = this.menu || '';
    const keys = `<table class="keys"><tr><td>WASD</td><td>move</td><td>Shift</td><td>run</td></tr><tr><td>Space</td><td>jump</td><td>Mouse</td><td>look</td></tr>
      <tr><td>LMB / E</td><td>steal a law</td><td>Tab</td><td>which law to steal</td></tr><tr><td>F</td><td>use what it turned into</td><td>1 2 3</td><td>pick a stolen law</td></tr><tr><td>RMB / Q</td><td>give a law back</td><td>C</td><td>sneak · slide while running</td></tr><tr><td>M</td><td>mute</td><td>R</td><td>back to checkpoint</td></tr></table>`;
    if (this.menu === 'title') {
      el.innerHTML = `<div><h2>Heist of Laws</h2><p class="tag">Break into the vault where the laws of nature are kept.<br>Every law you steal changes you. Nobody knows into what. Not even you.</p>${keys}<p class="go">Click to start the heist</p>${this.strain ? `<p class="strain">${this.strain.daily ? `Today’s strain: <b>${this.strain.todayName}</b> · <kbd>D</kbd> for a random one` : `Strain: <b>${this.strain.name}</b> · <kbd>D</kbd> for today’s strain, <b>${this.strain.todayName}</b>`}</p>` : ''}<small>Guards see with light, gravity pulls, walls are solid. Not for long.</small></div>`;
    } else if (this.menu === 'pause') {
      el.innerHTML = `<div><h2>Paused</h2>${keys}<p class="go">Click to resume</p><button id="hudRestart">Restart run</button></div>`;
      el.querySelector('#hudRestart').addEventListener('mousedown', (e) => { e.stopPropagation(); location.reload(); });
    } else if (this.menu === 'results') {
      const d = this.menuData;
      el.innerHTML = `<div class="res">${d.rank ? `<div class="rank r${d.rank}">${d.rank}</div>` : ''}<h2>${d.title}</h2><table class="score">${d.rows.map((r) => `<tr><td>${r[0]}</td><td class="${r[1] < 0 ? 'neg' : ''}">${r[1] >= 0 ? '+' : ''}${r[1]}</td></tr>`).join('')}<tr class="tot"><td>Haul</td><td>${d.total}</td></tr></table>
        <p class="best">Time ${d.time} · ${d.best}</p>${d.strain ? `<div class="strainRes"><p>${d.strain.daily ? 'Today’s strain' : 'Strain'}: <b>${d.strain.name}</b></p>${d.strain.found.length ? `<ul>${d.strain.found.map((f) => `<li><span style="color:${LAW_CSS[f.law]};text-transform:capitalize">${LAW_NAMES[f.law]}</span> of the ${f.src} → <b>${f.name}</b></li>`).join('')}</ul>` : '<p class="dim">You never found out what you were turning into.</p>'}</div>` : ''}<button id="hudAgain">Play again</button></div>`;
      el.querySelector('#hudAgain').addEventListener('mousedown', (e) => { e.stopPropagation(); location.reload(); });
    }
  }
  toggleStats() { this.showStats = !this.showStats; this.statsEl.style.display = this.showStats ? 'block' : 'none'; }
  stats(text) { if (this.showStats) this.statsEl.textContent = text; }
  alert(on) { this.alertEl.style.opacity = on ? '1' : '0'; }
  /** active power timers: [{name, law, v}] */
  powers(list) {
    const on = list.filter((p) => p.v > 0.06);
    const key = on.map((p) => p.name + Math.ceil(p.v * 5)).join(',');
    if (key === this._pk) return; this._pk = key;
    this.powersEl.innerHTML = on.map((p) => `<div style="--c:${LAW_CSS[p.law]}"><i></i>${p.name.toUpperCase()}<b>${p.v.toFixed(1)}s</b></div>`).join('');
  }
  /** first use of a mutation: name it, say what it does and what it costs */
  discover(m, title = 'Discovered') {
    this.discEl.innerHTML = `<small>${title}</small><h3>${m.name}</h3><p>${m.desc}</p><p class="catch">Catch: ${m.catch}</p>`;
    this.discEl.style.setProperty('--c', LAW_CSS[m.law]);
    this.discEl.classList.remove('on'); void this.discEl.offsetWidth; this.discEl.classList.add('on'); this.discT = 4.2;
  }
  surge(m, first) { this.discover(m, first ? 'Wild surge! Discovered' : 'Wild surge!'); this.discEl.classList.add('wild'); }
  /** one-time contextual tutorial line */
  tip(key, html, secs = 6) {
    if (this.tipsSeen.has(key)) return false;
    this.tipsSeen.add(key); this.tipEl.innerHTML = html; this.tipEl.style.opacity = '1'; this.tipT = secs; return true;
  }
  /** the escape clock (null hides it) */
  countdown(t) {
    const el = this._count || (this._count = document.getElementById('hudCount'));
    if (t == null) { el.style.opacity = '0'; return; }
    el.style.opacity = '1'; el.textContent = t.toFixed(1); el.classList.toggle('low', t < 10);
  }
  toast(msg, ms = 1800) { this.toastEl.textContent = msg; this.toastEl.style.opacity = '1'; this.toastT = ms / 1000; }
  setTarget(obj, pick = -1) {
    const key = obj ? obj.name + obj.has.join() + pick : '';
    if (key === this._lastTarget) return;
    this._lastTarget = key;
    if (!obj) { this.target.innerHTML = ''; return; }
    const chips = obj.base.map((l) => {
      const has = obj.has[l];
      return `<span class="chip${has ? '' : ' gone'}${l === pick ? ' pick' : ''}" style="--c:${LAW_CSS[l]}">${LAW_NAMES[l]}</span>`;
    }).join('');
    const n = obj.base.filter((l) => obj.has[l]).length;
    this.target.innerHTML = `<b>${obj.name}</b>${chips}${n > 1 ? '<em>Tab</em>' : ''}`;
  }
  /** carried laws as cards: what each turned into (or a hint, until you try it), uses left, time till it slips home */
  slots(held, selected, known = new Set()) {
    const key = held.map((h) => `${h.mut}${h.left}${Math.round(h.t / HOME_TIME * 40)}${known.has(h.mut)}`).join('|') + selected;
    if (key === this._sk) return; this._sk = key;
    const cards = [0, 1, 2].map((i) => {
      const h = held[i];
      if (!h) return `<div class="slot empty"><span>${i + 1}</span><em>empty</em></div>`;
      const m = MUT[h.mut], k = known.has(h.mut);
      const pips = m.charges ? Array.from({ length: m.charges }, (_, j) => `<q class="${j < h.left ? 'on' : ''}"></q>`).join('') : `<q class="dur">${m.dur}s</q>`;
      return `<div class="slot${selected === i ? ' sel' : ''}${k ? '' : ' unk'}" style="--c:${LAW_CSS[h.law]}"><i></i><span>${i + 1}</span>
        <em>${k ? m.name : '?'}</em><small>${k ? LAW_NAMES[h.law] : `${LAW_NAMES[h.law]} · feels ${m.hint}`}</small><p>${pips}</p>
        <u style="width:${Math.max(0, Math.min(100, h.t / HOME_TIME * 100)).toFixed(0)}%"></u></div>`;
    }).join('');
    this.slotsEl.innerHTML = cards + `<div class="cap">${held.length}/3 carried${held.length >= 3 ? ' · <b>unstable</b>' : ''}</div>`;
  }
  alarm(on) { if (on !== this._alarm) { this._alarm = on; this.alarmEl.style.opacity = on ? '1' : '0'; } }
  /** style points pop-up: rises and fades */
  popup(label, pts) {
    const e = document.createElement('div'); e.className = 'pop'; e.innerHTML = `<span>${label}</span><b>${pts}</b>`;
    this.popsEl.appendChild(e); setTimeout(() => e.remove(), 1900);
  }
  /** red edge glow: how close anyone is to spotting you (0..1) */
  danger(v) { const q = Math.round(v * 40) / 40; if (q !== this._danger) { this._danger = q; this.vig.style.opacity = String(q); } }
  /** awareness markers over guards: [{x, y, on, ang, mark, fill}] in CSS pixels */
  marks(list) {
    while (this.markPool.length < list.length) {
      const e = document.createElement('div'); e.className = 'mark'; e.innerHTML = '<i></i><b></b><s></s><u></u>';
      this.marksEl.appendChild(e); this.markPool.push({ e, ring: e.firstChild, glyph: e.children[1], arrow: e.children[2], say: e.children[3], k: '', sk: '' });
    }
    this.markPool.forEach((m, i) => {
      const d = list[i];
      if (!d) { if (m.k !== 'off') { m.e.style.display = 'none'; m.k = 'off'; } return; }
      if (m.k === 'off') m.e.style.display = '';
      const pct = Math.round(d.fill * 100);
      if (d.bark !== m.sk) { m.sk = d.bark; m.say.textContent = d.bark; m.say.style.display = d.bark ? '' : 'none'; }
      if (d.bark) m.say.style.opacity = d.barkA.toFixed(2);
      m.e.classList.toggle('quiet', !d.mark);
      const k = `${d.mark}|${pct}|${d.on}`;
      if (k !== m.k) {
        m.k = k;
        const col = d.mark === 2 ? '#ff3b3b' : pct >= 60 ? '#ff8a3b' : '#ffc247';
        m.ring.style.background = `conic-gradient(${col} ${pct}%, rgba(255,255,255,.14) ${pct}% 100%)`;
        m.glyph.textContent = d.mark === 2 ? '!' : '?';
        m.glyph.style.color = col;
        m.e.classList.toggle('hot', d.mark === 2);
        m.e.classList.toggle('edge', !d.on);
      }
      m.e.style.transform = `translate(${d.x.toFixed(0)}px, ${d.y.toFixed(0)}px) translate(-50%, -50%) scale(${d.s.toFixed(2)})`;
      m.arrow.style.transform = `rotate(${d.ang.toFixed(2)}rad)`;
    });
  }
  banner(title, sub, ms = 3800) {
    this.bannerEl.innerHTML = `<h3>${title}</h3><p>${sub}</p>`;
    this.bannerEl.style.opacity = '1'; this.bannerT = ms / 1000;
  }
  update(dt) {
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.bannerEl.style.opacity = '0'; }
    if (this.tipT > 0) { this.tipT -= dt; if (this.tipT <= 0) this.tipEl.style.opacity = '0'; }
    if (this.discT > 0) { this.discT -= dt; if (this.discT <= 0) this.discEl.classList.remove('on', 'wild'); }
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) this.toastEl.style.opacity = '0'; }
  }
}
