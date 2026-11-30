// Runs VozzToken against an in-process ganache chain, mining with the same keccak
// search the browser uses (../miner/keccak-miner.js): `npm test`.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import ganache from "ganache";
import { ethers } from "ethers";
import { compile } from "../scripts/compile.mjs";

const require = createRequire(import.meta.url);
const VozzKeccak = require("../../miner/keccak-miner.js");
const { abi, bytecode } = compile("VozzToken");
const EASY = 2n ** 240n; // MAX_TARGET: ~65k hashes per solution

async function setup(initialTarget = EASY) {
  const g = ganache.provider({ logging: { quiet: true }, chain: { chainId: 99901, hardfork: "shanghai", vmErrorsOnRPCResponse: true }, wallet: { totalAccounts: 3 } });
  const provider = new ethers.BrowserProvider(g);
  const [deployer, alice, bob] = await Promise.all([0, 1, 2].map((i) => provider.getSigner(i)));
  const token = await new ethers.ContractFactory(abi, bytecode, deployer).deploy(initialTarget);
  await token.waitForDeployment();
  return { g, provider, token, deployer, alice, bob };
}

async function solve(token, miner) {
  const [challenge, target] = await token.miningState();
  const job = VozzKeccak.createJob(challenge, await miner.getAddress(), ethers.toBeHex(target, 32), ethers.randomBytes(24));
  let nonce;
  while (!(nonce = job.next(5000)));
  return { nonce, challenge, target };
}

async function revertName({ g, token }, signer, method, args) {
  const tx = { from: await signer.getAddress(), to: await token.getAddress(), data: token.interface.encodeFunctionData(method, args) };
  try {
    await g.request({ method: "eth_call", params: [tx, "latest"] });
  } catch (e) {
    const data = (e.data && (e.data.result || e.data)) || "0x";
    return token.interface.parseError(data).name;
  }
  return null;
}

const warp = (g, sec) => g.request({ method: "evm_increaseTime", params: [sec] }).then(() => g.request({ method: "evm_mine", params: [] }));

test("browser keccak matches the contract's digest", async () => {
  const { token, alice } = await setup();
  const [challenge] = await token.miningState();
  const nonce = ethers.toBigInt(ethers.randomBytes(32));
  const who = await alice.getAddress();
  const packed = ethers.getBytes(ethers.solidityPacked(["bytes32", "address", "uint256"], [challenge, who, nonce]));
  assert.equal(VozzKeccak.keccak256(packed), await token.digestOf(who, nonce));
});

test("a valid solution mints 50 VOZZ and rotates the challenge", async () => {
  const ctx = await setup();
  const { token, alice } = ctx;
  assert.equal(await token.totalSupply(), 0n, "no premine");
  const { nonce, challenge } = await solve(token, alice);
  const receipt = await (await token.connect(alice).mint(nonce, { gasLimit: 200000 })).wait();
  assert.equal(await token.balanceOf(await alice.getAddress()), ethers.parseEther("50"));
  assert.equal(await token.solutions(), 1n);
  assert.notEqual(await token.challenge(), challenge);
  assert.equal(token.interface.parseLog(receipt.logs.at(-1)).name, "Mined");
  // The same nonce is now stale.
  assert.equal(await revertName(ctx, alice, "mint", [nonce]), "InvalidSolution");
});

test("rejects bad nonces and solutions copied by another address", async () => {
  const ctx = await setup(2n ** 200n); // hard: random nonces won't pass
  const { token, alice, bob } = ctx;
  assert.equal(await revertName(ctx, alice, "mint", [12345n]), "InvalidSolution");

  const easy = await setup();
  const { nonce } = await solve(easy.token, easy.alice);
  assert.equal(await revertName(easy, easy.bob, "mint", [nonce]), "InvalidSolution", "front-runner can't reuse it");
  await (await easy.token.connect(easy.alice).mint(nonce, { gasLimit: 200000 })).wait();
});

test("difficulty rises when blocks come fast and eases when idle", async () => {
  const ctx = await setup(2n ** 237n); // below MAX_TARGET so the easing isn't capped
  const { g, token, alice } = ctx;
  const t0 = await token.baseTarget();
  for (let i = 0; i < 3; i++) {
    const { nonce } = await solve(token, alice);
    await (await token.connect(alice).mint(nonce, { gasLimit: 200000 })).wait();
  }
  const t1 = await token.baseTarget();
  assert.ok(t1 < t0, "fast solves make it harder");

  await warp(g, 241); // > 4 x TARGET_TIME of silence
  assert.equal(await token.currentTarget(), t1 * 2n, "idle doubles the target");
  await warp(g, 240);
  assert.equal(await token.currentTarget(), t1 * 4n);

  // A solve after a long gap starts from the eased target and loosens it further.
  const { nonce } = await solve(token, alice);
  await (await token.connect(alice).mint(nonce, { gasLimit: 200000 })).wait();
  assert.ok((await token.baseTarget()) > t1 * 4n);
});

test("constructor rejects zero or too-easy targets", async () => {
  const { deployer } = await setup();
  const f = new ethers.ContractFactory(abi, bytecode, deployer);
  await assert.rejects(f.deploy(0n));
  await assert.rejects(f.deploy(2n ** 241n));
});
