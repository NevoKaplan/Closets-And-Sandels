// Houses and the casino: what is for sale and how each room is drawn. The game draws the
// shapes on a 640 x 420 stage; the page draws the same shapes as small previews.
(function (root, make) {
  if (typeof module === 'object') module.exports = make();
  else root.Rooms = make();
})(this, function () {
  // A shape is [fill colour or -1, outline width or -1, [x, y, x, y, ...]].
  const rgb = h => parseInt(h, 16);
  const poly = (fill, pts, w = 2) => [fill === null ? -1 : rgb(fill), w, pts];
  const rect = (fill, x, y, w, h, line = 2) => poly(fill, [x, y, x + w, y, x + w, y + h, x, y + h], line);
  const oval = (fill, x, y, rx, ry, line = 2, from = 0, to = 360) => {
    const p = [];
    for (let i = 0; i <= 28; i++) {
      const a = (from + ((to - from) * i) / 28) * Math.PI / 180;
      p.push(x + rx * Math.cos(a), y - ry * Math.sin(a));
    }
    return poly(fill, p, line);
  };
  const line = (pts, w = 2) => [-1, w, pts];
  const flame = (x, y, s = 1) => [poly('f28c1e', [x, y - 16 * s, x + 6 * s, y - 5 * s, x, y, x - 6 * s, y - 5 * s], 1), poly('ffe27a', [x, y - 10 * s, x + 3 * s, y - 4 * s, x, y, x - 3 * s, y - 4 * s], -1)];

  // ---- Furniture: [price, name, kind, draw(x, y)]. y is the floor for floor pieces. ----
  const furniture = {
    painting: [150, 'Landscape painting', 'wall', (x, y) => [rect('c8962e', x - 36, y - 26, 72, 52), rect('8fc3e8', x - 30, y - 20, 60, 40, 1), poly('5b8f3c', [x - 30, y + 20, x - 30, y + 4, x - 10, y - 8, x + 8, y + 6, x + 30, y - 2, x + 30, y + 20], 1), oval('ffe27a', x + 17, y - 11, 5, 5, -1)]],
    mirror: [250, 'Mirror', 'wall', (x, y) => [oval('c8962e', x, y, 24, 34), oval('cfe6ef', x, y, 18, 28, 1), line([x - 9, y + 4, x + 5, y - 14], 1)]],
    swords: [400, 'Crossed swords', 'wall', (x, y) => [oval('6e2020', x, y, 28, 30), ...[1, -1].flatMap(s => [poly('d5dbe0', [x - s * 30, y - 34, x - s * 25, y - 36, x + s * 22, y + 20, x + s * 18, y + 24], 1.5), poly('c8962e', [x + s * 10, y + 24, x + s * 26, y + 12, x + s * 28, y + 16, x + s * 13, y + 28], 1.5), poly('4a2d16', [x + s * 20, y + 22, x + s * 25, y + 19, x + s * 33, y + 31, x + s * 28, y + 34], 1.5)])]],
    banner: [300, 'Arena banner', 'wall', (x, y) => [rect('c8962e', x - 30, y - 42, 60, 5), poly('9c1c1c', [x - 24, y - 37, x + 24, y - 37, x + 24, y + 38, x, y + 24, x - 24, y + 38]), oval('ffce3b', x, y - 8, 13, 13, 1.5), poly('9c1c1c', [x, y - 18, x + 4, y - 6, x - 4, y - 6], -1)]],
    shieldwall: [600, 'Trophy shield', 'wall', (x, y) => [poly('2f5fa8', [x - 28, y - 30, x + 28, y - 30, x + 26, y + 8, x, y + 36, x - 26, y + 8], 3), poly('d5dbe0', [x - 5, y - 28, x + 5, y - 28, x + 5, y + 28, x - 5, y + 28], 1), rect('d5dbe0', x - 26, y - 10, 52, 9, 1)]],
    plant: [100, 'Potted palm', 'floor', (x, y) => [...[-34, -18, 0, 18, 34].map(d => poly('3f8a3a', [x, y - 32, x + d * 0.6 - 5, y - 74 + Math.abs(d) * 0.5, x + d, y - 82 + Math.abs(d) * 0.9, x + d * 0.6 + 5, y - 66 + Math.abs(d) * 0.5], 1.5)), poly('b5592e', [x - 17, y - 32, x + 17, y - 32, x + 12, y, x - 12, y])]],
    barrel: [120, 'Ale barrel', 'floor', (x, y) => [poly('8a5a2b', [x - 20, y - 56, x + 20, y - 56, x + 26, y - 28, x + 20, y, x - 20, y, x - 26, y - 28]), oval('6b431d', x, y - 56, 20, 5), line([x - 24, y - 40, x + 24, y - 40], 4), line([x - 24, y - 15, x + 24, y - 15], 4)]],
    chest: [500, 'Treasure chest', 'floor', (x, y) => [rect('7a4a1f', x - 34, y - 30, 68, 30), poly('8f5a28', [x - 34, y - 30, x - 30, y - 50, x + 30, y - 50, x + 34, y - 30]), poly('ffce3b', [x - 28, y - 30, x - 14, y - 37, x + 2, y - 32, x + 14, y - 38, x + 28, y - 30], 1.5), rect('ffce3b', x - 6, y - 27, 12, 13)]],
    bookshelf: [450, 'Bookshelf', 'floor', (x, y) => [rect('6b431d', x - 36, y - 118, 72, 118, 3), ...[0, 1, 2].flatMap(r => [rect('3a2410', x - 30, y - 112 + r * 37, 60, 31, 1), ...[...'abcdef'].map((_, i) => rect(['9c1c1c', '2f5fa8', '3f8a3a', 'c8962e', '6d3f8f', 'b5592e'][(i + r * 2) % 6], x - 28 + i * 9, y - 81 + r * 37 - 21 - ((i * 5 + r) % 7), 8, 21 + ((i * 5 + r) % 7), 1))])]],
    table: [350, 'Table and candle', 'floor', (x, y) => [rect('6b431d', x - 34, y - 36, 7, 36), rect('6b431d', x + 27, y - 36, 7, 36), rect('8f5a28', x - 42, y - 44, 84, 9), rect('fff4d6', x - 4, y - 60, 8, 16, 1.5), ...flame(x, y - 60), oval('d5dbe0', x + 22, y - 46, 12, 3, 1.5)]],
    bed: [800, 'Four-poster bed', 'floor', (x, y) => [rect('6b431d', x - 58, y - 104, 7, 104), rect('6b431d', x + 51, y - 104, 7, 104), rect('8f5a28', x - 51, y - 62, 102, 50), poly('f2ead8', [x - 51, y - 44, x + 51, y - 44, x + 51, y - 12, x - 51, y - 12]), poly('9c1c1c', [x - 24, y - 45, x + 51, y - 45, x + 51, y - 10, x - 24, y - 10]), oval('ffffff', x - 37, y - 47, 12, 7), poly('9c1c1c', [x - 62, y - 110, x + 62, y - 110, x + 62, y - 92, x + 40, y - 86, x + 20, y - 92, x, y - 86, x - 20, y - 92, x - 40, y - 86, x - 62, y - 92])]],
    armour: [900, 'Suit of armour', 'floor', (x, y) => [rect('4a2d16', x - 24, y - 8, 48, 8), rect('9aa4ad', x - 13, y - 48, 10, 42), rect('9aa4ad', x + 3, y - 48, 10, 42), poly('b8c1c9', [x - 21, y - 92, x + 21, y - 92, x + 14, y - 46, x - 14, y - 46]), oval('9aa4ad', x - 23, y - 86, 9, 11), oval('9aa4ad', x + 23, y - 86, 9, 11), oval('b8c1c9', x, y - 106, 13, 15), rect('26201a', x - 9, y - 109, 18, 4, 1), poly('9c1c1c', [x, y - 119, x + 8, y - 136, x - 10, y - 133], 1.5)]],
    fireplace: [1500, 'Fireplace', 'floor', (x, y) => [rect('8d857a', x - 50, y - 92, 100, 92, 3), rect('b3a998', x - 58, y - 100, 116, 11, 3), oval('1d1712', x, y - 30, 31, 31, 3, 0, 180), rect('1d1712', x - 31, y - 31, 62, 31, -1), ...flame(x - 12, y - 4, 1.7), ...flame(x + 12, y - 4, 1.7), ...flame(x, y - 3, 2.6), rect('4a2d16', x - 24, y - 7, 48, 6)]],
    statue: [4000, 'Marble champion', 'floor', (x, y) => [rect('c9c4b8', x - 27, y - 26, 54, 26), rect('e4e0d6', x - 14, y - 62, 11, 38), rect('e4e0d6', x + 3, y - 62, 11, 38), poly('e4e0d6', [x - 19, y - 100, x + 19, y - 100, x + 14, y - 60, x - 14, y - 60]), oval('e4e0d6', x, y - 112, 10, 12), poly('e4e0d6', [x + 15, y - 100, x + 32, y - 124, x + 37, y - 119, x + 21, y - 90]), rect('c9c4b8', x + 32, y - 158, 5, 42)]],
    throne: [12000, 'Golden throne', 'floor', (x, y) => [poly('d9a521', [x - 32, y - 112, x - 22, y - 128, x, y - 118, x + 22, y - 128, x + 32, y - 112, x + 32, y, x - 32, y], 3), rect('9c1c1c', x - 21, y - 104, 42, 58), rect('9c1c1c', x - 26, y - 46, 52, 14), rect('d9a521', x - 40, y - 60, 12, 60), rect('d9a521', x + 28, y - 60, 12, 60), oval('4fc3f7', x, y - 113, 5, 5, 1.5)]],
    redrug: [200, 'Red rug', 'rug', (x, y) => [oval('9c1c1c', x, y, 170, 24), oval(null, x, y, 150, 18, 2)]],
    bluerug: [200, 'Blue rug', 'rug', (x, y) => [poly('2f5fa8', [x - 150, y - 20, x + 150, y - 20, x + 175, y + 20, x - 175, y + 20]), poly('c8962e', [x - 134, y - 14, x + 134, y - 14, x + 152, y + 14, x - 152, y + 14], 1), poly('2f5fa8', [x - 126, y - 10, x + 126, y - 10, x + 142, y + 10, x - 142, y + 10], 1)]],
    bearskin: [1200, 'Bearskin', 'rug', (x, y) => [poly('5b3a1e', [x - 150, y - 18, x - 90, y - 12, x + 80, y - 12, x + 130, y - 22, x + 120, y - 4, x + 150, y, x + 120, y + 6, x + 130, y + 22, x + 80, y + 14, x - 90, y + 14, x - 150, y + 20, x - 120, y]), oval('6d4726', x + 145, y, 24, 14), oval('5b3a1e', x + 138, y - 12, 6, 5), oval('5b3a1e', x + 138, y + 12, 6, 5)]],
    ironlight: [700, 'Iron chandelier', 'ceiling', (x, y) => [line([x, y, x, y + 34], 3), line([x - 46, y + 48, x, y + 32, x + 46, y + 48], 3), rect('3b3733', x - 50, y + 48, 100, 6), ...[-44, -15, 15, 44].flatMap(d => [rect('fff4d6', x + d - 3, y + 38, 6, 10, 1), ...flame(x + d, y + 38, 0.8)])]],
    goldlight: [6000, 'Golden chandelier', 'ceiling', (x, y) => [line([x, y, x, y + 26], 3), poly('d9a521', [x - 58, y + 38, x, y + 24, x + 58, y + 38, x + 40, y + 60, x, y + 68, x - 40, y + 60]), ...[-52, -26, 0, 26, 52].flatMap(d => [rect('fff4d6', x + d - 3, y + 24, 6, 12, 1), ...flame(x + d, y + 24, 0.9), oval('cfe6ef', x + d * 0.7, y + 68 - Math.abs(d) * 0.12, 3, 5, 1)])]],
  };

  // ---- Walls and floors: [price, name, colour, pattern, second colour] ----
  const walls = {
    planks: [0, 'Wooden planks', '8a6238', 'planks', '6b4a28'],
    plaster: [200, 'White plaster', 'd9cdb4', 'plain', 'd9cdb4'],
    stone: [600, 'Castle stone', '8d857a', 'bricks', '6d665c'],
    red: [900, 'Red stripes', '8a2626', 'stripes', '731c1c'],
    blue: [900, 'Blue stripes', '2c4a7c', 'stripes', '23406e'],
    green: [900, 'Green diamonds', '3c6b45', 'diamonds', 'c8b060'],
    marble: [5000, 'White marble', 'e6e2da', 'bricks', 'c9c4b8'],
    gold: [25000, 'Gold leaf', 'd9a521', 'diamonds', 'fff0a8'],
  };
  const floors = {
    dirt: [0, 'Packed dirt', '9c7a4c', 'plain', '9c7a4c'],
    boards: [150, 'Floorboards', '7a5230', 'boards', '5e3d21'],
    tiles: [600, 'Checkered tiles', 'd9d2c3', 'check', '3b3733'],
    terracotta: [500, 'Terracotta', 'b5653a', 'check', '9a5230'],
    marblefloor: [5000, 'Marble', 'ece8e0', 'check', 'c4ccd6'],
  };

  // ---- Homes. Slots are places for furniture; bigger homes have more. ----
  const SLOTS = {
    wall1: ['wall', 170, 118, 'Left wall'], wall2: ['wall', 470, 118, 'Right wall'], wall3: ['wall', 320, 112, 'Middle wall'],
    floor1: ['floor', 78, 292, 'Far left'], floor2: ['floor', 562, 292, 'Far right'],
    floor3: ['floor', 222, 272, 'Centre left'], floor4: ['floor', 418, 272, 'Centre right'],
    rug: ['rug', 320, 346, 'Rug'], ceiling: ['ceiling', 320, 0, 'Ceiling'],
  };
  const homes = {
    hut: [1000, 'Hut', ['wall1', 'floor1', 'floor2']],
    cottage: [8000, 'Cottage', ['wall1', 'wall2', 'floor1', 'floor2', 'rug']],
    villa: [40000, 'Villa', ['wall1', 'wall2', 'wall3', 'floor1', 'floor2', 'floor3', 'rug', 'ceiling']],
    palace: [200000, 'Palace', Object.keys(SLOTS)],
  };

  const HORIZON = 235;
  const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

  function wallShapes([, , a, pattern, b]) {
    const s = [rect(a, 0, 0, 640, HORIZON, -1)];
    if (pattern === 'planks') for (let y = 0; y < HORIZON; y += 26) s.push(rect(b, 0, y, 640, 2, -1));
    if (pattern === 'stripes') for (let x = 0; x < 640; x += 40) s.push(rect(b, x, 0, 20, HORIZON, -1));
    if (pattern === 'bricks') for (let r = 0; r * 24 < HORIZON; r++) {
      s.push(rect(b, 0, r * 24, 640, 1.5, -1));
      for (let x = r % 2 ? 32 : 0; x < 640; x += 64) s.push(rect(b, x, r * 24, 1.5, Math.min(24, HORIZON - r * 24), -1));
    }
    if (pattern === 'diamonds') for (let r = 0; r < 6; r++) for (let x = r % 2 ? 40 : 20; x < 640; x += 40) s.push(poly(b, [x, r * 40 + 10, x + 5, r * 40 + 18, x, r * 40 + 26, x - 5, r * 40 + 18], -1));
    return s;
  }
  function floorShapes([, , a, pattern, b]) {
    const s = [rect(a, 0, HORIZON, 640, 185, -1)];
    const at = (x, y) => 320 + (x - 320) * (1 + (y - HORIZON) / 150); // simple perspective
    const rows = [235, 252, 275, 306, 348, 420];
    if (pattern === 'boards') for (let x = -60; x <= 700; x += 38) s.push([rgb(b), 1.5, [at(x, HORIZON), HORIZON, at(x, 420), 420]]);
    if (pattern === 'check') for (let r = 0; r < 5; r++) for (let i = -2; i < 18; i++) if ((i + r) % 2) {
      const [t, u] = [rows[r], rows[r + 1]];
      s.push(poly(b, [at(i * 40, t), t, at(i * 40 + 40, t), t, at(i * 40 + 40, u), u, at(i * 40, u), u], -1));
    }
    return s;
  }
  function frame(type) {
    if (type === 'hut') return [rect('4a2d16', 0, 0, 640, 14), rect('4a2d16', 26, 0, 18, HORIZON), rect('4a2d16', 596, 0, 18, HORIZON), rect('5b3a1e', 286, 96, 68, 140, 3), oval('c8962e', 342, 168, 4, 4, 1)];
    const window = (x, y) => [rect('5b3a1e', x - 30, y - 38, 60, 76, 3), rect('8fc3e8', x - 24, y - 32, 48, 64), line([x, y - 32, x, y + 32]), line([x - 24, y, x + 24, y])];
    if (type === 'cottage') return [rect('5b3a1e', 0, 0, 640, 18), rect('5b3a1e', 0, HORIZON - 10, 640, 10), rect('5b3a1e', 238, 18, 12, 207), rect('5b3a1e', 390, 18, 12, 207), ...window(320, 118)];
    const column = x => [rect('e4e0d6', x - 15, 22, 30, 205), rect('c9c4b8', x - 22, 14, 44, 13), rect('c9c4b8', x - 22, 222, 44, 13), line([x - 5, 30, x - 5, 219], 1), line([x + 5, 30, x + 5, 219], 1)];
    if (type === 'villa') return [rect('c9c4b8', 0, 0, 640, 15), ...column(28), ...column(612)];
    return [rect('d9a521', 0, 0, 640, 16), rect('d9a521', 0, HORIZON - 9, 640, 9), ...[28, 246, 394, 612].flatMap(column)];
  }

  // Everything drawn behind the people.
  function houseScene(h) {
    const s = [...wallShapes(walls[h.wall]), ...floorShapes(floors[h.floor]), line([0, HORIZON, 640, HORIZON], 3), ...frame(h.type)];
    for (const k of ['wall3', 'wall1', 'wall2', 'ceiling', 'rug', 'floor3', 'floor4', 'floor1', 'floor2']) {
      if (homes[h.type][2].includes(k) && h.slots[k]) s.push(...furniture[h.slots[k]][3](SLOTS[k][1], SLOTS[k][2]));
    }
    return s;
  }

  // Keeps only known, well-formed parts of a house. Null if it is not a house at all.
  function cleanHouse(h) {
    if (!h || typeof h !== 'object' || !own(homes, h.type)) return null;
    const out = { type: h.type, wall: own(walls, h.wall) ? h.wall : 'planks', floor: own(floors, h.floor) ? h.floor : 'dirt', slots: {} };
    for (const k of homes[h.type][2]) if (h.slots && own(furniture, h.slots[k]) && furniture[h.slots[k]][2] === SLOTS[k][0]) out.slots[k] = h.slots[k];
    return out;
  }

  // Up to 8 people, as [x, y, scale].
  const houseSpots = [[320, 384, 1.3], [215, 380, 1.3], [425, 380, 1.3], [115, 384, 1.3], [525, 384, 1.3], [268, 342, 1.1], [372, 342, 1.1], [165, 340, 1.1]];

  // ---- Casino ----
  const casinoSpots = [[232, 268, 1], [408, 268, 1], [146, 274, 1], [494, 274, 1], [60, 284, 1], [580, 284, 1]];
  const dealerSpot = [320, 262, 1];
  const casinoBack = () => [
    ...wallShapes([0, '', '6e1a24', 'diamonds', 'a8782a']), ...floorShapes([0, '', '4a1620', 'plain', '4a1620']),
    rect('c8962e', 0, 0, 640, 12), rect('5b3a1e', 0, 200, 640, 35),
    ...[40, 600].flatMap(x => [poly('9c1c1c', [x - 40, 12, x + 40, 12, x + (x < 300 ? -8 : 34), 200, x + (x < 300 ? -34 : 8), 200]), line([x, 12, x + (x < 300 ? -20 : 20), 200], 1)]),
    ...furniture.goldlight[3](180, 12), ...furniture.goldlight[3](460, 12),
  ];
  const casinoFront = () => [
    poly('5b3a1e', [30, 262, 610, 262, 640, 300, 640, 372, 540, 410, 100, 410, 0, 372, 0, 300], 3),
    poly('1f6b3c', [40, 268, 600, 268, 628, 302, 628, 362, 532, 396, 108, 396, 12, 362, 12, 302], 2),
    line([120, 330, 220, 344, 320, 348, 420, 344, 520, 330], 1.5),
  ];

  const encode = shapes => shapes.map(([f, w, p]) => `${f},${w},${p.map(v => Math.round(v * 10) / 10).join(',')}`).join('~');
  const toSvg = (shapes, box = '0 0 640 420') => `<svg viewBox="${box}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${shapes.map(([f, w, p]) => {
    const colour = f < 0 ? 'none' : '#' + f.toString(16).padStart(6, '0');
    return `<polyline points="${p.map(v => Math.round(v * 10) / 10).join(' ')}${f < 0 ? '' : ` ${p[0]} ${p[1]}`}" fill="${colour}" stroke="${w < 0 ? 'none' : '#000'}" stroke-width="${Math.max(w, 0)}"/>`;
  }).join('')}</svg>`;

  return { furniture, walls, floors, homes, SLOTS, houseScene, cleanHouse, houseSpots, casinoSpots, dealerSpot, casinoBack, casinoFront, wallShapes, floorShapes, encode, toSvg };
});
