const SIGILS = Object.freeze({
  剑宗: `<path d="M80 13 96 53 80 96 64 53Z" class="blade"/><path d="M59 49h42M80 96v12M72 106h16" class="stroke"/>`,
  唐门: `<path d="M46 95c4-26 8-48 21-74m13 78c3-29 1-52 9-78m8 75c8-24 18-40 33-56" class="bamboo"/><path d="M60 51h20m-16-14 17 7m8 10 18-8m-14-12 17 6m6 11 15-1" class="stroke"/><circle cx="70" cy="89" r="3" class="drop"/><circle cx="116" cy="83" r="2" class="drop"/>`,
  药王谷: `<path d="M80 92c-31-12-34-47 0-73 34 26 31 61 0 73Z" class="leaf"/><path d="M80 91c0-25 0-45 0-65m0 40C67 54 61 47 57 38m23 17c10-11 16-18 22-25" class="stroke"/><circle cx="80" cy="96" r="4" class="drop"/>`,
  中立: `<path d="M80 17 103 29v28c0 20-9 33-23 45C66 90 57 77 57 57V29Z" class="seal"/><path d="M69 51h22M69 62h22M69 73h15" class="stroke"/>`,
});

const STANCE_COLORS = Object.freeze({ 攻: '#c85d48', 守: '#7fa8c3', 游: '#55b6a4' });

export function createCardArt(card) {
  const color = STANCE_COLORS[card.stance] ?? '#c9a35a';
  return `<svg class="card-art" viewBox="0 0 160 120" aria-hidden="true" focusable="false" style="--stance-color:${color}">
    <defs>
      <linearGradient id="foil-${card.id}" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="${color}" stop-opacity=".52"/><stop offset="1" stop-color="#13231c" stop-opacity=".08"/>
      </linearGradient>
      <radialGradient id="aura-${card.id}">
        <stop stop-color="${color}" stop-opacity=".25"/><stop offset="1" stop-color="${color}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <path d="M0 0h160v120H0z" fill="url(#foil-${card.id})"/>
    <circle cx="80" cy="60" r="53" fill="url(#aura-${card.id})"/>
    <path d="M80 7 132 34v52l-52 27-52-27V34Z" fill="none" stroke="${color}" stroke-opacity=".35"/>
    <g class="sigil ${card.faction === '剑宗' ? 'sword' : card.faction === '唐门' ? 'tang' : card.faction === '药王谷' ? 'medicine' : 'neutral'}">${SIGILS[card.faction] ?? SIGILS.中立}</g>
    <circle cx="80" cy="60" r="47" fill="none" stroke="${color}" stroke-opacity=".22" stroke-dasharray="2 7"/>
    <path d="M15 108h20m90 0h20" stroke="${color}" stroke-opacity=".42"/>
    <text x="80" y="115" text-anchor="middle" fill="${color}" fill-opacity=".8" font-size="7" letter-spacing="3">${card.faction}</text>
  </svg>`;
}
