/*
 * VOZZ on-chain settings, shared by the landing page (index.html) and the game (play/).
 *
 * VOZZ runs on Elysium, Kinetiq's EVM Layer 2 (Arbitrum Orbit) that settles to
 * Hyperliquid's HyperEVM. Gas is paid in HYPE.
 *
 * `network` picks which Elysium network the site uses. After deploying the
 * Mining Pass contract (see contracts/README.md), its address goes in `passAddress`
 * for that network — `npm run deploy:<network>` in contracts/ fills it in for you.
 *
 * Mainnet (chain ID 99901): fill in `rpcUrl` and `explorerUrl` from Kinetiq's official
 * Elysium docs, then switch `network` to "mainnet".
 */
window.VOZZ_CONFIG = Object.assign(
  {
    network: "testnet",
    passPriceEth: "0.001", // Mining Pass price in the native currency (HYPE)
    networks: {
      mainnet: {
        chainId: 99901,
        name: "Elysium",
        currency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
        rpcUrl: "", // TODO: official public Elysium mainnet RPC
        explorerUrl: "", // TODO: official Elysium mainnet explorer
        passAddress: "",
      },
      testnet: {
        chainId: 99801,
        name: "Elysium Testnet",
        currency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
        rpcUrl: "https://testnet-rpc.elysium.kinetiq.xyz",
        explorerUrl: "https://explorer-elysium-testnet.t.conduit.xyz",
        passAddress: "",
      },
    },
  },
  window.VOZZ_CONFIG || {}
);
