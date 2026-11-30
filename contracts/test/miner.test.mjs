// Runs VozzMiner against an in-process ganache chain with a stand-in $VOZZ token, mining
// with the same keccak search the browser uses (../miner/keccak-miner.js): `npm test`.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import ganache from "ganache";
import { ethers } from "ethers";
import { compile } from "../scripts/compile.mjs";

const require = createRequire(import.meta.url);
const VozzKeccak = require("../../miner/keccak-miner.js");
const MINER = compile("VozzMiner");
const TOKEN = compile("mocks/MockVozz");
const EASY = 2n ** 240n; // MAX_TARGET: ~65k hashes per block
const SUPPLY = ethers.parseEther("1000000000"); // 1B, like a default Montra launch
const POOL = ethers.parseEther("100000000"); // 10% of supply deposited for miners
const DIVISOR = 500000n;

async function setup({ initialTarget = EASY, fund = POOL } = {}) {
  const g = ganache.provider({ logging: { quiet: true }, chain: { chainId: 99901, hardfork: "shanghai", vmErrorsOnRPCResponse: true }, wallet: { totalAccounts: 3 } });
  const provider = new ethers.BrowserProvider(g);
  const [creator, alice, bob] = await Promise.all([0, 1, 2].map((i) => provider.getSigner(i)));
  const token = await new ethers.ContractFactory(TOKEN.abi, TOKEN.bytecode, creator).deploy(SUPPLY);
  await token.waitForDeployment();
  const miner = await new ethers.ContractFactory(MINER.abi, MINER.bytecode, creator).deploy(await token.getAddress(), DIVISOR, initialTarget);
  await miner.waitForDeployment();
  if (fund) await (await token.transfer(await miner.getAddress(), fund)).wait();
  return { g, provider, token, miner, creator, alice, bob };
}

async function solve(miner, who) {
  const [challenge, target] = await miner.miningState();
  const job = VozzKeccak.createJob(challenge, await who.getAddress(), ethers.toBeHex(target, 32), ethers.randomBytes(24));
  let nonce;
  while (!(nonce = job.next(5000)));
  return { nonce, challenge };
}

const mine = async (miner, who, nonce) => (await miner.connect(who).mine(nonce, { gasLimit: 250000 })).wait();

async function revertName({ g, miner }, signer, method, args) {
  const tx = { from: await signer.getAddress(), to: await miner.getAddress(), data: miner.interface.encodeFunctionData(method, args) };
  try {
    await g.request({ method: "eth_call", params: [tx, "latest"] });
  } catch (e) {
    const data = (e.data && (e.data.result || e.data)) || "0x";
    return miner.interface.parseError(data).name;
  }
  return null;
}

const warp = (g, sec) => g.request({ method: "evm_increaseTime", params: [sec] }).then(() => g.request({ method: "evm_mine", params: [] }));

test("browser keccak matches the contract's digest", async () => {
  const { miner, alice } = await setup();
  const [challenge] = await miner.miningState();
  const nonce = ethers.toBigInt(ethers.randomBytes(32));
  const who = await alice.getAddress();
  const packed = ethers.getBytes(ethers.solidityPacked(["bytes32", "address", "uint256"], [challenge, who, nonce]));
  assert.equal(VozzKeccak.keccak256(packed), await miner.digestOf(who, nonce));
});

test("a valid solution pays pool/divisor in VOZZ and rotates the challenge", async () => {
  const ctx = await setup();
  const { miner, token, alice } = ctx;
  const { nonce, challenge } = await solve(miner, alice);
  const receipt = await mine(miner, alice, nonce);
  const reward = POOL / DIVISOR; // 200 VOZZ
  assert.equal(await token.balanceOf(await alice.getAddress()), reward);
  assert.equal(await miner.poolBalance(), POOL - reward);
  assert.equal(await miner.totalPaid(), reward);
  assert.equal(await miner.solutions(), 1n);
  assert.notEqual(await miner.challenge(), challenge);
  assert.ok(receipt.logs.some((l) => l.address === miner.target && miner.interface.parseLog(l).name === "Mined"));
  assert.equal(await revertName(ctx, alice, "mine", [nonce]), "InvalidSolution", "stale after the challenge moved");
  // The next reward is computed from the smaller pool.
  assert.equal(await miner.currentReward(), (POOL - reward) / DIVISOR);
});

test("rejects bad nonces and solutions copied by another address", async () => {
  const hard = await setup({ initialTarget: 2n ** 200n });
  assert.equal(await revertName(hard, hard.alice, "mine", [12345n]), "InvalidSolution");

  const ctx = await setup();
  const { nonce } = await solve(ctx.miner, ctx.alice);
  assert.equal(await revertName(ctx, ctx.bob, "mine", [nonce]), "InvalidSolution", "front-runner can't reuse it");
  await mine(ctx.miner, ctx.alice, nonce);
});

test("an empty pool can't be mined, and anyone can top it up", async () => {
  const ctx = await setup({ fund: 0n });
  const { miner, token, creator, alice } = ctx;
  const { nonce } = await solve(miner, alice);
  assert.equal(await revertName(ctx, alice, "mine", [nonce]), "PoolEmpty");
  await (await token.connect(creator).transfer(await miner.getAddress(), POOL)).wait();
  await mine(miner, alice, nonce);
  assert.equal(await token.balanceOf(await alice.getAddress()), POOL / DIVISOR);
});

test("difficulty rises when blocks come fast and eases when idle", async () => {
  const { g, miner, alice } = await setup({ initialTarget: 2n ** 237n });
  const t0 = await miner.baseTarget();
  for (let i = 0; i < 3; i++) await mine(miner, alice, (await solve(miner, alice)).nonce);
  const t1 = await miner.baseTarget();
  assert.ok(t1 < t0, "fast solves make it harder");

  await warp(g, 241); // > 4 x TARGET_TIME of silence
  assert.equal(await miner.currentTarget(), t1 * 2n, "idle doubles the target");
  await warp(g, 240);
  assert.equal(await miner.currentTarget(), t1 * 4n);

  await mine(miner, alice, (await solve(miner, alice)).nonce);
  assert.ok((await miner.baseTarget()) > t1 * 4n, "a slow block loosens it further");
});

test("has no owner and no way to withdraw the pool", async () => {
  const fns = MINER.abi.filter((x) => x.type === "function" && x.stateMutability !== "view" && x.stateMutability !== "pure").map((x) => x.name);
  assert.deepEqual(fns, ["mine"]);
});

test("constructor rejects bad config", async () => {
  const { creator, token } = await setup();
  const f = new ethers.ContractFactory(MINER.abi, MINER.bytecode, creator);
  const t = await token.getAddress();
  await assert.rejects(f.deploy(ethers.ZeroAddress, DIVISOR, EASY));
  await assert.rejects(f.deploy(t, 0n, EASY));
  await assert.rejects(f.deploy(t, DIVISOR, 0n));
  await assert.rejects(f.deploy(t, DIVISOR, 2n ** 241n));
});
