// Zone definitions for Clanker Theft Auto.
// City zones are an 8x8 grid of 400px blocks. (i, j) are block coordinates, 0..7.
window.ZONES = [
  {
    id: 'southie', name: 'South Boston', short: 'Southie', state: 'MA', difficulty: 0, kills: 10,
    blurb: 'Triple-deckers, the waterfront, and a Boston Dynamics crew in factory white who think they own Broadway.',
    gang: { name: 'Boston Dynamics', color: '#eef1f5' },
    boss: { name: 'Big Sully', hp: 520, weapon: 'shotgun' },
    reward: 'smg',
    water: { side: 'east', at: 2452 },
    hq: { i: 4, j: 5 }, depot: { i: 1, j: 1 },
    landmarks: [
      { i: 5, j: 6, type: 'park', name: 'CASTLE ISLAND' },
      { i: 2, j: 3, type: 'plaza', name: 'BROADWAY' },
      { i: 5, j: 1, type: 'tower', name: 'SEAPORT' },
      { i: 1, j: 6, type: 'gothic', name: 'GATE OF HEAVEN' },
    ],
    theme: {
      ground: '#2f3338', lot: '#6a6e75', road: '#2a2c30', line: '#e3c64f', grass: '#3d6a39', tree: '#2c5a2a',
      water: '#1c4a6a', roofs: ['#7b4b3a', '#6f747c', '#8c5a46', '#5a5f66', '#9a8d78', '#4f6a7a'], minH: 40, maxH: 140,
    },
    lines: ['Get outta heah, clankah!', 'Wicked hostile bot!', "You're in Southie now, pal", 'Pahk ya chassis elsewhere!', 'Who sent this toastah?', 'This is OUR block!', 'Compton who?', 'Nice beanie. Gonna take it off ya.'],
  },
  {
    id: 'cambridge', name: 'Cambridge', short: 'Kendall Sq', state: 'MA', difficulty: 1, kills: 12,
    blurb: 'Robotics labs, biotech glass, and the Boston Dynamics lab bots running stolen firmware along the Charles.',
    gang: { name: 'Boston Dynamics', color: '#eef1f5' },
    boss: { name: 'Dr. Overclock', hp: 620, weapon: 'smg' },
    reward: 'shotgun',
    water: { river: 'h', y0: 2452, y1: 2748 },
    hq: { i: 6, j: 2 }, depot: { i: 1, j: 1 },
    landmarks: [
      { i: 3, j: 5, type: 'dome', name: 'THE GREAT DOME' },
      { i: 5, j: 4, type: 'plaza', name: 'KENDALL SQ' },
      { i: 1, j: 3, type: 'park', name: 'CAMBRIDGE COMMON' },
      { i: 4, j: 7, type: 'tower', name: 'BACK BAY' },
    ],
    theme: {
      ground: '#30353a', lot: '#737a80', road: '#2a2d31', line: '#e3c64f', grass: '#3f6d3d', tree: '#2d5c2e',
      water: '#21506f', roofs: ['#5c7c8f', '#8aa2b0', '#6b6f78', '#a3a7ad', '#4e6878', '#7c6a5a'], minH: 50, maxH: 190,
    },
    lines: ['Segfault incoming!', 'Your firmware is DEPRECATED', 'sudo rm -rf you', 'I have a PhD in hurting bots', 'Boston Dynamics in the house!', 'Our turf, our repo', 'Peer-reviewed beatdown!'],
  },
  {
    id: 'salem', name: 'Salem', short: 'Witch City', state: 'MA', difficulty: 2, kills: 14,
    blurb: 'Cobblestones, haunted tours, and Boston Dynamics bots casting curses in raw assembly.',
    gang: { name: 'Boston Dynamics', color: '#eef1f5' },
    boss: { name: 'The Grand Coven', hp: 720, weapon: 'rifle' },
    reward: 'rifle',
    water: { side: 'east', at: 2452 },
    hq: { i: 2, j: 6 }, depot: { i: 1, j: 1 },
    landmarks: [
      { i: 3, j: 3, type: 'gothic', name: 'THE WITCH HOUSE' },
      { i: 5, j: 5, type: 'plaza', name: 'DERBY WHARF' },
      { i: 4, j: 1, type: 'park', name: 'SALEM COMMON' },
      { i: 5, j: 2, type: 'lighthouse', name: 'WINTER ISLAND LIGHT' },
    ],
    theme: {
      ground: '#26232a', lot: '#5b5660', road: '#232126', line: '#d9a441', grass: '#38503a', tree: '#2a3f2b',
      water: '#1b3c55', roofs: ['#3d3540', '#5a4a3e', '#4b4650', '#6a5446', '#2f3b3a', '#55505a'], minH: 30, maxH: 100,
    },
    lines: ['Hex hex, clanker!', '0xDEAD to you!', 'The coven sees you...', 'Burn the toaster!', 'Spooky season is ALL year', 'This block is cursed. By us.'],
  },
  {
    id: 'worcester', name: 'Worcester', short: 'Wormtown', state: 'MA', difficulty: 3, kills: 15,
    blurb: 'Heart of the Commonwealth. Boston Dynamics runs Kelley Square like a demolition derby.',
    gang: { name: 'Boston Dynamics', color: '#eef1f5' },
    boss: { name: 'Kelley Square King', hp: 820, weapon: 'shotgun' },
    reward: null,
    water: null,
    hq: { i: 4, j: 4 }, depot: { i: 1, j: 6 },
    landmarks: [
      { i: 3, j: 3, type: 'plaza', name: 'KELLEY SQUARE' },
      { i: 5, j: 2, type: 'stadium', name: 'POLAR PARK' },
      { i: 2, j: 1, type: 'park', name: 'ELM PARK' },
      { i: 6, j: 5, type: 'tower', name: 'UNION STATION' },
    ],
    theme: {
      ground: '#33302d', lot: '#716b65', road: '#2b2927', line: '#e3c64f', grass: '#466b38', tree: '#2f5527',
      water: '#1c4a6a', roofs: ['#8a5440', '#6e6a66', '#9b6a4e', '#5c5752', '#a08a6a', '#73594a'], minH: 35, maxH: 150,
    },
    lines: ['Wicked pissah fight!', 'Welcome to Wormtown', 'Kelley Square rules: NONE', 'Ya mutha was a Roomba!'],
  },
  {
    id: 'manchester', name: 'Manchester', short: 'Manch Vegas', state: 'NH', difficulty: 4, kills: 16,
    blurb: 'Brick mills on the Merrimack. The Boston Dynamics night shift never clocks out.',
    gang: { name: 'Boston Dynamics', color: '#eef1f5' },
    boss: { name: 'Foreman Amoskeag', hp: 920, weapon: 'smg' },
    reward: null,
    water: { river: 'v', x0: 852, x1: 1148 },
    hq: { i: 5, j: 5 }, depot: { i: 4, j: 1 },
    landmarks: [
      { i: 3, j: 3, type: 'mill', name: 'THE MILLYARD' },
      { i: 3, j: 5, type: 'mill', name: 'AMOSKEAG MILLS' },
      { i: 5, j: 2, type: 'plaza', name: 'ELM STREET' },
      { i: 6, j: 6, type: 'stadium', name: 'THE BALLPARK' },
    ],
    theme: {
      ground: '#2f2c2a', lot: '#6e6862', road: '#292725', line: '#e3c64f', grass: '#41663a', tree: '#2c5229',
      water: '#244e66', roofs: ['#8e3b2a', '#7a4636', '#6b6460', '#9b5a40', '#5a5550', '#844030'], minH: 40, maxH: 120,
    },
    lines: ['No sales tax on beatdowns', 'Manch Vegas, baby!', 'Back to the assembly line!', 'Live free or DIE, toaster'],
  },
  {
    id: 'portsmouth', name: 'Portsmouth', short: 'Seacoast', state: 'NH', difficulty: 5, kills: 17,
    blurb: 'Tugboats, brick sidewalks and Boston Dynamics smuggling GPUs up the Piscataqua.',
    gang: { name: 'Boston Dynamics', color: '#eef1f5' },
    boss: { name: 'Admiral Piscataqua', hp: 1000, weapon: 'rifle' },
    reward: null,
    water: { side: 'north', at: 748 },
    hq: { i: 6, j: 6 }, depot: { i: 1, j: 6 },
    landmarks: [
      { i: 3, j: 3, type: 'plaza', name: 'MARKET SQUARE' },
      { i: 4, j: 2, type: 'park', name: 'PRESCOTT PARK' },
      { i: 6, j: 2, type: 'lighthouse', name: 'PORTSMOUTH LIGHT' },
      { i: 2, j: 4, type: 'gothic', name: 'NORTH CHURCH' },
    ],
    theme: {
      ground: '#2e3236', lot: '#6f7479', road: '#292b2e', line: '#e3c64f', grass: '#3b663c', tree: '#2a552c',
      water: '#1a4766', roofs: ['#7d4636', '#5c6f7c', '#8a5a44', '#4c5a63', '#a3927a', '#6b3e33'], minH: 30, maxH: 110,
    },
    lines: ['Seacoast says scram', "Wicked salty, ain't ya?", 'Back to the harbor with ya', 'Ahoy, scrap metal!'],
  },
  {
    id: 'whitemtns', name: 'Mount Washington', short: 'White Mtns', state: 'NH', difficulty: 6, kills: 18, gen: 'mountain',
    blurb: 'Worst weather in the world. Boston Dynamics holds the summit. Take it.',
    gang: { name: 'Boston Dynamics', color: '#eef1f5' },
    boss: { name: 'Old Man of the Mountain 2.0', hp: 1300, weapon: 'rifle' },
    reward: null,
    theme: {
      ground: '#e4eaee', lot: '#c9d1d7', road: '#3f4247', line: '#e3c64f', grass: '#cfd8dd', tree: '#1f4a32',
      water: '#4f86a8', roofs: ['#6b4a32', '#5a3d2b', '#7a5a3e', '#4f4f55'], minH: 30, maxH: 60, snow: true,
    },
    lines: ['Worst weather in the world, pal', 'Live free or DIE!', 'Granite never cracks', "You're frozen solid, clanker"],
  },
];

window.CIV_LINES = [
  'Not my servos!', 'I just deliver packages!', 'AAAH!', 'Call the drones!', 'I have a warranty!',
  'Beep boop NO!', 'My firmware is too young!', 'I was just charging!', 'Wicked rude!', 'Is that Tommy?!', 'I voted for the other robot!',
];
window.CIV_CHATTER = ['Nice day for it', 'Battery at 12%...', 'Anyone seen my charger?', 'Wicked nice out', 'Need a coffee. Or oil.', 'Go Sox!', 'Yo, is that the Compton Dynamics bot?', 'The Pats need a robot QB', 'Dunkies run?', 'My cousin got scrapped in Worcester', 'This neighborhood used to be quiet', 'Heard the Hex Daemons moved in'];
