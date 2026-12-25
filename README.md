# Swords and Sandals 2: LAN multiplayer

One PC runs the server. Everyone else on the network opens a link in a browser.

## Play

1. Double-click `start.bat` (needs Node.js). If Windows Firewall asks, allow private networks.
2. Open `http://localhost:8080` on the host PC. Other players open the address printed in the window.
3. Each player creates or loads a gladiator and goes to the town square.
4. Click another player's gladiator in town, or **Players** in the bottom bar, and pick a mode:
   - **Duel**: your own gladiators. The winner earns gold.
   - **Sandbox**: each player picks a class, a level (5 to 50) and gear on a character select
     screen. Gear follows the shops' level limits. No gold.
   - **Co-op 2v2**: you two against two computer gladiators near your levels. One fighter per
     side is in the arena at a time. Tagging your partner in uses your turn, and they step in
     if you fall. Both players earn the prize for a win.

A new gladiator has to win the opening dungeon fight before reaching the town square.

Matches are to the death, but nobody loses anything: experience, items and armour go back
to what they were, and the only change is the prize gold, which is also added to your save. Keep the game tab visible: browsers pause hidden tabs, which
pauses the fight.

Players in the town square see each other's gladiators there (up to 11 others). The church is
now a synagogue; saving and potions work the same.

## Casino and homes

Click the buildings in the town street, or use the **Players** menu.

- **Casino**: one blackjack table for up to six players, using your gladiator's gold. Blackjack
  pays 3 to 2, the dealer stands on 17, and there is no splitting. Leaving during a hand
  loses the bet; leaving before the deal returns it.
- **Homes**: buy a hut, cottage, villa or palace, decorate it, and invite players who are in the
  town square. Visitors go back to town when the owner leaves.

## Saves

Saved gladiators live in the browser they were made in, separately for each address
(`localhost` and the LAN address do not share saves, and neither do different ports). Homes are
kept the same way, one per gladiator. Rebuilding or updating the game does not touch them.

## How it works

- `mod/multiplayer.as` is the only code added to the game. The original data is unchanged.
- Each player's own game treats them as the hero. The opponent's choices replace the AI's.
- Every action is sent with a dice seed and the full state of both fighters, mirrored
  left to right, so both games play the same result and small differences cannot build up.
- In co-op both games show the same fight, run by whichever player is in the arena.
- The synagogue is drawn over the original art while the game runs.
- `public/catalog.js` lists the sandbox gear and `foes.js` creates the co-op enemies.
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
