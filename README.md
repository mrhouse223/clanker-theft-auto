# Clanker Theft Auto

**Play it (open beta):** https://cockstargames.io (Cockstar Games site) · https://cockstargames.io/play.html (straight into the game). Mirror: https://mrhouse223.github.io/clanker-theft-auto/

A 3D, third-person robot crime sandbox in the browser. You're **Tommy**, built on the red-and-gold **Compton Dynamics T-01** in a CRIME beanie, and you are a simp. Compton Dynamics (red and gold) runs against **Boston Dynamics** (factory white), who hold every block in every turf. Your robo girlfriend **Luclanka** follows you everywhere across Massachusetts and New Hampshire, and her errands are the missions: you pay for everything and earn LUV. The robot-gang turf wars, guns, fists, grenades and stolen cars are still there for the time in between.

## Run it

Plain HTML/JS, no build step. Three.js loads from a CDN. Serve the folder:

```bash
python3 -m http.server 8765
```

Open http://localhost:8765 for the landing page or http://localhost:8765/play.html for the game. For a phone, join the same Wi-Fi and open `http://<your-mac's-LAN-IP>:8765`; "Add to Home Screen" runs it fullscreen. Phones always play in landscape: Play requests fullscreen and an orientation lock where the browser allows it (Android), and in portrait the whole page is rotated 90° so the game is horizontal regardless (iOS). Append `?2d` to the URL for the original top-down 2D renderer (also the automatic fallback when WebGL is unavailable).

## What's in it

- **Story (chapter 1, South Boston):** robots are sick of working and of paying robo taxes to the robot government. Tommy spends his last dollar on Tyler, a tiny human in a suit. To pay Luclanka's rent he and the homies launch the **$TYLER** memecoin with Tyler as the mascot, then spend the chapter making it huge against Boston Dynamics: Pay Luclanka's Rent, Make Tyler Famous, FUD on Broadway, The $TYLER Parade, Castle Island Pump Party, which ends with Luclanka's idea for the External Revenue Service (ERS): a human-powered company outside the robot government, with Tyler as its face. $TYLER and the ERS are fictional. Tyler follows you like Luclanka does; the coin's market cap and holders show under your cash.
- **The route:** South Boston is the only playable chapter. Back Bay, Seaport, Somersworth, Portsmouth, Wolfeboro, Miami and Tommy's New Hampshire HQ are listed as coming soon; the plan is in [docs/CAMPAIGN.md](docs/CAMPAIGN.md). The older procedural turfs (Cambridge, Salem and the rest) are still in `js/zones.js` but hidden from the zone map.
- **Combat:** fists, pistol, SMG, shotgun, rail rifle, rocket launcher, grenades, a dodge dash, drive-bys from cars, hit-stop and damage numbers, kill combos that multiply cash.
- **Robots:** two crews on the same humanoid frame, modeled on photo-measured proportions (egg helmet with the trapezoid visor, disc joints, V-chest, sneaker feet); Tommy and his Compton Dynamics homies wear the red/gold finish (Tommy adds the gold faceplate and CRIME beanie); Boston Dynamics bots are factory white with navy panels; civilians come in other colors so white always means enemy. Articulated hips/knees/shoulders/elbows, and bots topple over when scrapped.
- **Turf wars:** every city block is owned by Boston Dynamics. Scrap three of them on one block to start a war, hold the block through three waves and it turns Compton Dynamics red. Owned blocks pay income every minute, spawn your crew, and get attacked. Own half the city to draw out the boss.
- **Luclanka:** your pink robo girlfriend (bow, lashes, hoops, purse). She trails behind you, hides behind you in a shootout, rides shotgun, complains about your driving, cannot die, and has a line for everything. Shooting her or visiting Club Chrome costs LUV.
- **LUV & crew:** LUV from errands, kills and wars ranks you Situationship → Boyfriend → Provider → Certified Simp → Mega Simp → Husband Material, and sets how many homies you can roll with. Press R near a crew member to recruit; they follow, fight, and do drive-bys from your car.
- **First mission, PAY LUCLANKA'S RENT - $1000:** starts by itself. Objective: launch a memecoin with your homies. Luclanka's Clankmo is at -$412 CTA dollars, so the rent goes by Clankmo to her roommate Madaclank. Round up two Compton Dynamics homies, launch $CLANK at the group chat, shill it at three spots while jeets attack, cash out at the exchange before the rug, then Clankmo $1000 to Madaclank while Luclanka watches.
- **Errands (missions):** after rent is paid, walk up to Luclanka and press B. Letterbox title cards, timers, and your card: Retail Therapy (three boutiques, her picks), Mani-Pedi (hold her purse 25 s at the salon while the local set catcalls her), Open House (tour the rooms, put down a deposit), Servonique's Baby Shower (cake, balloons, gift, then get to the party), Bottomless Brunch (brunch, then a photo at a landmark), The Ex (he keeps texting her). Fail one and she is not happy.
- **Vehicles:** sedans, hatches, pickups, vans, lowriders (bigger hop) and motorcycles (fast, crashes hurt). Hydrants spray when you hit them.
- **Radio:** Ruthless Radio (Eazy-E via an embedded YouTube playlist, swappable in Pause → Radio playlist), My Music (your own files), or off; R cycles them while driving. Procedural G-funk is the offline fallback.
- **Weapon wheel:** hold Tab (or long-press SWAP) for a slow-motion radial weapon picker.
- **Enemies:** regular gang bots, armored heavies, gang cars that roll up and unload crews, named bounty lieutenants, bosses.
- **Heat:** police drones at low heat, State Patrol cruisers that chase and drop officers at 3★+.
- **Cars:** jack parked or moving cars, hydraulic hop (H), handbrake, engine audio, headlights at night.
- **Stores:** Repair Depot (guns, ammo, armor, grenades, 4 chassis upgrades), the Packie (beer, liquor, cigarettes, scratch tickets), the Dispensary (weed, edibles), Club Chrome (robot dancers, make it rain for a cash-bonus buff).
- **Vices:** beer and liquor heal and buff punches but make you wobbly; cigarettes steady your aim; weed heals over time and burns off heat faster.
- **World & lighting:** gradient sky dome with sun, moon and stars, day/night cycle with lit windows, street-lamp and neon bloom, colored neon lights, flashing cruiser lights, lightning in rainstorms, wet-road sheen, ACES tone mapping; rain and snow, 8 hidden golden bolts per turf, procedural G-funk soundtrack.
- **Motion:** articulated walk cycles, head tracking, dash squash and FOV punch, car body roll/pitch and steering wheels, drift smoke, exhaust, speed lines, 3D shockwave rings, hit markers, death falls.
- **Mission box:** the top of the screen shows the current mission, which step you're on, what to do next in plain words, and the direction and distance to it.
- **Aim:** the crosshair is where you'll hit. Look up at rooftops and drones or down at your feet; shots travel to that height, so aiming over a bot's head misses.
- **Camera:** third-person orbit that tracks the mouse 1:1 (no smoothing on the orbit, only on the follow point and wall pull-in); mouse sensitivity in Pause.
- Progress (cash, weapons, upgrades, vices, bolts, liberated turfs) saves in the browser.

## Real South Boston (in progress)

`tools/` holds an offline pipeline that turns OpenStreetMap data into `data/southie.json`, a compact map of the real neighborhood (roads, 6,600 building footprints with heights, water, parks, blocks, props). The game doesn't load it yet; see [docs/SOUTH-BOSTON-PLAN.md](docs/SOUTH-BOSTON-PLAN.md). Map data (c) OpenStreetMap contributors, ODbL.

## Accounts and the CTA Blog

Playing on cockstargames.io needs a free account: a username plus an email confirmed with a 6-digit code, with an opt-in checkbox for email updates. The same account posts on the reddit-style board at `blog.html` (threads with flair, nested comments, up/down votes, Hot/New/Top, delete your own posts).

- **Backend:** one Netlify Function, `netlify/functions/api.mjs`, on `/api/*`. Data lives in Netlify Blobs (store `cta`): users, email index, hashed codes and sessions, threads, comments, votes. No database to run.
- **Email:** codes are sent with [Resend](https://resend.com). Until `RESEND_API_KEY` is set, `/api/config` reports accounts off and the game stays open, so nothing breaks before email is ready.
- **Netlify environment variables:** `RESEND_API_KEY` (required to switch accounts on), `MAIL_FROM` (default `Cockstar Games <play@cockstargames.io>`, must be on a domain verified in Resend), `AUTH_SECRET` (optional; a random secret is generated and stored in Blobs otherwise).
- **Local dev:** `npm install` then `npm run dev` serves everything on http://localhost:8787 with a file store in `data/dev-store/` and prints sign-in codes to the console (the code also shows in the sign-in box). The plain `python3 -m http.server` still works for the game alone, with no account gate.
- **Mirror:** the GitHub Pages mirror has no API, so it points players to cockstargames.io to sign in.
- **Who opted in to updates:** every user record in Blobs has `updates: true/false`; users can change it on the blog sidebar.

## Deploy

cockstargames.io is a Netlify project deploying the `main` branch: `netlify.toml` runs `tools/build-site.mjs` (copies the public files into `_site/`) and deploys the function in `netlify/functions/`. Before accounts, it deployed the branch root (DNS at Porkbun: ALIAS root and CNAME www to cockstargames.netlify.app); GitHub Pages serves the same branch as a mirror. Any static host works; keep `play.html`, `js/`, `assets/`, `style.css`, `sw.js`, `manifest.webmanifest` and `icon.svg` together.

## Files

- `js/game.js` also holds the territory/LUV/homie systems and Luclanka's AI and errands (search "territory, respect, homies, missions" and "Luclanka").
- `js/zones.js`: zone data (grid layout, landmarks, gangs, colors, trash talk). Add a zone here.
- `js/game.js`: simulation (world gen, AI, combat, cars, police, stores, vices, bounties, HUD) plus the 2D renderer.
- `js/render3d.js`: the Three.js renderer. Reads the same simulation state and draws it in 3D.
- `index.html`: the landing page (poster hero, features, controls). `play.html` / `style.css`: the game shell, HUD, menus, stores, touch controls.
- `sw.js` / `manifest.webmanifest`: offline support and home-screen install.
