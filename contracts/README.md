# VOZZ contracts

## VozzMiner — proof-of-work pool for the Montra-launched $VOZZ

$VOZZ itself is launched on Montra (Uniswap v4, paired with HYPE), so this repo doesn't deploy the token. `src/VozzMiner.sol` holds a pool of that token and pays it to proof-of-work miners. It has no owner and no withdraw function; its only state-changing function is `mine`.

- **Mining:** `mine(nonce)` succeeds when `uint256(keccak256(abi.encodePacked(challenge, msg.sender, nonce))) <= currentTarget()`. The reward goes to `msg.sender`, and a new `challenge` is derived from the winning digest and the previous block hash.
- **Reward:** `poolBalance() / REWARD_DIVISOR` (immutable, set at deploy; 500,000 by default). `PoolEmpty` when that rounds to zero. Anyone can top the pool up with a plain ERC-20 transfer.
- **Difficulty:** after each solution the target moves 1/8 of the way toward one solution per `TARGET_TIME` (60 s). `currentTarget()` doubles for every 4 × `TARGET_TIME` without a solution (up to `MAX_TARGET` = 2^240), so a too-high difficulty recovers on its own.
- **Reads:** `miningState()` returns `(challenge, currentTarget, reward, solutions, lastSolveTime, poolBalance)` in one call; `digestOf(miner, nonce)` hashes exactly like `mine`; `totalPaid()`.
- **Errors:** `InvalidSolution` (wrong or stale nonce, or a nonce found for another address), `PoolEmpty`, `BadConfig` (constructor).

Deploy after the Montra launch (writes `tokenAddress` and `minerAddress` into `../config.js`; the deployer only pays gas), then send the mining VOZZ to the printed address:

```bash
VOZZ_TOKEN=0x... PRIVATE_KEY=0x... npm run deploy:miner:testnet
VOZZ_TOKEN=0x... PRIVATE_KEY=0x... npm run deploy:miner:mainnet
```

Optional: `REWARD_DIVISOR` (default `500000`), `INITIAL_HASHES` (default `268435456`, i.e. 2^28 expected hashes per block at launch), `RPC_URL`.

`src/mocks/MockVozz.sol` is a plain fixed-supply ERC-20 used only by the tests.

## VozzMiningPass (on hold)

`src/VozzMiningPass.sol` is an ERC-721 NFT intended to unlock mining in the game (`play/`).

> **Status: on hold.** The game is free to play right now and doesn't check for this pass, and the contract hasn't been deployed. To turn it back on, deploy it and restore the game's pass gate (git commit `95c77ae`).

- **Price:** exactly 0.001 HYPE (`PRICE`). Each mint forwards the payment immediately, in the same transaction, to the **payout address**. The default is the VOZZ treasury `0xC7AdA4182aA21A8840Dc0bC732a36B2D32A2dDA1`.
- **One per wallet:** `mint()` reverts with `AlreadyHasPass` if the caller already holds one
- **Game check:** `hasPass(address)` returns true while the wallet holds a pass. Passes are transferable, so a pass works for whichever wallet currently holds it.
- **Owner controls:** `setMintOpen(bool)` pauses or resumes minting, and `setPayout(address)` changes where payments go. `withdraw(to)` only recovers HYPE that reached the contract some other way, since mints never leave HYPE in it.
- **Artwork:** the name, description and SVG image are generated on-chain in `tokenURI`, so there's no IPFS or server to host

Built on OpenZeppelin Contracts 5.0.2 and compiled with solc 0.8.26 (optimizer on, `shanghai` EVM target).

### Setup

```bash
cd contracts
npm install
npm run build   # compile -> build/VozzMiner.json, build/VozzMiningPass.json, build/MockVozz.json
npm test        # 15 tests on a local in-process chain (miner tests mine with ../miner/keccak-miner.js)
```

### Deploy (Mining Pass)

You need a deployer wallet with a little HYPE on the target network for gas. **Deploy to testnet first**, try the full mint flow, then deploy to mainnet.

```bash
# Elysium Testnet (chain ID 99801) — get test HYPE from Kinetiq's Elysium testnet faucet
PRIVATE_KEY=0x... npm run deploy:pass:testnet

# Elysium mainnet (chain ID 99901)
PRIVATE_KEY=0x... OWNER=0xYourOwnerOrSafe npm run deploy:pass:mainnet
```

- `PAYOUT` is where every mint payment goes. It defaults to `0xC7AdA4182aA21A8840Dc0bC732a36B2D32A2dDA1`, so you only need to set it to use a different address.
- `OWNER` is the address that can change the payout address and pause minting. It defaults to the deployer. A multisig (e.g. a Safe) is strongly recommended for mainnet.
- `RPC_URL` optionally overrides the RPC in `../config.js`.
- The script checks the RPC's chain ID and deploys. It then writes the contract address into `../config.js` under that network's `passAddress`.

After deploying, set `network` in `../config.js` to the network you want the site to use (`"testnet"` or `"mainnet"`), then commit and publish the site.

Never commit a private key. Pass it through the environment only, and use a fresh deployer wallet that holds just enough HYPE for gas.

### Revenue

There is nothing to withdraw: each mint sends its 0.001 HYPE straight to the payout address. To send future mint payments elsewhere, call `setPayout(<address>)` from the owner wallet. You can do that, for example, from the contract's "Write contract" tab on the block explorer once the source is verified. Make sure the payout address can receive HYPE: a normal wallet or a Safe works. If it can't, mints will revert with `PayoutFailed`.

### Before mainnet

- Verify the contract source on the Elysium explorer so players can read it.
- Double-check the network settings in `../config.js` against Kinetiq's official Elysium docs.
- The game's check runs in the browser. It stops normal players from mining without a pass, but anyone can bypass it with dev tools, because the game itself runs client-side. If you ever pay out real on-chain rewards, verify the pass and game state on a server or on-chain.
