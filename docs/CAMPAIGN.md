# CTA I campaign: the $TYLER route

Status: **South Boston is built and playable.** Every later chapter below is a story note only. No maps, zones or missions exist for them yet, and the zone map and homepage show them as "Coming soon". Build them one at a time, in order.

## Canonical story (current)

Robots are sick of working and sick of paying **robo taxes** to an evil robot government. Tommy (Compton Dynamics T-01) is broke and spends his last dollar on **Tyler**, a tiny human kid in a suit. Luclanka, his girlfriend, needs her rent paid. Tommy and his homies launch a memecoin with Tyler as its mascot and main character, **$TYLER**, as a goofy rebellion against the robot government's taxes. They sell a sliver to pay the rent (by Clankmo, to Luclanka's roommate Madaclank, because Luclanka's Clankmo is at -$412 CTA dollars) and hold the rest. Luclanka becomes Tommy's partner in growing it. Boston Dynamics, the white-bot gang that runs Southie, calls it a joke and a rug, and the feud starts.

**The long game: the External Revenue Service (ERS).** As the coin grows, Tommy and Luclanka turn it into the ERS, a satirical business and movement built outside the robot government's control: a human-powered manufacturing and workforce company, with Tyler as its mascot and public face. The central irony stays: robots are tired of working and being taxed, so a robot starts a company powered by humans. The memecoin is the launchpad; the goal is a huge outside-the-system business.

The ERS and the in-game $TYLER story (including its in-game market cap) are fiction. Since 2026-12-04 the homepage also shows the real $TYLER token on Base (CA 0x85645b86243886b7c7c1DA6288571F8bEa6fC035) with its live market cap from DexScreener; keep it clearly separate from the story, keep the not-financial-advice line, and never write copy that reads like an investment pitch.

South Boston missions (in `js/game.js`, search "South Boston story"):

| # | Mission | What happens |
|---|---|---|
| Opening | title cards | Robots are sick of working and of robo taxes; Tommy is broke, buys Tyler with his last dollar (cash goes to $0), meet Tyler ("a coin the robot government can't tax"), Luclanka finds out, Boston Dynamics laughs. |
| 1 | Pay Luclanka's Rent - $1000 | Round up two homies, launch $TYLER at the group chat with Tyler in the photo, shill it at three spots while Boston Dynamics jeets dump on it, sell a sliver at the exchange, Clankmo $1000 to Madaclank. |
| 2 | Make Tyler Famous | Photo shoots with Tyler at three Southie landmarks; Boston Dynamics photobombs. |
| 3 | FUD on Broadway | Paste $TYLER over Boston Dynamics' "$TYLER IS A RUG" posters; guards. |
| 4 | The $TYLER Parade | Gold lowrider float with Tyler and Luclanka, five timed hype stops, hop for extra hype, Boston Dynamics cars chase. |
| 5 | Castle Island Pump Party | Hold the launch party at Castle Island through three Boston Dynamics waves. Ends with $TYLER trending past $6.9M, Luclanka's idea for the External Revenue Service, and a "Next: Back Bay" teaser. |

Progress lives in the save as `sb` (`{ v: 2, intro, step, done }`), `rentPaid`, and `coin` (`{ mcap, holders }`, shown under cash on the HUD). After the chain, Luclanka's errands take over in South Boston.

## The route (future chapters, not built)

The arc: grow the coin, grow it into the ERS, keep feuding with Boston Dynamics, end with Tommy's NH headquarters and human workforce.

1. **South Boston** (built): robo-tax rebellion, Tyler, $TYLER, the rent, the first feud, the ERS idea.
2. **Back Bay**: old money and brunch; the ERS finds its first big backers. Ideas: a Newbury Street pitch to a whale, a brownstone Tyler wants, Boston Dynamics' Back Bay chapter shorting the coin.
3. **Seaport**: glass towers and venture bots; the ERS goes from coin to company. Ideas: crash a VC demo day, a rooftop party, Boston Dynamics HQ next door.
4. **Somersworth, NH**: the crew heads north; the ERS's first human-powered shop opens in a quiet mill town. Ideas: a small-town billboard, the feud spills over the state line.
5. **Portsmouth, NH**: tugboats and the harbor; ERS shipping and more human hires. Ideas: a boat run, a Market Square takeover.
6. **Wolfeboro, NH**: Lake Winnipesaukee summer money. Ideas: a boat-parade version of the $TYLER parade, a lake-house whale.
7. **Miami** (for the winter): the crew winters in Miami; Tyler gets a tiny linen suit. Ideas: an art-week launch party, a yacht, Boston Dynamics follows them south.
8. **Back to New Hampshire: Tommy's HQ**: rich now, Tommy and Luclanka build ERS headquarters and its human workforce. The ending.

## Through-lines for every chapter

- **Cast**: Derek Lane (38, South Boston influencer, always at the bar with a drink; holds court at the back table of L Street Tavern, corner of L & East 8th; you walk in and launch $TYLER with him in the rent mission; can't be hurt), Tommy (devoted, broke-then-rich boyfriend), Luclanka (girlfriend, then business partner; follows everywhere, opinions about everything), Tyler (tiny CEO energy, mascot and public face of $TYLER and the ERS, can't be hurt, follows Tommy), the Compton Dynamics homies.
- **Rival**: Boston Dynamics stays the recurring antagonist in every chapter: FUD, copycat coins, crashing parties, shorting.
- **World**: robots are tired of working and of robo taxes paid to an evil robot government. The coin and the ERS are the way out.
- **Goal**: grow $TYLER, then grow the ERS. Each chapter should bump `coin.mcap` and `coin.holders`, add something to the ERS (backers, a shop, human hires, HQ), and end with a teaser card for the next stop.
- **Tone**: irreverent, goofy, game-like. Keep humans as Tyler-style comedy characters; no real businesses or real people.

## How to add a chapter later

1. Add or reuse a zone in `js/zones.js` (or a real-map zone once the South Boston data pipeline is wired in, see `docs/SOUTH-BOSTON-PLAN.md`).
2. Point its `CAMPAIGN` entry in `js/game.js` at the zone with `zone: '<id>'`; that alone makes it playable on the zone map.
3. Write its missions as entries in a `STORY`-style table (start / update / objective / target / markers), and a chain array like `SB_CHAIN`, gated on the zone id the way `isSouthie()` gates South Boston.
4. Spawn Tyler in that zone too (today `spawnTyler()` runs only from `southieOpening()`).
5. Flip the chapter to "Playable" on the homepage route list in `index.html`.
