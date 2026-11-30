/*
 * Deploys the VozzToken proof-of-work token to Elysium and writes its address into
 * ../config.js (`tokenAddress` of that network).
 *
 *   PRIVATE_KEY=0x... npm run deploy:token:testnet
 *   PRIVATE_KEY=0x... npm run deploy:token:mainnet
 *
 * Env: PRIVATE_KEY (required, the deployer, needs a little HYPE for gas; it gets no tokens
 *      and no special rights — the contract has no owner),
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
if (!net) {
  console.error(`Usage: node scripts/deploy-token.mjs <${Object.keys(sandbox.window.VOZZ_CONFIG.networks).join("|")}>`);
  process.exit(1);
}
if (!process.env.PRIVATE_KEY) {
  console.error("Set PRIVATE_KEY to the deployer's private key.");
  process.exit(1);
}
if (!(process.env.RPC_URL || net.rpcUrl)) {
  console.error(`No RPC URL for ${net.name}: set rpcUrl in ../config.js or pass RPC_URL.`);
  process.exit(1);
}

const hashes = BigInt(process.env.INITIAL_HASHES || 2 ** 28);
const MAX_TARGET = 2n ** 240n;
let initialTarget = (2n ** 256n) / hashes;
if (initialTarget > MAX_TARGET) initialTarget = MAX_TARGET;

const provider = new ethers.JsonRpcProvider(process.env.RPC_URL || net.rpcUrl);
const { chainId } = await provider.getNetwork();
if (Number(chainId) !== net.chainId) {
  console.error(`RPC is chain ${chainId}, expected ${net.chainId} (${net.name}).`);
  process.exit(1);
}

const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
console.log(`Network:  ${net.name} (${net.chainId})`);
console.log(`Deployer: ${wallet.address} (${ethers.formatEther(await provider.getBalance(wallet.address))} HYPE)`);
console.log(`Initial difficulty: ~${(2n ** 256n / initialTarget).toLocaleString("en-US")} hashes per block`);

const { abi, bytecode } = compile("VozzToken");
const contract = await new ethers.ContractFactory(abi, bytecode, wallet).deploy(initialTarget);
console.log(`Deploying… tx ${contract.deploymentTransaction().hash}`);
await contract.waitForDeployment();
const address = await contract.getAddress();
console.log(`Deployed: ${address}`);
if (net.explorerUrl) console.log(`Explorer: ${net.explorerUrl}/address/${address}`);

const src = fs.readFileSync(CONFIG, "utf8");
const block = new RegExp(`(${network}:\\s*\\{[\\s\\S]*?tokenAddress:\\s*")[^"]*(")`);
if (!block.test(src)) throw new Error(`Couldn't find ${network}.tokenAddress in config.js — set it by hand.`);
fs.writeFileSync(CONFIG, src.replace(block, `$1${address}$2`));
console.log(`Updated config.js (${network}.tokenAddress). Set network: "${network}" there to use it.`);
