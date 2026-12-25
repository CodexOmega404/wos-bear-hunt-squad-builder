#!/usr/bin/env node
/* Check the squad logic in index.html with made-up numbers.
   Usage: node tools/check_squads.js     Exit code 0 = passed. */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const code = html.slice(html.indexOf('/* SQUAD LOGIC START'), html.indexOf('/* SQUAD LOGIC END'));
const { ROSTER, DEFAULT_SETUP, buildSquads, troopCounts, parsePower, parseDecimal, parseList } =
  new Function(`${code}; return { ROSTER, DEFAULT_SETUP, buildSquads, troopCounts, parsePower, parseDecimal, parseList };`)();

const setup = change => ({ ...DEFAULT_SETUP, ...change });
const all = change => {
  const numbers = {};
  ROSTER.forEach((h, i) => { numbers[h.name] = { power: 1000 - i, star: 5 }; }); // roster order = strongest first
  return Object.assign(numbers, change);
};
const names = squad => (squad.reason ? squad.reason : squad.heroes.map(h => h.name).join(' '));
const tests = {
  'strongest support heroes go to the main rally first, then joiners in order'() {
    assert.deepStrictEqual(buildSquads(all(), setup()).squads.map(names), [
      'Mia Gatot Bradley', 'Jessie Edith Wayne', 'Jasser Wu Ming Sonya', 'Seo-yoon Hector Gordon',
      'Reina Ahmose Gwen', 'Hendrik Logan Renee', 'none'
    ]);
  },
  'a leader with too few stars becomes a support hero and its squad uses up no heroes'() {
    const { squads } = buildSquads(all({ Jessie: { power: 5000, star: 3.9 } }), setup());
    assert.deepStrictEqual(squads.map(names), [
      'Mia Gatot Bradley', 'stars', 'Jasser Edith Jessie', 'Seo-yoon Wu Ming Sonya',
      'Reina Hector Wayne', 'Hendrik Ahmose Gordon', 'none'
    ]);
  },
  'the main rally leader has no star minimum'() {
    assert.strictEqual(names(buildSquads(all({ Mia: { power: 1, star: 0 } }), setup()).squads[0]), 'Mia Gatot Bradley');
  },
  'a blank hero is never used, but a zero is'() {
    const only = { Mia: { power: 1, star: 5 }, Gatot: { power: null, star: 5 }, Bradley: { power: 0, star: 1 } };
    assert.deepStrictEqual(buildSquads(only, setup()).squads[0].heroes.map(h => h.name), ['Mia', null, 'Bradley']);
  },
  'equal powers follow roster order'() {
    const { squads } = buildSquads(all({ Gatot: { power: 7, star: 5 }, Edith: { power: 999, star: 5 }, Hector: { power: 999, star: 5 } }), setup());
    assert.strictEqual(squads[0].heroes[1].name, 'Edith');
    assert.strictEqual(squads[1].heroes[1].name, 'Hector');
  },
  'Jeronimo can be switched off'() {
    const numbers = all({ Jeronimo: { power: 9999, star: 5 } });
    assert.strictEqual(buildSquads(numbers, setup()).squads[0].heroes[1].name, 'Jeronimo');
    assert.strictEqual(buildSquads(numbers, setup({ useJeronimo: false })).squads[0].heroes[1].name, 'Gatot');
  },
  'no hero is ever used twice, and every squad has one hero of each type'() {
    for (let round = 0; round < 500; round += 1) {
      const numbers = {};
      ROSTER.forEach((h, i) => { if ((i * 7 + round) % 5) numbers[h.name] = { power: (i * 7919 * (round + 1)) % 1000, star: (i + round) % 6 }; });
      const used = buildSquads(numbers, setup()).squads.flatMap(s => s.heroes);
      const placed = used.map(h => h.name).filter(Boolean);
      assert.strictEqual(new Set(placed).size, placed.length);
      used.forEach(h => { if (h.name) assert.strictEqual(ROSTER.find(r => r.name === h.name).type, h.type); });
    }
  },
  'troop counts always add up to the march size'() {
    assert.deepStrictEqual(troopCounts(140000, setup()), { Infantry: 1400, Lancer: 1400, Marksman: 137200 });
    assert.deepStrictEqual(troopCounts(101, setup()), { Infantry: 2, Lancer: 2, Marksman: 97 });
    assert.deepStrictEqual(troopCounts(3, setup({ infantry: 5000, lancer: 5000 })), { Infantry: 2, Lancer: 1, Marksman: 0 });
  },
  'power and stars can be typed in common ways'() {
    [['1,234,567', 1234567], ['1.234.567', 1234567], ['1 234 567', 1234567], ['3.77M', 3770000], ['3,77m', 3770000], ['950k', 950000], ['0', 0], ['', null]]
      .forEach(([text, value]) => assert.strictEqual(parsePower(text), value, text));
    ['-5', 'abc', '1,2,3', '2000000000'].forEach(text => assert.ok(Number.isNaN(parsePower(text)), text));
    assert.strictEqual(parseDecimal('4,4', 5), 4.4);
    assert.ok(Number.isNaN(parseDecimal('6', 5)));
  },
  'lists pasted from the sheet, its CSV file and this page are read'() {
    const want = { Mia: { star: 5, power: 1234567 }, Jeronimo: { star: 1.2, power: 0 } };
    ['Mia\tLancer\t3\t5.0\t1,234,567\nGeronimo\tInfantry\t1\t1.2\t0',
      ',Mia,Lancer,3,5.0,"1,234,567",3,Main rally,OK\n,Geronimo,Infantry,1,1.2,0,28,Unassigned,OK',
      'Mia\t5\t1234567\nJeronimo\t1.2\t0'].forEach(text => assert.deepStrictEqual(parseList(text), { found: want, bad: [] }));
    assert.deepStrictEqual(parseList('Mia\t9\t5').bad, ['Mia']);
  }
};

let failed = 0;
Object.entries(tests).forEach(([name, run]) => {
  try { run(); console.log('ok  ', name); } catch (error) { failed += 1; console.log('FAIL', name, '\n', error.message); }
});
process.exit(failed ? 1 : 0);
