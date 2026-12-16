'use strict';

/**
 * robots.txt minimal (grup `User-agent: *` dan grup EdulibBot, aturan Allow /
 * Disallow dengan prefix terpanjang menang). Dipakai untuk setiap URL yang
 * diambil bot, termasuk file unduhan. robots.txt yang tidak bisa diambil
 * (404) berarti tidak ada larangan; error lain berarti jangan ambil.
 */
function parseRobots(body, agent = 'edulibbot') {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!lastWasAgent) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (current && (key === 'allow' || key === 'disallow')) current.rules.push({ allow: key === 'allow', path: value });
    }
  }
  const mine = groups.filter(g => g.agents.some(a => a !== '*' && agent.includes(a)));
  const chosen = mine.length ? mine : groups.filter(g => g.agents.includes('*'));
  return chosen.flatMap(g => g.rules).filter(r => r.path);
}

function isAllowed(rules, pathWithQuery) {
  let best = null;
  for (const rule of rules) {
    const pattern = new RegExp('^' + rule.path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    if (!pattern.test(pathWithQuery)) continue;
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) best = rule;
  }
  return !best || best.allow;
}

function createRobots(client) {
  const cache = new Map();
  return async function allowed(url) {
    const { origin, pathname, search } = new URL(url);
    if (!cache.has(origin)) {
      cache.set(origin, client.text(`${origin}/robots.txt`)
        .then(body => parseRobots(body))
        .catch(err => (err.status >= 400 && err.status < 500 ? [] : [{ allow: false, path: '/' }])));
    }
    return isAllowed(await cache.get(origin), pathname + search);
  };
}

module.exports = { parseRobots, isAllowed, createRobots };
