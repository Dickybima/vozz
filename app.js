/*
 * VOZZ — mining page UI. Connects a wallet (wallet.js), drives the proof-of-work miner
 * (miner/miner.js) and renders live stats from the VozzMiner pool and the $VOZZ token on Elysium.
 */
(() => {
  const W = window.VozzWallet;
  const M = window.VozzMiner;
  const NET = W.network;
  const $ = (id) => document.getElementById(id);

  const mineBtn = $("mine-btn");
  const mineLabel = mineBtn.querySelector(".btn-label");
  const walletBtn = $("wallet-btn");
  const threads = $("threads");
  const logEl = $("miner-log");
  const notice = $("miner-notice");

  /* ---------- Helpers ---------- */
  let toastTimer;
  function toast(text) {
    const el = $("toast");
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
  }
  function siUnit(n, unit) {
    const units = ["", "K", "M", "G", "T", "P", "E"];
    let i = 0;
    while (n >= 1000 && i < units.length - 1) { n /= 1000; i++; }
    return [n.toFixed(n >= 100 || i === 0 ? 0 : n >= 10 ? 1 : 2), units[i] + unit];
  }
  function duration(sec) {
    if (!isFinite(sec)) return "—";
    if (sec < 60) return Math.max(1, Math.round(sec)) + " s";
    if (sec < 3600) return Math.round(sec / 60) + " min";
    if (sec < 86400) return (sec / 3600).toFixed(1) + " h";
    if (sec < 86400 * 365) return (sec / 86400).toFixed(1) + " days";
    return "> 1 year";
  }
  const fmt = (wei, d) => (wei == null ? "—" : M.fmtToken(wei, d));

  function addLog(text, kind = "") {
    const li = document.createElement("li");
    li.className = kind;
    const t = document.createElement("time");
    t.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    li.append(t, document.createTextNode(" " + text));
    logEl.prepend(li);
    while (logEl.children.length > 40) logEl.lastChild.remove();
  }

  /* ---------- Static bits ---------- */
  $("year").textContent = new Date().getFullYear();
  $("net-name").textContent = NET.name;
  $("net-meta").textContent = `Chain ID ${NET.chainId} · gas in ${W.symbol}`;
  threads.max = M.maxThreads;
  threads.value = Math.max(1, Math.min(M.maxThreads, M.snapshot().threads));
  $("threads-val").textContent = threads.value;

  if (NET.buyUrl) ["buy-link", "nav-buy"].forEach((id) => ($(id).href = NET.buyUrl));
  const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(a || "");
  const tokenLive = isAddr(M.tokenAddress);
  if (tokenLive) {
    $("token-addr").textContent = M.tokenAddress;
    $("token-link").href = NET.buyUrl || (NET.explorerUrl ? W.explorerAddress(M.tokenAddress) : "#");
    // Official contract address in the hero, with a copy button.
    $("hero-ca").hidden = false;
    $("hero-ca-addr").textContent = M.tokenAddress;
    $("hero-ca-copy").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(M.tokenAddress); toast("$VOZZ contract address copied ✓"); } catch { toast(M.tokenAddress); }
    });
    // Live total supply even before the mining pool exists.
    W.rpc("eth_call", [{ to: M.tokenAddress, data: "0x18160ddd" }, "latest"])
      .then((s) => ($("tk-supply").textContent = fmt(BigInt(s), 0)))
      .catch(() => {});
  }
  if (isAddr(M.minerAddress)) {
    $("miner-addr").textContent = M.minerAddress;
    if (NET.explorerUrl) $("miner-link").href = W.explorerAddress(M.minerAddress);
  }
  if (!M.configured) {
    notice.hidden = false;
    notice.textContent = tokenLive
      ? `$VOZZ is live on Montra. Mining opens as soon as the mining pool is deployed and funded.`
      : `The VOZZ mining pool isn't live on ${NET.name} yet. Mining opens as soon as $VOZZ launches on Montra and the pool is funded.`;
  }

  /* ---------- Render ---------- */
  function render(s) {
    const st = W.state;
    const connected = !!st.address;

    walletBtn.textContent = connected ? W.short(st.address) : "Connect Wallet";
    walletBtn.classList.toggle("btn-addr", connected);
    $("miner-wallet").textContent = connected ? `${st.info ? st.info.name + " · " : ""}${W.short(st.address)}` : "No wallet connected";

    const state = !M.configured ? (tokenLive ? "Waiting for mining pool" : "Waiting for launch") : s.submitting ? "Submitting block…" : s.running ? "Mining" : "Idle";
    $("miner-state").textContent = state;
    $("miner-dot").className = "miner-dot" + (s.submitting ? " busy" : s.running ? " on" : "");
    mineBtn.disabled = !M.configured;
    mineBtn.classList.toggle("stop", s.running);
    mineLabel.textContent = !connected ? "Connect & Mine" : s.running ? "Stop Mining" : "Start Mining";

    const [rv, ru] = siUnit(s.hashrate, "H/s");
    $("hashrate").textContent = rv;
    $("hashrate-unit").textContent = ru;
    $("hashes").textContent = s.hashes.toLocaleString("en-US") + " hashes";

    $("st-balance").textContent = connected ? fmt(s.balance) : "—";
    $("st-native").textContent = connected && s.native != null ? fmt(s.native, 4) : "—";
    const c = s.chain;
    $("st-reward").textContent = c ? fmt(c.reward) + " VOZZ" : "—";
    $("st-diff").textContent = c ? siUnit(s.difficulty, "").join("") + " hashes" : "—";
    $("st-eta").textContent = s.running ? duration(s.eta) : "—";
    $("st-blocks").textContent = c ? c.solutions.toLocaleString("en-US") : "—";
    if (c) {
      const total = c.pool + c.paid;
      const pct = total > 0n ? Number((c.paid * 10000n) / total) / 100 : 0;
      $("supply-text").textContent = `${fmt(c.paid, 0)} paid · ${fmt(c.pool, 0)} VOZZ left`;
      $("supply-bar").style.width = Math.max(pct, c.paid > 0n ? 0.5 : 0) + "%";
      $("tk-supply").textContent = fmt(c.supply, 0);
      $("tk-pool").textContent = fmt(c.pool, 0) + " VOZZ";
    }
  }

  M.onChange(render);
  M.onLog(addLog);
  W.onChange((st) => {
    // A solution is only valid for the address that found it: restart on account change.
    const s = M.snapshot();
    if (s.running && (!st.address || st.address.toLowerCase() !== (s.address || "").toLowerCase())) {
      M.stop();
      addLog("Wallet changed — mining stopped", "muted");
    }
    if (st.address) M.setAddress(st.address);
    render(M.snapshot());
  });

  /* ---------- Actions ---------- */
  async function connect() {
    const st = await W.pick();
    if (st && st.address) toast(`Connected ${st.info.name} on ${NET.name} ✓`);
    return st && st.address;
  }

  walletBtn.addEventListener("click", async () => {
    if (W.state.address) {
      M.stop();
      W.disconnect();
      toast("Wallet disconnected");
    } else {
      await connect();
    }
  });

  mineBtn.addEventListener("click", async () => {
    if (M.snapshot().running) return M.stop();
    let address = W.state.address;
    if (!address) address = await connect();
    if (!address) return;
    mineBtn.disabled = true;
    try {
      await W.ensureChain();
      await M.start(address, Number(threads.value));
    } catch (err) {
      addLog(err.message || String(err), "err");
      toast(err.message || "Couldn't start mining");
    } finally {
      mineBtn.disabled = !M.configured;
    }
  });

  threads.addEventListener("input", () => {
    $("threads-val").textContent = threads.value;
    M.setThreads(Number(threads.value));
  });

  window.addEventListener("vozz-mined", (e) => toast(`⛏  Block mined! +${M.fmtToken(e.detail.reward)} VOZZ`));

  /* ---------- Boot ---------- */
  render(M.snapshot());
  W.restore().then((st) => st.address && M.setAddress(st.address));
  if (M.configured) {
    M.fetchState().catch((err) => addLog("Couldn't reach Elysium RPC: " + (err.message || err), "err"));
    setInterval(() => !M.snapshot().running && M.fetchState().catch(() => {}), 15000);
  }
  addLog(M.configured ? "Ready. Connect a wallet and press Start Mining." : "Waiting for the $VOZZ launch on Montra and the mining pool.", "muted");
})();
