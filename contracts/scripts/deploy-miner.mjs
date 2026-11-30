/*
 * Deploys the VozzMiner proof-of-work pool for the Montra-launched $VOZZ and writes both
 * addresses into ../config.js (`tokenAddress` and `minerAddress` of that network).
 *
 *   VOZZ_TOKEN=0x<montra token> PRIVATE_KEY=0x... npm run deploy:miner:mainnet
 *
 * Then fund the pool by sending $VOZZ to the printed miner address (any wallet can, any time).
 * The contract has no owner and no withdraw: whatever is sent there is only paid out to miners.
 *
 * Env: VOZZ_TOKEN (required, the $VOZZ token address from your Montra launch),
 *      PRIVATE_KEY (required, the deployer, needs a little HYPE for gas; gets no rights),
 *      REWARD_DIVISOR (optional, default 500000: each block pays pool / 500000, i.e. 0.0002%;
 *      at ~1 block per minute the pool halves in about 240 days),
 *      INITIAL_HASHES (optional, expected hashes per block at launch, default 2^28 ≈ 268M,
 *      about one minute for ~4.5 MH/s of combined miners; difficulty retargets from there),
 *      RPC_URL (optional, overrides the RPC from config.js).
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { ethers } from "ethers";
import { compile } from "./compile.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const CONFIG = path.join(ROOT, "config.js");

const network = process.argv[2];
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(CONFIG, "utf8"), sandbox);
const net = sandbox.window.VOZZ_CONFIG.networks[network];
const fail = (msg) => { console.error(msg); process.exit(1); };
if (!net) fail(`Usage: node scripts/deploy-miner.mjs <${Object.keys(sandbox.window.VOZZ_CONFIG.networks).join("|")}>`);
if (!process.env.PRIVATE_KEY) fail("Set PRIVATE_KEY to the deployer's private key.");
if (!ethers.isAddress(process.env.VOZZ_TOKEN || "")) fail("Set VOZZ_TOKEN to the $VOZZ token address from your Montra launch.");
if (!(process.env.RPC_URL || net.rpcUrl)) fail(`No RPC URL for ${net.name}: set rpcUrl in ../config.js or pass RPC_URL.`);

const tokenAddress = ethers.getAddress(process.env.VOZZ_TOKEN);
const divisor = BigInt(process.env.REWARD_DIVISOR || 500000);
const hashes = BigInt(process.env.INITIAL_HASHES || 2 ** 28);
const MAX_TARGET = 2n ** 240n;
let initialTarget = 2n ** 256n / hashes;
if (initialTarget > MAX_TARGET) initialTarget = MAX_TARGET;

const provider = new ethers.JsonRpcProvider(process.env.RPC_URL || net.rpcUrl);
const { chainId } = await provider.getNetwork();
if (Number(chainId) !== net.chainId) fail(`RPC is chain ${chainId}, expected ${net.chainId} (${net.name}).`);

// Sanity-check the token before deploying against it.
const erc20 = new ethers.Contract(tokenAddress, ["function symbol() view returns (string)", "function decimals() view returns (uint8)", "function totalSupply() view returns (uint256)"], provider);
let symbol, decimals, supply;
try {
  [symbol, decimals, supply] = await Promise.all([erc20.symbol(), erc20.decimals(), erc20.totalSupply()]);
} catch {
  fail(`${tokenAddress} doesn't look like an ERC-20 on ${net.name}.`);
}

const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
console.log(`Network:  ${net.name} (${net.chainId})`);
console.log(`Deployer: ${wallet.address} (${ethers.formatEther(await provider.getBalance(wallet.address))} HYPE)`);
console.log(`Token:    ${symbol} ${tokenAddress} (${decimals} decimals, supply ${ethers.formatUnits(supply, decimals)})`);
console.log(`Reward:   pool / ${divisor} per block`);
console.log(`Initial difficulty: ~${(2n ** 256n / initialTarget).toLocaleString("en-US")} hashes per block`);

const { abi, bytecode } = compile("VozzMiner");
const contract = await new ethers.ContractFactory(abi, bytecode, wallet).deploy(tokenAddress, divisor, initialTarget);
console.log(`Deploying… tx ${contract.deploymentTransaction().hash}`);
await contract.waitForDeployment();
const address = await contract.getAddress();
console.log(`Deployed: ${address}`);
if (net.explorerUrl) console.log(`Explorer: ${net.explorerUrl}/address/${address}`);

let src = fs.readFileSync(CONFIG, "utf8");
for (const [key, value] of [["tokenAddress", tokenAddress], ["minerAddress", address]]) {
  const re = new RegExp(`(${network}:\\s*\\{[\\s\\S]*?${key}:\\s*")[^"]*(")`);
  if (!re.test(src)) fail(`Couldn't find ${network}.${key} in config.js — set it by hand.`);
  src = src.replace(re, `$1${value}$2`);
}
fs.writeFileSync(CONFIG, src);
console.log(`Updated config.js (${network}.tokenAddress, ${network}.minerAddress).`);
console.log(`Next: send $VOZZ to ${address} to fund the mining pool.`);
