// Items from the game's own tables, shared by the server and the loadout screen.
(function (root, make) {
  if (typeof module === 'object') module.exports = make();
  else root.Catalog = make();
})(this, function () {
  // [id, name, min damage, max damage]
  const melee = [
    [1, "Dagger", 3, 9],
    [2, "Shortsword", 4, 16],
    [3, "Dirk", 5, 25],
    [4, "Gladius", 6, 36],
    [5, "Broadsword", 7, 49],
    [6, "Claymore", 8, 64],
    [7, "Bastard Sword", 9, 81],
    [8, "Longsword", 10, 100],
    [9, "Knight Sword", 12, 144],
    [10, "Silver Longsword", 14, 196],
    [11, "Heartblade", 16, 256],
    [12, "Crystal Sword", 18, 324],
    [13, "Rapier", 19, 361],
    [14, "Cutlas", 20, 400],
    [15, "Scimitar", 21, 441],
    [16, "Raj Scimitar", 22, 484],
    [17, "Katana", 23, 529],
    [18, "Ancestor Katana", 24, 576],
    [19, "Kensai Spirit", 25, 625],
    [20, "Daikatana", 26, 676],
    [21, "Cleaver", 4, 16],
    [22, "Hand axe", 5, 20],
    [23, "Bronze axe", 6, 24],
    [24, "Hatchet", 8, 32],
    [25, "Warrior axe", 10, 40],
    [26, "Berserker axe", 15, 60],
    [27, "Greensteel axe", 18, 72],
    [28, "Madman's cleaver", 20, 80],
    [29, "Greataxe", 25, 100],
    [30, "Iron greataxe", 30, 120],
    [31, "Steel battleaxe", 35, 140],
    [32, "Blacksteel battleaxe", 40, 160],
    [33, "Ogre battleaxe", 45, 180],
    [34, "Hunter spear", 50, 200],
    [35, "Ramhead sickle", 60, 240],
    [36, "Halberd", 70, 280],
    [37, "Awl Pike", 80, 320],
    [38, "Poleaxe", 90, 360],
    [39, "Pilum", 100, 400],
    [40, "Reaper scythe", 110, 440],
    [41, "Blackjack", 4, 12],
    [42, "Hammer", 5, 15],
    [43, "Knuckle Duster", 8, 24],
    [44, "Wooden club", 10, 30],
    [45, "Iron Mace", 15, 45],
    [46, "Steel Mace", 20, 60],
    [47, "Spiked Mace", 25, 75],
    [48, "Warhammer", 30, 90],
    [49, "Morning Star", 35, 105],
    [50, "Studded Mace", 40, 120],
    [51, "Maul", 45, 135],
    [52, "Spiked Maul", 50, 150],
    [53, "Sledgehammer", 60, 180],
    [54, "Claw Hammer", 70, 210],
    [55, "Heavy Mallet", 80, 250],
    [56, "Imperial Warhammer", 90, 270],
    [57, "Bonecrusher Cudgel", 100, 30],
    [58, "Quake Staff", 120, 360],
    [60, "Dual Maul", 160, 480],
    [201, "Shamrock", 5, 19],
    [202, "The Scurvy Blade", 10, 30],
    [203, "Axe of Persuasion", 20, 80],
    [204, "Pillar of Spheracles", 25, 100],
    [205, "Hammer of Ownage", 25, 100],
    [206, "Contemplation", 30, 110],
    [207, "The Crystal Falchion", 40, 150],
    [210, "Wicks Staff", 30, 300],
    [220, "Blade of the Empire", 200, 800],
  ];
  const ranged = [
    [61, "Children's Slingshot", 4, 16],
    [62, "Iron Slingshot", 5, 25],
    [63, "Oak Slingshot", 6, 36],
    [64, "Shuriken", 7, 49],
    [65, "Yew Bow", 8, 64],
    [66, "Hunter's Bow", 9, 81],
    [67, "Tracker's Bow", 10, 100],
    [68, "Oak Longbow", 11, 121],
    [69, "Steel Longbow", 12, 144],
    [70, "Reinforced Longbow", 13, 169],
    [71, "Crabclaw Bow", 14, 196],
    [72, "Batwing Bow", 15, 225],
    [73, "Kraken Bow", 16, 256],
    [74, "Wyvern Bow", 17, 289],
    [75, "Seer's Bow", 18, 324],
    [76, "Ironforge Warbow", 19, 361],
    [77, "Titanium Warbow", 20, 400],
    [78, "Knight Crossbow", 21, 441],
    [79, "Falcon Crossbow", 22, 484],
    [80, "Doombolt Crossbow", 23, 529],
  ];
  // [id, name, description]
  const items = [
    [2, "Small health potion", "Heals 25% of your health"],
    [3, "Medium health potion", "Heals 50% of your health"],
    [4, "Large health potion", "Heals 75% of your health"],
    [5, "Maximum health potion", "Heals all of your health"],
    [6, "Medium stamina vial", "Replentish 50% of your stamina"],
    [7, "Maximum stamina vial", "Totally replentishes your stamina"],
    [8, "Medium armour oil", "Repairs 50% of your remaining armour"],
    [9, "Maximum armour oil", "Totally repairs your remaining armour"],
    [30, "Fireball", "A ranged fireball that does 80-160 damage to opponents"],
    [31, "Hell Fireball", "A ranged fireball that does 150-450 damage to opponents"],
    [32, "Dire Fireball", "A ranged fireball that does 300-600 damage to opponents"],
    [33, "Little Fat Kid", "Unleash the power of the Little Fat Kid to shrink and weaken your opponent"],
    [34, "Lightning Bolt", "Close-ranged lightning bolts leap at your opponent for 100-200 damage"],
    [35, "Frightning Bolt", "Devastating lightning bolts that do 200-400 damage"],
    [36, "Ghost Strike", "Phase next to your opponent for a power attack, then phase back"],
    [37, "Whirlwind", "A powerful whirlwind attack that requires no psyching up to cause grievous damage"],
    [38, "Gale", "A gust of wind that knocks your opponent back a great distance"],
    [39, "Command", "Command your opponent move towards you and meet you in melee combat"],
    [40, "Swift Sandals", "Double your movement speed for a short time"],
    [41, "Bloodlust", "Increases your strength , but reduces your agility for a short time"],
    [42, "Colossus", "Turn into a massive colossus with huge strength and attack for a short time"],
    [43, "Rejuvinate", "Totally heals your health, replentishes your stamina and repairs your armour"],
    [44, "Weaken Armour", "Destroys up to three pieces of your opponent's armour"],
    [45, "Boundless Energy", "Unlimited stamina for a short time"],
    [46, "Regenerate", "Your health will replentish quickly each turn for a short time"],
    [47, "Adulation", "Magically charm the crowd"],
    [48, "Teleport", "Teleport to a random spot on the arena sands"],
    [49, "Molten Death", "Unleash molten rocks from the heavens. Does 400-800 damage"],
  ];
  // Armour sets, all with every piece. The number is both the id and the strength.
  const armour = [[2, "Peasant"], [3, "Cutpurse"], [4, "Brigand"], [5, "Militia"], [6, "Veteran"], [7, "Hoplite"], [8, "Swashbuckler"], [9, "Retarius"], [10, "Myrmidon"], [11, "Legion"], [12, "Warlord"], [13, "Centurion"], [14, "Knight"], [15, "Paladin"], [16, "Templar"], [17, "Cavalier"], [18, "Crusader"], [19, "Avenger"], [20, "Infernal"], [21, "Samurai"], [22, "Demon-plate"], [23, "Conquerer"], [24, "Automaton"], [25, "Champions"]];
  const pieces = ["helmet", "shoulderguard", "breastplate", "gauntlet", "greaves", "shinguard", "boot", "shield"];
  // The game has no artwork for these, so they are not offered.
  const noArt = { shield: [13] };
  // Sheet fields that change hands with each piece of gear.
  const gearFields = { weapon: [13, 32, 33], ranged: [45, 46, 47], helmet: [9], shoulderguard: [6], breastplate: [8], gauntlet: [7], greaves: [10], shinguard: [11], boot: [12], shield: [14] };
  const armourFor = p => armour.filter(a => !(noArt[p] || []).includes(a[0]));
  const enchantments = [[0, 'None'], [2, 'Flame'], [3, 'Frost'], [4, 'Poison'], [5, 'Wraith']];

  // ---- What each level can use, following the game's shops ----
  const UNLOCK = { 201: 5, 202: 10, 203: 20, 204: 25, 205: 25, 206: 30, 207: 35, 210: 35, 220: 50 };
  const weaponLevel = id => UNLOCK[id] || Math.ceil(((id - 1) % 20 + 1) * 2.5);
  const armourLevel = id => (id <= 4 ? 1 : id <= 6 ? 6 : 6 * Math.ceil((id - 3) / 3));
  const ITEM_LEVEL = { 2: 4, 3: 8, 4: 16, 5: 24, 6: 8, 7: 16, 8: 10, 9: 20, 30: 10, 31: 20, 32: 30, 33: 25, 34: 8, 35: 24, 36: 16, 37: 10, 38: 4, 39: 8, 40: 6, 41: 15, 42: 50, 43: 40, 44: 12, 45: 15, 46: 15, 47: 8, 48: 3, 49: 50 };
  const itemLevel = id => ITEM_LEVEL[id];
  const slots = l => (l >= 40 ? 6 : l >= 30 ? 5 : l >= 20 ? 4 : l >= 15 ? 3 : l >= 6 ? 2 : 1);
  const ammo = l => (l < 9 ? 5 : l < 23 ? 10 : l < 28 ? 15 : l < 35 ? 20 : l < 45 ? 25 : 30);
  const potency = l => (l <= 10 ? 1 : l <= 25 ? 2 : 3);

  const levels = [[5, 'Rookie'], [10, 'Fighter'], [20, 'Veteran'], [30, 'Elite'], [40, 'Champion'], [50, 'Maxed']];
  const statNames = ['Strength', 'Agility', 'Attack', 'Defence', 'Vitality', 'Charisma', 'Stamina', 'Magicka'];

  // look: skin, hair colour, features, hair, facial hair. stats: how points are shared
  // out, in statNames order. weapons and items: first choices, best first.
  const characters = [
    { id: 'gladiator', name: 'Gladiator', about: 'Good at everything', look: [1, 3, 1, 1, 0], stats: [3, 3, 3, 3, 3, 1, 2, 1], weapons: [1, 20], enchant: 2, shield: true, set: 1, items: [5, 43, 9, 4, 36, 3, 8, 41, 2] },
    { id: 'berserker', name: 'Berserker', about: 'Huge axes, little defence', look: [2, 6, 1, 12, 9], stats: [6, 2, 5, 1, 3, 1, 3, 1], weapons: [21, 40], enchant: 2, shield: false, set: 2, bare: true, items: [42, 41, 5, 37, 7, 4, 3, 2] },
    { id: 'guardian', name: 'Guardian', about: 'Tough and hard to hit', look: [3, 1, 1, 5, 4], stats: [3, 1, 2, 6, 5, 1, 2, 1], weapons: [41, 60], enchant: 3, shield: true, set: 0, items: [9, 43, 5, 46, 4, 8, 3, 2] },
    { id: 'archer', name: 'Archer', about: 'Fights from far away', look: [1, 9, 1, 20, 0], stats: [2, 6, 5, 2, 2, 1, 3, 1], weapons: [1, 20], enchant: 4, shield: false, bow: true, set: 3, items: [38, 40, 48, 5, 4, 45, 3, 2] },
    { id: 'mage', name: 'Mage', about: 'A full set of spells', look: [5, 14, 1, 30, 16], stats: [1, 2, 2, 2, 3, 1, 4, 7], weapons: [1, 20], enchant: 5, shield: false, set: 4, bare: true, items: [49, 32, 35, 43, 31, 33, 34, 30, 38, 48] },
    { id: 'showman', name: 'Showman', about: 'Taunts and charms the crowd', look: [7, 18, 1, 8, 2], stats: [2, 3, 3, 2, 3, 6, 2, 1], weapons: [41, 60], enchant: 4, shield: true, set: 5, bare: true, items: [47, 39, 44, 5, 33, 7, 4, 2] },
  ];

  const has = (list, id) => list.some(x => x[0] === id);
  const byId = id => characters.find(c => c.id === id);

  function statsFor(char, level) {
    if (level >= 50) return Array(8).fill(50);
    const w = byId(char).stats;
    const s = Array(8).fill(1);
    for (let left = level * 5; left > 0; left--) {
      let best = -1;
      for (let i = 0; i < 8; i++) if (s[i] < 50 && (best < 0 || s[i] / w[i] < s[best] / w[best])) best = i;
      s[best]++;
    }
    return s;
  }

  // The ready-made gear for a character at a level.
  function kit(char, level) {
    const c = byId(char);
    const best = (lo, hi) => {
      for (let i = hi; i >= lo; i--) if (weaponLevel(i) <= level && has([...melee, ...ranged], i)) return i;
      return lo;
    };
    // Classes at the same level wear different sets, so they can be told apart.
    const set = Math.max(2, armour.filter(a => armourLevel(a[0]) <= level).pop()[0] - c.set);
    const l = { char, level, weapon: best(...c.weapons), weaponEnchant: c.enchant, ranged: best(61, 80), rangedEnchant: 3, items: [] };
    for (const p of pieces) l[p] = has(armourFor(p), set) ? set : set - 1;
    if (!c.shield) l.shield = 0;
    if (c.bare) l.helmet = 0;
    const can = c.items.filter(i => itemLevel(i) <= level);
    for (let i = 0; i < 6; i++) l.items.push(i < slots(level) ? can[i % can.length] : 1);
    return l;
  }

  // Turns a loadout into the game's 50-field character sheet, or null if it is not
  // valid for its level.
  function sandboxDna(l, name) {
    if (!l || typeof l !== 'object' || !byId(l.char) || !has(levels, l.level)) return null;
    if (!Array.isArray(l.items) || l.items.length !== 6) return null;
    const c = byId(l.char);
    const n = l.level;
    if (!has(melee, l.weapon) || weaponLevel(l.weapon) > n) return null;
    if (l.ranged !== 0 && (!has(ranged, l.ranged) || weaponLevel(l.ranged) > n)) return null;
    if (!has(enchantments, l.weaponEnchant) || !has(enchantments, l.rangedEnchant)) return null;
    if (!pieces.every(p => l[p] === 0 || (has(armourFor(p), l[p]) && armourLevel(l[p]) <= n))) return null;
    if (!l.items.every((i, k) => i === 1 || (has(items, i) && itemLevel(i) <= n && k < slots(n)))) return null;
    const f = Array(50).fill(0);
    f[0] = name;
    c.look.forEach((v, i) => { f[1 + i] = v; });
    [l.shoulderguard, l.gauntlet, l.breastplate, l.helmet, l.greaves, l.shinguard, l.boot, l.weapon, l.shield]
      .forEach((v, i) => { f[6 + i] = v; });
    statsFor(l.char, n).forEach((v, i) => { f[16 + i] = v; });
    f[24] = n;
    f[26] = 125;
    f[27] = 1;
    f[30] = 1;
    f[32] = l.weaponEnchant ? potency(n) : 0;
    f[33] = l.weaponEnchant;
    l.items.forEach((v, i) => { f[34 + i] = v; });
    f[40] = slots(n);
    f[42] = 1;
    f[45] = l.ranged;
    f[46] = l.ranged && l.rangedEnchant ? potency(n) : 0;
    f[47] = l.ranged ? l.rangedEnchant : 0;
    f[48] = ammo(n);
    f[49] = c.bow && l.ranged ? 2 : 1;
    return f.join(',');
  }

  return { gearFields, melee, ranged, items, armour, armourFor, pieces, enchantments, levels, characters, statNames, weaponLevel, armourLevel, itemLevel, slots, statsFor, kit, sandboxDna };
});
