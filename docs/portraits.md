# Crew portraits

[简体中文](portraits.zh-CN.md) · [Flight guide](flight.md)

Open the Crew Room from the main menu or the Hangar. Ask Assault about the cherry, then select Repair and Salvage without changing the question. All three share the same Xingyu memory. Xing is the navigator. Browsing these conversations does not change your flight loadout or equipped preset.

## Art direction

The menu illustration shows the navigator and Xingyu in Assault mode on a break. A ringed planet outside the window connects the room to the flight scene. Clothing and small accessories distinguish the crew in close-up.

| Contact | Visual cues |
| --- | --- |
| Xingyu · Assault | Long pink hair, blue eyes, crossed gold pins and an ivory dress with gold buttons and layered sleeves |
| Xingyu · Repair | Long silver hair, lilac eyes, round glasses and a lavender qipao with floral embroidery |
| Xingyu · Salvage | A short blue bob, amber eyes and a loose blue jacket over one shoulder and a light dress |
| Xing · Navigator | An indigo bob, a blue star clip and a lavender overshirt |

In the Crew Room, Xingyu’s neutral Assault portrait blinks and glances toward the pointer. A short mouth animation plays as the portrait appears. Other expressions use their own artwork. Reduced motion disables the animation. The SVG overlay in `index.html` is aligned to the 512×512 neutral portrait. Check the eye and mouth positions when replacing it.

## Asset workflow

Illustrate one crew member at a sunlit window or one rival captain on the bridge. The six animal captains wear embroidered uniforms. Their portraits follow the story, independently of the ship designs. Use a square two-by-two sheet with equal, borderless cells. Keep the face, outfit and setting consistent. Show a listening expression and a smile across the top, then a serious look and an urgent call across the bottom. The three XINGYU presets wear a small gold star at the collar. Keep the navigator distinct.

Use fine colored lines and translucent washes. Let warm sunlight catch loose hair and the shoulders, keeping the eyes and mouth clear in a small radio portrait. Assault winks when she smiles. Repair tilts her head and laughs with her eyes closed. Salvage gives a soft smile.

Use the corresponding portrait as the identity reference. Check the result at the size of the radio card before exporting each cell as a 512 × 512 WebP. The menu uses a separate 736 × 414 illustration of Xingyu holding a cherry over the captain's cup while Xing laughs. Keep faces and the cherry near the middle vertically so the image still works on short screens.

`src/story/story-data.ts` maps `neutral`, `smile`, `serious` and `battle` to the portraits in `public/avatars/`. Resolve paths through `portraitPath()` when assigning images from game data. The Pages build runs under a repository subdirectory. The service worker caches the current portraits and the menu illustration. Earlier versions of Nova and XINGYU remain available online at their original URLs.

Run `npm run test:e2e -- tests/e2e/crew-quarters.spec.js --workers=1` to check the 16 portraits, topic selection and return to the ship preview. For the offline check, run `npm run build:pages` and then `node scripts/check-pages.mjs`.
