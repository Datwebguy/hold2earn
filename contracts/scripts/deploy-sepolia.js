// Deploys MockUSDC + KpiMarket to Base Sepolia from a testnet-only key. Usage: DEPLOYER_KEY=0x.. RESOLVER=0x.. node scripts/deploy-sepolia.js
const { ethers } = require("ethers");
const fs = require("fs");
const art = (n) => JSON.parse(fs.readFileSync(`artifacts/src/${n}.sol/${n}.json`));
(async () => {
  const p = new ethers.JsonRpcProvider("https://sepolia.base.org");
  const w = new ethers.Wallet(process.env.DEPLOYER_KEY, p);
  const resolver = process.env.RESOLVER || w.address;
  const dep = async (n, args) => { const a = art(n); const c = await new ethers.ContractFactory(a.abi, a.bytecode, w).deploy(...args); await c.waitForDeployment(); return c; };
  const usdc = await dep("MockUSDC", []);
  const kpi = await dep("KpiMarket", [await usdc.getAddress(), resolver, 1_000_000_000n]);
  console.log(JSON.stringify({ usdc: await usdc.getAddress(), kpi: await kpi.getAddress(), resolver }));
})();
