#!/usr/bin/env node
/* Check the squad logic in index.html with made-up numbers.
   Usage: node tools/check_squads.js     Exit code 0 = passed. */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const code = html.slice(html.indexOf('/* SQUAD LOGIC START'), html.indexOf('/* SQUAD LOGIC END'));
const { ROSTER, RATIOS, REFERENCE, DEFAULT_SETUP, buildSquads, troopCounts, parsePower, parseDecimal, parseList, matchName, makeCode, readCode, CODE_HEROES, nameProblem } =
  new Function(`${code}; return { ROSTER, RATIOS, REFERENCE, DEFAULT_SETUP, buildSquads, troopCounts, parsePower, parseDecimal, parseList, matchName, makeCode, readCode, CODE_HEROES, nameProblem };`)();

const setup = change => ({ ...DEFAULT_SETUP, mode: 'advanced', ...change });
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
  'basic mode ranks by stars, then newer generation, and ignores power'() {
    const numbers = all({ Gatot: { power: 9e6, star: 4 }, Edith: { power: null, star: 5 }, Bradley: { power: 9e6, star: null } });
    const { squads, bench } = buildSquads(numbers, setup({ mode: 'basic' }));
    assert.strictEqual(names(squads[0]), 'Mia Edith Wayne');
    assert.ok(!bench.includes('Bradley'));
    assert.strictEqual(squads.flatMap(s => s.heroes).some(h => h.name === 'Bradley'), false);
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
  'the reference has 7 squads, one hero of each type and nobody twice'() {
    assert.strictEqual(REFERENCE.length, 7);
    assert.strictEqual(new Set(REFERENCE.flat()).size, REFERENCE.flat().length);
    REFERENCE.filter(s => s.length).forEach(s => assert.deepStrictEqual(s.map(n => ROSTER.find(h => h.name === n).type).sort(), ['Infantry', 'Lancer', 'Marksman']));
  },
  'troop counts always add up to the march size'() {
    assert.deepStrictEqual(troopCounts(140000, setup()), { Infantry: 1400, Lancer: 1400, Marksman: 137200 });
    assert.deepStrictEqual(troopCounts(140000, setup(RATIOS.great)), { Infantry: 7000, Lancer: 7000, Marksman: 126000 });
    assert.deepStrictEqual(troopCounts(140000, setup(RATIOS.good)), { Infantry: 14000, Lancer: 14000, Marksman: 112000 });
    assert.deepStrictEqual(troopCounts(101, setup()), { Infantry: 2, Lancer: 2, Marksman: 97 });
    assert.deepStrictEqual(troopCounts(3, setup({ infantry: 5000, lancer: 5000 })), { Infantry: 2, Lancer: 1, Marksman: 0 });
  },
  'power and stars can be typed in common ways'() {
    [['1,234,567', 1234567], ['1.234.567', 1234567], ['1 234 567', 1234567], ['3.77M', 3770000], ['3,77m', 3770000], ['950k', 950000], ['١٬٢٣٤٬٥٦٧', 1234567], ['１２３', 123], ['0', 0], ['', null]]
      .forEach(([text, value]) => assert.strictEqual(parsePower(text), value, text));
    ['-5', 'abc', '1,2,3', '2000000000'].forEach(text => assert.ok(Number.isNaN(parsePower(text)), text));
    assert.strictEqual(parseDecimal('4,4', 5), 4.4);
    assert.ok(Number.isNaN(parseDecimal('6', 5)));
  },
  'lists in many layouts are read the same way'() {
    ['Mia\tLancer\t3\t5.0\t1,234,567\nGeronimo\tInfantry\t1\t1.2\t0',
      'Hero\tType\tGen\tStar Level\tPower\nMia\tLancer\t3\t5\t1,234,567\nJeronimo\tInfantry\t1\t1\t0',
      ',Mia,Lancer,3,5.0,"1,234,567",3,Main rally,OK\n,Geronimo,Infantry,1,1.2,0,28,Unassigned,OK',
      'Name,Power,Stars\nMia,1234567,5\nJeronimo,0,1',
      'Mia\t5\t1234567\nJeronimo\t1.2\t0', 'Mia 5 1,234,567\nJeronimo 1 0', 'Mia 1234567 5\nJeronimo 1 0', '5 1.234.567 mia\n1 0 JERONIMO',
      'Mia ★5 1234567\nJeronimo ★1 0', 'Mia ★★★★★ 1234567\nJeronimo ★☆☆☆☆ 0', 'Mia: 5 stars, power 1,234,567\nJeronimo - 1 star - 0',
      '1. Mia Lancer gen 3 5★ 1,234,567\nJeronimo 1 star 0'.replace('1. ', ''), 'Mia | 5 | 1234567\nJeronimo | 1 | 0', 'Mia;5;1.234.567\r\nJeronimo;1;0'
    ].forEach(text => {
      const { rows } = parseList(text);
      assert.deepStrictEqual(rows.map(r => [r.hero, r.star, r.power, r.unsure]), [['Mia', 5, 1234567, false], ['Jeronimo', 1, 0, false]], text);
    });
    assert.deepStrictEqual(parseList('Mia 4').rows.map(r => [r.star, r.power]), [[4, null]]);
    assert.deepStrictEqual(parseList('Mia 3.77M').rows.map(r => [r.star, r.power, r.unsure]), [[null, 3770000, false]]);
    assert.deepStrictEqual(parseList('My heroes\n\nMia 4').skipped, ['My heroes']);
  },
  'misspelled names find the right hero and are marked as corrected'() {
    [['Hendric', 'Hendrik'], ['hendrick', 'Hendrik'], ['Hendirk', 'Hendrik'], ['Seo yoon', 'Seo-yoon'], ['Seoyoon', 'Seo-yoon'], ['SEO-YUN', 'Seo-yoon'], ['wuming', 'Wu Ming'], ['Geronimo', 'Jeronimo'],
      ['Jeronymo', 'Jeronimo'], ['Jassar', 'Jasser'], ['Jesse', 'Jessie'], ['Bradly', 'Bradley'], ['Natalya', 'Natalia'], ['Renée', 'Renee'], ['Nora', 'Norah'], ['Alonzo', 'Alonso'], ['Phily', 'Philly'],
      ['헨드릭', 'Hendrik'], ['ヘンドリック', 'Hendrik'], ['無名', 'Wu Ming'], ['هيندريك', 'Hendrik']]
      .forEach(([typed, hero]) => assert.strictEqual(matchName(typed).hero, hero, typed));
    assert.strictEqual(matchName('Hendric').exact, false);
    ROSTER.forEach(({ name }) => {
      assert.deepStrictEqual(matchName(name.toUpperCase()), { hero: name, exact: true });
      if (name.length < 5) return;
      for (let i = 0; i < name.length; i += 1) { // any single missing, wrong or doubled letter: right hero or no hero, never another one
        [name.slice(0, i) + name.slice(i + 1), `${name.slice(0, i)}x${name.slice(i + 1)}`, name.slice(0, i) + name[i] + name.slice(i)].forEach(typo => {
          assert.ok([name, null].includes(matchName(typo).hero), `${typo} became ${matchName(typo).hero}`);
        });
      }
    });
  },
  'unclear names and numbers are left for the person to settle'() {
    ['Xavier', 'Bob', 'M', ''].forEach(typed => assert.strictEqual(matchName(typed).hero, null, typed));
    assert.strictEqual(matchName('Lyna').hero, 'Lynn');
    assert.strictEqual(parseList('Mia Gatot 5').rows[0].hero, null);
    ['Mia 9 1234567', 'Mia 9', 'Mia,5,123,456', 'Mia 5 4 1234567', 'Mia 5 12', 'Mia -5', 'Mia\tLancer\t3\t7\t1234567', 'Mia 5 99999999999']
      .forEach(text => assert.strictEqual(parseList(text).rows[0].unsure, true, text));
  },
  'a setup code gives back exactly the same setup'() {
    assert.deepStrictEqual([...CODE_HEROES].sort(), ROSTER.map(h => h.name).sort());
    assert.strictEqual(CODE_HEROES.slice(0, 28).join(), 'Hendrik,Sonya,Gatot,Bradley,Gordon,Edith,Wayne,Renee,Wu Ming,Gwen,Norah,Hector,Lynn,Reina,Ahmose,Greg,Mia,Logan,Alonso,Philly,Flint,Zinman,Molly,Natalia,Jeronimo,Seo-yoon,Jasser,Jessie');
    for (let round = 0; round < 300; round += 1) {
      const numbers = {};
      ROSTER.forEach((h, i) => {
        const n = (i * 7919 + round * 104729) % 9973;
        numbers[h.name] = { star: n % 6 || null, power: n % 4 ? (n * n * 97) % 1e9 : n % 8 ? 0 : null };
      });
      const mine = {
        name: ['XPRO Bear Squad', '곰 사냥 1팀', 'فريق الدب', 'Bear BT1-Team', 'x'][round % 5],
        numbers,
        setup: setup({ leaders: ['Jessie', '', 'Mia', 'Reina', 'Hendrik', 'Jeronimo', ''], minStar: round % 5 + 1, useJeronimo: round % 2 === 0, ownRatio: true, infantry: round, lancer: 10000 - round * 3, joinerCap: 1 + round * 33000, mainCap: round % 3 ? 1e7 : null })
      };
      const code = makeCode(mine);
      assert.match(code, /^BT1-[A-Za-z0-9]+$/);
      assert.deepStrictEqual(readCode(code), mine);
      assert.deepStrictEqual(readCode(`${mine.name}\n${code}\nOpen https://example.com/`), mine);
      assert.deepStrictEqual(readCode(`> ${code.slice(0, 50)}\n${code.slice(50, 90)} ${code.slice(90)}`), mine);
    }
  },
  'a basic mode code leaves the power levels out'() {
    const numbers = all();
    const read = readCode(makeCode({ name: 'a', numbers, setup: setup({ mode: 'basic' }) }));
    assert.ok(Object.values(read.numbers).every(n => n.power === null && n.star === 5));
  },
  'setup names with offensive words, links, contact details or odd signs are refused, also with common tricks'() {
    ['XPRO Bear Squad', 'Bear Trap 1', 'Team 2931', 'JP - 1', 'AVG Alliance #1', 'Mia & Hector', 'Dr. Bear', 'S.V.S. Team', 'Scunthorpe', 'Essex Bears', 'Dickson', 'Assassin Squad', 'Kill the Bear', '곰 사냥 1팀', '猎熊一队', '熊罠チーム', 'Ayı Takımı', 'فريق الدب', 'Équipe Ours', 'Bärenjäger', 'Mga Oso', ...ROSTER.map(h => h.name)]
      .forEach(name => assert.strictEqual(nameProblem(name), null, name));
    ['stupid', 's t u p i d', 'st up id', 'stuuupid', 'STUPID', '5tup1d', 'ѕtuріd', 'ｓｔｕｐｉｄ', 'you stupid bear', 'kill yourself', 'idiota', 'idiot', '笨蛋', '笨 蛋', '멍청이', 'デブ', 'غبي', 'الغبي', 'aptal', 'bodoh', 'cretino', 'gago', 'dummkopf', 'abruti']
      .forEach(name => assert.strictEqual(nameProblem(name), 'word', name));
    ['evil.com', 'evil . com', 'evil dot com', 'https evil', 'www evil', 'discord abc', '09171234567', '0917 123 4567'].forEach(name => assert.strictEqual(nameProblem(name), 'contact', name));
    ['http://evil', '<b>x', 'a@b', 'a_b', 'a\\b', '🖕', 'a\u202eb', 'a\u200bb', 'a*b', '"x"', '`x`', 'e\u0301\u0301\u0301\u0301\u0301'].forEach(name => assert.strictEqual(nameProblem(name), 'signs', name));
    const hostile = readCode(makeCode({ name: '<script>alert(1)</script>', numbers: all(), setup: setup() }));
    assert.deepStrictEqual([hostile.name, hostile.nameHidden, hostile.numbers.Hendrik.power], ['', true, 1000]);
  },
  'damaged, newer and hostile codes are refused or made harmless'() {
    const mine = { name: 'XPRO', numbers: all(), setup: setup() };
    const code = makeCode(mine);
    ['', 'hello', 'BT1', 'https://example.com'].forEach(text => assert.deepStrictEqual(readCode(text), { error: 'none' }, text));
    for (let i = 4; i < code.length; i += 1) {
      assert.deepStrictEqual(readCode(code.slice(0, i) + (code[i] === 'a' ? 'b' : 'a') + code.slice(i + 1)).error, 'damaged');
      if (i > 4) assert.deepStrictEqual(readCode(code.slice(0, i)).error, 'damaged');
    }
    assert.strictEqual(readCode(code.toLowerCase()).error, 'damaged');
    assert.strictEqual(readCode(code.replace('BT1', 'BT2')).error, 'newer');
    assert.strictEqual(readCode(`BT1-${'z'.repeat(100000)}`).error, 'damaged');
    assert.strictEqual(readCode(makeCode({ ...mine, name: `  a\u202eb\u200b\n\u0000c${'x'.repeat(50)}` })).name, `ab c${'x'.repeat(26)}`);
    [{ infantry: 9000, lancer: 9000 }, { minStar: 0 }, { minStar: 7 }, { joinerCap: 2e7 }, { joinerCap: 0 }, { mainCap: 0 }].forEach(change => {
      assert.strictEqual(readCode(makeCode({ ...mine, setup: setup(change) })).error, 'damaged', JSON.stringify(change));
    });
    assert.strictEqual(readCode(makeCode({ ...mine, numbers: all({ Mia: { star: 7, power: 1 } }) })).error, 'damaged');
  }
};

let failed = 0;
Object.entries(tests).forEach(([name, run]) => {
  try { run(); console.log('ok  ', name); } catch (error) { failed += 1; console.log('FAIL', name, '\n', error.message); }
});
process.exit(failed ? 1 : 0);
