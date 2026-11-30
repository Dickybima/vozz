<p align="center"><img src="assets/logo.svg" alt="VOZZ" width="360"></p>

# VOZZ — mine $VOZZ on Elysium

VOZZ is a proof-of-work token on **Elysium** (Kinetiq's EVM Layer 2 on Hyperliquid) that anyone can mine from the browser. The site is the miner: connect a wallet, press **Start Mining**, and your device searches for keccak-256 solutions. Each solution is sent as a `mint` transaction and the `VozzToken` contract mints the block reward to the miner. No premine, no owner, 21,000,000 max supply.

## How mining works

- **Puzzle:** find a `nonce` with `keccak256(abi.encodePacked(challenge, minerAddress, nonce)) <= target`. The miner's address is in the hash, so a solution can't be stolen from the mempool.
- **Reward:** 50 VOZZ per block, halving every 210,000 blocks (21M cap, like Bitcoin).
- **Difficulty:** retargets after every block toward ~60 seconds per block. If nobody solves for 4 minutes the target loosens (difficulty halves every 4 minutes of silence), so mining can't get stuck.
- **Challenge:** replaced after every block, so everyone starts the next block fresh. Stale solutions are caught by a simulated call before the wallet is asked to sign, so they cost no gas.
- **Browser miner:** `miner/keccak-miner.js` is a dependency-free keccak-f[1600] specialised for the 84-byte puzzle; `miner/worker.js` runs it in one Web Worker per thread; `miner/miner.js` reads the chain, hands out jobs, measures hashrate and submits solutions through the connected wallet. Each found block needs one wallet confirmation and a little HYPE for gas.

## Launching

1. Deploy the token (needs a deployer wallet with a little HYPE on Elysium; the deployer gets no tokens or rights):
   ```bash
   cd contracts && npm install
   PRIVATE_KEY=0x... npm run deploy:token:mainnet
   ```
   This writes the address into `config.js` (`networks.mainnet.tokenAddress`). Until then the page shows "contract isn't deployed yet" and the Start button is disabled.
2. Commit and publish the site. `INITIAL_HASHES` sets the starting difficulty (default 2^28 ≈ 268M hashes per block, ~1 minute for ~4.5 MH/s of combined miners); it retargets from there.

## Files

- `index.html` — the mining app (miner panel, how it works, tokenomics, FAQ)
- `app.js` — page UI: wallet button, start/stop, threads, live stats and activity log
- `miner/` — browser proof-of-work miner (see above)
- `config.js` — Elysium network settings and contract addresses
- `wallet.js` — wallet picker (EIP-6963: MetaMask, Rabby, Coinbase, OKX, … plus open-in-app links on mobile), network switching, RPC helpers and `sendTx()` (simulate → sign → wait)
- `contracts/` — `VozzToken` (the mineable token) and the unused Mining Pass NFT, with tests and deploy scripts. See `contracts/README.md`.
- `style.css` — neon/cyberpunk theme, responsive
- `background.js` — decorative canvas animation behind the page (a wall of GPUs, hash rain, a block lane); it is not connected to real mining
- `assets/logo.svg` — full logo (mark + wordmark)
- `assets/logo-mark.svg` — logo mark only (hex GPU chip with a V and a mined block)
- `favicon.svg` — simplified mark for small sizes
- `assets/brand/vozz-x-avatar.png` (1000×1000) and `vozz-x-header.png` (1500×500) — current X profile picture and header ("MINE $VOZZ", proof-of-work on Elysium). Source: `video/x-brand.html`; re-render with `node video/render-x-brand.js`.
- `assets/brand/` — logo exports: SVG + PNG mark (512/1024, transparent), full logo (transparent and on dark), and the older 1000×1000 avatar and 1500×500 X banner (still says Robinhood Chain; superseded by the files above)
- `assets/beta-mining.mp4` / `.webm` + `beta-mining-poster.jpg` — 38s "Beta Mining Gameplay" video, from the earlier simulated beta; no longer linked from the site
- `video/beta-demo.html` — source of that video (a scripted canvas mock of the beta UI; open it in a browser to preview in real time)
- `video/render.js` — renders the video frame by frame and encodes it
- `assets/how-to-join.mp4` (+ poster) — old tutorial for the removed waitlist; no longer used on the site.
- `assets/vozz-trailer.mp4` (+ poster) — 45s 1080p hype trailer with an original synthesized soundtrack (128 BPM): kinetic typography, glitch/shockwave effects and cuts from the gameplay and waitlist recordings. Re-render with `node video/render-trailer.js` (scenes in `video/trailer.html`, music in `video/trailer-music.py`, needs python3 + numpy).
- `assets/mining-gameplay.mp4` (+ poster) — 65s 1080p gameplay video recorded from the real beta (`play/`), starting from a demo save. Re-record it with `node video/record-mining.js`. Both recorders share `video/recorder.js`.
- `play/` — the earlier simulated idle-mining game (`index.html`, `game.css`, `game.js`); no longer linked from the site.

## Old simulated game (`play/`)

`play/index.html` is the earlier closed-beta prototype. It is no longer linked from the site and nothing in it is on-chain. It's an idle GPU-mining game:

- **Rig:** buy GPUs (6 models) into slots; sell for 50% back. Each card shows live hashrate, temperature, wattage and spinning fans.
- **Overclock:** core / memory / power limit / fan sliders trade hashrate against heat and power bill. Cards throttle at 88°C and crash for 8s at 100°C.
- **Upgrades:** rig slots (4 → 12), PSU wattage (cards beyond PSU capacity get no power), cooling.
- **Mining:** the simulated network finds a block about every 10s (50 VOZZ reward). Pool mining (NEON-FORGE steady, HashLords variable) pays your share of every block; solo mining wins whole blocks by chance. Network hashrate and difficulty grow over time.
- **Missions** with VOZZ rewards, a leaderboard against simulated miners, an event log and an Elysium block lane (simulated).
- Progress autosaves to `localStorage`; offline earnings are credited at 50% for up to 2 hours. A wallet linked through the waitlist shows in the top bar.

The beta is free to play: no wallet or NFT is needed. Nothing in the beta is on-chain yet. Balancing constants are at the top of `play/game.js`.

## Running

No build step. Serve the folder over HTTP (the miner uses Web Workers, which don't load from `file://`):

```bash
python3 -m http.server 8000
```

## Re-rendering the beta video

Requires Node with Playwright and ffmpeg (libx264 + libvpx-vp9):

```bash
node video/render.js            # writes assets/beta-mining.mp4 + poster
ffmpeg -i assets/beta-mining.mp4 -c:v libvpx-vp9 -crf 36 -b:v 0 assets/beta-mining.webm
node video/render.js 6 16 22    # just save PNG stills at those seconds
```

## Elysium

Network settings live in `config.js`. Elysium is Kinetiq's EVM Layer 2 (Arbitrum Orbit) on Hyperliquid, with gas paid in HYPE. The site uses **mainnet**: chain ID 99901 / `0x1863d`, public RPC `https://rpc.elysium.kinetiq.xyz` (shared by all users, so use a provider endpoint for heavy traffic), explorer `https://elysium.kinetiq.xyz/explorer`. The testnet is chain ID 99801 / `0x185d9`, RPC `https://testnet-rpc.elysium.kinetiq.xyz`; switch with `network: "testnet"` in `config.js`.
