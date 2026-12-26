// Runs on the first frame of the game, before any original script. Everything
// multiplayer lives in _global.mp and attaches itself at runtime from mp.tick.
// Every match is two sides of one or two fighters. A client sees its own side on the
// left, so the two sides see the fight mirrored left/right. One against one uses the
// game's own "hero" and "villain"; two against two is further down ("squad").
// Each fighter is played by a person or by the computer. The computer's choices are
// made by one client and everyone else replays them.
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
_global.mp.packChar = function(c, a)
{
   var m = _global.mp;
   var o = new Array();
   var i;
   o.push(Math.round(a._x));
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
_global.mp.pack = function()
{
   var m = _global.mp;
   var g = _root.arena.gladiators;
   return g.hero.gladiator_dir + "|" + m.packChar(_root.game.hero,g.hero) + "|" + m.packChar(_root.game.villain,g.villain);
};
// The same state as the other side sees it.
_global.mp.flipState = function(state)
{
   var p = state.split("|");
   var i = 1;
   while(i <= 2)
   {
      var f = p[i].split(",");
      f[0] = 0 - Number(f[0]);
      p[i] = f.join(",");
      i++;
   }
   return p[0] + "|" + p[2] + "|" + p[1];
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
// True if this client makes the choices for a computer opponent.
_global.mp.runs = function()
{
   return _global.mp.foes[0].mpBot == true;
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
_global.mp.endPhase = function(ov, oldnext)
{
   var m = _global.mp;
   oldnext.call(ov);
   m.phases += 1;
   m.endState = m.pack();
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
   // act;decision;seed;00;state;side of whoever sent it
   var act = m.queue.shift().split(";");
   m.flipped = act[5] != m.side;
   if(m.flipped)
   {
      act[1] = m.mirror(act[1]);
      act[4] = m.flipState(act[4]);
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
   var mine = m.pack();
   m.tell("act;" + decision + ";" + seed + ";00;" + mine + ";" + m.side);
   m.beginAction(ov,seed,mine,false);
};
// Called once per match, as soon as the arena and its fighters exist.
_global.mp.attach = function(ov)
{
   var m = _global.mp;
   m.ov = ov;
   m.attached = true;
   if(m.squad)
   {
      m.arrange(ov);
      m.needSkip = false;
      _root.arena.about_fight_mov.about_fight_text = "Two against two. Nobody dies in this fight.";
      return undefined;
   }
   if(m.mode == "versus")
   {
      _root.arena.about_fight_mov.about_fight_text = "The winner decides who lives.";
   }
   else
   {
      _root.arena.about_fight_mov.about_fight_text = "Nobody dies in this fight.";
   }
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
// ---- 2v2: all four fighters in the arena at once ----
// Sides take turns. On a side's turn each of its fighters acts once, in whatever order
// they choose. Every choice goes through the server, which puts them in order, and all
// games (the chooser's too) play them from there.
// Fighters are numbered locally 0, 1 (my side) and 2, 3 (the other side). Messages use
// shared numbers and positions, as side 0 sees them. The game's own code only knows a
// "hero" and a "villain": for each action those names point at the actor and target.
_global.mp.seat = function(i)
{
   if(_global.mp.side == "1")
   {
      return (i + 2) % 4;
   }
   return i;
};
_global.mp.standing = function(i)
{
   return _global.mp.all[i].mpDown != true;
};
// Puts each fighter in the arena. Teammates stand in separate lanes.
_global.mp.arrange = function(ov)
{
   var m = _global.mp;
   var arena = _root.arena;
   var g = arena.gladiators;
   m.all = m.team.concat(m.foes);
   m.clips = new Array(g.hero,null,g.villain,null);
   m.shadows = new Array(g.hero_shadow,null,g.villain_shadow,null);
   m.labels = new Array();
   g.hero_shadow.swapDepths(290);
   g.villain_shadow.swapDepths(291);
   var i = 0;
   while(i < 4)
   {
      var c = m.all[i];
      if(i % 2 == 1)
      {
         var look = new Object();
         look.charDNA = c.charDNA;
         m.clips[i] = g.attachMovie("hero_battle","mp_fighter" + i,297 + (i + 1) / 2);
         _root.skincharacter(look,m.clips[i]);
         look = new Object();
         look.charDNA = c.charDNA;
         m.shadows[i] = g.attachMovie("hero_battle","mp_shadow" + i,291 + (i + 1) / 2);
         _root.skincharacter(look,m.shadows[i]);
         if(_global.current_arena == 6)
         {
            m.shadows[i]._alpha = 30;
         }
         else
         {
            var dark = new Color(m.shadows[i]);
            dark.setTransform({ra:"0",rb:"0",ga:"0",gb:"0",ba:"0",bb:"0",aa:"100",ab:"0"});
         }
      }
      var a = m.clips[i];
      a.mpLane = 200;
      a._x = -250;
      if(i % 2 == 1)
      {
         a.mpLane = 160;
         a._x = -400;
      }
      if(i > 1)
      {
         a._x = - a._x;
         a.mpIndex = i;
         a.onRelease = function()
         {
            _global.mp.aim(this.mpIndex);
         };
      }
      a._y = a.mpLane;
      a._yscale = 80 + Math.round(c.strength / 1.5);
      a._xscale = a._yscale;
      a.oldscale = a._yscale;
      a.gotoAndPlay("Standing");
      c.psyche_up = 1;
      c.staminaleft = c.staminamax;
      m.shadows[i].mpOwner = a;
      m.shadows[i]._y = a.mpLane;
      m.shadows[i].onEnterFrame = function()
      {
         this.gotoAndStop(this.mpOwner._currentframe);
         this.weapon.gotoAndStop(1);
         this._x = this.mpOwner._x;
         this._xscale = this.mpOwner._xscale;
         this._yscale = - Math.round(this.mpOwner._yscale / 4);
      };
      a.watch("onEnterFrame",function(prop, oldval, newval)
      {
         if(_global.mp.on && _global.mp.busy && typeof newval == "function")
         {
            return _global.mp.hookSquad(_global.mp.ov,this,newval);
         }
         return newval;
      });
      var label = m.sign(g,"mp_label" + i,3000 + i,0,0,15,c.character_name);
      label.createEmptyMovieClip("bar",2);
      var mark = label.createEmptyMovieClip("mark",3);
      mark.lineStyle(2,0,100);
      if(i == m.me)
      {
         m.poly(mark,16763904,"-8,-13 8,-13 0,-2");
      }
      else
      {
         m.poly(mark,14491428,"-11,-17 11,-17 0,-2");
         mark._visible = false;
      }
      m.labels[i] = label;
      i++;
   }
   // The original bottles show two fighters. The page shows all four instead.
   var panel = arena.combat_panel;
   var k;
   for(k in panel)
   {
      if(panel[k]._y > -100)
      {
         panel[k]._x += 5000;
      }
   }
   g.overlay_villain._visible = false;
   ov._visible = false;
   arena.getfightdistance = function()
   {
      var g2 = _root.arena.gladiators;
      _root.arena.fightdistance = Math.round(Math.abs(g2.hero._x - g2.villain._x));
      _root.arena.midwaypoint = Math.round(_root.arena.fightdistance / 2);
   };
   arena.combatscale = m.frameAll;
   // Endings are decided in mp.endAction, never by the original screens.
   arena.gotoAndPlay = function()
   {
   };
   m.acted = new Array(false,false,false,false);
   m.turnSide = 1;
   if(m.first)
   {
      m.turnSide = 0;
   }
   m.faceAll();
};
// The camera keeps everyone who is still standing in view.
_global.mp.frameAll = function()
{
   var m = _global.mp;
   var arena = _root.arena;
   var g = arena.gladiators;
   var low = 9999;
   var high = -9999;
   var i = 0;
   while(i < 4)
   {
      if(m.standing(i))
      {
         low = Math.min(low,m.clips[i]._x);
         high = Math.max(high,m.clips[i]._x);
      }
      i++;
   }
   var half = Math.round((high - low) / 2);
   g.midway_focus._x = low + half;
   var spot = {x:g.midway_focus._x,y:0};
   g.localToGlobal(spot);
   if(spot.x < 310)
   {
      g._x += (310 - spot.x) / 8;
   }
   if(spot.x > 330)
   {
      g._x -= (spot.x - 330) / 8;
   }
   var limits = new Array(340,60,460,50,760,30,1500,20);
   _global.maxscale = 10;
   i = limits.length - 2;
   while(i >= 0)
   {
      if(half <= limits[i])
      {
         _global.maxscale = limits[i + 1];
      }
      i -= 2;
   }
   var gap = _global.maxscale - _global.zoomscale;
   if(Math.abs(gap) < 4)
   {
      _global.zoomscale = _global.maxscale;
   }
   else
   {
      _global.zoomscale += Math.round(gap / 5);
   }
   g._xscale = g._yscale = Math.ceil(_global.zoomscale);
   arena.crowd._y = -200 + Math.ceil(_global.zoomscale);
};
_global.mp.drawLabels = function()
{
   var m = _global.mp;
   var s = 7500 / _root.arena.gladiators._xscale;
   var i = 0;
   while(i < 4)
   {
      var a = m.clips[i];
      var c = m.all[i];
      var label = m.labels[i];
      label._xscale = label._yscale = s;
      label._x = a._x;
      label._y = a._y - 2.1 * Math.abs(a._yscale) - 0.36 * s;
      if(i % 2 == 1)
      {
         label._y -= 0.3 * s;
      }
      label.mark._visible = i == m.me && m.standing(i) || m.open && i == m.aimed;
      var hp = Math.max(0,m.num(c.hitpoints));
      if(label.mpHp != hp)
      {
         label.mpHp = hp;
         var bar = label.bar;
         bar.clear();
         bar.lineStyle(1,0,100);
         m.poly(bar,4194304,"-30,24 30,24 30,30 -30,30");
         if(hp > 0)
         {
            var x = -30 + 60 * Math.min(1,hp / c.hitpointsmax);
            m.poly(bar,14491428,"-30,24 " + x + ",24 " + x + ",30 -30,30");
         }
      }
      if(!m.standing(i))
      {
         label._alpha = 50;
      }
      i++;
   }
};
_global.mp.look = function(i, j)
{
   var a = _global.mp.clips[i];
   var d = _global.mp.clips[j]._x - a._x;
   var size = Math.abs(a._yscale);
   if(d > 0 || d == 0 && i < 2)
   {
      a.gladiator_dir = "right";
      a._xscale = size;
   }
   else
   {
      a.gladiator_dir = "left";
      a._xscale = - size;
   }
};
_global.mp.nearest = function(i)
{
   var m = _global.mp;
   var best = -1;
   var from = 2;
   if(i > 1)
   {
      from = 0;
   }
   var j = from;
   while(j < from + 2)
   {
      if(m.standing(j) && (best < 0 || Math.abs(m.clips[j]._x - m.clips[i]._x) < Math.abs(m.clips[best]._x - m.clips[i]._x)))
      {
         best = j;
      }
      j++;
   }
   return best;
};
_global.mp.faceAll = function()
{
   var m = _global.mp;
   var i = 0;
   while(i < 4)
   {
      var j = m.nearest(i);
      if(m.standing(i) && j >= 0)
      {
         m.look(i,j);
      }
      i++;
   }
};
// Points the game's "hero" and "villain" at two of the four fighters.
_global.mp.pair = function(h, v)
{
   var m = _global.mp;
   var g = _root.arena.gladiators;
   g.hero = m.clips[h];
   g.villain = m.clips[v];
   _root.game.hero = m.all[h];
   _root.game.villain = m.all[v];
   m.look(h,v);
   m.look(v,h);
   _root.arena.getfightdistance();
};
_global.mp.packAll = function()
{
   var m = _global.mp;
   var o = new Array();
   var n = 0;
   while(n < 4)
   {
      var i = m.seat(n);
      var f = m.packChar(m.all[i],m.clips[i]).split(",");
      if(m.side == "1")
      {
         f[0] = 0 - Number(f[0]);
      }
      o.push(f.join(","));
      n++;
   }
   return o.join("|");
};
_global.mp.unpackAll = function(state)
{
   var m = _global.mp;
   var p = state.split("|");
   var n = 0;
   while(n < 4)
   {
      var i = m.seat(n);
      var f = p[n].split(",");
      if(m.side == "1")
      {
         f[0] = 0 - Number(f[0]);
      }
      m.unpackChar(f.join(","),m.all[i],m.clips[i],1);
      m.clips[i]._y = m.clips[i].mpLane;
      _root.battlevalues(m.all[i]);
      // Who is down follows from the shared state, so games can never disagree on it.
      if(m.all[i].hitpoints > 0 && m.all[i].mpDown == true)
      {
         m.all[i].mpDown = false;
         m.clips[i].gotoAndPlay("Standing");
      }
      else if(m.all[i].hitpoints <= 0 && m.all[i].mpDown != true)
      {
         m.all[i].mpDown = true;
         m.clips[i].gotoAndPlay("Yield1");
      }
      n++;
   }
   m.faceAll();
};
// The parts of the state every game must agree on. Like mp.rules, for four.
_global.mp.rulesAll = function(state)
{
   var p = state.split("|");
   var i = 0;
   while(i < p.length)
   {
      var f = p[i].split(",");
      p[i] = f.slice(1,f.length - 13).join(",");
      i++;
   }
   return p.join("|");
};
_global.mp.hasEffect = function(c)
{
   return c.burning == true || c.frozen == true || c.poison == true || c.life_stolen == true;
};
_global.mp.pickTarget = function(i)
{
   var m = _global.mp;
   var c = m.all[i];
   if(c.mpBy != undefined)
   {
      // Burning, poison and the like take their strength from whoever caused them,
      // and a taunted fighter goes for whoever taunted them.
      if(m.hasEffect(c) || (c.taunted1 == true || c.taunted2 == true) && m.standing(c.mpBy))
      {
         return c.mpBy;
      }
   }
   if(i == m.me && m.aimed != undefined && m.standing(m.aimed))
   {
      return m.aimed;
   }
   return m.nearest(i);
};
// Things the game makes a fighter do instead of choosing. Same rules as the original.
_global.mp.mustDo = function(c, dir)
{
   var what;
   if(c.ammo_left <= 0 && c.equipped_weapon == 2)
   {
      what = "swap_weapons";
   }
   if(what == undefined && c.staminaleft <= 0)
   {
      what = "rest";
   }
   var list = new Array("taunted1","charge" + dir,"taunted2","run" + dir,"frozen","frozen","burning","burning","poison","poisoned","life_stolen","life_stolen");
   var i = 0;
   while(i < list.length)
   {
      if(c[list[i]] == true)
      {
         c[list[i]] = false;
         if(what == undefined)
         {
            what = list[i + 1];
         }
      }
      i += 2;
   }
   return what;
};
_global.mp.canAct = function(i)
{
   var m = _global.mp;
   return Math.floor(i / 2) == m.turnSide && m.standing(i) && !m.acted[i];
};
// One client makes the computer fighters' choices: the first player by shared number.
_global.mp.runner = function()
{
   var m = _global.mp;
   var n = 0;
   while(n < 4)
   {
      if(m.all[m.seat(n)].mpBot != true)
      {
         return m.seat(n) == m.me;
      }
      n++;
   }
   return false;
};
_global.mp.submit = function(i, target, decision)
{
   var m = _global.mp;
   if(m.side == "1")
   {
      decision = m.mirror(decision);
   }
   m.open = false;
   m.ov._visible = false;
   m.sentFor = m.phases;
   _root.delete_tooltips();
   m.tell("act;" + decision + ";" + (1 + Math.floor(Math.random() * 2147483000)) + ";" + m.seat(i) + m.seat(target) + ";" + m.packAll() + ";" + m.side + ";" + m.phases + ";" + m.num(_global.crowd_interest));
};
// Stands in for the game's getphase, which every menu button calls.
_global.mp.gate = function(what)
{
   var m = _global.mp;
   if(m.open && !m.over)
   {
      m.submit(m.me,m.aimed,what);
   }
};
_global.mp.openMenu = function()
{
   var m = _global.mp;
   m.aimed = m.pickTarget(m.me);
   m.pair(m.me,m.aimed);
   var forced = m.mustDo(m.all[m.me],m.clips[m.me].gladiator_dir);
   if(forced != undefined)
   {
      m.submit(m.me,m.aimed,forced);
      return undefined;
   }
   // Going back to the start of the menu brings the original getphase back, which would
   // play a private round against the computer. So the menu only shows, and only counts
   // as open, once mp.showMenu has put the gate in its place.
   m.open = false;
   m.opening = 3;
   m.ov._visible = false;
   m.ov.getphase = undefined;
   m.ov.gotoAndPlay("initialise");
};
_global.mp.showMenu = function()
{
   var m = _global.mp;
   m.opening -= 1;
   if(m.ov.getphase == undefined && m.opening > 0)
   {
      return undefined;
   }
   m.opening = 0;
   m.ov.getphase = m.gate;
   m.open = true;
   if(m.ov._currentframe < 4)
   {
      // The stop() that ended the last action can land on the menu's first frame, before
      // its buttons exist. Carry on to them.
      m.ov.play();
   }
   m.ov._visible = true;
   m.tell("turn;you");
};
// The player clicked an enemy.
_global.mp.aim = function(i)
{
   var m = _global.mp;
   if(!m.squad || !(i == 2 || i == 3) || !m.standing(i))
   {
      return undefined;
   }
   if((m.open || m.opening > 0) && i != m.aimed)
   {
      m.aimed = i;
      _root.delete_tooltips();
      m.openMenu();
   }
   m.aimed = i;
};
_global.mp.botTurn = function()
{
   var m = _global.mp;
   var n = 0;
   var i = -1;
   while(n < 4)
   {
      var j = m.seat(n);
      if(m.canAct(j))
      {
         if(m.all[j].mpBot != true)
         {
            // People on the same side go before their computer partner.
            return undefined;
         }
         if(i < 0)
         {
            i = j;
         }
      }
      n++;
   }
   if(i < 0)
   {
      return undefined;
   }
   var target = m.pickTarget(i);
   // The game's own computer player always decides for the "villain".
   m.pair(target,i);
   var ov = m.ov;
   ov.villaindecisionA = "walk" + m.clips[i].gladiator_dir;
   if(m.choose != undefined)
   {
      m.seed = 1 + Math.floor(Math.random() * 2147483000);
      m.replaying = false;
      ov.villaindecisionA = "rest";
      m.choose.call(ov);
   }
   m.submit(i,target,ov.villaindecisionA);
};
_global.mp.play = function(act)
{
   var m = _global.mp;
   var ov = m.ov;
   if(m.phases > 0 && m.rulesAll(m.endState) != m.rulesAll(act[4]))
   {
      m.drift += 1;
      m.driftInfo = m.endState + " <> " + act[4];
   }
   m.open = false;
   m.opening = 0;
   m.busy = true;
   m.waiting = false;
   m.stepped = false;
   ov._visible = false;
   _root.delete_tooltips();
   m.seed = Number(act[2]);
   m.draws = 0;
   m.replaying = m.side == "1";
   if(m.replaying)
   {
      act[1] = m.mirror(act[1]);
   }
   m.actor = m.seat(Number(act[3].charAt(0)));
   m.victim = m.seat(Number(act[3].charAt(1)));
   m.unpackAll(act[4]);
   m.pair(m.actor,m.victim);
   // What the original getphase does.
   ov.attacker = null;
   ov.defender = null;
   ov.bullet = null;
   ov.decisionA = act[1];
   ov.villaindecisionA = "mp_wait";
   ov.turnphase = 2;
   ov.inventory_overlay.removeMovieClip();
   ov.inv_struck = false;
   ov.demand_move = 1;
   ov.taunttimer = 0;
   ov.bullet_in_air = false;
   ov.damage = 0;
   ov.criticalhit = 0;
   _global.crowd_interest = Number(act[7]);
   _global.crowd_action = 0;
   _global.battle_action = 1;
   _global.phasecomplete = true;
   ov.gotoAndStop("heroactions");
   ov.play();
};
_global.mp.hookSquad = function(ov, avatar, oldframe)
{
   var m = _global.mp;
   var oldnext = ov.nextphase;
   m.choose = ov.villainChooseAction;
   m.shareDice(ov);
   ov.villainChooseAction = function()
   {
      ov.villaindecisionA = "mp_wait";
   };
   ov.changeCombatants = function()
   {
   };
   // Who has fallen is settled at the end of the action.
   ov.death = function()
   {
   };
   ov.cast_spell_icon = function(who, spell)
   {
      var panel = _root.arena.combat_panel;
      var x = 60;
      if(who._x > _root.arena.gladiators.midway_focus._x)
      {
         x = 580;
      }
      var icon = panel.attachMovie("cast_spell_image","cast_spell_image",panel.getNextHighestDepth(),{_x:x,_y:0});
      icon.inventory_icons.gotoAndStop(spell);
      icon.inventory_icons.battlebutton._visible = false;
      icon.spellname = _root["inventory" + spell][1];
   };
   ov.nextphase = function()
   {
      var m2 = _global.mp;
      if(m2.stepped || !m2.busy)
      {
         return undefined;
      }
      m2.stepped = true;
      m2.settle();
      // Past the last step, so the original neither changes sides nor starts a round.
      _global.battle_action = 5;
      oldnext.call(ov);
      m2.endAction(ov);
   };
   m.look(m.actor,m.victim);
   m.look(m.victim,m.actor);
   ov.attack_chances(ov.game_attacker,ov.game_defender);
   return function()
   {
      var m2 = _global.mp;
      m2.stepped = false;
      if(m2.busy)
      {
         oldframe.call(avatar);
      }
   };
};
_global.mp.endAction = function(ov)
{
   var m = _global.mp;
   var g = _root.arena.gladiators;
   var i = 1;
   while(i <= 20)
   {
      // Falling rocks must not land during someone else's action.
      g["boulder_combat" + i].removeMovieClip();
      i++;
   }
   var hurt = m.all[m.victim];
   if(m.hasEffect(hurt) || hurt.taunted1 == true || hurt.taunted2 == true)
   {
      hurt.mpBy = m.actor;
   }
   i = 0;
   while(i < 4)
   {
      var c = m.all[i];
      var a = m.clips[i];
      delete a.onEnterFrame;
      // Not null: the original would start a finished taunt over again. Every action
      // starts from a clean slate in mp.unpackChar.
      a.struck = false;
      a._y = a.mpLane;
      a._x = Math.max(-2100,Math.min(2100,a._x));
      if(i == m.actor || i == m.victim || c.hitpoints <= 0)
      {
         if(c.mpDown == true || c.hitpoints <= 0)
         {
            c.hitpoints = 0;
            c.psyche_up = 1;
            if(!c.mpDown || i == m.actor || i == m.victim)
            {
               a.gotoAndPlay("Yield1");
            }
            c.mpDown = true;
         }
         else if(c.psyche_up == 2)
         {
            a.gotoAndStop("psyche_charging");
         }
         else if(c.psyche_up == 3)
         {
            a.gotoAndStop("psyche_charging2");
         }
         else
         {
            a.gotoAndPlay("Standing");
         }
      }
      i++;
   }
   m.phases += 1;
   m.acted[m.actor] = true;
   m.botTimer = 12;
   var lost = !m.standing(0) && !m.standing(1);
   var won = !m.standing(2) && !m.standing(3);
   if(won || lost)
   {
      m.over = true;
      m.endTimer = 60;
      m.ending = "lose";
      if(won && (!lost || m.actor < 2))
      {
         m.ending = "win";
      }
   }
   else if(!m.canAct(m.turnSide * 2) && !m.canAct(m.turnSide * 2 + 1))
   {
      m.turnSide = 1 - m.turnSide;
      m.acted = new Array(false,false,false,false);
   }
   m.faceAll();
   m.busy = false;
   // The end of a menu, where the game just stops. The frames after an action loop.
   ov.gotoAndStop(51);
   m.endState = m.packAll();
};
_global.mp.squadTick = function()
{
   var m = _global.mp;
   var ov = m.ov;
   m.drawLabels();
   m.tellSquad();
   if(m.over)
   {
      m.open = false;
      ov._visible = false;
      if(m.endTimer > 0)
      {
         m.endTimer -= 1;
         if(m.endTimer == 0)
         {
            m.finished(m.ending);
         }
      }
      return undefined;
   }
   if(m.busy || _root.arena._currentframe < 71)
   {
      return undefined;
   }
   while(m.queue.length > 0)
   {
      var act = m.queue.shift().split(";");
      if(Number(act[6]) == m.phases)
      {
         m.play(act);
         return undefined;
      }
   }
   if(m.opening > 0)
   {
      m.showMenu();
      return undefined;
   }
   if(m.sentFor == m.phases || m.open)
   {
      return undefined;
   }
   if(m.canAct(m.me))
   {
      m.openMenu();
      return undefined;
   }
   if(!m.waiting)
   {
      m.waiting = true;
      m.tell("turn;them");
   }
   if(m.botTimer > 0)
   {
      m.botTimer -= 1;
   }
   else if(m.runner())
   {
      m.botTurn();
   }
};
// team;who I am aiming at;who is acting;who still acts this turn;then six numbers each
_global.mp.tellSquad = function()
{
   var m = _global.mp;
   var line = "";
   var due = "";
   var i = 0;
   while(i < 4)
   {
      var c = m.all[i];
      line += ";" + Math.max(0,Math.round(m.num(c.hitpoints))) + ";" + m.num(c.hitpointsmax) + ";" + Math.max(0,Math.round(m.num(c.staminaleft))) + ";" + m.num(c.staminamax) + ";" + Math.max(0,Math.round(m.num(c.armourclass))) + ";" + m.num(c.armourclass_max);
      if(m.canAct(i))
      {
         due += "1";
      }
      else
      {
         due += "0";
      }
      i++;
   }
   var aimed = -1;
   var actor = -1;
   if(m.open)
   {
      aimed = m.aimed;
   }
   if(m.busy)
   {
      actor = m.actor;
   }
   line = "team;" + aimed + ";" + actor + ";" + due + line;
   if(line != m.teamLine)
   {
      m.teamLine = line;
      m.tell(line);
   }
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
// Turns the monk who runs the place into a rabbi: hat, dark coat and prayer shawl.
// Drawn in the coordinates of a 1280-pixel-wide picture of the room.
_global.mp.drawRabbi = function(k)
{
   var m = _global.mp;
   var i;
   // Teal skin becomes a natural tone and the brown robe a dark coat. Greys stay.
   for(i in k)
   {
      if(typeof k[i] == "movieclip")
      {
         if(k[i] == k.girlface)
         {
            k[i].filters = new Array(new flash.filters.ColorMatrixFilter(new Array(-0.3,0.65,0.65,0,0, 0,0.95,0.05,0,0, 0.22,0.39,0.39,0,0, 0,0,0,1,0)));
         }
         else
         {
            k[i].filters = new Array(new flash.filters.ColorMatrixFilter(new Array(0.22,0.3,1.02,0,0, 0.2,0.35,0.68,0,0, 0.3,0.35,0.44,0,0, 0,0,0,1,0)));
         }
      }
   }
   // Shawl, between the coat and the beard.
   var c = k.createEmptyMovieClip("mp_shawl",-16382);
   c._x = -117.7;
   c._y = -182.9;
   c._xscale = c._yscale = 50;
   var white = 16183008;
   var blue = 2374810;
   c.lineStyle(5,0,100);
   m.poly(c,white,"128,440 182,470 236,508 284,524 280,600 268,716 146,702 118,640 104,560");
   m.poly(c,white,"300,526 344,506 384,466 412,502 432,570 446,712 334,726 318,640");
   c.lineStyle(0,0,0);
   m.poly(c,blue,"133,650 271,664 270,680 139,667");
   m.poly(c,blue,"142,677 270,690 269,697 145,684");
   m.poly(c,blue,"322,664 439,650 441,667 325,681");
   m.poly(c,blue,"327,690 442,677 443,684 328,698");
   // Collar band.
   c.lineStyle(3,0,100);
   m.poly(c,13215282,"128,440 182,470 236,508 284,524 283,546 226,530 170,492 116,462");
   m.poly(c,13215282,"300,526 344,506 384,466 397,484 354,528 304,548");
   // Fringes on the corners.
   var ends = "150,704 262,716 340,726 438,712".split(" ");
   i = 0;
   while(i < ends.length)
   {
      var q = ends[i].split(",");
      var j = -1;
      while(j <= 1)
      {
         c.lineStyle(6,0,100);
         c.moveTo(Number(q[0]),Number(q[1]));
         c.lineTo(Number(q[0]) + j * 7,Number(q[1]) + 38);
         c.lineStyle(3,white,100);
         c.moveTo(Number(q[0]),Number(q[1]));
         c.lineTo(Number(q[0]) + j * 7,Number(q[1]) + 38);
         j++;
      }
      i++;
   }
   // Hat, inside the head so it moves with it.
   var h = k.girlface.createEmptyMovieClip("mp_hat",50);
   h._x = 38;
   h._y = -4;
   h._rotation = 4;
   h.lineStyle(2.5,0,100);
   h.beginFill(1973794,100);
   h.moveTo(-36,2);
   h.lineTo(-32,-30);
   h.curveTo(-28,-42,-10,-39);
   h.curveTo(2,-34,14,-39);
   h.curveTo(32,-42,34,-29);
   h.lineTo(38,2);
   h.lineTo(-36,2);
   h.endFill();
   m.poly(h,4408138,"-35,-9 37,-9 38,1 -36,1");
   h.beginFill(1973794,100);
   h.moveTo(66,2);
   m.arc(h,1,2,65,9,0,360);
   h.endFill();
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
// A finished trade. p: traded;gold change;field:value;field:value...
_global.mp.traded = function(p)
{
   var m = _global.mp;
   var h = _root.game.hero;
   var names = {f6:"shoulderguard",f7:"gauntlet",f8:"breastplate",f9:"helmet",f10:"greaves",f11:"shinguard",f12:"boot",f13:"weapon",f14:"shield",f32:"weapon_enchantment_potency",f33:"weapon_enchantment_type",f45:"secondary_weapon",f46:"secondary_weapon_enchantment_potency",f47:"secondary_weapon_enchantment_type"};
   var so = SharedObject.getLocal("ss2_gladiators","/");
   var list = new Array();
   if(so.data.gladiators.length > 0)
   {
      list = so.data.gladiators.split("\n");
   }
   var i = 2;
   while(i < p.length)
   {
      var q = p[i].split(":");
      h[names["f" + q[0]]] = Number(q[1]);
      i++;
   }
   if(h.equipped_weapon == 2 && !(h.secondary_weapon > 0))
   {
      h.equipped_weapon = 1;
   }
   // The saved copy changes too, so nothing can be doubled by loading it again.
   var j = 0;
   while(j < list.length)
   {
      var f = list[j].split(",");
      if(Number(f[100]) == Number(_global.character_id) && f[0] == h.character_name)
      {
         i = 2;
         while(i < p.length)
         {
            q = p[i].split(":");
            f[Number(q[0])] = q[1];
            i++;
         }
         f[49] = h.equipped_weapon;
         list[j] = f.join(",");
         so.data.gladiators = list.join("\n");
         so.flush();
      }
      j++;
   }
   m.pay(Number(p[1]));
   _root.battlevalues(h);
   if(_root.townsquare.hero != undefined)
   {
      m.dress(h,_root.townsquare.hero);
   }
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
// The original lines that change, as start of line and replacement.
_global.mp.lines = new Array("Away, vagrant!|You don't have enough gold to save yet. Come back any time, my door is always open.","Those of lean purse|You don't have enough gold for that yet. Come back any time, my door is always open.","Bless you my child.|Mazel tov! Your statistics, armour, weapons and inventory have been saved.","Welcome...you will find|Shalom, my friend! Come in, sit. Do you need a potion, a blessing, or your progress written down?");
_global.mp.reword = function(s)
{
   var list = _global.mp.lines;
   var i = 0;
   while(typeof s == "string" && i < list.length)
   {
      var cut = list[i].indexOf("|");
      if(s.indexOf(list[i].substr(0,cut)) == 0)
      {
         return list[i].substr(cut + 1);
      }
      i++;
   }
   if(typeof s != "string" || s.toLowerCase().indexOf("church") < 0)
   {
      return s;
   }
   return s.split("The church can save your soul for").join("I can write your progress in the book for").split("church").join("synagogue").split("Church").join("Synagogue");
};
_global.mp.decorate = function()
{
   var m = _global.mp;
   if(_root.tooltips != undefined && _root.tooltips != m.tooltips)
   {
      m.oldTooltips = _root.tooltips;
      _root.tooltips = m.tooltips;
   }
   // The "Play more games" advert on the title screen.
   _root.skin_moregames._visible = false;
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
      if(t.shopkeeper.mp_shawl == undefined)
      {
         m.drawRabbi(t.shopkeeper);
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
   if(m.prepTimer > 0)
   {
      m.prepTimer -= 1;
      if(m.prepTimer == 0)
      {
         m.prepared();
      }
   }
   if(!m.on)
   {
      m.saveTimer = m.num(m.saveTimer) + 1;
      if(m.saveTimer >= 25)
      {
         m.saveTimer = 0;
         if(m.inTown())
         {
            m.autosave();
         }
      }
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
   if(m.squad)
   {
      m.squadTick();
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
   var mine = ov.turnphase == 1 && !m.over;
   if(mine && !m.myTurn)
   {
      m.tell("turn;you");
   }
   m.myTurn = mine;
};
// Replaces the parts of the fight that roll their own dice or run on a clock, so that
// every game gets the same result.
_global.mp.shareDice = function(ov)
{
   var oldremove = ov.remove_armour;
   ov.randomBetween = _global.mp.rb;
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
};
// Runs after the game has defined this round's functions. Returns the new handler.
_global.mp.hookFight = function(ov, avatar, oldframe)
{
   var m = _global.mp;
   var oldnext = ov.nextphase;
   var olddeath = ov.death;
   var oldchoose = ov.villainChooseAction;
   m.shareDice(ov);
   ov.villainChooseAction = function()
   {
      ov.villaindecisionA = "mp_wait";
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
      if(_global.mp.fallen != null)
      {
         // A duel is decided. The fight stops here until the winner has chosen.
         var m4 = _global.mp;
         m4.mercy = true;
         m4.over = true;
         _root.arena.gladiators[m4.fallen].gotoAndPlay("Yield1");
         if(m4.fallen == "hero")
         {
            m4.tell("fallen;me");
         }
         else
         {
            m4.tell("fallen;them");
         }
         return undefined;
      }
      _global.mp.endPhase(ov,oldnext);
   };
   ov.death = function(who, how)
   {
      var m3 = _global.mp;
      if(m3.over || m3.fallen != null)
      {
         return undefined;
      }
      if(m3.mode == "versus")
      {
         m3.fallenHow = how;
         if(who == _root.arena.gladiators.hero)
         {
            m3.fallen = "hero";
         }
         else
         {
            m3.fallen = "villain";
         }
         return undefined;
      }
      _global.mp.over = true;
      olddeath.call(ov,who,how);
   };
   m.oldDeath = olddeath;
   var handler = function()
   {
      var m2 = _global.mp;
      m2.stepped = false;
      if(m2.mercy)
      {
         return undefined;
      }
      var act;
      if(_global.battle_action == 1 && ov.decisionA == "mp_skip")
      {
         ov.game_attacker.staminacost = 0;
         ov.nextphase();
         return undefined;
      }
      if(_global.battle_action == 2 && ov.villaindecisionA == "mp_wait")
      {
         ov.demand_move = 1;
         if(m2.queue.length == 0 && m2.runs())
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
            ov.villaindecisionA = act[1];
            ov.game_attacker = _root.game.villain;
            ov.game_defender = _root.game.hero;
            m2.beginAction(ov,Number(act[2]),act[4],m2.flipped);
         }
      }
      oldframe.call(avatar);
   };
   if(ov.decisionA != "mp_skip")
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
   if(result == "win" && !m.early)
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
   var i = 0;
   while(i < m.foes.length && m.mode != "sandbox")
   {
      worth += m.num(m.foes[i].character_xp);
      i++;
   }
   m.prize = Math.round(worth * (100 + m.num(_global.crowd_interest)) / 100);
};
// The town square, or the arena's front desk.
_global.mp.inTown = function()
{
   return _global.mp.on != true && (_root._currentframe >= 176 && _root._currentframe <= 185 || _root._currentframe >= 229 && _root._currentframe <= 239) && _root.game.hero.charDNA != undefined && _global.tournament_in_progress != true;
};
// The title screen and the "create or continue" screen after it.
_global.mp.inMenu = function()
{
   return _global.mp.on != true && _root._currentframe >= 40 && _root._currentframe <= 84;
};
// Sandbox from the title screen: the code that draws fighters only exists from the
// second menu screen on, so go there first. Finished in mp.tick.
_global.mp.prepare = function()
{
   var m = _global.mp;
   if(m.inMenu())
   {
      _root.gotoAndStop("new_or_continue");
      m.prepTimer = 10;
   }
};
_global.mp.prepared = function()
{
   var m = _global.mp;
   _root.initsystem();
   _root.hero.removeMovieClip();
   _root.delete_tooltips();
   if(_global.time_of_day == undefined)
   {
      _global.time_of_day = 24;
   }
   if(m.wanted != undefined)
   {
      m.receive(m.wanted);
      m.wanted = undefined;
   }
};
_global.mp.line = function(p, bots, from)
{
   var list = new Array();
   var i = 0;
   while(i < bots.length)
   {
      list.push(_global.mp.fighter(p[from + i]));
      list[i].mpBot = bots.charAt(i) == "1";
      i++;
   }
   return list;
};
// p: start;mode;first;arena;side;my place;our computers;their computers;our sheets;their sheets
// "Computers" has a 1 or 0 for each fighter on that side.
_global.mp.start = function(p)
{
   var m = _global.mp;
   m.mode = p[1];
   m.preview();
   m.showRoom(new Array("room"));
   m.fromMenu = m.mode == "sandbox" && m.inMenu();
   if(!m.inTown() && !m.fromMenu)
   {
      m.tell("refused");
      return undefined;
   }
   if(!m.fromMenu)
   {
      _root.constructDNA();
   }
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
   m.prize = 0;
   m.side = p[4];
   m.me = Number(p[5]);
   m.dead = false;
   m.early = false;
   m.fallen = null;
   m.mercy = false;
   m.teamLine = "";
   var first = p[2] == "1";
   m.over = false;
   m.reported = false;
   m.needSkip = !first;
   m.first = first;
   m.busy = false;
   m.open = false;
   m.sentFor = -1;
   m.aimed = undefined;
   m.botTimer = 12;
   m.endTimer = 0;
   m.choose = undefined;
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
   m.team = m.line(p,p[6],8);
   m.foes = m.line(p,p[7],8 + p[6].length);
   m.squad = m.team.length > 1;
   m.opening = 0;
   _root.game.hero = m.team[0];
   _root.game.villain = m.foes[0];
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
   if(m.fromMenu || m.dead)
   {
      _root.arena.combat_panel.removeMovieClip();
      _root.crowd_noise.stop();
      _root.delete_tooltips();
      _global.battle_started = false;
      _root.gotoAndPlay("splash");
      return undefined;
   }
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
// The original only saves when you pay for it or win a tournament. Save on every
// visit to town as well, so loading a gladiator picks up where they left off.
_global.mp.autosave = function()
{
   var m = _global.mp;
   _root.constructDNA();
   var dna = _root.game.hero.charDNA;
   if(_global.character_id + ":" + dna == m.lastSave)
   {
      return undefined;
   }
   m.lastSave = _global.character_id + ":" + dna;
   var sheet = dna.split(",");
   var so = SharedObject.getLocal("ss2_gladiators","/");
   if(!(so.data.gladiators.length > 0))
   {
      return undefined;
   }
   var list = so.data.gladiators.split("\n");
   var i = 0;
   while(i < list.length)
   {
      var f = list[i].split(",");
      if(Number(f[100]) == Number(_global.character_id) && f[0] == sheet[0])
      {
         var j = 0;
         while(j < sheet.length && j < 99)
         {
            f[j] = sheet[j];
            j++;
         }
         list[i] = f.join(",");
         so.data.gladiators = list.join("\n");
         so.flush();
         return undefined;
      }
      i++;
   }
};
// The gladiator died in a duel: take them out of the saved list for good.
_global.mp.bury = function()
{
   var so = SharedObject.getLocal("ss2_gladiators","/");
   if(so.data.gladiators.length > 0)
   {
      var list = so.data.gladiators.split("\n");
      var i = 0;
      while(i < list.length)
      {
         var f = list[i].split(",");
         if(Number(f[100]) == Number(_global.character_id) && f[0] == _global.mp.saved.character_name)
         {
            list.splice(i,1);
            break;
         }
         i++;
      }
      so.data.gladiators = list.join("\n");
      so.flush();
   }
};
// The end of a duel. p: fate;kill or spare;win or lose
_global.mp.fate = function(p)
{
   var m = _global.mp;
   if(!m.on || m.reported)
   {
      return undefined;
   }
   if(p[1] == "kill" && p[2] == "lose")
   {
      m.dead = true;
      m.bury();
   }
   var how = "yield";
   if(m.mercy)
   {
      if(p[1] == "kill")
      {
         how = m.fallenHow;
      }
      m.mercy = false;
      m.oldDeath.call(m.ov,_root.arena.gladiators[m.fallen],how);
      return undefined;
   }
   // Someone gave up.
   if(p[1] == "kill")
   {
      how = "slain";
   }
   m.early = m.phases < 6;
   m.force(p[2],how);
};
_global.mp.force = function(result, how)
{
   var m = _global.mp;
   m.over = true;
   _global.deathsequence = how;
   if(!m.attached || m.squad)
   {
      m.endTimer = 0;
      m.finished(result);
   }
   else if(result == "win")
   {
      m.ov.gotoAndPlay("combatwon");
   }
   else
   {
      m.ov.gotoAndPlay("combatlost");
   }
};
// Won an online tournament. Same reward as winning it alone, and it counts as won
// if it was this gladiator's next one. p: champion;number;level needed
_global.mp.crown = function(p)
{
   var m = _global.mp;
   var h = _root.game.hero;
   var level = m.num(h.herolevel);
   m.pay(level * 2500);
   if(Number(h.current_tournament) == Number(p[1]) && level >= Number(p[2]) && Number(p[1]) < 18)
   {
      h.current_tournament = Number(p[1]) + 1;
      _root.constructDNA();
      var so = SharedObject.getLocal("ss2_gladiators","/");
      if(so.data.gladiators.length > 0)
      {
         var list = so.data.gladiators.split("\n");
         var i = 0;
         while(i < list.length)
         {
            var f = list[i].split(",");
            if(Number(f[100]) == Number(_global.character_id) && f[0] == h.character_name)
            {
               f[30] = h.current_tournament;
               list[i] = f.join(",");
            }
            i++;
         }
         so.data.gladiators = list.join("\n");
         so.flush();
      }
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
   else if(p[0] == "prepare")
   {
      m.prepare();
   }
   else if(p[0] == "menu")
   {
      if(m.inMenu())
      {
         m.preview();
         m.prepTimer = 0;
         _root.gotoAndPlay("splash");
      }
   }
   else if(m.prepTimer > 0 && (p[0] == "preview" || p[0] == "start"))
   {
      m.wanted = line;
   }
   else if(p[0] == "fate")
   {
      m.fate(p);
   }
   else if(p[0] == "traded")
   {
      m.traded(p);
   }
   else if(p[0] == "champion")
   {
      m.crown(p);
   }
   else if(p[0] == "gone")
   {
      // A player left a team fight: the computer takes over their fighter.
      if(m.on)
      {
         if(p[1] == m.side)
         {
            m.team[Number(p[2])].mpBot = true;
         }
         else
         {
            m.foes[Number(p[2])].mpBot = true;
         }
      }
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
         m.force(p[1],"yield");
      }
   }
   else if(p[0] == "aim")
   {
      if(m.on)
      {
         m.aim(Number(p[1]));
      }
   }
   else if(p[0] == "claim")
   {
      // The opponent left. Counts as a win once the fight was properly under way.
      if(m.on && !m.over && m.phases >= 6)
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
   if(m.squad)
   {
      return m.packAll() + "#side" + m.side + " me" + m.me + " turn" + m.turnSide + " acted" + m.acted + " busy" + m.busy + " open" + m.open + " sent" + m.sentFor + " phases" + m.phases + " queue" + m.queue.length + " over" + m.over + "#" + m.ov._currentframe + "#" + m.ov.decisionA + "#" + _root.arena._currentframe + "#crowd" + _global.crowd_interest + "#" + m.driftInfo;
   }
   return m.pack() + "#" + _global.battle_action + "#" + m.ov._currentframe + "#" + m.ov.decisionA + "#" + m.ov.villaindecisionA + "#" + _root.arena._currentframe + "#" + m.driftInfo;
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
