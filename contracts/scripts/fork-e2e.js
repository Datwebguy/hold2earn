// Runs the whole flow against the REAL Base USDC on a fork of live Base. Nothing is spent or deployed for real.
const { ethers, network } = require("hardhat");
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const WHALE = "0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC"; // NVDAc/USDC pool holds real USDC
const U = (n) => BigInt(Math.round(n * 1e6));

async function main() {
  const [owner, ada, ben] = await ethers.getSigners();
  await network.provider.send("hardhat_setBalance", [WHALE, "0x56BC75E2D63100000"]);
  await network.provider.request({ method: "hardhat_impersonateAccount", params: [WHALE] });
  const whale = await ethers.getSigner(WHALE);
  const usdc = new ethers.Contract(USDC, ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)"], whale);
  console.log("whale USDC:", Number(await usdc.balanceOf(WHALE)) / 1e6);
  await usdc.transfer(ada.address, U(200)); await usdc.transfer(ben.address, U(200));

  const rc = await (await ethers.getContractFactory("RevenueCall")).deploy(USDC, owner.address, U(100));
  const close = (await ethers.provider.getBlock("latest")).timestamp + 5 * 86400;
  await rc.createMarket("NVDAc", close, 130_267_793_180n);
  for (const s of [ada, ben]) await usdc.connect(s).approve(await rc.getAddress(), ethers.MaxUint256);

  await rc.connect(ada).bet(0, 1, U(30));   // ada long 30
  await rc.connect(ben).bet(0, 2, U(10));   // ben short 10
  console.log("pool:", await rc.getMarket(0).then((m) => [Number(m.longPool) / 1e6, Number(m.shortPool) / 1e6]));

  await network.provider.send("evm_setNextBlockTimestamp", [close + 10]); await network.provider.send("evm_mine");
  await rc.resolve(0, 135_000_000_000n);     // beats -> long wins
  const before = await new ethers.Contract(USDC, ["function balanceOf(address) view returns (uint256)"], ethers.provider).balanceOf(ada.address);
  await rc.connect(ada).claim(0);
  const after = await new ethers.Contract(USDC, ["function balanceOf(address) view returns (uint256)"], ethers.provider).balanceOf(ada.address);
  console.log("ada won:", Number(after - before) / 1e6, "(expected 40)");
  let lost = "claim reverted as expected";
  try { await rc.connect(ben).claim(0); lost = "ERROR: loser could claim"; } catch {}
  console.log("ben:", lost);
  if (after - before !== U(40)) { console.error("FAIL"); process.exit(1); }
  console.log("PASS");
}
main().catch((e) => { console.error(e); process.exit(1); });
