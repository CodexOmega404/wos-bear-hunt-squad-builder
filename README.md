# Bear Trap Squad Builder

A single page for Whiteout Survival players in State 2931 (AVG Alliance). Enter hero power and stars, and it builds the main rally and up to six joiner squads.

`index.html` holds everything, including the hero portraits. It needs no build step. Numbers people enter stay in their own browser.

## How squads are picked

1. Leaders are fixed by squad. A joiner leader needs the minimum stars (4 unless changed). If not, the hero joins the support heroes. A squad without a leader sends troops only.
2. Each squad has one Infantry, one Lancer and one Marksman hero.
3. The open places go to the strongest free hero of each type, main rally first, then joiners in order. Equal powers follow the roster order.
4. Infantry and Lancer troops round up, and Marksman fills the rest of the march. Setup offers fixed ready-made ratios (`RATIOS`) or a custom one, which must total 100%.

Basic mode asks for stars only and ranks heroes by stars, then newer generation. That is an estimate. Advanced mode ranks by power.

## Reference squads

Until someone enters heroes, the Squads tab shows a labelled example: XPRO's squads for the Bear Trap 1 team. To change it, edit `REFERENCE` in `index.html`. It lists hero names only, never powers.

## Pasted lists

`parseList` reads one hero per line in almost any layout. `matchName` corrects small spelling mistakes and also knows some names in other languages (`ALIASES`). If two heroes are equally close it picks neither. The person checks every line before anything is saved.

## Setup codes

A code (`BT1-` plus letters and digits) holds a named setup: stars, leaders, star minimum and troop settings, plus power levels in Advanced mode. There is no server, so the code itself is the data. It is not encrypted. `makeCode` writes it and `readCode` checks it, and the person sees what is inside before it replaces anything.

A setup name comes from another person, so `nameProblem` checks it when a code is made and again when it is opened. It allows letters, numbers and simple punctuation, and refuses links, contact details and the words in `BLOCKED`. A refused name is hidden and the squads still load. No word list catches everything. Word sources: [List of Dirty, Naughty, Obscene, and Otherwise Bad Words](https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words) (CC BY 4.0, shortened and extended), glin-profanity (ISC) and indonesian-badwords (MIT).

The page's security policy (the `Content-Security-Policy` line) lets it load its fonts and nothing else.

Copied texts must fit one in-game chat message: 500 characters, 10 line breaks (the game drops the 11th), and only emojis the game has.

`CODE_HEROES` numbers the heroes. Add new heroes at the end and never reorder it, or old codes break.

## Languages

The 12 languages of the event guide are in `STRINGS`. The first visit asks for a language, unless the browser blocks saving. The choice is shared with the event guide. Hero names stay in English. The translations have not been reviewed by native speakers.

To add a hero, add a line to `ROSTER`, a portrait to `PORTRAITS` and the name at the end of `CODE_HEROES` in `index.html`. The portraits are game artwork that belongs to Century Games or its licensors.

## Check

- `node tools/check_squads.js` tests the squad logic and the list reading with made-up numbers.
- `node tools/check_page.js` opens the page in all 12 languages on three screen widths. It needs Playwright.
