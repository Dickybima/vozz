/*
 * Records "Mining $VOZZ" from the real site (index.html + miner/), mining for real against
 * a local Elysium-like chain (ganache, chain ID 99901) with the real VozzMiner contract and
 * a stand-in VOZZ token, because the Montra token isn't live yet. The video says so on its
 * closing card ("MINE $VOZZ NOW"). Encodes assets/vozz-mining.mp4 (1920×1080) plus a poster.
 *
 *   node video/record-real-mining.js
 *
 * Needs contracts/node_modules (cd contracts && npm install), Playwright and ffmpeg.
 */
const path = require("path");
const fs = require("fs");
const { record, ROOT } = require("./recorder");

const CN = (m) => require(path.join(ROOT, "contracts", "node_modules", m));
const ganache = CN("ganache");
const { ethers } = CN("ethers");

const PORT = 8546;
const RPC = `http://127.0.0.1:${PORT}`;
const DEPLOYER_KEY = "0x4f3edf983ac636a65a842ce7c78d9aa706d3b113bce9c46f30d7d21715b23b1d"; // ganache deterministic #0
const BLOCK_HASHES = 1_500_000n; // a few seconds per block on a laptop CPU, so blocks land on camera

async function chain() {
  const server = ganache.server({ logging: { quiet: true }, chain: { chainId: 99901, hardfork: "shanghai" }, wallet: { deterministic: true } });
  await server.listen(PORT);
  const { compile } = await import(path.join(ROOT, "contracts", "scripts", "compile.mjs"));
  const provider = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true });
  const w = new ethers.Wallet(DEPLOYER_KEY, provider);
  const T = compile("mocks/MockVozz");
  const token = await new ethers.ContractFactory(T.abi, T.bytecode, w).deploy(ethers.parseEther("1000000000"));
  await token.waitForDeployment();
  const M = compile("VozzMiner");
  const pool = await new ethers.ContractFactory(M.abi, M.bytecode, w).deploy(await token.getAddress(), 500000n, (1n << 256n) / BLOCK_HASHES);
  await pool.waitForDeployment();
  await (await token.transfer(await pool.getAddress(), ethers.parseEther("100000000"))).wait();
  return { server, token: await token.getAddress(), pool: await pool.getAddress() };
}

const injectWallet = (rpc) => {
  const call = async (method, params = []) => {
    const r = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const j = await r.json();
    if (j.error) throw Object.assign(new Error(j.error.message), j.error);
    return j.result;
  };
  let acct;
  const info = { uuid: "vozz-demo", name: "MetaMask", icon: "", rdns: "io.metamask" };
  const provider = {
    on() {},
    async request({ method, params }) {
      if (method === "eth_requestAccounts" || method === "eth_accounts") { acct = acct || (await call("eth_accounts"))[1]; return [acct]; }
      if (["wallet_switchEthereumChain", "wallet_addEthereumChain", "wallet_revokePermissions"].includes(method)) return null;
      return call(method, params);
    },
  };
  window.addEventListener("eip6963:requestProvider", () =>
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }))
  );
};

const scroll = (page, y) => page.evaluate((y) => window.scrollTo({ top: y, behavior: "smooth" }), y);
const until = async (page, fn, ms) => { try { await page.waitForFunction(fn, null, { timeout: ms }); return true; } catch { return false; } };

(async () => {
  const { server, token, pool } = await chain();
  try {
    await record(
      {
        url: "/index.html",
        out: path.join(ROOT, "assets", "vozz-mining.mp4"),
        poster: path.join(ROOT, "assets", "vozz-mining-poster.jpg"),
        posterAt: 30,
        width: 1280,
        height: 720,
        scale: 1.5,
        captions: "side",
        async prepare(ctx) {
          const cfg = fs.readFileSync(path.join(ROOT, "config.js"), "utf8")
            .replace('rpcUrl: "https://rpc.elysium.kinetiq.xyz"', `rpcUrl: "${RPC}"`)
            .replace('tokenAddress: "",', `tokenAddress: "${token}",`)
            .replace('minerAddress: "",', `minerAddress: "${pool}",`);
          await ctx.route("**/config.js", (r) => r.fulfill({ contentType: "text/javascript", body: cfg }));
          await ctx.addInitScript(injectWallet, RPC);
        },
      },
      async ({ page, wait, cap, card, start, moveTo, click, slide }) => {
        await card(`<div><img src="/assets/logo-mark.svg"><h1>MINING <em>$VOZZ</em></h1><p>Real proof-of-work, right in your browser</p><p class="k">www.vozz.fun</p></div>`);
        await start();
        await wait(3000);
        await card("");
        await wait(900);

        await cap("01", "Choose your threads", "More CPU threads, more hashes per second");
        await scroll(page, 330);
        await wait(900);
        const max = await page.locator("#threads").evaluate((e) => +e.max);
        await slide("#threads", Math.min(max, 4));
        await wait(1200);

        await cap("02", "Connect & Mine", "Any EVM wallet · VOZZ adds the Elysium network");
        await wait(900);
        await click("#mine-btn");
        await wait(900);
        await click(".vw-opt");
        await wait(1500);

        await cap("03", "Your device is hashing", "keccak256(challenge, you, nonce) — searching for a hash below the target");
        await moveTo("#hashrate", 260, 40);
        await wait(4500);

        await cap("04", "Block found → VOZZ paid", "Each block is one wallet confirmation; the pool pays you instantly");
        await until(page, () => /^[1-9]/.test(document.getElementById("st-balance").textContent), 60000);
        await wait(1200);
        await scroll(page, 760);
        await wait(3500);
        await until(page, () => Number(document.getElementById("st-blocks").textContent.replace(/,/g, "")) >= 3, 40000);
        await wait(2500);

        await cap("05", "Difficulty retargets every block", "Faster blocks make it harder, about one per minute network-wide");
        await scroll(page, 520);
        await moveTo("#st-diff");
        await wait(4500);

        await cap("06", "Mining pool · VOZZ/HYPE on Montra", "No owner, no withdraw — only miners get paid");
        await scroll(page, await page.locator("#tokenomics").evaluate((e) => e.offsetTop - 70));
        await wait(5000);
        await cap();
        await card(`<div><img src="/assets/logo-mark.svg"><h1>MINE <em>$VOZZ</em> NOW</h1><p>Mine in your browser · trade VOZZ/HYPE on Montra</p><p class="k">www.vozz.fun · @vozzGPU</p><p style="margin-top:22px;font:400 15px Inter,sans-serif;color:#5d6d84">Demo recorded on a local Elysium test chain.</p></div>`);
        await wait(3800);
      }
    );
  } finally {
    await server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
