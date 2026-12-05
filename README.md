# Element 119

A merge incremental where merging is literally fusion. Start with hydrogen, fuse your way up the periodic table, and find out what lies past element 118.

**Play:** https://dlswimmer.github.io/element-119/

## v0: Fusion (layer 0)

- Drag one atom onto another (or tap one, then tap another) to fuse them. Protons add up: H + H → He, He + He → Be, H + He → Li.
- Every atom on the board gives off light. Fusing up to iron releases light; past iron, fusion costs light, as in real stars.
- The first time you make an element you earn a discovery bonus, fill its slot in the periodic table and record it in the Grimoire.
- Workshop upgrades: faster hydrogen condenser, luminosity, a stellar nursery that spawns heavier atoms, an apprentice who auto-fuses matching pairs, and a larger crucible.
- Progress saves to the browser. You earn half your light rate while away, for up to 8 hours.

## Develop

```sh
npm install
npm run dev     # local dev server
npm run build   # type-check and build to dist/
```

Pushing to `main` builds and deploys to GitHub Pages via `.github/workflows/deploy.yml`.
