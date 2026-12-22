# Crew portraits

[简体中文](portraits.zh-CN.md) · [Flight guide](flight.md)

Open the Crew Room from the main menu or the Hangar. Ask Assault about the cherry, then select Repair and Salvage without changing the question. All three share the same Xingyu memory. Xing is the navigator. Browsing these conversations does not change your flight loadout or equipped preset.

## Art direction

The menu illustration shows the navigator and Xingyu in Assault mode on a break. A ringed planet outside the window connects the room to the flight scene. Clothing and small accessories distinguish the crew in close-up.

| Contact | Visual cues |
| --- | --- |
| Xingyu · Assault | Low champagne pigtails with peach bows, red feather clips and a lavender cardigan with embroidered cherries |
| Xingyu · Repair | A loose silver mint braid, a small cluster of white flowers and a sage shirt |
| Xingyu · Salvage | A dark bob, two small recovery sensors and a charcoal hoodie with orange lining |
| Xing · Navigator | An indigo bob, a blue star clip and a casual blue shirt |

## Asset workflow

The character brief for the built-in image generator was to illustrate one adult character in an everyday room. Use a square two-by-two sheet with equal, borderless cells. Keep the face, outfit and setting consistent. Show a listening expression and a smile across the top, then a serious look and an urgent call across the bottom. The three XINGYU presets share violet eyes and a star pendant. Keep the navigator distinct.

Use the corresponding portrait as the identity reference. Check the result at the size of the radio card before exporting each cell as a 512 × 512 WebP. The menu uses a separate 736 × 414 illustration of Xingyu holding a cherry over the captain's cup while Xing laughs. Keep faces and the cherry near the middle vertically so the image still works on short screens.

`src/story-data.ts` maps `neutral`, `smile`, `serious` and `battle` to the portraits in `public/avatars/`. Resolve paths through `portraitPath()` when assigning images from game data. The Pages build runs under a repository subdirectory. The service worker caches the current portraits and the menu illustration. Earlier versions of Nova and XINGYU remain available online at their original URLs.

Run `npx playwright test tests/e2e/crew-quarters.spec.js --workers=1` to check the 16 portraits, topic selection and return to the ship preview. For the offline check, run `npm run build:pages` and then `node scripts/check-pages.mjs`.
