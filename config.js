/*
 * VOZZ on-chain settings, shared by the landing page (index.html) and the game (play/).
 *
 * VOZZ runs on Elysium, Kinetiq's EVM Layer 2 (Arbitrum Orbit) that settles to
 * Hyperliquid's HyperEVM. Gas is paid in HYPE.
 *
 * `network` picks which Elysium network the site uses. After deploying the $VOZZ
 * proof-of-work token (see contracts/README.md), its address goes in `tokenAddress`
 * for that network — `npm run deploy:token:<network>` in contracts/ fills it in for you.
 * (`passAddress` is the optional, unused Mining Pass NFT.)
 *
 * Mainnet (chain ID 99901) uses Kinetiq's public RPC, which all users share; for heavy
 * production traffic swap in a provider endpoint (Alchemy, Dwellir, QuickNode, ...).
 * `txPath` is the explorer's path for transaction pages.
 */
window.VOZZ_CONFIG = Object.assign(
  {
    network: "mainnet",
    passPriceEth: "0.001", // Mining Pass price in the native currency (HYPE)
    networks: {
      mainnet: {
        chainId: 99901,
        name: "Elysium",
        currency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
        rpcUrl: "https://rpc.elysium.kinetiq.xyz",
        explorerUrl: "https://elysium.kinetiq.xyz/explorer",
        txPath: "transaction",
        tokenAddress: "",
        passAddress: "",
      },
      testnet: {
        chainId: 99801,
        name: "Elysium Testnet",
        currency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
        rpcUrl: "https://testnet-rpc.elysium.kinetiq.xyz",
        explorerUrl: "https://explorer-elysium-testnet.t.conduit.xyz",
        tokenAddress: "",
        passAddress: "",
      },
    },
  },
  window.VOZZ_CONFIG || {}
);
