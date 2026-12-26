# Design

**What it is:** a decision support system for Integrated Urban Water Management (IUWM) in Dehradun. It helps find better uses for rain and water: groundwater recharge, rainwater harvesting, parks and open grounds that can soak up heavy rain, and flood safety.

**Who reads it:** people who are not GIS users, often on an office laptop, sometimes on a phone.

**One idea:** open on questions, not layers. Each tab answers one question. The map is evidence beside the answer.

## Rules
- One main action per view. Extra settings stay closed until asked for.
- Plain words: "height above the nearest stream", not HAND. The technical name is given once, on the data page.
- Every result carries its limit next to it, in the same panel.
- Strong colour belongs to data. The interface stays navy, white and grey.
- No sample or invented figures. A gap is written as a gap.
- Text is 14 px or larger, controls 44 px high (map key and view buttons 36 to 40 px). Meaning never rests on colour alone.

## Colour (tokens in `css/app.css`)
| Token | Light | Flood test (dark) | Use |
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
- Laptop: 400 px question panel on the left, map on the right. The flood player sits along the bottom of the map.
- Phone: map on top, panel below, tabs along the bottom edge.
- The flood test turns dark so that water is the brightest thing on screen, as in the reference video.

## Motion
Only answers to an action: flying to a place, playing the flood, moving between tutorial steps. Respects "reduce motion".
