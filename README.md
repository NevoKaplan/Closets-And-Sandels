# Swords and Sandals 2: LAN multiplayer

https://closets-and-sandels.onrender.com/

One PC runs the server. Everyone else on the network opens a link in a browser.

## Play

1. Double-click `start.bat` (needs Node.js). If Windows Firewall asks, allow private networks.
2. Open `http://localhost:8080` on the host PC. Other players open the address printed in the window.
3. Each player creates or loads a gladiator and goes to the town square.
4. Click another player's gladiator in town, or **Players** in the bottom bar, and pick a mode:
   - **Duel**: your own gladiators. The winner earns gold and chooses whether to spare or kill
     the loser. **A killed gladiator is deleted from their saves.** Giving up leaves the choice
     to the other player. If the winner does not choose within 30 seconds, the loser is spared.
   - **Co-op 2v2**: you two against two computer gladiators near your levels.
   - **Trade or give**: swap weapons or armour slot by slot, give gold, or both.
5. **Players > 2v2 battle**: two teams of two with your own gladiators. Needs at least two
   players; the computer fills the other places. All four gladiators are in the arena at once.
   On your team's turn, you and your partner choose at the same time, each act once, and then
   it is the other team's turn. Click an enemy, or their card, to aim at them. A gladiator who
   falls is out, and the last team standing wins. If a player leaves, the computer plays on
   for them. Co-op and sandbox 2v2 work the same way.
6. **Arena > Tournament with friends**: eight gladiators, three rounds. Players and computers
   compete together. The winner gets the normal tournament prize. The host needs the level for
   their next tournament; guests can be any level.

You can invite anyone who is online, even if they are busy. The invitation waits until they can
answer it. Accepting from the casino, a home, a party or a trade leaves it.

**Sandbox** is on the title screen and needs no gladiator. Fight the computer, or invite friends
to a 1v1 or 2v2. Everyone picks a class, a level (5 to 50) and gear. No gold.

A new gladiator has to win the opening dungeon fight before reaching the town square.

Only a duel can kill a gladiator. In every other mode the only change is the prize gold, which is
also added to your save. Keep the game tab visible: browsers pause hidden tabs, which pauses the
fight.

Players in the town square see each other's gladiators there (up to 11 others). The church is
now a synagogue; saving and potions work the same.

## Casino and homes

Click the **Casino** and **Homes** buildings in the town street.

- **Casino**: one blackjack table for up to six players, using your gladiator's gold. Blackjack
  pays 3 to 2 and the dealer stands on 17. A pair can be split once; split aces get one card each.
  Going all in is announced to the table. Leaving during a hand
  loses the bet; leaving before the deal returns it.
- **Homes**: buy a hut, cottage, villa or palace, decorate it, and invite anyone who is online.
  Visitors go back to town when the owner leaves.

## Saves

Your gladiator is saved automatically whenever they are in the town square or at the arena front
desk, so loading them takes you back to town. A gladiator who has not won the opening fight yet
starts at the prologue.

Saved gladiators live in the browser they were made in, separately for each address
(`localhost` and the LAN address do not share saves, and neither do different ports). Homes are
kept the same way, one per gladiator. Rebuilding or updating the game does not touch them.

## How it works

- `mod/multiplayer.as` is the only code added to the game. The original data is unchanged.
- Each player's own game treats them as the hero. The opponent's choices replace the AI's.
- Every action is sent with a dice seed and the full state of both fighters, mirrored
  left to right, so both games play the same result and small differences cannot build up.
- In a 2v2, teammates choose at the same time. The server takes the first choice to arrive for
  each turn and every game plays it, so they all agree on the order.
- The computer's choices are made by one player's game, and the others replay them.
- The synagogue is drawn over the original art while the game runs.
- `public/catalog.js` lists the sandbox gear and `foes.js` creates computer gladiators.
- `tournaments.js` has the original tournaments and their champions.
- `blackjack.js` deals on the server, so nobody's browser sees the hidden card.
- The menus are HTML drawn inside the game's frame (`public/index.html`, `app.js`, `style.css`),
  in the game's own font.
- `public/rooms.js` has the prices and drawings for homes and the casino.
- `server.js` runs the lobby and relays actions. It trusts the players' own games, so it
  does not stop someone who edits their gladiator.

## Rebuild after changing the mod

    python tools/build.py ORIGINAL.swf path/to/ffdec-cli.jar path/to/java

FFDec: https://github.com/jindrapetrik/jpexs-decompiler. Server tests: `npm test`.
Ruffle (in `public/ruffle`) plays the game in the browser.
