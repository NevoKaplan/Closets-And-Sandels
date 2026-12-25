// Computer opponents. Follows the game's own generator (randomise_gladiator),
// but runs on the server so both players get the same enemies.
const rnd = n => (n < 1 ? 0 : Math.floor(Math.random() * n)); // 0..n-1
const between = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

const FIRST = ['Cadmus', 'Viridian', 'Borlag', 'Hesta', 'Drusus', 'Mordecai', 'Ursula', 'Kragg', 'Septimus', 'Vexa', 'Oswin', 'Thessaly', 'Grimbold', 'Nerva', 'Ragnar', 'Isolde'];
const LAST = ['Firestone', 'the Master', 'Bonebreaker', 'the Quiet', 'Ironjaw', 'the Lucky', 'Sandstorm', 'of the Pit', 'Halfhand', 'the Loud', 'Redblade', 'the Patient'];

const SPELLS = [[0, 1, 1], [4, 2, 6, 6, 48], [6, 5, 40], [8, 3, 34, 39, 47], [10, 7, 30, 37], [12, 9, 44], [15, 41, 45, 46], [16, 4, 36], [20, 8, 31], [24, 5, 35], [25, 33], [30, 32], [40, 43], [50, 42], [60, 49]];
const slots = l => (l >= 40 ? 6 : l >= 30 ? 5 : l >= 20 ? 4 : l >= 15 ? 3 : l >= 6 ? 2 : 1);

function botName(taken) {
  let name;
  do name = `${FIRST[rnd(FIRST.length)]} ${LAST[rnd(LAST.length)]}`; while (taken.includes(name));
  return name;
}

function foe(level, taken = []) {
  level = Math.max(1, Math.min(50, Math.round(level) || 1));
  const name = botName(taken);

  const stats = Array(8).fill(1); // strength speed attack defence vitality charisma stamina magicka
  for (let left = Math.ceil(level * 5) - 8; left > 0;) {
    const take = 1 + rnd(Math.round(left / 3));
    stats[rnd(8)] += take;
    left -= take;
  }

  const armour = () => {
    let n = between(level - 14, level + 4);
    n = n > 50 ? 47 + rnd(3) : n;
    n = Math.max(0, Math.min(25, Math.floor(n / 2)));
    return n > 1 ? n : 0;
  };
  const enchant = weapon => {
    if (!weapon || between(level * 10, 500) <= 450) return [0, 0];
    return [level <= 10 ? 1 : between(1, level <= 25 ? 2 : 3), between(2, 5)];
  };

  let weapon = 0;
  let ranged = 0;
  if (level > 1) {
    weapon = [() => between(1, Math.min(level, 20)), () => 21 + Math.min(19, rnd(level / 2)), () => 41 + Math.min(19, rnd(level / 2))][rnd(3)]();
    if (between(1, 80) >= 50 - level) ranged = 61 + Math.min(19, rnd(level / 2));
  }
  if (weapon === 59) weapon = 58; // the game has no artwork for 59
  const [pot, type] = enchant(weapon);
  const [pot2, type2] = enchant(ranged);
  const spells = SPELLS.filter(s => stats[7] >= s[0]).flatMap(s => s.slice(1));

  const f = Array(50).fill(0);
  f[0] = name;
  f[1] = 1 + rnd(18);
  f[2] = 1 + rnd(21);
  f[3] = 1;
  f[4] = 1 + rnd(40);
  f[5] = 1 + rnd(24);
  if (level > 1) for (let i = 6; i <= 12; i++) f[i] = armour();
  f[13] = weapon;
  f[14] = level > 1 && rnd(4) === 3 ? armour() : 0;
  if (f[14] === 13) f[14] = 12; // no artwork for 13 either
  stats.forEach((v, i) => { f[16 + i] = v; });
  f[24] = level;
  f[26] = 125;
  f[27] = 1;
  f[30] = 1;
  f[32] = pot;
  f[33] = type;
  for (let i = 0; i < 6; i++) f[34 + i] = i < slots(level) ? spells[rnd(spells.length)] : 1;
  f[40] = slots(level);
  f[42] = 1;
  f[45] = ranged;
  f[46] = pot2;
  f[47] = type2;
  f[48] = 5;
  f[49] = 1;
  return f.join(',');
}

module.exports = { foe, botName };
