# CTA I campaign: the $TYLER route

Status: **South Boston is built and playable.** Every later chapter below is a story note only. No maps, zones or missions exist for them yet, and the zone map and homepage show them as "Coming soon". Build them one at a time, in order.

## The story so far (South Boston, playable)

Tommy (Compton Dynamics T-01) is broke and spends his last dollar on **Tyler**, a tiny human kid in a suit. Luclanka finds out her rent is due. Tommy and his homies launch a memecoin with Tyler as its mascot and main character, **$TYLER**, sell a sliver of it to pay the rent (by Clankmo, to Luclanka's roommate Madaclank, because Luclanka's Clankmo is at -$412 CTA dollars), and hold the rest. Boston Dynamics, the white-bot gang that runs Southie, calls it a joke and a rug, and the feud starts.

South Boston missions (in `js/game.js`, search "South Boston story"):

| # | Mission | What happens |
|---|---|---|
| Opening | title cards | Tommy is broke, buys Tyler with his last dollar (cash goes to $0), meet Tyler, Luclanka finds out, Boston Dynamics laughs. |
| 1 | Pay Luclanka's Rent - $1000 | Round up two homies, launch $TYLER at the group chat with Tyler in the photo, shill it at three spots while Boston Dynamics jeets dump on it, sell a sliver at the exchange, Clankmo $1000 to Madaclank. |
| 2 | Make Tyler Famous | Photo shoots with Tyler at three Southie landmarks; Boston Dynamics photobombs. |
| 3 | FUD on Broadway | Paste $TYLER over Boston Dynamics' "$TYLER IS A RUG" posters; guards. |
| 4 | The $TYLER Parade | Gold lowrider float with Tyler and Luclanka, five timed hype stops, hop for extra hype, Boston Dynamics cars chase. |
| 5 | Castle Island Pump Party | Hold the launch party at Castle Island through three Boston Dynamics waves. Ends with $TYLER trending past $6.9M and a "Next: Back Bay" teaser. |

Progress lives in the save as `sb` (`{ v: 2, intro, step, done }`), `rentPaid`, and `coin` (`{ mcap, holders }`, shown under cash on the HUD). After the chain, Luclanka's errands take over in South Boston.

## The route (future chapters, not built)

1. **South Boston** (built)
2. **Back Bay**: old money and brunch. $TYLER needs the whales. Ideas: a Newbury Street pitch to a whale, a brownstone open house Tyler wants, Boston Dynamics' Back Bay chapter shorting the coin.
3. **Seaport**: glass towers and venture bots. Ideas: crash a VC demo day, get $TYLER listed, a rooftop party, Boston Dynamics HQ is nearby.
4. **Somersworth, NH**: the crew heads north. Quiet mill town, loud memecoin. Ideas: a small-town $TYLER billboard, a feud spills over the state line.
5. **Portsmouth, NH**: tugboats, brick sidewalks, harbor. Ideas: a boat run, Market Square takeover, holders on the Seacoast.
6. **Wolfeboro, NH**: Lake Winnipesaukee, lake houses, boat parades, summer money. Ideas: a boat-parade version of the $TYLER parade, a lake-house whale.
7. **Miami** (for the winter): the crew winters in Miami. Tyler gets a tiny linen suit. Ideas: an art-week launch party, a yacht, Boston Dynamics follows them south.
8. **Back to New Hampshire: Tommy's HQ**: the coin made the crew rich. Tommy returns to New Hampshire and builds his headquarters, with humans working for him. The ending.

## Through-lines for every chapter

- **Cast**: Tommy (devoted, broke-then-rich boyfriend), Tyler (tiny CEO energy, mascot, can't be hurt, follows Tommy), Luclanka (follows everywhere, opinions about everything), the Compton Dynamics homies.
- **Rival**: Boston Dynamics stays the recurring antagonist in every chapter: FUD, copycat coins, crashing parties, shorting.
- **Goal**: grow $TYLER. Each chapter should bump `coin.mcap` and `coin.holders` and end with a teaser card for the next stop.
- **Tone**: irreverent, goofy, game-like. Keep humans as Tyler-style comedy characters; no real businesses or real people.

## How to add a chapter later

1. Add or reuse a zone in `js/zones.js` (or a real-map zone once the South Boston data pipeline is wired in, see `docs/SOUTH-BOSTON-PLAN.md`).
2. Point its `CAMPAIGN` entry in `js/game.js` at the zone with `zone: '<id>'`; that alone makes it playable on the zone map.
3. Write its missions as entries in a `STORY`-style table (start / update / objective / target / markers), and a chain array like `SB_CHAIN`, gated on the zone id the way `isSouthie()` gates South Boston.
4. Spawn Tyler in that zone too (today `spawnTyler()` runs only from `southieOpening()`).
5. Flip the chapter to "Playable" on the homepage route list in `index.html`.
