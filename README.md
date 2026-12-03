# Aurum Cafe: the walk

A scroll-driven 3D walk down an HSR Layout street at dusk. Every shop is good at one thing; Aurum Cafe is good at everything.

- `index.html`: page, food-digit loader, scroll stages, verdict cards
- `world.js`: the three.js world (street, shops, camera walk), three.js r158 from jsDelivr
- `street/`: Poly Haven assets converted for the web (CC0); `fonts/`: Cormorant Garamond, Cinzel (OFL), Inter
- `tools/`: converters (glTF to packed JSON, texture maps, HDR to RGBE JSON) and the screenshot harness

Static site: open with any static server, or GitHub Pages from the repository root.

Progress
- Step 1: loader, welcome, street, stop 1 (Bun Kumar Burgers).
- Step 2: stops 2 to 5 (Steamy Sharma's momos, Wrapunzel Rolls cart, Kettle Kaka chai tapri, Noodle Nawab wok cart), dusk into night along the walk, steam and flames, a pool of four shop lights that follows the walker.
- Step 3: Aurum. Title reveal over the forecourt; the order ticket fills as every dish lands on the table; the camera pulls back to the happy customer.
- Step 4: people. Shopkeeper and customer at every stop, their conversation in speech bubbles over their heads; people walking both ways down the street; EZ-Tree street trees (as in the portfolio); kerb flicker and sign-blocking balconies fixed. Aurum rebuilt from photos of the real cafe: black building, the real lit sign, striped awning with festoon bulbs, lattice glass bay, outdoor counter with steamers; inside, white walls with gold pinstripes, arched palm and flower murals, amber sconces, the black fluted counter with the menu lightboxes standing on it, staff in Aurum polos.
- Next: owner video, testimonials, the falling-fries footer.

Menu lightboxes (on the counter): put seven A3 portrait images in `street/` (e.g. `menu_1.jpg` … `menu_7.jpg`) and list them in `MENUS` near the end of `world.js`.

QA screenshots: `THREE=/path/to/three.js-r158 python3 tools/shoot.py out/ name:1440x900:snap&p=0.82` (`p` is the scroll position, 0 to 1).
