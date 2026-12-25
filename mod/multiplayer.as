// Runs on the first frame of the game, before any original script. Everything
// multiplayer lives in _global.mp and attaches itself at runtime from mp.tick.
// Versus and sandbox: each client plays as "hero" and the remote player drives
// "villain", mirrored left/right.
// Co-op: both clients show the same fight. "hero" is whichever teammate is in the
// arena. That teammate's client is in charge: it sends the hero's action and the
// AI's action, and the other client watches.
if(_global.mp == undefined)
{
   _global.mp = new Object();
   _global.mp.on = false;
   _global.mp.queue = new Array();
}
_global.mp.charFields = new Array("hitpoints","staminaleft","armourclass","armourclass_max","psyche_up","ammo_left","equipped_weapon","strength","speed","attack","defence","charisma","magicka","stamina","vitality","helmet","shoulderguard","breastplate","gauntlet","greaves","shinguard","boot","shield","weapon","secondary_weapon","inventory1","inventory2","inventory3","inventory4","inventory5","inventory6","inventory_action");
_global.mp.flagFields = new Array("burning","frozen","poison","life_stolen","taunted1","taunted2");
_global.mp.spellFields = new Array("spell_colossus","spell_little_fat_kid","spell_swiftsandals","spell_bloodlust","spell_regenerate","spell_boundless_energy");
_global.mp.gearFields = new Array("helmet","shoulderguard","breastplate","gauntlet","greaves","shinguard","boot","shield","equipped_weapon");
_global.mp.tell = function(line)
{
   flash.external.ExternalInterface.call("mpFromGame",line);
};
_global.mp.num = function(v)
{
   v = Number(v);
   if(isNaN(v))
   {
      return 0;
   }
   return v;
};
// Shared dice: both clients draw the same sequence for a given action.
_global.mp.rb = function(a, b)
{
   var m = _global.mp;
   m.seed = m.seed * 16807 % 2147483647;
   m.draws += 1;
   var r = a + Math.floor(m.seed / 2147483647 * (b - a + 1));
   if(m.replaying && a == -2000 && b == 2000)
   {
      return - r;
   }
   return r;
};
_global.mp.mirror = function(d)
{
   if(d.substr(d.length - 5) == "right")
   {
      return d.substr(0,d.length - 5) + "left";
   }
   if(d.substr(d.length - 4) == "left")
   {
      return d.substr(0,d.length - 4) + "right";
   }
   return d;
};
_global.mp.packChar = function(c, a, flip)
{
   var m = _global.mp;
   var o = new Array();
   var i;
   var x = Math.round(a._x);
   if(flip)
   {
      x = - x;
   }
   o.push(x);
   o.push(Math.round(Math.abs(a._yscale)));
   o.push(m.num(a.oldscale));
   i = 0;
   while(i < m.spellFields.length)
   {
      var s = a[m.spellFields[i]];
      if(s == undefined)
      {
         s = -1;
      }
      o.push(s);
      i++;
   }
   i = 0;
   while(i < m.charFields.length)
   {
      o.push(m.num(c[m.charFields[i]]));
      i++;
   }
   i = 0;
   while(i < m.flagFields.length)
   {
      if(c[m.flagFields[i]] == true)
      {
         o.push(1);
      }
      else
      {
         o.push(0);
      }
      i++;
   }
   return o.join(",");
};
// remoteView = true packs the state as the other client sees it.
_global.mp.pack = function(remoteView)
{
   var m = _global.mp;
   var g = _root.arena.gladiators;
   var h = m.packChar(_root.game.hero,g.hero,remoteView);
   var v = m.packChar(_root.game.villain,g.villain,remoteView);
   if(remoteView)
   {
      return g.hero.gladiator_dir + "|" + v + "|" + h;
   }
   return g.hero.gladiator_dir + "|" + h + "|" + v;
};
_global.mp.unpackChar = function(str, c, a, sign)
{
   var m = _global.mp;
   var p = str.split(",");
   var i;
   var n = 0;
   a._x = Number(p[n]);
   n++;
   a._yscale = Number(p[n]);
   a._xscale = sign * Number(p[n]);
   n++;
   a.oldscale = Number(p[n]);
   n++;
   i = 0;
   while(i < m.spellFields.length)
   {
      a[m.spellFields[i]] = Number(p[n]);
      n++;
      i++;
   }
   var gear = "";
   var gear2 = "";
   i = 0;
   while(i < m.gearFields.length)
   {
      gear += m.num(c[m.gearFields[i]]) + ",";
      i++;
   }
   i = 0;
   while(i < m.charFields.length)
   {
      c[m.charFields[i]] = Number(p[n]);
      n++;
      i++;
   }
   i = 0;
   while(i < m.flagFields.length)
   {
      c[m.flagFields[i]] = p[n] == "1";
      n++;
      i++;
   }
   i = 0;
   while(i < m.gearFields.length)
   {
      gear2 += m.num(c[m.gearFields[i]]) + ",";
      i++;
   }
   if(gear != gear2)
   {
      _root.updatecharacter(c,a);
   }
   a.struck = null;
   a.shove = null;
   a.charging = null;
   a.destination = null;
   a.grounded = null;
   a.fired = false;
   a._y = 200;
};
_global.mp.unpack = function(state)
{
   var m = _global.mp;
   var g = _root.arena.gladiators;
   var p = state.split("|");
   var s = 1;
   if(p[0] == "left")
   {
      s = -1;
   }
   g.hero.gladiator_dir = p[0];
   if(s == 1)
   {
      g.villain.gladiator_dir = "left";
   }
   else
   {
      g.villain.gladiator_dir = "right";
   }
   m.unpackChar(p[1],_root.game.hero,g.hero,s);
   m.unpackChar(p[2],_root.game.villain,g.villain,- s);
   _root.battlevalues(_root.game.hero);
   _root.battlevalues(_root.game.villain);
};
// The parts of the state that must match exactly on both sides. Leaves out facing
// and x (may differ by a rounding step) and the trailing inventory and status
// flags (used up when a turn starts, before the next state is sent).
_global.mp.rules = function(state)
{
   var p = state.split("|");
   var a = p[1].split(",");
   var b = p[2].split(",");
   return a.slice(1,a.length - 13).join(",") + "|" + b.slice(1,b.length - 13).join(",");
};
// Finish any knockback slide right now so positions are settled between actions.
_global.mp.settle = function()
{
   var m = _global.mp;
   if(m.tween != null)
   {
      m.tween.stop();
      m.tweenClip._x = Math.max(-2100,Math.min(2100,m.tweenEnd));
      m.tween = null;
   }
};
_global.mp.beginAction = function(ov, seed, state, replaying)
{
   var m = _global.mp;
   m.seed = seed;
   m.draws = 0;
   m.replaying = replaying;
   m.unpack(state);
   ov.demand_move = 1;
   ov.taunttimer = 0;
   ov.bullet_in_air = false;
   ov.damage = 0;
   ov.criticalhit = 0;
   ov.attack_chances(ov.game_attacker,ov.game_defender);
};
// Builds a fighter from a character sheet, at full health.
_global.mp.fighter = function(dna)
{
   var m = _global.mp;
   var c = new Object();
   c.charDNA = dna;
   c.character_name = dna.split(",")[0];
   c.statpoints = 0;
   m.freshen(c);
   _root.initcharacter(c,_root.mp_nobody,dna);
   _root.battlevalues(c);
   _root.backup_char(c);
   return c;
};
_global.mp.freshen = function(c)
{
   var m = _global.mp;
   c.staminaleft = 0;
   c.ammo_left = 0;
   c.psyche_up = 1;
   var j = 0;
   while(j < m.flagFields.length)
   {
      c[m.flagFields[j]] = false;
      j++;
   }
};
_global.mp.watching = function()
{
   var m = _global.mp;
   return m.coop && m.heroIdx != m.me;
};
_global.mp.roster = function()
{
   var m = _global.mp;
   if(m.coop)
   {
      return String(m.heroIdx) + String(m.foeIdx);
   }
   return "0";
};
// Puts a fighter's looks and gear on an arena figure that wore someone else's.
_global.mp.dress = function(c, a)
{
   var parts = new Array("head.helmet","head.hair","head.features","head.facehair","torso.breastplate","Lupperarm.shoulderguard","Rupperarm.shoulderguard","Llowerarm.gauntlet","Rlowerarm.gauntlet","Rlowerarm.shield","Lupperleg.greaves","Rupperleg.greaves","Llowerleg.shinguard","Rlowerleg.shinguard","Lfoot.boot","Rfoot.boot");
   var i = 0;
   while(i < parts.length)
   {
      var bits = parts[i].split(".");
      a[bits[0]][bits[1]].removeMovieClip();
      i++;
   }
   a.weapon.realweapon.weapon.removeMovieClip();
   _root.initcolour(c,a);
   _root.updatecharacter(c,a);
   _root.colorhero(c,a);
   if(c.equipped_weapon == 2)
   {
      _root.itemglow(a.weapon,c.secondary_weapon_enchantment_type,c.secondary_weapon_enchantment_potency);
   }
   else
   {
      _root.itemglow(a.weapon,c.weapon_enchantment_type,c.weapon_enchantment_potency);
   }
};
// Co-op: brings teammate or enemy number idx into the arena. side is "hero" or "villain".
_global.mp.bringIn = function(side, idx)
{
   var m = _global.mp;
   var g = _root.arena.gladiators;
   var a = g[side];
   var old = _root.game[side];
   var c;
   var i;
   // Temporary spells end for whoever leaves.
   old.strength = old.backup_strength;
   old.speed = old.backup_speed;
   old.attack = old.backup_attack;
   old.defence = old.backup_defence;
   i = 0;
   while(i < m.spellFields.length)
   {
      a[m.spellFields[i]] = -1;
      i++;
   }
   var limbs = new Array("Rfoot","Lfoot","Rlowerleg","Llowerleg","Rlowerarm","Llowerarm","Rupperarm","Lupperarm");
   i = 0;
   while(i < limbs.length)
   {
      a[limbs[i]].blendMode = "normal";
      i++;
   }
   if(side == "hero")
   {
      m.heroIdx = idx;
      c = m.team[idx];
      _root.arena.combat_panel.herotext = c.character_name;
   }
   else
   {
      m.foeIdx = idx;
      c = m.foes[idx];
      _root.arena.combat_panel.villaintext = c.character_name;
   }
   _root.game[side] = c;
   c.psyche_up = 1;
   var sign = 1;
   if(a._xscale < 0)
   {
      sign = -1;
   }
   a.gotoAndStop("Standing");
   a._yscale = 80 + Math.round(c.strength / 1.5);
   a._xscale = sign * a._yscale;
   a.oldscale = a._yscale;
   m.dress(c,a);
   m.dress(c,g[side + "_shadow"]);
};
// Co-op: a fighter with a teammate left has fallen. Show it, then bring in the teammate.
_global.mp.finishKo = function(ov, oldnext)
{
   var m = _global.mp;
   if(m.ko == "hero")
   {
      m.bringIn("hero",1 - m.heroIdx);
   }
   else
   {
      m.bringIn("villain",1 - m.foeIdx);
   }
   m.ko = null;
   m.endPhase(ov,oldnext);
};
_global.mp.endPhase = function(ov, oldnext)
{
   var m = _global.mp;
   oldnext.call(ov);
   m.phases += 1;
   m.endState = m.pack(false);
};
// Next action from the other client, or undefined while it is still deciding.
_global.mp.take = function()
{
   var m = _global.mp;
   if(m.queue.length == 0)
   {
      if(!m.waiting)
      {
         m.waiting = true;
         m.tell("turn;them");
      }
      return undefined;
   }
   m.waiting = false;
   var act = m.queue.shift().split(";");
   if(m.coop && act[3] != m.roster())
   {
      m.drift += 1;
      if(Number(act[3].charAt(0)) != m.heroIdx)
      {
         m.bringIn("hero",Number(act[3].charAt(0)));
      }
      if(Number(act[3].charAt(1)) != m.foeIdx)
      {
         m.bringIn("villain",Number(act[3].charAt(1)));
      }
   }
   if(m.phases > 1 && m.rules(m.endState) != m.rules(act[4]))
   {
      m.drift += 1;
      m.driftInfo = m.endState + " <> " + act[4];
   }
   return act;
};
// Sends an action chosen on this client and starts it here.
_global.mp.give = function(ov, decision)
{
   var m = _global.mp;
   var seed = 1 + Math.floor(Math.random() * 2147483000);
   m.settle();
   var mine = m.pack(false);
   m.tell("act;" + decision + ";" + seed + ";" + m.roster() + ";" + m.pack(!m.coop));
   m.beginAction(ov,seed,mine,false);
};
_global.mp.tellTeam = function()
{
   var m = _global.mp;
   var line = "team;" + m.heroIdx + ";" + m.foeIdx;
   var all = m.team.concat(m.foes);
   var i = 0;
   while(i < all.length)
   {
      line += ";" + Math.max(0,m.num(all[i].hitpoints)) + ";" + all[i].hitpointsmax;
      i++;
   }
   if(line != m.teamLine)
   {
      m.teamLine = line;
      m.tell(line);
   }
};
// Called once per match, as soon as the arena and its fighters exist.
_global.mp.attach = function(ov)
{
   var m = _global.mp;
   m.ov = ov;
   m.attached = true;
   _root.arena.gotoAndPlay = function(where)
   {
      if(where == "combat_won")
      {
         _global.mp.finished("win");
      }
      else if(where == "combat_lost")
      {
         _global.mp.finished("lose");
      }
   };
   // Each round the game ends its setup by giving the hero an onEnterFrame
   // handler that plays the round out. Catch that and wrap it.
   _root.arena.gladiators.hero.watch("onEnterFrame",function(prop, oldval, newval)
   {
      if(_global.mp.on && typeof newval == "function")
      {
         return _global.mp.hookFight(_global.mp.ov,this,newval);
      }
      return newval;
   });
   if(m.needSkip)
   {
      ov._visible = false;
      var oldphase = ov.getphase;
      ov.getphase = function(what)
      {
         if(_global.mp.needSkip && what != "mp_skip")
         {
            return undefined;
         }
         oldphase.call(ov,what);
      };
   }
};
_global.mp.replies = new Array();
_global.mp.reply = function()
{
   var m = _global.mp;
   var next = m.replies[0];
   next.wait -= 1;
   if(next.wait > 0)
   {
      return undefined;
   }
   m.replies.shift();
   // The game reads both the property and its compiled getter.
   var event = new Object();
   event.result = next.res;
   event.__get__result = function()
   {
      return this.result;
   };
   _global.server_return = next.what;
   _root.handleResult(event);
};
// ---- Town: other players and the synagogue ----
// Places to stand, as x, y, scale. The player's own gladiator is at 0, 180.
_global.mp.spots = new Array("-62,172,1","64,172,1","-30,142,0.88","34,142,0.88","-94,146,0.88","94,146,0.88","0,116,0.78","-60,116,0.78","58,116,0.78","-30,96,0.7","30,96,0.7");
_global.mp.crowd = new Array();
_global.mp.setCrowd = function(p)
{
   var m = _global.mp;
   var old = m.crowd;
   var now = new Array();
   var i;
   var j;
   // Players keep their spot while others come and go.
   i = 1;
   while(i < p.length)
   {
      var cut = p[i].indexOf(":");
      var id = p[i].substr(0,cut);
      var spot = -1;
      j = 0;
      while(j < m.spots.length)
      {
         if(old[j].id == id)
         {
            spot = j;
         }
         j++;
      }
      if(spot >= 0)
      {
         now[spot] = {id:id,dna:p[i].substr(cut + 1)};
         p[i] = "";
      }
      i++;
   }
   i = 1;
   while(i < p.length)
   {
      if(p[i] != "")
      {
         cut = p[i].indexOf(":");
         j = 0;
         while(now[j] != undefined)
         {
            j++;
         }
         if(j < m.spots.length)
         {
            now[j] = {id:p[i].substr(0,cut),dna:p[i].substr(cut + 1)};
         }
      }
      i++;
   }
   m.crowd = now;
};
// Text in the game's own lettering, outlined in dark red like the town's signs.
_global.mp.sign = function(parent, name, depth, x, y, size, words)
{
   var c = parent.createEmptyMovieClip(name,depth);
   c._x = x;
   c._y = y;
   // No wider than the words: the box also catches clicks.
   var w = words.length * size * 0.75 + 10;
   c.createTextField("t",1,- w / 2,0,w,size * 1.6);
   var f = new TextFormat();
   f.font = "GoudyHandtooled BT";
   f.size = size;
   f.align = "center";
   f.color = 16777215;
   c.t.embedFonts = true;
   c.t.selectable = false;
   c.t.setNewTextFormat(f);
   c.t.text = words;
   c.t.setTextFormat(f);
   c.filters = new Array(new flash.filters.GlowFilter(8912896,1,3,3,8,2));
   return c;
};
_global.mp.drawCrowd = function(t)
{
   var m = _global.mp;
   var i = 0;
   while(i < m.spots.length)
   {
      var who = m.crowd[i];
      var a = t["mp_player" + i];
      if(a != undefined && a.mpSheet != who.dna)
      {
         a.removeMovieClip();
         t["mp_name" + i].removeMovieClip();
         a = undefined;
      }
      if(a == undefined && who != undefined)
      {
         var spot = m.spots[i].split(",");
         var y = Number(spot[1]);
         var c = new Object();
         c.charDNA = who.dna;
         a = t.attachMovie("hero","mp_player" + i,(y - 90) * 2 + i);
         a.mpSheet = who.dna;
         _root.skincharacter(c,a);
         a._xscale = a._yscale = (40 + Math.round(Math.min(c.strength,60) / 3)) * Number(spot[2]);
         a._x = Number(spot[0]);
         a._y = y;
         a.mpId = who.id;
         a.onRelease = function()
         {
            _global.mp.tell("player;" + this.mpId);
         };
         m.sign(t,"mp_name" + i,400 + i,a._x,y - 1.9 * a._yscale - 16,10,who.dna.split(",")[0]);
      }
      i++;
   }
};
_global.mp.poly = function(c, fill, points)
{
   var p = points.split(" ");
   var q = p[0].split(",");
   c.beginFill(fill,100);
   c.moveTo(Number(q[0]),Number(q[1]));
   var i = 1;
   while(i < p.length)
   {
      q = p[i].split(",");
      c.lineTo(Number(q[0]),Number(q[1]));
      i++;
   }
   q = p[0].split(",");
   c.lineTo(Number(q[0]),Number(q[1]));
   c.endFill();
};
_global.mp.arc = function(c, x, y, rx, ry, from, to)
{
   var i = 0;
   while(i <= 24)
   {
      var a = (from + (to - from) * i / 24) * Math.PI / 180;
      c.lineTo(x + rx * Math.cos(a),y - ry * Math.sin(a));
      i++;
   }
};
_global.mp.disc = function(c, fill, x, y, r)
{
   c.beginFill(fill,100);
   c.moveTo(x + r,y);
   _global.mp.arc(c,x,y,r,r,0,360);
   c.endFill();
};
// A door or window with a round top. y is the bottom, top is where the arch starts.
_global.mp.archway = function(c, fill, x, w, y, top)
{
   c.beginFill(fill,100);
   c.moveTo(x - w,y);
   c.lineTo(x + w,y);
   _global.mp.arc(c,x,top,w,w,0,180);
   c.lineTo(x - w,y);
   c.endFill();
};
// Star of David from two triangles.
_global.mp.star = function(c, x, y, r)
{
   var turn = 0;
   while(turn < 2)
   {
      var i = 0;
      while(i <= 3)
      {
         var a = (90 + 180 * turn + 120 * i) * Math.PI / 180;
         if(i == 0)
         {
            c.moveTo(x + r * Math.cos(a),y - r * Math.sin(a));
         }
         else
         {
            c.lineTo(x + r * Math.cos(a),y - r * Math.sin(a));
         }
         i++;
      }
      turn++;
   }
};
_global.mp.starLine = function(c, x, y, r)
{
   c.lineStyle(r / 4 + 3,0,100);
   _global.mp.star(c,x,y,r);
   c.lineStyle(r / 4,16763904,100);
   _global.mp.star(c,x,y,r);
};
// Drawn over the church. Lives inside the town picture so it gets the same night tint.
_global.mp.drawSynagogue = function(t)
{
   var m = _global.mp;
   var c = t.town.createEmptyMovieClip("mp_syn",5000);
   c._x = 103.4;
   c._y = -157.25;
   c._xscale = c._yscale = 47.76;
   // Side wall and front.
   c.lineStyle(3,0,100);
   m.poly(c,9073752,"175,387 334,389 334,402 240,400 175,438");
   c.lineStyle(4,0,100);
   m.poly(c,14204045,"95,176 171,375 175,385 175,441 143,461 147,469 183,477 181,612 110,604 35,578 40,346");
   // Stone courses.
   c.lineStyle(1.5,11043420,100);
   var rows = "46,335,155,343 41,400,172,410 40,440,146,449 39,480,78,484 134,488,180,492 38,520,76,524 134,528,180,532 37,555,76,560 134,568,180,573".split(" ");
   var i = 0;
   while(i < rows.length)
   {
      var q = rows[i].split(",");
      c.moveTo(Number(q[0]),Number(q[1]));
      c.lineTo(Number(q[2]),Number(q[3]));
      i++;
   }
   // Round window with a star.
   c.lineStyle(4,0,100);
   m.disc(c,15917751,98,290,33);
   m.disc(c,2050429,98,290,27);
   m.starLine(c,98,290,18);
   // Tablets above the door.
   c.lineStyle(2.5,0,100);
   m.archway(c,15917751,96,9,438,415);
   m.archway(c,15917751,114,9,439,416);
   // Doors.
   c.lineStyle(4,0,100);
   m.archway(c,15917751,105,30,601,482);
   m.archway(c,7031064,105,22,602,484);
   c.lineStyle(2.5,0,100);
   c.moveTo(105,462);
   c.lineTo(105,602);
   m.disc(c,16763904,99,545,2.5);
   m.disc(c,16763904,111,545,2.5);
   // Dome in place of the steeple.
   c.lineStyle(4,0,100);
   m.poly(c,14204045,"92,160 182,160 180,212 110,209 92,176");
   c.lineStyle(3,0,100);
   m.archway(c,2050429,113,6,198,182);
   m.archway(c,2050429,137,6,198,182);
   m.archway(c,2050429,161,6,198,182);
   c.lineStyle(4,0,100);
   c.beginFill(3111830,100);
   c.moveTo(192,154);
   m.arc(c,137,154,55,94,0,180);
   c.lineTo(192,154);
   c.endFill();
   c.lineStyle(0,0,0);
   c.beginFill(6536377,100);
   c.moveTo(108,146);
   c.curveTo(104,96,130,72);
   c.curveTo(119,100,123,146);
   c.lineTo(108,146);
   c.endFill();
   c.lineStyle(4,0,100);
   m.poly(c,15917751,"82,152 192,152 192,166 82,166");
   m.poly(c,16763904,"119,54 153,54 148,70 124,70");
   m.starLine(c,134,32,18);
   // Sign and click area, replacing the church's button.
   var k;
   for(k in t)
   {
      if(t[k].getDepth() == -16036)
      {
         // The church bell.
         t[k]._visible = false;
      }
      if(t[k].getDepth() == -16023)
      {
         t[k]._visible = false;
         t[k].enabled = false;
      }
   }
   var hit = t.createEmptyMovieClip("mp_syn",5);
   hit._x = 102.25;
   hit._y = -151.1;
   hit._xscale = hit._yscale = 47.76;
   hit.beginFill(0,0);
   hit.moveTo(82,15);
   hit.lineTo(192,15);
   hit.lineTo(192,205);
   hit.lineTo(330,380);
   hit.lineTo(240,398);
   hit.lineTo(143,461);
   hit.lineTo(181,477);
   hit.lineTo(181,612);
   hit.lineTo(35,578);
   hit.lineTo(40,346);
   hit.lineTo(82,205);
   hit.endFill();
   m.sign(hit,"label",1,105,350,28,"Synagogue");
   hit.onRelease = function()
   {
      _root.gotoAndPlay("church");
   };
   // The two empty houses in the street.
   m.door(t,"mp_casino",3,"-58,-60 35,-60 35,78 -58,78",-12,"Casino","casino");
   m.door(t,"mp_house",4,"40,-65 116,-65 116,80 40,80",78,"Homes","home");
};
_global.mp.door = function(t, name, depth, area, x, words, where)
{
   var d = t.createEmptyMovieClip(name,depth);
   var q = area.split(" ").join(",").split(",");
   d.beginFill(0,0);
   d.moveTo(Number(q[0]),Number(q[1]));
   d.lineTo(Number(q[2]),Number(q[3]));
   d.lineTo(Number(q[4]),Number(q[5]));
   d.lineTo(Number(q[6]),Number(q[7]));
   d.endFill();
   _global.mp.sign(d,"label",1,x,-28,14,words);
   d.onRelease = function()
   {
      _global.mp.tell("visit;" + where);
   };
};
_global.mp.drawInterior = function(t)
{
   var m = _global.mp;
   var c = t.createEmptyMovieClip("mp_syn",-16382);
   c._x = 5;
   c._y = 10.85;
   c._xscale = c._yscale = 47.76;
   // Window.
   c.lineStyle(5,0,100);
   m.archway(c,2050429,680,60,190,62);
   c.lineStyle(3,0,100);
   m.poly(c,5209542,"622,110 738,110 738,150 622,150");
   m.poly(c,15917751,"622,150 738,150 738,188 622,188");
   c.moveTo(660,110);
   c.lineTo(660,188);
   c.moveTo(700,110);
   c.lineTo(700,188);
   m.starLine(c,680,62,34);
   // Menorah, built around the candle already on the table.
   var pass = 0;
   while(pass < 2)
   {
      if(pass == 0)
      {
         c.lineStyle(10,0,100);
      }
      else
      {
         c.lineStyle(5,16763904,100);
      }
      c.moveTo(538,298);
      c.lineTo(582,298);
      var i = 1;
      while(i <= 3)
      {
         var w = 6 + i * 16;
         c.moveTo(560 - w,226);
         c.curveTo(560 - w,250 + i * 13,560,250 + i * 13);
         c.curveTo(560 + w,250 + i * 13,560 + w,226);
         i++;
      }
      pass++;
   }
   i = -3;
   while(i <= 3)
   {
      if(i != 0)
      {
         var x = 560 + i * 16;
         if(i < 0)
         {
            x -= 6;
         }
         else
         {
            x += 6;
         }
         c.lineStyle(2,0,100);
         m.poly(c,16777215,(x - 4) + ",206 " + (x + 4) + ",206 " + (x + 4) + ",226 " + (x - 4) + ",226");
         c.lineStyle(2,14172672,100);
         m.poly(c,16770150,x + ",186 " + (x + 4) + ",198 " + x + ",204 " + (x - 4) + ",198");
      }
      i++;
   }
};
// Sandbox character select: shows one fighter, large, over the town. No sheet = close.
_global.mp.preview = function(dna)
{
   var m = _global.mp;
   if(dna == undefined || dna == "")
   {
      _root.mp_preview.removeMovieClip();
      return undefined;
   }
   var p = _root.mp_preview;
   if(p == undefined)
   {
      _root.delete_tooltips();
      p = _root.createEmptyMovieClip("mp_preview",1041000);
      var bg = p.createEmptyMovieClip("bg",1);
      m.poly(bg,2759194,"0,0 640,0 640,420 0,420");
      m.poly(bg,4008229,"0,330 640,330 640,420 0,420");
      bg.beginFill(5915183,100);
      bg.moveTo(232,378);
      m.arc(bg,120,378,112,20,0,360);
      bg.endFill();
      // Keeps clicks away from the town underneath.
      bg.onPress = function()
      {
      };
      bg.useHandCursor = false;
   }
   var c = new Object();
   c.charDNA = dna;
   p.fighter.removeMovieClip();
   var a = p.attachMovie("hero","fighter",10);
   _root.skincharacter(c,a);
   a._xscale = a._yscale = 115 + c.strength / 2;
   // Left of the character select menu.
   a._x = 118;
   a._y = 375;
};
// ---- Rooms: the page describes a room as shapes, plus who stands where ----
// Shapes are "fill,line,x,y,x,y..." joined by "~".
_global.mp.paint = function(c, shapes)
{
   var list = shapes.split("~");
   var i = 0;
   while(i < list.length)
   {
      var p = list[i].split(",");
      if(p.length > 5)
      {
         if(Number(p[1]) < 0)
         {
            c.lineStyle(undefined);
         }
         else
         {
            c.lineStyle(Number(p[1]),0,100);
         }
         if(Number(p[0]) >= 0)
         {
            c.beginFill(Number(p[0]),100);
         }
         c.moveTo(Number(p[2]),Number(p[3]));
         var j = 4;
         while(j < p.length)
         {
            c.lineTo(Number(p[j]),Number(p[j + 1]));
            j += 2;
         }
         if(Number(p[0]) >= 0)
         {
            c.lineTo(Number(p[2]),Number(p[3]));
            c.endFill();
         }
      }
      i++;
   }
};
// p: room;back shapes;front shapes;x,y,scale:sheet;... No shapes = close.
_global.mp.showRoom = function(p)
{
   var m = _global.mp;
   if(p[1] == undefined || p[1] == "")
   {
      _root.mp_room.removeMovieClip();
      return undefined;
   }
   var r = _root.mp_room;
   if(r == undefined)
   {
      _root.delete_tooltips();
      r = _root.createEmptyMovieClip("mp_room",1041500);
      // Hides the town when the room is shown smaller.
      m.poly(r.createEmptyMovieClip("surround",0),1313541,"-2000,-2000 4000,-2000 4000,4000 -2000,4000");
      r.surround.onPress = function()
      {
      };
      r.surround.useHandCursor = false;
   }
   if(r.back.mpShapes != p[1])
   {
      r.back.removeMovieClip();
      var b = r.createEmptyMovieClip("back",1);
      b.mpShapes = p[1];
      m.paint(b,p[1]);
      // Keeps clicks away from the town underneath.
      b.onPress = function()
      {
      };
      b.useHandCursor = false;
   }
   if(r.front.mpShapes != p[2])
   {
      r.front.removeMovieClip();
      var f = r.createEmptyMovieClip("front",600);
      f.mpShapes = p[2];
      m.paint(f,p[2]);
   }
   var i = 0;
   while(i < 10)
   {
      var who = p[i + 3];
      var a = r["person" + i];
      if(a != undefined && a.mpSheet != who)
      {
         a.removeMovieClip();
         r["name" + i].removeMovieClip();
         a = undefined;
      }
      if(a == undefined && who != undefined)
      {
         var cut = who.indexOf(":");
         var spot = who.substr(0,cut).split(",");
         var c = new Object();
         c.charDNA = who.substr(cut + 1);
         a = r.attachMovie("hero","person" + i,10 + Number(spot[1]) + i);
         a.mpSheet = who;
         _root.skincharacter(c,a);
         // Guests leave their weapons at the door.
         a.weapon._visible = false;
         a.Rlowerarm.shield._visible = false;
         a._xscale = a._yscale = (50 + Math.min(c.strength,60) / 5) * Number(spot[2]);
         a._x = Number(spot[0]);
         a._y = Number(spot[1]);
         m.sign(r,"name" + i,620 + i,a._x,a._y - 2.25 * a._yscale - 16,11,c.charDNA.split(",")[0]);
      }
      i++;
   }
};
// Adds to this gladiator's gold, or takes it if n is negative.
_global.mp.pay = function(n)
{
   var m = _global.mp;
   var h = _root.game.hero;
   h.goldpieces = Math.max(0,m.num(h.goldpieces) + n);
   m.bank(n);
   _root.constructDNA();
};
// Which gladiator is playing, so the page can keep their house with them.
_global.mp.who = function()
{
   if(_global.character_id != undefined)
   {
      return "id" + _global.character_id;
   }
   return "name" + _root.game.hero.character_name;
};
flash.external.ExternalInterface.addCallback("mpWho",null,_global.mp.who);
_global.mp.reword = function(s)
{
   if(typeof s != "string" || s.toLowerCase().indexOf("church") < 0 && s.indexOf("lean purse") < 0)
   {
      return s;
   }
   if(s.indexOf("vagrant") >= 0 || s.indexOf("lean purse") >= 0)
   {
      return "You don't have enough gold to save yet. Come back any time, you are always welcome here.";
   }
   return s.split("church").join("synagogue").split("Church").join("Synagogue");
};
_global.mp.decorate = function()
{
   var m = _global.mp;
   if(_root.tooltips != undefined && _root.tooltips != m.tooltips)
   {
      m.oldTooltips = _root.tooltips;
      _root.tooltips = m.tooltips;
   }
   var t = _root.townsquare;
   if(t.hero != undefined && t.town != undefined)
   {
      if(t.mp_syn == undefined)
      {
         m.drawSynagogue(t);
      }
      m.drawCrowd(t);
   }
   t = _root.church;
   if(t.shopkeeper != undefined)
   {
      if(t.mp_syn == undefined)
      {
         m.drawInterior(t);
      }
      var s = m.reword(t.bubbletext);
      if(s != t.bubbletext)
      {
         t.bubbletext = s;
      }
   }
};
_global.mp.tooltips = function(words, a, b, c)
{
   _global.mp.oldTooltips.call(_root,_global.mp.reword(words),a,b,c);
};
_global.mp.tick = function()
{
   var m = _global.mp;
   if(m.replies.length > 0)
   {
      m.reply();
   }
   if(_root.data_send != undefined && _root.data_send != m.data_send)
   {
      _root.data_send = m.data_send;
      _root.data_send("max_char");
      if(!m.loaded)
      {
         m.loaded = true;
         m.tell("loaded");
      }
   }
   if(!m.on)
   {
      m.decorate();
      return undefined;
   }
   var ov = _root.arena.gladiators.overlay;
   if(!m.attached)
   {
      if(ov.getphase != undefined && _root.arena.gladiators.hero != undefined)
      {
         m.attach(ov);
      }
      return undefined;
   }
   if(m.needSkip)
   {
      if(_root.arena._currentframe >= 71 && ov.turnphase == 1)
      {
         ov._visible = true;
         ov.getphase("mp_skip");
         m.needSkip = false;
      }
      return undefined;
   }
   if(m.coop)
   {
      m.tellTeam();
      ov._visible = !m.watching();
      if(m.watching() && !m.over && ov.turnphase == 1 && _root.arena._currentframe >= 71)
      {
         ov.getphase("mp_watch");
      }
   }
   var mine = ov.turnphase == 1 && !m.over && !m.watching();
   if(mine && !m.myTurn)
   {
      m.tell("turn;you");
   }
   m.myTurn = mine;
};
// Runs after the game has defined this round's functions. Returns the new handler.
_global.mp.hookFight = function(ov, avatar, oldframe)
{
   var m = _global.mp;
   var oldnext = ov.nextphase;
   var olddeath = ov.death;
   var oldremove = ov.remove_armour;
   var oldchoose = ov.villainChooseAction;
   ov.randomBetween = m.rb;
   ov.villainChooseAction = function()
   {
      ov.villaindecisionA = "mp_wait";
   };
   ov.remove_armour = function(c, a, dir)
   {
      if(ov.phase_decision == "cast_weaken_armour")
      {
         dir = _global.mp.rb(1,9);
      }
      oldremove.call(ov,c,a,dir);
   };
   ov.knockback = function(who, force)
   {
      var m2 = _global.mp;
      _global.crowd_action = 1;
      _global.phasecomplete = true;
      m2.settle();
      m2.tweenClip = who;
      m2.tweenEnd = who._x + force;
      m2.tween = new mx.transitions.Tween(who,"_x",mx.transitions.easing.Regular.easeOut,who._x,who._x + force,1,true);
      m2.tween.onMotionFinished = function()
      {
         _global.mp.tween = null;
      };
   };
   ov.nextphase = function()
   {
      // The original can end a turn twice in one frame (the Command spell does),
      // which would skip the other player's turn.
      if(_global.mp.stepped)
      {
         return undefined;
      }
      _global.mp.stepped = true;
      _global.mp.settle();
      if(_global.mp.ko != null)
      {
         _root.arena.gladiators[_global.mp.ko].gotoAndPlay("Yield1");
         _global.mp.koTimer = 60;
         return undefined;
      }
      _global.mp.endPhase(ov,oldnext);
   };
   ov.death = function(who, how)
   {
      if(_global.mp.over)
      {
         return undefined;
      }
      if(_global.mp.coop)
      {
         var m3 = _global.mp;
         if(who == _root.arena.gladiators.hero && m3.team[1 - m3.heroIdx].hitpoints > 0)
         {
            m3.ko = "hero";
            return undefined;
         }
         if(who == _root.arena.gladiators.villain && m3.foes[1 - m3.foeIdx].hitpoints > 0)
         {
            m3.ko = "villain";
            return undefined;
         }
      }
      _global.mp.over = true;
      olddeath.call(ov,who,how);
   };
   var handler = function()
   {
      var m2 = _global.mp;
      m2.stepped = false;
      var act;
      if(m2.koTimer > 0)
      {
         m2.koTimer -= 1;
         if(m2.koTimer == 0)
         {
            m2.finishKo(ov,oldnext);
         }
         return undefined;
      }
      if(_global.battle_action == 1 && ov.decisionA == "mp_skip")
      {
         ov.game_attacker.staminacost = 0;
         ov.nextphase();
         return undefined;
      }
      if(_global.battle_action == 1 && ov.decisionA == "mp_watch")
      {
         ov.demand_move = 1;
         act = m2.take();
         if(act == undefined)
         {
            return undefined;
         }
         ov.decisionA = act[1];
         ov.game_attacker = _root.game.hero;
         ov.game_defender = _root.game.villain;
         m2.beginAction(ov,Number(act[2]),act[4],false);
      }
      if(_global.battle_action == 1 && ov.decisionA == "mp_tag")
      {
         m2.bringIn("hero",1 - m2.heroIdx);
         ov.game_attacker = _root.game.hero;
         ov.game_attacker.staminacost = 0;
         ov.nextphase();
         return undefined;
      }
      if(_global.battle_action == 2 && ov.villaindecisionA == "mp_wait")
      {
         ov.demand_move = 1;
         if(m2.coop && !m2.watching())
         {
            m2.seed = 1 + Math.floor(Math.random() * 2147483000);
            m2.replaying = false;
            ov.villaindecisionA = "rest";
            oldchoose.call(ov);
            m2.give(ov,ov.villaindecisionA);
         }
         else
         {
            act = m2.take();
            if(act == undefined)
            {
               return undefined;
            }
            if(m2.coop)
            {
               ov.villaindecisionA = act[1];
               ov.game_attacker = _root.game.villain;
               ov.game_defender = _root.game.hero;
               m2.beginAction(ov,Number(act[2]),act[4],false);
            }
            else
            {
               ov.villaindecisionA = m2.mirror(act[1]);
               m2.beginAction(ov,Number(act[2]),act[4],true);
            }
         }
      }
      oldframe.call(avatar);
   };
   if(m.watching())
   {
      ov.decisionA = "mp_watch";
   }
   else if(ov.decisionA != "mp_skip")
   {
      m.give(ov,ov.decisionA);
   }
   return handler;
};
_global.mp.finished = function(result)
{
   var m = _global.mp;
   if(m.reported)
   {
      return undefined;
   }
   m.reported = true;
   m.over = true;
   _root.arena.combat_panel.removeMovieClip();
   _root.crowd_noise.stop();
   if(result == "win")
   {
      m.setPrize();
   }
   m.tell("end;" + result + ";" + m.prize);
};
// Same amount as a single-player win. Sandbox fighters are free, so they earn nothing.
_global.mp.setPrize = function()
{
   var m = _global.mp;
   var worth = 0;
   if(m.mode == "coop")
   {
      worth = m.num(m.foes[0].character_xp) + m.num(m.foes[1].character_xp);
   }
   else if(m.mode == "versus")
   {
      worth = m.num(_root.game.villain.character_xp);
   }
   m.prize = Math.round(worth * (100 + m.num(_global.crowd_interest)) / 100);
};
_global.mp.inTown = function()
{
   return _global.mp.on != true && _root._currentframe >= 176 && _root._currentframe <= 185 && _root.game.hero.charDNA != undefined && _global.tournament_in_progress != true;
};
// p: start;mode;first;arena;own sheet;other player's sheet;enemy 1;enemy 2
_global.mp.start = function(p)
{
   var m = _global.mp;
   m.preview();
   m.showRoom(new Array("room"));
   if(!m.inTown())
   {
      m.tell("refused");
      return undefined;
   }
   _root.constructDNA();
   var h = _root.game.hero;
   var k;
   m.saved = new Object();
   for(k in h)
   {
      m.saved[k] = h[k];
   }
   m.savedMode = _global.fight_mode;
   m.savedArena = _global.current_arena;
   m.savedPhase = _global.gamephase;
   m.savedCrowd = _global.crowd_interest;
   m.mode = p[1];
   m.coop = m.mode == "coop";
   m.prize = 0;
   m.ko = null;
   m.koTimer = 0;
   m.teamLine = "";
   var first = p[2] == "1";
   m.over = false;
   m.reported = false;
   m.needSkip = !first && !m.coop;
   m.attached = false;
   m.myTurn = false;
   m.waiting = false;
   m.queue = new Array();
   m.tween = null;
   m.phases = 0;
   m.drift = 0;
   m.driftInfo = "";
   m.endState = "";
   _global.battle_started = false;
   if(m.coop)
   {
      if(first)
      {
         m.me = 0;
         m.team = new Array(m.fighter(p[4]),m.fighter(p[5]));
      }
      else
      {
         m.me = 1;
         m.team = new Array(m.fighter(p[5]),m.fighter(p[4]));
      }
      m.foes = new Array(m.fighter(p[6]),m.fighter(p[7]));
      m.heroIdx = 0;
      m.foeIdx = 0;
      _root.game.hero = m.team[0];
      _root.game.villain = m.foes[0];
   }
   else
   {
      if(m.mode == "sandbox")
      {
         _root.game.hero = m.fighter(p[4]);
      }
      else
      {
         m.freshen(h);
      }
      _root.game.villain = m.fighter(p[5]);
   }
   m.on = true;
   _global.battle_action = null;
   _global.phasecomplete = true;
   _global.crowd_interest = 1;
   _global.crowd_action = 0;
   _global.fight_mode = "tournament";
   _global.tournament_in_progress = true;
   _global.current_arena = Number(p[3]);
   _global.gamephase = 99;
   _root.delete_tooltips();
   _root.charsheet.removeMovieClip();
   _root.gotoAndPlay("arena");
};
_global.mp.leave = function()
{
   var m = _global.mp;
   if(!m.on)
   {
      return undefined;
   }
   m.settle();
   m.on = false;
   m.queue = new Array();
   var h = new Object();
   var k;
   for(k in m.saved)
   {
      h[k] = m.saved[k];
   }
   h.goldpieces = m.num(h.goldpieces) + m.prize;
   _root.game.hero = h;
   m.bank(m.prize);
   m.prize = 0;
   _root.arena.combat_panel.removeMovieClip();
   _root.crowd_noise.stop();
   _root.delete_tooltips();
   _global.battle_started = false;
   _global.fight_mode = m.savedMode;
   _global.tournament_in_progress = false;
   _global.current_arena = m.savedArena;
   _global.gamephase = m.savedPhase;
   _global.crowd_interest = m.savedCrowd;
   _root.constructDNA();
   _root.gotoAndPlay("townsquare");
};
// Also changes the gold in this gladiator's saved copy, if there is one.
_global.mp.bank = function(n)
{
   var m = _global.mp;
   var so = SharedObject.getLocal("ss2_gladiators","/");
   if(n != 0 && so.data.gladiators.length > 0)
   {
      var list = so.data.gladiators.split("\n");
      var i = 0;
      while(i < list.length)
      {
         var f = list[i].split(",");
         if(Number(f[100]) == Number(_global.character_id))
         {
            f[29] = Math.max(0,m.num(f[29]) + n);
            list[i] = f.join(",");
         }
         i++;
      }
      so.data.gladiators = list.join("\n");
      so.flush();
   }
};
_global.mp.receive = function(line)
{
   var m = _global.mp;
   var p = line.split(";");
   if(p[0] == "act")
   {
      if(m.on)
      {
         m.queue.push(line);
      }
   }
   else if(p[0] == "town")
   {
      m.setCrowd(p);
   }
   else if(p[0] == "room")
   {
      m.showRoom(p);
   }
   else if(p[0] == "roomview")
   {
      _root.mp_room._x = Number(p[1]);
      _root.mp_room._y = Number(p[2]);
      _root.mp_room._xscale = _root.mp_room._yscale = Number(p[3]);
   }
   else if(p[0] == "pay")
   {
      m.pay(Number(p[1]));
   }
   else if(p[0] == "preview")
   {
      m.preview(p[1]);
   }
   else if(p[0] == "start")
   {
      m.start(p);
   }
   else if(p[0] == "force")
   {
      if(m.on && !m.over)
      {
         if(p[1] == "win")
         {
            m.ov.gotoAndPlay("combatwon");
         }
         else
         {
            m.ov.gotoAndPlay("combatlost");
         }
         _global.deathsequence = "yield";
         m.over = true;
      }
   }
   else if(p[0] == "tag")
   {
      if(m.on && m.coop && !m.over && !m.watching() && m.ov.turnphase == 1 && m.team[1 - m.heroIdx].hitpoints > 0)
      {
         m.ov.getphase("mp_tag");
      }
   }
   else if(p[0] == "claim")
   {
      // The opponent left. Counts as a win once the fight was properly under way.
      if(m.on && !m.over && !m.coop && m.phases >= 6)
      {
         m.over = true;
         m.reported = true;
         m.setPrize();
         m.tell("prize;" + m.prize);
      }
   }
   else if(p[0] == "leave")
   {
      m.leave();
   }
};
_global.mp.status = function()
{
   var m = _global.mp;
   var town = m.inTown();
   var dna = "";
   if(town)
   {
      _root.constructDNA();
      dna = _root.game.hero.charDNA;
   }
   return String(town) + ";" + _root._currentframe + ";" + String(m.on) + ";" + m.phases + ";" + m.drift + ";" + dna;
};
_global.mp.debug = function()
{
   var m = _global.mp;
   return m.pack(false) + "#" + _global.battle_action + "#" + m.ov._currentframe + "#" + m.ov.decisionA + "#" + m.ov.villaindecisionA + "#" + _root.arena._currentframe + "#" + m.driftInfo;
};
flash.external.ExternalInterface.addCallback("mpToGame",null,_global.mp.receive);
flash.external.ExternalInterface.addCallback("mpStatus",null,_global.mp.status);
flash.external.ExternalInterface.addCallback("mpDebug",null,_global.mp.debug);
// The original save server is gone, so keep gladiators in local storage instead.
_global.mp.data_send = function(what)
{
   var so = SharedObject.getLocal("ss2_gladiators","/");
   // One gladiator per line. Saved as a string because Ruffle does not restore
   // the length of a saved array.
   var list = new Array();
   if(so.data.gladiators.length > 0)
   {
      list = so.data.gladiators.split("\n");
   }
   if(so.data.nextid == undefined)
   {
      so.data.nextid = 1;
   }
   var i = 0;
   var res = "ok";
   if(what == "max_char")
   {
      res = String(list.length);
   }
   if(what == "get_char")
   {
      res = new Array();
      while(i < list.length)
      {
         res.push(list[i].split(","));
         i++;
      }
   }
   if(what == "new_char")
   {
      // The game sends a sheet from before the skill points were spent.
      _root.constructDNA();
      res = _global.heroDNA.split(",");
      res[99] = _global.user_id;
      res[100] = so.data.nextid;
      so.data.nextid += 1;
      i = 0;
      while(i <= 100)
      {
         if(res[i] == undefined)
         {
            res[i] = 0;
         }
         i++;
      }
      list.push(res.join(","));
   }
   if(what == "update_char" || what == "delete_char")
   {
      while(i < list.length)
      {
         if(Number(list[i].split(",")[100]) == Number(_global.character_id))
         {
            if(what == "delete_char")
            {
               list.splice(i,1);
            }
            else
            {
               list[i] = _root.characterDNA.join(",");
            }
            break;
         }
         i++;
      }
   }
   so.data.gladiators = list.join("\n");
   so.flush();
   // Answer a few frames later, like the server did: screens ask for data before
   // the text fields that show it exist.
   _global.mp.replies.push({what:what,res:res,wait:4});
};
_root.createEmptyMovieClip("mp_driver",1040000);
_root.mp_driver.onEnterFrame = function()
{
   _global.mp.tick();
};
