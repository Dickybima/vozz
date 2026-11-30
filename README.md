<p align="center"><img src="assets/logo.svg" alt="VOZZ" width="360"></p>

# VOZZ — mine $VOZZ on Elysium

$VOZZ launches on **Montra** (montramarkets.xyz) on **Elysium**, Kinetiq's EVM Layer 2 on Hyperliquid, paired with **HYPE** in a Uniswap v4 pool. This site is a browser miner for it: connect a wallet, press **Start Mining**, and your device searches for keccak-256 proof-of-work solutions. Each solution is sent to the `VozzMiner` pool contract, which pays the block reward in $VOZZ.

## Tokenomics

- **Launch:** Montra creates the $VOZZ ERC-20 and puts 100% of the supply in a VOZZ/HYPE Uniswap v4 pool. There is no bonding curve and no migration, the liquidity is locked for good, and there's no presale, team allocation or vesting. The token has no owner, no minting after launch and no transfer tax (per Montra's docs). Total supply is chosen at launch (1 billion to 1 quadrillion).
- **Mining pool:** the VOZZ bought at launch for mining is sent to `VozzMiner`. It has no owner and no withdraw function, so that VOZZ can only leave as mining rewards. Anyone can top the pool up by sending VOZZ to it.
- **Emission:** each block pays pool / 500,000 (0.0002% of what's left). At about one block per minute, the pool halves roughly every 8 months.

## How mining works

- **Puzzle:** find a `nonce` with `keccak256(abi.encodePacked(challenge, minerAddress, nonce)) <= target`. The miner's address is in the hash, so a solution can't be stolen from the mempool.
- **Difficulty:** retargets after every block toward ~60 seconds per block. If nobody solves for 4 minutes the target loosens (difficulty halves every 4 minutes of silence), so mining can't get stuck.
- **Challenge:** replaced after every block, so everyone starts the next block fresh. Stale solutions are caught by a simulated call before the wallet is asked to sign, so they cost no gas.
- **Browser miner:** `miner/keccak-miner.js` is a dependency-free keccak-f[1600] specialised for the 84-byte puzzle; `miner/worker.js` runs it in one Web Worker per thread; `miner/miner.js` reads the chain, hands out jobs, measures hashrate and submits solutions through the connected wallet. Each found block needs one wallet confirmation and a little HYPE for gas.

## Launch checklist

1. Launch $VOZZ on Montra (montramarkets.xyz/launch) with HYPE as the pair. Use the creator's first buy for the VOZZ you want to give to miners.
2. Deploy the mining pool against that token. **Easiest:** open `/deploy/` on the site (www.vozz.fun/deploy/), connect the wallet, paste the token address, click **Deploy pool**, then **Kirim ke pool** to fund it. Every transaction is signed in the wallet and no private key is typed anywhere. The page deploys `deploy/vozz-miner-bytecode.js`, which `npm run export:web` regenerates from `src/VozzMiner.sol`.

   **From a terminal instead:** This needs a deployer wallet with a little HYPE on Elysium, and the deployer gets no rights:
   ```bash
   cd contracts && npm install
   VOZZ_TOKEN=0x<your Montra token> PRIVATE_KEY=0x... npm run deploy:miner:mainnet
   ```
   This writes `tokenAddress` and `minerAddress` into `config.js`.
3. Send the mining VOZZ to the printed `VozzMiner` address.
4. Set `buyUrl` in `config.js` to your token's Montra page, then commit and publish the site. Until steps 2–3 are done, the page shows "mining pool isn't live yet" and Start is disabled.

`REWARD_DIVISOR` (default 500000) and `INITIAL_HASHES` (default 2^28 ≈ 268M hashes per block) can be set when deploying.

## Files

- `index.html` — the mining app (miner panel, how it works, tokenomics, FAQ)
- `app.js` — page UI: wallet button, start/stop, threads, live stats and activity log
- `miner/` — browser proof-of-work miner (see above)
- `config.js` — Elysium network settings, the $VOZZ token and mining pool addresses, and the Montra buy link
- `wallet.js` — wallet picker (EIP-6963: MetaMask, Rabby, Coinbase, OKX, … plus open-in-app links on mobile), network switching, RPC helpers and `sendTx()` (simulate → sign → wait)
- `contracts/` — `VozzMiner` (the proof-of-work pool) and the unused Mining Pass NFT, with tests and deploy scripts. See `contracts/README.md`.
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
- `assets/vozz-mining.mp4` (+ poster) — ~50s 1080p screen recording of the real miner on www.vozz.fun: threads, Connect & Mine, hashrate, blocks found and VOZZ paid, difficulty retargeting, tokenomics. Recorded against a local Elysium-like chain (ganache, chain ID 99901) with the real `VozzMiner` and a stand-in VOZZ token, since the Montra token isn't live yet; the closing card says so. Re-record with `node video/record-real-mining.js`.
- `assets/vozz-teaser.mp4` (+ poster) — 30s 1080p "Introducing VOZZ · coming soon" teaser for X: the hash puzzle, the miner finding a block, the pool rules, launching on Montra (VOZZ/HYPE) and COMING SOON, cut to the trailer soundtrack. Source `video/teaser.html`; re-render with `node video/render-teaser.js`.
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
