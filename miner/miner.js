/*
 * VOZZ miner controller (browser). Runs the proof-of-work search in Web Workers and
 * submits solutions to the VozzMiner pool contract through the connected wallet; the pool
 * pays the block reward in $VOZZ (the Montra-launched token).
 *
 *   VozzMiner.start(address, threads)  begin mining for `address`
 *   VozzMiner.stop()
 *   VozzMiner.fetchState()             read challenge / target / reward / pool from chain
 *   VozzMiner.onChange(fn)             fn(snapshot) on every update
 *   VozzMiner.onLog(fn)                fn(text, kind) for the activity log
 *
 * Needs config.js and wallet.js first. Workers load from miner/worker.js.
 */
(() => {
  const W = window.VozzWallet;
  const NET = W.network;
  const TOKEN = NET.tokenAddress || "";
  const POOL = NET.minerAddress || "";
  const SEL = { miningState: "0xf06d67bb", mine: "0x4d474898", balanceOf: "0x70a08231", totalSupply: "0x18160ddd", totalPaid: "0xe7b0f666" };
  const ERRORS = {
    "0xd9c1988f": "This block was already solved, so the solution is stale (no gas spent). Mining the next one…",
    "0xb9c049a0": "The mining pool is empty right now. Mining resumes once it is topped up with VOZZ.",
  };
  const POLL_MS = 4000;
  const TWO256 = 1n << 256n;
  const workerUrl = new URL("miner/worker.js", document.baseURI).href;

  const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(a);
  const configured = () => isAddr(TOKEN) && isAddr(POOL);
  const hex32 = (n) => "0x" + n.toString(16).padStart(64, "0");
  const word = (hex, i) => BigInt("0x" + hex.slice(2 + 64 * i, 2 + 64 * (i + 1)));

  const S = {
    configured: configured(),
    running: false,
    submitting: false,
    threads: Math.max(1, Math.min(16, (navigator.hardwareConcurrency || 4) - 1)),
    hashrate: 0,
    hashes: 0,
    found: 0,
    mined: 0,
    address: null,
    chain: null, // { challenge, target, reward, solutions, lastSolveTime, pool, supply, paid }
    balance: null,
    native: null,
  };
  const listeners = new Set();
  const loggers = new Set();
  const emit = () => listeners.forEach((fn) => fn(snapshot()));
  const log = (text, kind = "") => loggers.forEach((fn) => fn(text, kind));

  function snapshot() {
    const c = S.chain;
    const expected = c ? Number(TWO256 / (c.target + 1n)) : 0; // hashes per solution on average
    return { ...S, chain: c && { ...c }, difficulty: expected, eta: S.hashrate > 0 && expected ? expected / S.hashrate : Infinity };
  }

  async function fetchState() {
    if (!S.configured) return null;
    const [out, sup, paid] = await Promise.all([
      W.rpc("eth_call", [{ to: POOL, data: SEL.miningState }, "latest"]),
      W.rpc("eth_call", [{ to: TOKEN, data: SEL.totalSupply }, "latest"]),
      W.rpc("eth_call", [{ to: POOL, data: SEL.totalPaid }, "latest"]),
    ]);
    S.chain = {
      challenge: "0x" + out.slice(2, 66),
      target: word(out, 1),
      reward: word(out, 2),
      solutions: Number(word(out, 3)),
      lastSolveTime: Number(word(out, 4)),
      pool: word(out, 5),
      supply: BigInt(sup),
      paid: BigInt(paid),
    };
    if (S.address) {
      const [bal, nat] = await Promise.all([
        W.rpc("eth_call", [{ to: TOKEN, data: SEL.balanceOf + S.address.slice(2).toLowerCase().padStart(64, "0") }, "latest"]),
        W.rpc("eth_getBalance", [S.address, "latest"]),
      ]);
      S.balance = BigInt(bal);
      S.native = BigInt(nat);
    }
    emit();
    return S.chain;
  }

  /* ---------- Workers ---------- */
  let workers = [];
  let jobId = 0;
  let jobKey = "";
  let windowHashes = 0;
  let rateTimer = null;
  let pollTimer = null;

  function postJob() {
    if (!S.chain || !S.address) return;
    jobId++;
    jobKey = S.chain.challenge + ":" + S.chain.target;
    const job = { type: "job", id: jobId, challenge: S.chain.challenge, miner: S.address, target: hex32(S.chain.target) };
    workers.forEach((w) => w.postMessage(job));
  }

  function spawn(n) {
    while (workers.length < n) {
      const w = new Worker(workerUrl);
      w.onmessage = onWorkerMessage;
      w.onerror = (e) => log("Worker error: " + (e.message || "unknown"), "err");
      workers.push(w);
    }
    while (workers.length > n) workers.pop().terminate();
  }

  function onWorkerMessage(e) {
    const m = e.data;
    if (m.id !== jobId) return; // result for an old challenge
    if (m.type === "progress") {
      S.hashes += m.hashes;
      windowHashes += m.hashes;
    } else if (m.type === "found") {
      submit(m.nonce);
    }
  }

  /* ---------- Submitting ---------- */
  async function submit(nonce) {
    if (S.submitting) return; // one transaction at a time
    S.submitting = true;
    S.found++;
    emit();
    log(`Solution found! nonce ${nonce.slice(0, 10)}…${nonce.slice(-6)}`, "ok");
    try {
      const hash = await W.sendTx(
        { to: POOL, data: SEL.mine + nonce.slice(2) },
        {
          errors: ERRORS,
          onStatus: (stage, h) => {
            if (stage === "confirm") log("Confirm the mining transaction in your wallet…");
            if (stage === "pending") log(`Submitted ${h.slice(0, 10)}… — waiting for Elysium`);
          },
        }
      );
      const reward = S.chain ? S.chain.reward : 0n;
      S.mined++;
      log(`Block mined! +${fmtToken(reward)} VOZZ → your wallet`, "win");
      window.dispatchEvent(new CustomEvent("vozz-mined", { detail: { hash, reward } }));
    } catch (err) {
      log(err.message || String(err), "err");
    } finally {
      jobId++; // drop late results from workers still on the old challenge
      S.submitting = false;
      await refresh(true);
    }
  }

  async function refresh(force = false) {
    try {
      await fetchState();
      if (S.running && (force || jobKey !== S.chain.challenge + ":" + S.chain.target)) {
        if (!force && jobKey.split(":")[0] !== S.chain.challenge) log(`New block #${S.chain.solutions + 1} — challenge changed`, "muted");
        postJob();
      }
    } catch (err) {
      log("RPC error: " + (err.message || err), "err");
    }
  }

  async function start(address, threads = S.threads) {
    if (!S.configured) throw new Error("The VOZZ mining pool isn't live yet.");
    if (S.running) stop();
    S.address = address;
    S.threads = threads;
    S.hashrate = 0;
    await fetchState();
    if (S.chain.reward === 0n) throw new Error(ERRORS["0xb9c049a0"]);
    spawn(threads);
    S.running = true;
    postJob();
    log(`Mining started on ${threads} thread${threads > 1 ? "s" : ""}`, "ok");

    windowHashes = 0;
    let last = performance.now();
    rateTimer = setInterval(() => {
      const now = performance.now();
      const rate = windowHashes / ((now - last) / 1000);
      S.hashrate = S.hashrate ? S.hashrate * 0.6 + rate * 0.4 : rate;
      windowHashes = 0;
      last = now;
      emit();
    }, 1000);
    pollTimer = setInterval(() => !S.submitting && refresh(), POLL_MS);
    emit();
  }

  function stop() {
    if (!S.running) return;
    S.running = false;
    workers.forEach((w) => w.terminate());
    workers = [];
    clearInterval(rateTimer);
    clearInterval(pollTimer);
    S.hashrate = 0;
    log("Mining stopped", "muted");
    emit();
  }

  function setThreads(n) {
    S.threads = n;
    if (S.running) {
      spawn(n);
      postJob();
    }
    emit();
  }

  function fmtToken(wei, digits = 2) {
    const whole = wei / 10n ** 18n;
    const frac = Number(wei % 10n ** 18n) / 1e18;
    return (Number(whole) + frac).toLocaleString("en-US", { maximumFractionDigits: digits });
  }

  window.addEventListener("beforeunload", stop);

  window.VozzMiner = {
    get configured() { return S.configured; },
    tokenAddress: TOKEN,
    minerAddress: POOL,
    maxThreads: Math.max(1, navigator.hardwareConcurrency || 4),
    start,
    stop,
    setThreads,
    fetchState,
    refresh: () => refresh(false),
    snapshot,
    fmtToken,
    setAddress: (a) => { S.address = a; if (!S.running) fetchState().catch(() => {}); },
    onChange: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
    onLog: (fn) => (loggers.add(fn), () => loggers.delete(fn)),
  };
})();
