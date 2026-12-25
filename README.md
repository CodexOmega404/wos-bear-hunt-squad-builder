# Bear Trap Squad Builder

A single page for Whiteout Survival players in State 2931 (AVG Alliance). Enter hero power and stars, and it builds the main rally and up to six joiner squads.

`index.html` holds everything, including the hero portraits. It needs no build step. Numbers people enter stay in their own browser.

## How squads are picked

1. Leaders are fixed by squad. A joiner leader needs the minimum stars (4 unless changed). If not, that squad stays empty and the hero joins the support heroes.
2. Each squad has one Infantry, one Lancer and one Marksman hero.
3. The open places go to the strongest free hero of each type, main rally first, then joiners in order. Equal powers follow the roster order.
4. Infantry and Lancer troops round up, and Marksman fills the rest of the march.

To add a hero, add a line to `ROSTER` and a portrait to `PORTRAITS` in `index.html`.

## Check

`node tools/check_squads.js` tests the squad logic with made-up numbers.
