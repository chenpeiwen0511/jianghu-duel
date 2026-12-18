import { CARD_BY_ID } from './cards.js';

const otherSide = (side) => (side === 'player' ? 'enemy' : 'player');

function box(element) {
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

function unitElement(unitId) {
  return unitId && unitId !== 'hero'
    ? document.querySelector(`[data-unit="${unitId}"]`)
    : null;
}

function heroElement(side) {
  return document.querySelector(`.duelist.${side === 'enemy' ? 'opponent' : 'player'}`);
}

function captureEvent(event) {
  const targetSide = event.targetId === 'enemyHero' ? otherSide(event.side) : null;
  const target = event.targetId && event.targetId !== 'enemyHero'
    ? unitElement(event.targetId)
    : targetSide ? heroElement(targetSide) : null;
  const source = event.attackerId === 'hero'
    ? heroElement(event.side)
    : event.attackerId ? unitElement(event.attackerId) : null;
  const card = event.instanceId ? document.querySelector(`[data-card="${event.instanceId}"]`) : null;
  const affected = event.type === 'heroDamage' || event.type === 'heal' || event.unitId === 'hero'
    ? heroElement(event.side)
    : unitElement(event.unitId);
  return { source: box(card || source), target: box(target), affected: box(affected) };
}

const center = (rect) => rect
  ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  : { x: window.innerWidth / 2, y: window.innerHeight / 2 };

export function createEffects(audio) {
  const layer = document.getElementById('fx-layer');

  function add(className, point, content = '') {
    const element = document.createElement('span');
    element.className = `fx ${className}`;
    element.style.left = `${point.x}px`;
    element.style.top = `${point.y}px`;
    if (content) element.textContent = content;
    layer.append(element);
    window.setTimeout(() => element.remove(), 1500);
    return element;
  }

  function impact(rect, amount, unit = false) {
    const point = center(rect);
    if (amount > 0) add('damage-number', point, `-${amount}`);
    const target = unit ? unitElementFromRect(rect) : null;
    target?.classList.add('impact-hit');
    window.setTimeout(() => target?.classList.remove('impact-hit'), 420);
    document.querySelector('.arena')?.classList.add('impact-shake');
    window.setTimeout(() => document.querySelector('.arena')?.classList.remove('impact-shake'), 380);
  }

  function unitElementFromRect(rect) {
    if (!rect) return null;
    return [...document.querySelectorAll('[data-unit]')].find((element) => {
      const current = box(element);
      return current && Math.abs(current.left - rect.left) < 1 && Math.abs(current.top - rect.top) < 1;
    }) ?? null;
  }

  function slash(rect) {
    const point = center(rect);
    add('sword-slash', point);
    document.querySelector('.arena')?.classList.add('impact-shake');
    window.setTimeout(() => document.querySelector('.arena')?.classList.remove('impact-shake'), 380);
  }

  function shards(rect) {
    const point = center(rect);
    for (let index = 0; index < 9; index += 1) {
      const shard = add('armor-shard', point);
      shard.style.setProperty('--flight', `${Math.cos(index * 0.7) * (35 + (index % 3) * 18)}px`);
      shard.style.setProperty('--rise', `${-18 - (index % 4) * 16}px`);
      shard.style.setProperty('--tilt', `${index * 47}deg`);
    }
  }

  function poison(rect) {
    const point = center(rect);
    add('poison-cloud', point);
    add('poison-stack', { x: point.x + 22, y: point.y - 17 }, '毒');
  }

  function seal(rect) {
    const point = center(rect);
    add('seal-sparks', point);
    add('seal-chain', point);
    add('seal-mark', { x: point.x, y: point.y - 24 }, '穴');
  }

  function healing(rect) {
    const point = center(rect);
    for (let index = 0; index < 12; index += 1) {
      const mote = add('healing-mote', {
        x: point.x + Math.cos(index * 2.4) * (12 + index * 2),
        y: point.y + 10 + (index % 4) * 4,
      });
      mote.style.setProperty('--lift', `${-34 - (index % 5) * 13}px`);
      mote.style.setProperty('--delay', `${(index % 4) * 55}ms`);
    }
  }

  function lunge(source, target) {
    if (!source || !target) return;
    const start = center(source);
    const end = center(target);
    const actor = add('attack-lunge', start, '✦');
    actor.style.setProperty('--dx', `${end.x - start.x}px`);
    actor.style.setProperty('--dy', `${end.y - start.y}px`);
  }

  function ultimate(faction) {
    const curtain = document.createElement('div');
    curtain.className = 'ultimate-curtain';
    const title = document.createElement('strong');
    title.textContent = `${faction}绝学`;
    const subtitle = document.createElement('small');
    subtitle.textContent = faction === '剑宗' ? 'SWORD SCHOOL ART'
      : faction === '唐门' ? 'TANGMEN ART' : 'MEDICINE VALLEY ART';
    curtain.append(title, subtitle);
    for (let index = 0; index < 18; index += 1) {
      const particle = document.createElement('i');
      particle.className = 'ultimate-particle';
      particle.style.left = `${5 + Math.random() * 90}%`;
      particle.style.top = `${15 + Math.random() * 72}%`;
      particle.style.setProperty('--delay', `${Math.random() * 420}ms`);
      curtain.append(particle);
    }
    layer.append(curtain);
    window.setTimeout(() => curtain.remove(), 2450);
  }

  function playEvent(event, geometry) {
    const affected = geometry.affected ?? geometry.target;
    if (event.type === 'cardPlayed') {
      audio.play('play');
      const card = CARD_BY_ID.get(event.cardId);
      if (!card) return;
      const target = geometry.target ?? box(event.targetId === 'enemyHero'
        ? heroElement('enemy')
        : document.getElementById(event.side === 'player' ? 'enemy-field' : 'player-field'));
      if (card.ability?.kind === 'damageEnemy') slash(target);
      if (card.keywords.includes('破甲')) shards(target);
      return;
    }
    if (event.type === 'attack') {
      audio.play('attack');
      lunge(geometry.source, geometry.target ?? box(heroElement(otherSide(event.side))));
      return;
    }
    if (event.type === 'unitDamage' || event.type === 'heroDamage') {
      audio.play('damage');
      impact(affected, event.amount, event.type === 'unitDamage');
      return;
    }
    if (event.type === 'death') {
      audio.play('death');
      const point = center(geometry.affected);
      for (let index = 0; index < 11; index += 1) {
        const mote = add('death-fragment', point);
        mote.style.setProperty('--flight', `${Math.cos(index * 0.57) * (24 + (index % 3) * 17)}px`);
        mote.style.setProperty('--rise', `${Math.sin(index * 0.57) * 34}px`);
        mote.style.setProperty('--tilt', `${index * 61}deg`);
      }
      return;
    }
    if (event.type === 'poison') {
      audio.play('damage');
      poison(affected);
      return;
    }
    if (event.type === 'seal') {
      audio.play('play');
      seal(affected);
      return;
    }
    if (event.type === 'heal') {
      healing(heroElement(event.side) ? box(heroElement(event.side)) : affected);
      return;
    }
    if (event.type === 'draw') {
      audio.play('draw');
      return;
    }
    if (event.type === 'combo') {
      audio.play('combo');
      return;
    }
    if (event.type === 'ultimate') {
      audio.play('ultimate');
      ultimate(event.faction);
      return;
    }
    if (event.type === 'victory') audio.play('victory');
    if (event.type === 'defeat') audio.play('defeat');
    if (event.type === 'drawGame') audio.play('damage');
  }

  return {
    capture(events) {
      return events.map((event) => captureEvent(event));
    },
    play(events, positions) {
      events.forEach((event, index) => {
        window.setTimeout(() => playEvent(event, positions[index] ?? {}), index * 32);
      });
    },
  };
}
