import { LAW_CSS, LAW_NAMES } from './laws.js';
import { HOME_TIME } from './lawsystem.js';
import { POWERS, powerOf } from './mutations.js';
import { logo, sigil, deco } from './logo.js';

/** his licence asks for this line */
export class Hud {
  /** words and cards grow with the screen: the same share of a 1440p monitor as of a 1080p one */
  fit() { this.k = Math.max(1, Math.min(3, Math.min(innerHeight / 860, innerWidth / 1420))); this.root.style.setProperty('--k', this.k.toFixed(3)); }

  constructor() {
    const el = document.createElement('div');
    el.id = 'hud';
    el.innerHTML = `
      <div class="reticle"></div><div class="hook" id="hudHook"></div>
      <div class="moves" id="hudMoves"><i></i><i></i><i></i><span><s></s><s></s><s></s><s></s><s></s></span></div>
      <div class="target" id="hudTarget"></div>
      <div class="slots" id="hudSlots"></div>
      <div class="toast" id="hudToast"></div><div class="powers" id="hudPowers"></div><div class="tip" id="hudTip"></div>
      <div class="alert" id="hudAlert">SPOTTED</div>
      <div class="alarm" id="hudAlarm">ALARM</div>
      <div class="vig" id="hudVig"></div><div class="marks" id="hudMarks"></div><div class="pops" id="hudPops"></div>
      <div class="goal" id="hudGoal"></div><div class="way" id="hudWay"><i></i><span></span></div><div class="banner" id="hudBanner"></div><div class="disc" id="hudDisc"></div>
      <div class="caught" id="hudCaught"><div>CAUGHT<small>Your laws flew home.</small></div></div>
      <div class="hints" id="hudHints"><b>Shift</b> moth dash<br><b>Space</b> jump, and again in the air<br><b>RMB</b> swing on the scarf<br><b>C</b> slide, or dive in the air<br><b>LMB</b> steal a law<br><b>F</b> use it<br><b>G</b> fuse two laws<br><b>Esc</b> all controls</div>
      <div class="bars"></div><div class="line"></div><p class="filmSkip"><kbd>Space</kbd> skip</p>
      <div class="stats" id="hudStats"></div>
      <div class="pulse" id="hudPulse"></div>
      <div class="run" id="hudRun"></div><div class="keeps" id="hudKeeps"></div><div class="count" id="hudCount"></div>
      <div class="pursuit"><span></span><i></i></div>
      <div class="offer" hidden>F · Possess the keeper</div>
      <div class="pause"  id="hudPause"></div>`;
    document.body.appendChild(el); this.root = el; this.fit();
    this.target = el.querySelector('#hudTarget');
    this.slotsEl = el.querySelector('#hudSlots');
    this.toastEl = el.querySelector('#hudToast');
    this.powersEl = el.querySelector('#hudPowers'); this.tipEl = el.querySelector('#hudTip'); this.tipT = 0; this.tipsSeen = new Set(); this.queue = [];
    this.offer = el.querySelector('.offer');
    this.pursuit = el.querySelector('.pursuit');
    this.alertEl = el.querySelector('#hudAlert');
    this.statsEl = el.querySelector('#hudStats');
    this.caughtEl = el.querySelector('#hudCaught');
    this.alarmEl = el.querySelector('#hudAlarm');
    this.vig = el.querySelector('#hudVig'); this.marksEl = el.querySelector('#hudMarks'); this.popsEl = el.querySelector('#hudPops'); this.markPool = [];
    this.bannerEl = el.querySelector('#hudBanner'); this.discEl = el.querySelector('#hudDisc'); this.discT = 0;
    this.bannerT = 0; this.hintsEl = el.querySelector('#hudHints'); this.hintsT = 25;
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
  caughtFlash(msg = 'CAUGHT') { this.clearMessages(); this.blockT = 1.6;
    this.caughtEl.firstChild.firstChild.textContent = msg; this.caughtEl.style.transition = 'none'; this.caughtEl.style.opacity = '1'; this.target.style.opacity = '0'; clearTimeout(this._ct); this._ct = setTimeout(() => { this.target.style.opacity = ''; }, 1500); requestAnimationFrame(() => requestAnimationFrame(() => { this.caughtEl.style.transition = 'opacity 1.6s ease-out .5s'; this.caughtEl.style.opacity = '0'; })); }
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
  /** the title screen shows what the game is about: it loses one law after another, or whichever you point at */
  titleLaw(dt) {
    this.idle = (this.idle ?? -0.6) + dt; const n = this.idle / 6, calm = this.calm ??= matchMedia('(prefers-reduced-motion:reduce)').matches;
    const want = this.point >= 0 ? this.point : calm || n < 0 || n % 1 < 0.46 ? -1 : Math.floor(n) % 3;
    if (want === this.show) return false; this.show = want; this.titleEl.dataset.law = want < 0 ? '' : 'gsv'[want];
    this.titleEl.style.setProperty('--now', LAW_CSS[Math.max(0, want)]); this.titleEl.querySelectorAll('.laws>div').forEach((d, i) => d.classList.toggle('on', i === want)); return want >= 0;
  }
  showResults(data) { this.clearMessages(); this.replayAt = performance.now() + 650; this.menu = 'results'; this.menuData = data; this.renderMenu(); }
  setRun(time, haul, relics) { this.runEl.innerHTML = `<b>${time}</b><span>Haul <b>${haul}</b></span><span>Relics <b>${relics}</b></span>`; }
  renderMenu() {
    const el = this.pauseEl;
    el.style.display = this.menu ? 'flex' : 'none';
    el.dataset.menu = this.menu || '';
    el.parentElement.classList.toggle('inMenu', !!this.menu);
    const K = (list) => `<div class="keys">${list.map(([k, v]) => `<kbd>${k}</kbd><span>${v}</span>`).join('')}</div>`;
    const keys = K([['WASD', 'run'], ['Shift', 'moth dash, through anyone'], ['Space', 'jump, again in the air, or off a wall'], ['RMB / E', 'hold: swing on the scarf'], ['C', 'slide. In the air: dive. Standing: sneak'], ['LMB', 'steal a law'], ['Tab', 'which law to steal'], ['F', 'use the stolen law'], ['G', 'fuse two different laws'], ['1 2 3', 'pick a stolen law'], ['Q', 'give a law back'], ['R', 'back to checkpoint'], ['Mouse', 'look. Or the arrow keys'], ['V', 'hold: look at what comes next'], ['Enter', 'steal, like LMB'], ['M', 'mute']]);
    const mine = `<div class="mine"><h4>Your keepsakes</h4>${this.kept?.length ? `<ul>${this.kept.map((k) => `<li style="--c:${k.css}"${k.broke ? ' class="broke"' : ''}><i>${k.icon}</i><div><b>${k.name}</b>${k.broke ? 'Broken. It mends in the next room.' : k.does}</div></li>`).join('')}</ul>` : '<p>None yet. Clear a room to earn one.</p>'}</div>`;
    if (this.menu === 'title') {
      el.innerHTML = `<div class="title">${logo()}<p class="tag">The laws of nature are locked in a vault.<br>Steal them, and use them to get out.</p><p class="go">Click to start the heist</p>
        <div class="laws">${[['GRAVITY', 'Turn the room over'], ['SOLIDITY', 'Slip inside a keeper'], ['SIGHT', 'Put out every light']].map(([n, d], i) => `<div data-i="${i}" style="--c:${LAW_CSS[i]}">${sigil(i)}${deco(n)}<span>${d}</span></div>`).join('')}</div>
        <p class="few"><kbd>WASD</kbd> run <kbd>Mouse</kbd> or <kbd>Arrows</kbd> look <kbd>Esc</kbd> pause, see all controls</p></div>`;
      this.titleEl = el.firstElementChild; this.point = -1; this.show = -1;
      el.querySelectorAll('.laws>div').forEach((d) => { d.addEventListener('mouseenter', () => { this.point = +d.dataset.i; }); d.addEventListener('mouseleave', () => { this.point = -1; this.idle = 0; }); });
    } else if (this.menu === 'pause') {
      el.innerHTML = `<div class="pauseSheet"><h2>Paused</h2>${keys}
        <details class="guide"><summary>Stolen laws and fusions</summary>
          ${Object.values(POWERS).map(m => `<p><b>${m.name} · ${m.laws.map(l => LAW_NAMES[l]).join(' + ')}</b> · ${m.secs}s<br>${m.desc} ${m.catch}</p>`).join('')}
        </details>${mine}<div class="dials"><label class="sens">Mouse speed <input id="hudMouse" type="range" min="0.3" max="3" step="0.1" value="${this.pace || 1}"><b>${Math.round((this.pace || 1) * 100)}%</b></label><label class="sens">Music <input id="hudMusic" type="range" min="0" max="1.5" step="0.05" value="${this.tune ?? 1}"><b>${Math.round((this.tune ?? 1) * 100)}%</b></label></div><p class="go">Click to resume</p><button id="hudRestart">Restart run</button></div>`;
      el.querySelector('#hudRestart').addEventListener('mousedown', (e) => { e.stopPropagation(); location.reload(); });
    } else if (this.menu === 'results') {
      const d = this.menuData;
      el.innerHTML = `<div class="res">${d.rank ? `<div class="rank r${d.rank}">${d.rank}</div>` : ''}<h2>${d.title}</h2><div class="breakdown" tabindex="0"><table class="score">${d.rows.map((r) => `<tr><td>${r[0]}</td><td class="${r[1] < 0 ? 'neg' : ''}">${r[1] >= 0 ? '+' : ''}${r[1]}</td></tr>`).join('')}</table></div><table class="score"><tr class="tot"><td>Haul</td><td>${d.total}</td></tr></table>
        <p class="best">Time ${d.time} · ${d.best}</p><button id="hudAgain">Play again</button></div>`;
      el.querySelector('#hudAgain').addEventListener('click', () => {
        if (performance.now() >= this.replayAt) location.reload();
      });
    }
  }
  /** dash charges, flow, and the mark on whatever the scarf would catch */
  moves(dashes, flow, hook, max = 2) {
    const el = this._mv ??= document.getElementById('hudMoves'), hk = this._hk ??= document.getElementById('hudHook');
    const k = `${Math.floor(dashes * 12)}|${Math.round(flow * 8)}|${max}`;
    if (k !== this._mk) {
      this._mk = k; el.children[2].style.display = max > 2 ? '' : 'none'; for (let i = 0; i < 3; i++) { const v = Math.max(0, Math.min(1, dashes - i)); el.children[i].style.opacity = v >= 1 ? '1' : String(0.15 + v * 0.35); el.children[i].style.transform = `rotate(45deg) scale(${v >= 1 ? 1 : 0.5 + v * 0.3})`; }
      [...el.lastElementChild.children].forEach((s, i) => { const v = Math.max(0, Math.min(1, flow - i)); s.style.transform = `skewX(-22deg) scaleX(${v.toFixed(2)})`; });
    }
    const on = !!hook; if (on !== this._ho) { this._ho = on; hk.style.opacity = on ? '1' : '0'; }
    if (on) hk.style.transform = `translate(${(hook.x / this.k).toFixed(1)}px, ${(hook.y / this.k).toFixed(1)}px) translate(-50%, -50%) scale(${hook.s.toFixed(2)})`;
  }
  /** what to do next, always on screen, and a mark on the thing it is about. at: {x, y, d, on} in pixels and metres, or null */
  goal(html, at) {
    const e = this._ge ??= document.getElementById('hudGoal'), w = this._we ??= document.getElementById('hudWay');
    if (html !== this._gh) { this._gh = html; e.innerHTML = html ? `<small>Next</small>${html}` : ''; e.classList.remove('new'); void e.offsetWidth; if (html && !/\d+ s$/.test(html)) e.classList.add('new'); }
    const on = !!(html && at); if (on !== this._wo) { this._wo = on; w.style.opacity = on ? '1' : '0'; } if (!on) return;
    w.style.transform = `translate(${(at.x / this.k).toFixed(1)}px, ${(at.y / this.k).toFixed(1)}px) translate(-50%, -50%)`; const t = (at.name || '') + Math.round(at.d) + ' m'; if (t !== this._wt) this._wt = w.lastElementChild.textContent = t;
  }
  toggleStats() { this.showStats = !this.showStats; this.statsEl.style.display = this.showStats ? 'block' : 'none'; }
  stats(text) { if (this.showStats) this.statsEl.textContent = text; }
  alert(on) {
    this.spotted = on;
    this.alertEl.style.opacity = on ? '1' : '0';
    this.alarmEl.style.opacity = !on && this._alarm ? '1' : '0';
  }
  /** active power timers: [{name, law, v}] */
  powers(list) {
    const on = list.filter((p) => p.v > 0.06);
    const key = on.map((p) => p.name + Math.ceil(p.v * 5)).join(',');
    if (key === this._pk) return; this._pk = key;
    this.powersEl.innerHTML = on.map((p) => `<div style="--c:${LAW_CSS[p.law]}">${sigil(p.law)}${p.name}<b>${p.v.toFixed(1)}s</b></div>`).join('');
  }
  discover(m) {
    this.bannerT = 0.01;
    this.toast(m.name + ' · ' + m.verb, 1200);
    this.castT = 1.2;
  }
  possession(at) {
    this.offer.hidden = !at;
    if (at) this.offer.style.transform = `translate(${at.x / this.k}px,${at.y / this.k}px) translate(-50%, -100%)`;
  }
  /** the keepsakes you have, top left; a broken heart is greyed out */
  keeps(list, ward) {
    this.kept = list.map((k) => ({ ...k, broke: !!k.spent && !ward }));
    (this._ks ??= document.getElementById('hudKeeps')).innerHTML = this.kept.map((k) => `<div style="--c:${k.css}"${k.broke ? ' class="broke"' : ''}><i>${k.icon}</i>${k.broke ? k.spent : k.short}</div>`).join('');
  }
  /** a room cleared: everything but the keepsake's own card steps aside */
  prize(on) { this.root.classList.toggle('won', on); this.discEl.classList.remove('on'); this.discT = 0; if (!on) this.discEl.classList.remove('prize'); this.bannerT = this.toastT = 0.01; }
  /** the opening shot: black bars and one line at a time, nothing else */
  film(on) { this.root.classList.toggle('film', on); this.lineEl ??= this.root.querySelector('.line'); this.lineEl.classList.remove('on'); this.bannerT = this.toastT = 0.01; }
  line(html) { const e = this.lineEl; e.classList.remove('on'); e.innerHTML = html; void e.offsetWidth; e.classList.add('on'); }
  keepsake(k) {
    this.discEl.innerHTML = `<small>Room cleared. You keep the</small><h3>${k.name}</h3><p>${k.does}</p><p class="skip"><kbd>Space</kbd> go on</p>`;
    this.discEl.style.setProperty('--c', k.css); this.discEl.classList.add('prize'); void this.discEl.offsetWidth; this.discEl.classList.add('on'); this.discT = 60;
  }
  keyboard() {
    this.root.classList.add('keyboard');
    this.hintsEl.innerHTML = '<b>Arrows</b> look<br><b>V</b> face goal<br><b>Enter</b> steal<br><b>E</b> swing<br><b>Shift</b> dash<br><b>Space</b> jump<br><b>C</b> slide<br><b>Esc</b> controls';
    this.hintsT = 12; this.hintsEl.style.opacity = '1';
  }
  clearMessages() {
    this.queue.length = 0;
    this.showingTip = null;
    clearTimeout(this._tt);
    this.bannerT = this.tipT = this.toastT = this.castT = 0;
    this.tipEl.style.opacity = this.toastEl.style.opacity = this.bannerEl.style.opacity = '0';
    this.root.classList.remove('titled');
    this.popsEl.replaceChildren();
    this.possession(null);
  }
  tip(key, html, secs = 6, first = false, valid = null) {
    if (this.flying || this.tipsSeen.has(key) || this.queue.some(t => t.key === key)) return false;
    const item = { key, html, secs, visible: 0, valid };
    if (first) this.queue.unshift(item);
    else this.queue.push(item);
    return true;
  }
  nextTip(dt) {
    while (this.queue[0]?.valid && !this.queue[0].valid()) this.queue.shift();
    const t = this.queue[0];
    if (!t || this.bannerT > 0 || this.blockT > 0 || this.toastT > 0 || this.spotted || this.menu || this.flying) {
      this.tipEl.style.opacity = '0'; return;
    }
    if (this.showingTip !== t) {
      this.showingTip = t;
      this.tipEl.innerHTML = t.html;
    }
    this.tipEl.style.opacity = '1';
    t.visible += dt;
    if (t.visible >= 2) this.tipsSeen.add(t.key);
    if (t.visible >= t.secs) { this.queue.shift(); this.tipEl.style.opacity = '0'; }
  }
  flight(on, tries = 0) {
    this.clearMessages();
    this.flying = on; this.root.classList.toggle('flying', on);
    this.alert(false); this.alarm(false);
    if (on) this.banner(tries ? 'Again. Get to the boat' : 'Now get to the boat', 'Hold <b>W</b> and <b>Shift</b> to fly to it · <b>A</b> and <b>D</b> dodge the rocks · The storm is right behind you', 5200);
    else this.countdown(null);
  }
  distance(gap) {
    const ratio = Math.max(0, Math.min(1, gap / 22));
    this.pursuit.firstElementChild.textContent = 'Storm · ' + Math.max(0, Math.round(gap)) + ' m behind you';
    this.pursuit.lastElementChild.style.transform = `scaleX(${ratio})`;
    this.pursuit.style.color = `hsl(${Math.min(42, ratio * 85)},100%,68%)`;
    this.pursuit.classList.toggle('close', gap < 5);
  }
  /** the escape clock (null hides it) */
  countdown(t) {
    const el = this._count || (this._count = document.getElementById('hudCount'));
    if (t == null) { el.style.opacity = '0'; return; }
    el.style.opacity = '1'; el.textContent = t.toFixed(1); el.classList.toggle('low', t < 10);
  }
  toast(msg, ms = 1800) { if (this.blockT > 0 || this.castT > 0) return; this.toastEl.textContent = msg; this.toastEl.style.opacity = '1'; this.toastT = ms / 1000; clearTimeout(this._tt); if (this.menu) this._tt = setTimeout(() => { this.toastEl.style.opacity = '0'; }, ms); } // behind a menu the game clock stands still
  setTarget(obj, pick = -1) {
    const key = obj ? obj.name + obj.has.join() + pick : '';
    if (key === this._lastTarget) return;
    this._lastTarget = key;
    if (!obj) { this.target.innerHTML = ''; return; }
    const chips = obj.base.map((l) => {
      const has = obj.has[l];
      return `<span class="chip${has ? '' : ' gone'}${l === pick ? ' pick' : ''}" style="--c:${LAW_CSS[l]}">${sigil(l)}${LAW_NAMES[l]}</span>`;
    }).join('');
    const n = obj.base.filter((l) => obj.has[l]).length;
    this.target.innerHTML = `<b>${obj.name}</b>${chips}${n > 1 ? '<em>Tab</em>' : ''}`;
  }
  /** carried laws as cards: what each one does, and the time till it slips home. Two different ones can be fused */
  slots(held, selected) {
    const key = held.map((h) => `${h.law}${Math.round(h.t / (h.duration ?? HOME_TIME) * 40)}`).join('|') + selected;
    if (key === this._sk) return; this._sk = key;
    const n = held.length, j = held.findIndex((_, i) => i && held[(selected + i) % n].law !== held[selected].law), mate = j < 0 ? -1 : (selected + j) % n;
    const cards = [0, 1, 2].map((i) => {
      const h = held[i]; if (!h) return `<div class="slot empty"><span>${i + 1}</span></div>`; const m = POWERS[powerOf(h.law)];
      return `<div class="slot${selected === i ? ' sel' : ''}${mate >= 0 && (i === mate || i === selected) ? ' pair' : ''}" style="--c:${LAW_CSS[h.law]}">${sigil(h.law)}<span>${selected === i ? 'F' : i + 1}</span><em>${m.name}</em><small>${m.verb}</small>
        <u style="width:${Math.max(0, Math.min(100, h.t / (h.duration ?? HOME_TIME) * 100)).toFixed(0)}%"></u></div>`;
    }).join('');
    const f = mate < 0 ? null : POWERS[powerOf(held[selected].law, held[mate].law)];
    this.slotsEl.innerHTML = cards + (f ? `<div class="cap fuse"><b>G</b> ${f.name}: ${f.verb}</div>` : `<div class="cap">${n}/3 carried</div>`);
  }
  alarm(on) { if (on !== this._alarm) { this._alarm = on; this.alarmEl.style.opacity = on && !this.spotted ? '1' : '0'; } }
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
      m.e.style.transform = `translate(${(d.x / this.k).toFixed(0)}px, ${(d.y / this.k).toFixed(0)}px) translate(-50%, -50%) scale(${d.s.toFixed(2)})`;
      m.arrow.style.transform = `rotate(${d.ang.toFixed(2)}rad)`;
    });
  }
  banner(title, sub, ms = 2800) {
    this.bannerEl.innerHTML = `<h3>${title}</h3><p>${sub}</p>`;
    this.bannerEl.style.opacity = '1'; this.bannerT = ms / 1000; this.root.classList.add('titled');
  }
  update(dt) {
    if (this.hintsT > 0) { this.hintsT -= dt; if (this.hintsT <= 0) this.hintsEl.style.opacity = '0'; }
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) { this.bannerEl.style.opacity = '0'; this.root.classList.remove('titled'); } }
    if (this.blockT > 0) this.blockT -= dt;
    if (this.castT > 0) this.castT -= dt;
    this.nextTip(dt);
    if (this.discT > 0) { this.discT -= dt; if (this.discT <= 0) this.discEl.classList.remove('on'); }
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) this.toastEl.style.opacity = '0'; }
  }
}
