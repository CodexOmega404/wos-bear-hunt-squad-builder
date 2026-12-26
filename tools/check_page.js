#!/usr/bin/env node
/* Open the page in a real browser in all 12 languages, on three screen widths, with made-up numbers.
   Usage: node tools/check_page.js [folder for screenshots]     Needs Playwright. Exit code 0 = passed. */
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');

const pageFile = path.join(__dirname, '..', 'index.html');
const shots = process.argv[2];
const LANGS = ['en', 'ko', 'zh', 'ja', 'es', 'pt', 'tr', 'ar', 'id', 'de', 'fr', 'it'];
const problems = [];
const html = fs.readFileSync(pageFile, 'utf8');
const logic = html.slice(html.indexOf('/* SQUAD LOGIC START'), html.indexOf('/* SQUAD LOGIC END'));
const { ROSTER, DEFAULT_SETUP, makeCode, readCode } = new Function(`${logic}; return { ROSTER, DEFAULT_SETUP, makeCode, readCode };`)();
const hostileCode = makeCode({ name: '<img onerror=hacked=1 src=evil>', numbers: Object.fromEntries(ROSTER.map(h => [h.name, { star: 5, power: 1000 }])), setup: DEFAULT_SETUP });
const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(fs.readFileSync(pageFile));
});

async function checkWidth(browser, base, width) {
  const context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: width < 700, isMobile: width < 700 });
  context.setDefaultTimeout(5000);
  await context.addInitScript(() => { document.execCommand = () => { window.copied = document.activeElement.value; return true; }; });
  const page = await context.newPage();
  page.on('pageerror', error => problems.push(`${width}px: ${error.message}`));
  await page.goto(base);
  await page.evaluate(() => document.fonts.ready);
  if (!await page.isVisible('#lang-body')) problems.push(`${width}px: a first-time visitor is not asked for a language`);
  if (shots) await page.screenshot({ path: path.join(shots, `first-${width}.png`) });
  await page.click('#modal-ok');
  let expected = null;
  for (const lang of LANGS) {
    const where = `${lang} ${width}px`;
    const look = async view => {
      const bad = await page.evaluate(() => {
        const out = [];
        const hit = document.body.innerText.match(/github|undefined|\[object|NaN|\{[a-z]\}/);
        if (hit) out.push(`shows "${hit[0]}"`);
        if (document.documentElement.scrollWidth > window.innerWidth) out.push('page is wider than the screen');
        document.querySelectorAll('button, .type, .pill-badge, .slot-tag, .trio b, .hero-id, .card-title, .leader-btn b, .ratio-btn b, .apply-hero, #modal-title, #setup-name, #share-name, .ratio-btn small, .pick b, .pick small, .review-row input, .power-box input, dd').forEach(el => {
          if (el.offsetParent && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') out.push(`text cut off: ${(el.value || el.textContent).trim().slice(0, 40)}`);
        });
        [...document.querySelectorAll('.hero-row, .review-edit')].filter(el => el.offsetParent).forEach(row => {
          const parts = [...row.children].filter(el => el.offsetParent).map(el => el.getBoundingClientRect());
          parts.forEach((a, i) => parts.slice(i + 1).forEach(b => {
            if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push('hero row parts overlap');
          }));
        });
        return [...new Set(out)];
      });
      bad.forEach(b => problems.push(`${where} ${view}: ${b}`));
      if (shots) await page.screenshot({ path: path.join(shots, `${lang}-${width}-${view}.png`), fullPage: true });
    };
    const tab = name => page.click(`${width < 720 ? '.mobile-tabs' : '.desktop-tabs'} [data-tab="${name}"]`);

    await page.click('#open-lang');
    await page.click(`[data-lang="${lang}"]`);
    if (await page.evaluate(() => document.documentElement.lang) !== lang) problems.push(`${where}: language did not change`);
    await tab('heroes');
    await page.click('#open-clear');
    await page.click('#modal-ok');
    await tab('squads');
    /* Nothing entered: the labelled reference shows, and "My squads" says what to do */
    if (!await page.isVisible('#reference-note') || await page.isVisible('#copy-squads')) problems.push(`${where}: reference squads are not shown or not labelled`);
    if (await page.locator('.squad .pill-badge.amber').count() !== 7) problems.push(`${where}: a reference squad has no label`);
    await look('reference');
    await page.click('[data-view="mine"]');
    if (!await page.isVisible('#squads-empty') || await page.isVisible('#reference-note')) problems.push(`${where}: no empty message`);
    await look('empty');

    /* Basic: every hero at 4 stars except Jessie, who then cannot lead */
    await tab('heroes');
    await page.click('[data-mode="basic"]');
    await page.evaluate(() => document.querySelectorAll('.hero-row .star-pick').forEach((el, i, list) => el.children[i === list.length - 1 ? 2 : 3].click()));
    await look('basic');
    await tab('squads');
    if (!await page.isVisible('#estimate-note')) problems.push(`${where}: no estimate note`);
    await look('basic-squads');

    /* Advanced: type a power, let the page format it for this language, then check that it reads its own format */
    await tab('heroes');
    await page.click('[data-mode="advanced"]');
    await page.evaluate(() => document.querySelectorAll('.power-box input').forEach((el, i) => {
      el.value = String(1234567 - i * 1000);
      ['input', 'blur', 'input'].forEach(type => el.dispatchEvent(new Event(type)));
    }));
    if (await page.getAttribute('#power-0', 'aria-invalid') === 'true') problems.push(`${where}: own number format not understood`);
    await look('advanced');
    await tab('squads');
    if (await page.isVisible('#estimate-note')) problems.push(`${where}: estimate note in advanced mode`);
    const names = await page.$$eval('.trio b', list => list.map(b => b.textContent).join());
    if (expected === null) expected = names;
    if (names !== expected) problems.push(`${where}: squads differ from the first language`);
    if (await page.isVisible('#reference-note')) problems.push(`${where}: reference still shown after entering heroes`);
    if (await page.locator('.squad.empty .troops dd').count() !== 6) problems.push(`${where}: a squad without heroes has no troop numbers`);
    await look('squads');
    await tab('setup');
    /* Ready-made ratios are locked. Build-Your-Own opens all three boxes, and only a total of 100% is used */
    const ratio = () => page.evaluate(() => {
      const { infantry, lancer } = JSON.parse(localStorage.getItem('wos_bear_trap_squads_v1')).setup;
      const boxes = ['pct-inf', 'pct-lan', 'pct-mar'].map(id => document.getElementById(id));
      return `${document.querySelector('.ratio-btn.active').dataset.ratio} ${infantry} ${lancer} ${boxes.map(b => (b.readOnly ? 'locked' : 'open')).join(' ')}`;
    });
    const expectRatio = async want => { const got = await ratio(); if (got !== want) problems.push(`${where}: ratio is ${got}, not ${want}`); };
    await expectRatio('best 100 100 locked locked locked');
    await page.click('[data-ratio="great"]');
    await expectRatio('great 500 500 locked locked locked');
    await page.click('[data-ratio="good"]');
    await expectRatio('good 1000 1000 locked locked locked');
    await look('ratios');
    await page.click('[data-ratio="own"]');
    await expectRatio('own 1000 1000 open open open');
    await page.fill('#pct-inf', '3');
    await page.fill('#pct-lan', '7.5');
    await expectRatio('own 1000 1000 open open open'); // 3 + 7.5 + 80 is not 100, so the last good ratio stays
    if (await page.locator('#ratio-total.error').count() !== 1) problems.push(`${where}: no error for a wrong total`);
    await look('setup');
    await page.fill('#pct-mar', '89.5');
    await expectRatio('own 300 750 open open open');
    if (await page.locator('#ratio-total.error').count()) problems.push(`${where}: error on a total of 100%`);
    await page.fill('#pct-inf', '');
    if (!await page.isVisible('#setup-error')) problems.push(`${where}: no error for an empty percentage`);
    await page.click('[data-ratio="best"]');
    await expectRatio('best 100 100 locked locked locked');
    if (await page.isVisible('#setup-error') || await page.isVisible('#ratio-total')) problems.push(`${where}: old error stays after picking a ready-made ratio`);
    await page.click('#reset-setup');
    await tab('heroes');

    /* A messy list: one good line, one misspelled, one repeated, one unknown, one with too many stars, one without numbers */
    await page.click('#open-import');
    await page.click('#modal-ok');
    if (!await page.isVisible('#import-error')) problems.push(`${where}: no message for an empty list`);
    await look('import');
    await page.fill('#import-text', 'My list\nMia 5 2222222\nHendric 4 3333333\nMia 3\nXavier 5 4444444\nGatot 9 5555555');
    await page.click('#modal-ok');
    const badges = await page.$$eval('.review-row', rows => rows.map(r => r.className.split(' ')[1]).join());
    if (badges !== 'red,amber,red,red,red') problems.push(`${where}: list check shows ${badges}`);
    await look('review');
    await page.click('#modal-ok');
    if (!await page.isVisible('#review-error')) problems.push(`${where}: saved a list with open questions`);
    await page.selectOption('[data-row="2"] select', 'skip');
    await page.selectOption('[data-row="3"] select', 'Sonya');
    await page.click('[data-row="4"] [data-star="2"]');
    await page.click('#modal-ok');
    if (await page.isVisible('#modal')) problems.push(`${where}: a corrected list was not saved`);
    const saved = await page.evaluate(() => { const n = JSON.parse(localStorage.getItem('wos_bear_trap_squads_v1')).numbers; return ['Mia', 'Hendrik', 'Sonya', 'Gatot', 'Edith'].map(h => `${n[h].star}:${n[h].power}`).join(' '); });
    if (saved !== '5:2222222 4:3333333 5:4444444 2:5555555 4:1229567') problems.push(`${where}: saved ${saved}`);

    /* Setup codes: make one, clear everything, then get it all back after a look at what is inside */
    await tab('squads');
    const squadsShown = () => page.$$eval('.trio b', list => list.map(b => b.textContent).join());
    const before = await squadsShown();
    await page.click('#copy-squads');
    const squadText = await page.evaluate(() => window.copied);
    await page.click('#tab-squads [data-open="share"]');
    if (!await page.isDisabled('#modal-ok')) problems.push(`${where}: a code without a name`);
    for (const bad of ['<b>XPRO</b>', 'visit evil.com', 'n4z1']) {
      await page.fill('#share-name', bad);
      if (!await page.isDisabled('#modal-ok') || await page.inputValue('#share-code') || !await page.isVisible('#share-error')) problems.push(`${where}: the name ${bad} gets a code`);
    }
    await look('name-refused');
    await page.fill('#share-name', 'XPRO Bear Squad');
    const code = await page.inputValue('#share-code');
    await look('share');
    /* Copied texts have to fit one in-game chat message: 500 characters, 10 line breaks (the game drops the 11th) and no emoji the game lacks */
    await page.click('#copy-invite');
    const invite = await page.evaluate(() => window.copied);
    if (readCode(invite).name !== 'XPRO Bear Squad' || readCode(invite.replace(/\n/g, '')).name !== 'XPRO Bear Squad') problems.push(`${where}: the code message breaks when the chat drops its line breaks`);
    [['squads', squadText], ['code message', invite]].forEach(([what, text]) => {
      if (!text || text.length > 500 || text.split('\n').length > 11 || /\p{Extended_Pictographic}/u.test(text)) problems.push(`${where}: the copied ${what} does not fit the game chat`);
    });
    await page.click('#modal-x');
    await tab('heroes');
    await page.click('#open-clear');
    await page.click('#modal-ok');
    await tab('squads');
    if (!await page.isDisabled('#tab-squads [data-open="share"]')) problems.push(`${where}: an empty setup can be shared`);
    await page.click('#tab-squads [data-open="code"]');
    await page.fill('#code-text', code.slice(0, -3));
    await page.click('#modal-ok');
    if (!await page.isVisible('#code-error')) problems.push(`${where}: a cut-off code gives no error`);
    await look('code');
    await page.fill('#code-text', `hi ${code} bye`);
    await page.click('#modal-ok');
    if (await page.textContent('#modal-title') !== 'XPRO Bear Squad') problems.push(`${where}: setup name is wrong before use`);
    if (await page.isVisible('#squads-empty') || !await page.isVisible('#reference-note')) problems.push(`${where}: the code was used before the yes`);
    await look('apply');
    await page.click('#modal-ok');
    if (await squadsShown() !== before) problems.push(`${where}: squads differ after using the code`);
    if (await page.textContent('#setup-name') !== 'XPRO Bear Squad' || !await page.isVisible('#setup-name')) problems.push(`${where}: setup name is not shown`);
    if (!await page.isVisible('#setup-name-from')) problems.push(`${where}: nothing says who wrote the name`);
    await look('named');

    /* A code built without this page, with a name that is not allowed: the name is hidden and the squads still load */
    await page.click('#tab-squads [data-open="code"]');
    await page.fill('#code-text', hostileCode);
    await page.click('#modal-ok');
    if (/evil|script/i.test(await page.innerText('#modal')) || !await page.isVisible('#apply-name-note')) problems.push(`${where}: a hostile name is shown`);
    await look('name-hidden');
    await page.click('#modal-ok');
    if (await page.isVisible('#setup-name') || await page.evaluate(() => window.hacked)) problems.push(`${where}: a hostile name survives`);

    /* Leaders: picking one who already leads swaps the two squads */
    await tab('setup');
    await page.click('#leader-0');
    await look('leaders');
    await page.click('[data-hero="Jessie"]');
    const lead = await page.$$eval('.leader-btn b', list => list.slice(0, 2).map(b => b.textContent).join());
    if (lead !== 'Jessie,Mia') problems.push(`${where}: leaders are ${lead}`);
    await page.click('#reset-setup');
  }
  await context.close();
}

/* The language popup: first visit only, in the browser's language, and never where saving is blocked */
async function checkFirstVisit(browser, base) {
  const asked = page => page.isVisible('#lang-body');
  const say = (ok, text) => { if (!ok) problems.push(`first visit: ${text}`); };
  for (const [locale, code] of [['ko-KR', 'ko'], ['ar-EG', 'ar'], ['nl-NL', 'en']]) {
    const context = await browser.newContext({ locale });
    const page = await context.newPage();
    await page.goto(base);
    say(await asked(page) && await page.getAttribute('.lang-option-card.active', 'data-lang') === code, `${locale} does not preselect ${code}`);
    await page.reload();
    say(await asked(page), `${locale} is not asked again after leaving without an answer`);
    if (code === 'ko') await page.click('[data-lang="fr"]'); else if (code === 'ar') await page.keyboard.press('Escape'); else await page.click('#modal-ok');
    say(!await asked(page), `${locale} popup stays open`);
    await page.reload();
    say(!await asked(page), `${locale} is asked again after answering`);
    say(await page.evaluate(() => document.documentElement.lang) === (code === 'ko' ? 'fr' : code), `${locale} choice is lost`);
    await context.close();
  }
  const context = await browser.newContext();
  await context.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }));
  const page = await context.newPage();
  page.on('pageerror', error => problems.push(`saving blocked: ${error.message}`));
  await page.goto(base);
  say(!await asked(page), 'asked although saving is blocked');
  await page.click('#open-lang');
  await page.click('[data-lang="de"]');
  say(await page.evaluate(() => document.documentElement.lang) === 'de', 'language button fails when saving is blocked');
  await context.close();
}

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  await Promise.all([...[320, 390, 1200].map(width => checkWidth(browser, base, width)), checkFirstVisit(browser, base)]);
  await browser.close();
  server.close();
  problems.slice(0, 40).forEach(p => console.log('PROBLEM:', p));
  console.log(`${LANGS.length} languages on 3 screen widths: ${problems.length} problems`);
  process.exit(problems.length ? 1 : 0);
})().catch(error => { console.error(error); process.exit(1); });
