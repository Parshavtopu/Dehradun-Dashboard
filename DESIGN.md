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
| Token | Light | Flood simulation (dark) | Use |
|---|---|---|---|
| ground | `#eef2f6` | `#0c1524` | page and empty map |
| surface | `#ffffff` | `#14213a` | panels |
| ink / soft | `#12233d` / `#4a5b73` | `#f1f5fb` / `#b4c3da` | text |
| brand | `#14467c` | `#6fb3ff` | actions, selected |
| warn | `#7a4300` on `#fdf0db` | `#ffd18f` on `#3a2c17` | limits and cautions |

Data scales go from light to dark so they read in greyscale and with colour-blind vision:
- Water signal: `#ffe29a #fdae4b #e0600f #8a1c06`
- Flood depth: `#7ec8ff #4096ff #245cf5 #3828d6 #6816be`, buildings in water `#ff9d4d`
- Recharge ground: dark green is best, light green next, `#d9d4e6` grey for built up, brown for steep, blue for the river strip
- Height above stream: dark blue is lowest, because low ground is what matters

## Type
Noto Sans, one family, weights 400, 600 and 700. It covers Hindi in the same design, so a Hindi version can follow. Headings 22 px in panels, body 16 px, notes 14 to 15 px.

## Layout
- Laptop: sections across the top, the layer panel fixed at the left (296 px), the map, and the data panel at the right (380 px). The layer panel can be hidden; the map key then moves onto the map.
- Layer panel: base map, then folding groups (Surface, Water, Waterlogging, City). An active layer opens its key and its own transparency slider. Surfaces start at 30%, overlays at 0%.
- Markers are plain dots without numbers. The name shows on hover or keyboard focus, and a click opens the card with all figures.
- Pop-ups: every marker, point, drain and ward opens a card on the map with its type, name and figures. Details opens the full record at the right.
- Map tools at the top right: zoom, north, full extent, measure, full screen, map image. Coordinates sit beside the scale bar.
- The arrangement follows the Gwalior City Water Information Network of NIUA and UNESCO (iuwm.niua.in).
- Phone: map on top, panel below, tabs along the bottom edge.
- The flood simulation turns dark so that water is the brightest thing on screen, as in the reference video.

## Motion
Only answers to an action: flying to a place, playing the flood, moving between tutorial steps. Flow lines in the flood simulation move all the time, because the movement is the data: white `#ffffff` for surface water, green `#5dffdc` for storm drains. Respects "reduce motion" (flow lines become still streaks).
