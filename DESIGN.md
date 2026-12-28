# Design

**What it is:** a decision support system for Integrated Urban Water Management (IUWM) in Dehradun. It helps find better uses for rain and water: groundwater recharge, rainwater harvesting, parks and open grounds that can soak up heavy rain, and flood safety.

**Who reads it:** people who are not GIS users, often on an office laptop, sometimes on a phone.

**One idea:** the panel reads like a data sheet. Title, source line, key figures, ranked values. The map shows the same values.

## Rules
- Labels name the data. No advice, instructions or persuasion in the interface: "Open, slope up to 3°", not "look here first".
- Every value has a unit. Lists align values on the right and show a bar for comparison.
- Method, accuracy and limits sit in one "Method and limits" drop-down per panel. They are never removed.
- Strong colour belongs to data. The interface stays navy, white and grey.
- No sample or invented figures. A gap is written as a gap.
- Text is 13 px or larger (12 px in the section bar), main controls 44 px high. Meaning never rests on colour alone.
- One icon set: 24 px grid, line only.

## Colour (tokens in `css/app.css`)
The site opens in the light look. The switch at the top right slides to the dark look on every page (`js/theme.js`); the choice is kept in the browser.

| Token | Light | Dark | Use |
|---|---|---|---|
| ground | `#f7f8fa` | neutral near black | page and empty map |
| pick | near black | `#f4f4f5` | selected tab, switch, main button |
| focus | `#1f6fd6` | `#6fb3ff` | keyboard focus ring |

Blue is the one accent: the dot after the title, the scroll handle, the water bar. No orange lines in the interface; orange is kept for data.

Data scales go from light to dark so they read in greyscale and with colour-blind vision:
- Water signal: `#ffe29a #fdae4b #e0600f #8a1c06`
- Flood depth: `#7ec8ff #4096ff #245cf5 #3828d6 #6816be`, buildings in water `#ff9d4d`
- Recharge ground: dark green is best, light green next, `#d9d4e6` grey for built up, brown for steep, blue for the river strip
- Height above stream: dark blue is lowest, because low ground is what matters

## Type
Outfit for English, thin and large for key figures, with Noto Sans behind it for Hindi. Decimals are drawn lighter than the whole number. Areas are in km².

## Layout
- Laptop: sections across the top, cards at the left, the map across the rest with its title and two chips on it, the map key in the lower right corner. The layer panel opens at the right from the layers button.
- The cards scroll in a dark groove with a blue handle. Back to top appears after scrolling.
- A row in the layer panel shows only the layer and its switch. Its name opens the details: what it shows, its source and its transparency slider. One layer is open at a time. Surfaces start at 30%, overlays at 0%.
- The map key lists the classes of the surface with their area, then the overlays that are on. On a phone it starts closed, as a small colour strip.
- Markers are plain dots without numbers. The name shows on hover or keyboard focus, and a click opens a card beside the dot with all figures.
- Every point, drain and ward also opens a card. The arrow in the card opens the record in the left cards.
- Map tools at the top right: layers, measure, north, full screen, map image. Zoom sits at the lower left.
- Outside the city the ground is a grey satellite relief, so that colour marks the city. The map has straight edges with no fade, and it cannot be moved past its background tiles (`tools/landscape.py`, `tools/terrain_tiles.py`).
- Phone: map on top, cards below, tabs along the bottom edge.

## Ward summary
`ward.html#77` is one A4 page for one ward, opened from the ward card. The paper is white in both looks. The map takes the largest size that leaves room for the lists. Figures come from the layer files; flood depth and low ground per ward are made by `tools/ward_figures.py`. Sources and limits are printed at the foot.

## Hindi
The button next to the theme switch changes the first page, the dashboard and the ward summary (`js/lang.js`). Pages are written in English and `js/hindi.js` holds the Hindi, so a new English text needs a line there. Place names stay as the source writes them. Figures keep the digits 0 to 9. Data sources and HEC-RAS steps are in English.
- The three pages with Hindi ask browsers not to translate them (`translate="no"`). A browser's own translator and `js/lang.js` undo each other without end and freeze the page; if a translator works anyway, `js/lang.js` stops until the language button is pressed.

## Motion
The first page plays a film of the site's own 2-year simulation (`tools/start_film.js`). While the flood is computed, the percentage is the share of storm time steps done. The bar in the flood player fills like water and shows the share of storm time.

Elsewhere, only answers to an action: flying to a place, playing the flood, moving between tutorial steps. Flow lines in the flood simulation move all the time, because the movement is the data: white `#ffffff` for surface water, green `#5dffdc` for storm drains, few and see-through so the water depth stays readable. Rain and faint clouds (`js/rain.js`) follow one number, the storm's rainfall in mm/h at the time shown; they stop when the rain stops, although water is still draining. They can be switched off in the layer panel and are not part of the downloaded map image. Respects "reduce motion" (flow lines and rain become still).
