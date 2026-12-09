require("@nomicfoundation/hardhat-ethers");
require("@nomicfoundation/hardhat-chai-matchers");
module.exports = {
  paths: { sources: "./src", tests: "./test" },
  solidity: { version: "0.8.24", settings: { optimizer: { enabled: true, runs: 200 } } },
  networks: { hardhat: process.env.FORK ? { forking: { url: "https://mainnet.base.org" }, chainId: 8453, hardfork: "prague", chains: { 8453: { hardforkHistory: { london: 0, merge: 0, shanghai: 0, cancun: 0, prague: 0 } } } } : {} },
};
