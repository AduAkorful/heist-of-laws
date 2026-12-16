/* The wordmark and the law sigils, drawn as plain SVG strokes so the game ships no font files. */

const GLYPH = { // [advance, path] on a 100-unit tall grid; low waists and round Os, observatory deco
  H: [56, 'M4 0V100M52 0V100M4 64H52'], E: [46, 'M4 0V100M4 4H44M4 64H38M4 96H44'], I: [8, 'M4 0V100'],
  S: [50, 'M46 18C42 8 34 4 25 4C12 4 5 13 5 24C5 38 16 44 26 50C38 56 46 63 46 76C46 89 36 96 24 96C13 96 6 91 3 81'],
  T: [54, 'M0 4H54M27 4V100'], O: [96, 'M48 4A46 46 0 1 1 47.9 4Z'], F: [44, 'M4 0V100M4 4H44M4 64H38'],
  L: [44, 'M4 0V96H44'], A: [64, 'M2 100L32 2L62 100M13 70H51'], W: [88, 'M2 0L24 98L44 22L64 98L86 0'],
  G: [96, 'M83.2 20.4A46 46 0 1 0 94 54H58'], R: [54, 'M4 100V4H22A28 28 0 0 1 22 60H4M26 60L50 100'], V: [64, 'M2 0L32 98L62 0'], Y: [58, 'M2 0L29 54L56 0M29 54V100'], D: [70, 'M4 4V96H20A46 46 0 0 0 20 4Z'],
};
function word(text, x, y, h, gap) {
  const k = h / 100; let out = '';
  for (const ch of text) { const [w, d] = GLYPH[ch]; out += `<path d="${d}" transform="translate(${x.toFixed(1)} ${y}) scale(${k})"/>`; x += w * k + gap; }
  return [out, x - gap];
}

/** The wordmark, every letter its own element, so the title screen can take laws away from it: each has a solid face and a glass one. */
const ROWS = [['HEIST', 8, 26], ['LAWS', 202, 20]], WIDE = Math.max(...ROWS.map(([t, , gap]) => word(t, 8, 0, 128, gap)[1])) + 8, TALL = 338;
export function logo() {
  const [of, ow] = word('OF', 0, 0, 24, 8), mid = WIDE / 2 - ow / 2, y = 169, pc = (v, of_) => `${(v / of_ * 100).toFixed(2)}%`;
  const gem = (x, c) => `<path d="M${x} ${y - 7}l7 7l-7 7l-7 -7z" fill="${c}"/>`;
  let n = 0, letters = ''; for (const [text, top, gap] of ROWS) { let x = 8; for (const ch of text) {
    const [w, d] = GLYPH[ch], box = `viewBox="0 0 ${w} 100" fill="none"`; n++;
    letters += `<i style="left:${pc(x, WIDE)};top:${pc(top, TALL)};width:${pc(w * 1.28, WIDE)};height:${pc(128, TALL)};--x:${((n * 37) % 17) - 8}%;--y:${-9 - (n * 53) % 19}%;--r:${((n * 71) % 27) - 13}deg;--d:${(n * 29) % 40 * 10}ms">`
      + `<svg class="solid" ${box}><path d="${d}" stroke="url(#lg)" stroke-width="13"/><path d="${d}" stroke="#0a0c10" stroke-width="3.4"/></svg><svg class="glass" ${box}><path d="${d}" stroke="currentColor" stroke-width="1.6"/></svg></i>`; x += w * 1.28 + gap; } }
  return `<div class="logo" role="img" aria-label="Heist of Laws" style="aspect-ratio:${WIDE.toFixed(0)}/${TALL}"><svg class="of" viewBox="0 0 ${WIDE.toFixed(0)} ${TALL}" fill="none">
    <defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="100" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff6dc"/><stop offset=".55" stop-color="#ffd27a"/><stop offset="1" stop-color="#d98b3a"/></linearGradient></defs>
    <g transform="translate(${mid} ${y - 12})" stroke="#ffe6b0" stroke-width="9">${of}</g>
    <g stroke="#d9a65a" stroke-width="1.6"><path d="M8 ${y - 3}H${mid - 46}M8 ${y + 3}H${mid - 46}M${mid + ow + 46} ${y - 3}H${WIDE - 8}M${mid + ow + 46} ${y + 3}H${WIDE - 8}"/></g>
    ${gem(mid - 26, '#a66bff')}${gem(mid + ow + 26, '#43e0ff')}</svg>${letters}</div>`;
}
/** any of the words the house alphabet can spell */
export function deco(text, weight = 10) { const [p, w] = word(text, 4, 4, 40, 9); return `<svg class="deco" viewBox="0 0 ${(w + 4).toFixed(0)} 48" role="img" aria-label="${text}" fill="none" stroke="currentColor" stroke-width="${weight}">${p}</svg>`; }

const SIG = [
  '<circle cx="12" cy="7" r="3.4" fill="currentColor" stroke="none"/><path d="M12 12v9M8.4 17.4L12 21l3.6-3.6M3.5 8.5a9 4.2 0 0 0 4 3M20.5 8.5a9 4.2 0 0 1-4 3"/>', // gravity: a body, and down
  '<path d="M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5zM12 12l8.2-4.75M12 12v9.5M12 12L3.8 7.25"/>',                                                             // solidity: a block
  '<path d="M2 12c3-5 6.3-7 10-7s7 2 10 7c-3 5-6.3 7-10 7s-7-2-10-7z"/><circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/>',                        // sight: an eye
];
export const sigil = (law) => `<svg class="sig" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">${SIG[law]}</svg>`;
