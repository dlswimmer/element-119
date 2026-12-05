# Element 119

A merge incremental where merging is literally fusion. Start with hydrogen, fuse your way up the periodic table, and find out what lies past element 118.

**Play:** https://dlswimmer.github.io/element-119/

## v0: Fusion (layer 0)

- Hydrogen condenses onto the board on its own; upgrade the condenser to speed it up. Drag one atom onto another (or tap one, then tap another) to fuse them. Protons add up: H + H → He, He + He → Be, H + He → Li.
- Atoms only fuse with a partner at least half their size, so you can't just keep feeding hydrogen into one tile. Heavy elements need a pyramid of mid-sized atoms built in parallel on a tight board.
- Your star's stage caps how heavy you can fuse. Ignite the next stage (helium burning, carbon burning, ... supernova, neutron star merger, particle accelerator) with light, once every element up to the current cap is discovered. Ignition burns every atom of the stage's namesake element on the board as fuel (helium for helium burning, carbon for carbon burning, silicon for silicon burning...), so you need at least one.
- Every atom on the board gives off light, and heavier atoms shine far brighter (light grows faster than Z). Every fusion costs light, more for heavier results and steeply more past iron, so fusing is an investment: a board full of heavy atoms pays it back. Drop an atom on Release to turn it back into light.
- Each element in the Grimoire adds 5% to all light.
- The first time you make an element you earn a discovery bonus, fill its slot in the periodic table and record it in the Grimoire.
- Workshop upgrades: faster hydrogen condenser, luminosity, a stellar nursery that mixes heavier atoms in with hydrogen (switch it off in Automation for hydrogen only), an apprentice who auto-fuses matching pairs, and a larger crucible.
- Rituals (boosts: Solar flare, Stellar wind, Time dilation) are not in normal play. Open the game with `?dev=1` to show them for testing (free, no cooldowns; `?dev=0` turns it off). They go through a swappable `BoostSource` in `src/boosts.ts`, so a rewarded-ad source could enable them later.
- The Automation tab can pause the condenser and apprentice (or everything at once), and cap which elements the apprentice fuses into so it leaves your fuel alone. The apprentice starts with identical pairs, lightest first; at level 3 it gains a Focus setting (lightest first, build toward the stage limit, fill missing elements), and at level 5 it can fuse unequal pairs.
- Progress saves to the browser. You earn 10% of your light rate while away, for up to 8 hours.

## Prestige: Calcination

Once every element up to iron is forged during silicon burning, you can **calcinate the crucible** (the first operation of alchemy; internally `supernova`). The board, light, upgrades and stages reset; the Grimoire stays. You earn one prima materia per element forged that run (so pushing past iron pays more), and each adds 2% light forever. Later runs go much faster. Layer 1 (Chemistry) will build on this.

## Develop

```sh
npm install
npm run dev     # local dev server
npm run build   # type-check and build to dist/
npm run sim -- casual 15 4 3 14 3   # pacing sim: 15-min sessions, 4/day, a move every 3s, 14 days, 3 supernovae
```

Pushing to `main` builds and deploys to GitHub Pages via `.github/workflows/deploy.yml`.
