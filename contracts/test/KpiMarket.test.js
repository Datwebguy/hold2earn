const { expect } = require("chai");
const { ethers, network } = require("hardhat");
const U = (n) => BigInt(Math.round(n * 1e6));
const LONG = 1, SHORT = 2, DAY = 86400, ENTRY = 100_000_000_000n, CAP = 2000; // +-20% -> max leverage 5
const now = async () => (await ethers.provider.getBlock("latest")).timestamp;
const warp = async (t) => { await network.provider.send("evm_setNextBlockTimestamp", [t]); await network.provider.send("evm_mine"); };
const bal = async (usdc, a) => usdc.balanceOf(a);

describe("KpiMarket (scalar)", () => {
  let usdc, km, owner, a, b, c, close;
  beforeEach(async () => {
    [owner, a, b, c] = await ethers.getSigners();
    usdc = await (await ethers.getContractFactory("MockUSDC")).deploy();
    km = await (await ethers.getContractFactory("KpiMarket")).deploy(await usdc.getAddress(), owner.address, U(1000));
    for (const s of [a, b, c]) { await usdc.mint(s.address, U(10000)); await usdc.connect(s).approve(await km.getAddress(), ethers.MaxUint256); }
    close = (await now()) + 10 * DAY;
    await km.createMarket("NVDAc", close, ENTRY, CAP);
  });

  it("pays in proportion to the move: +10% print, long 3x $100 vs short 3x $100", async () => {
    await km.connect(a).open(0, LONG, U(100), 3);   // notional 300
    await km.connect(b).open(0, SHORT, U(100), 3);  // notional 300
    await warp(close + 1);
    await km.resolve(0, 110_000_000_000n);           // +10%
    expect(await km.payoutOf(0, a.address)).to.equal(U(130)); // +10% x 300 = +30
    expect(await km.payoutOf(0, b.address)).to.equal(U(70));
    const before = await bal(usdc, a.address); await km.connect(a).claim(0);
    expect((await bal(usdc, a.address)) - before).to.equal(U(130));
  });

  it("a bigger miss pays more than a small miss (it is not win/lose)", async () => {
    await km.connect(a).open(0, LONG, U(100), 2); await km.connect(b).open(0, SHORT, U(100), 2);
    await warp(close + 1);
    await km.resolve(0, 95_000_000_000n);            // -5%
    expect(await km.payoutOf(0, b.address)).to.equal(U(110)); // short +5% x 200 = +10
    expect(await km.payoutOf(0, a.address)).to.equal(U(90));
  });

  it("clamps at the cap and a position can never lose more than its collateral", async () => {
    await km.connect(a).open(0, LONG, U(100), 5); await km.connect(b).open(0, SHORT, U(100), 5);
    await warp(close + 1);
    await km.resolve(0, 10_000_000_000n);            // -90%, clamped to -20%
    expect(await km.payoutOf(0, a.address)).to.equal(0n);       // 5x at -20% = whole collateral
    expect(await km.payoutOf(0, b.address)).to.equal(U(200));
  });

  it("limits leverage so loss <= collateral", async () => {
    await expect(km.connect(a).open(0, LONG, U(10), 6)).to.be.revertedWithCustomError(km, "BadLeverage");
    await expect(km.connect(a).open(0, LONG, U(10), 0)).to.be.revertedWithCustomError(km, "BadLeverage");
    await km.connect(a).open(0, LONG, U(10), 5);
  });

  it("unmatched exposure: extra long notional earns proportionally less", async () => {
    await km.connect(a).open(0, LONG, U(100), 4);    // 400 long
    await km.connect(b).open(0, SHORT, U(100), 2);   // 200 short -> matched 200
    await warp(close + 1);
    await km.resolve(0, 110_000_000_000n);           // +10% -> transfer 200 x 10% = 20
    expect(await km.payoutOf(0, a.address)).to.equal(U(120));
    expect(await km.payoutOf(0, b.address)).to.equal(U(80));
  });

  it("one-sided market and flat print return collateral", async () => {
    await km.connect(a).open(0, LONG, U(50), 5);
    await warp(close + 1);
    await km.resolve(0, 120_000_000_000n);
    expect(await km.payoutOf(0, a.address)).to.equal(U(50));
    await km.connect(a).claim(0);
    await expect(km.connect(a).claim(0)).to.be.revertedWithCustomError(km, "NothingToClaim");
  });

  it("void after grace refunds everyone; can't void early", async () => {
    await km.connect(a).open(0, LONG, U(40), 3);
    await warp(close + 5 * DAY);
    await expect(km.voidExpired(0)).to.be.revertedWithCustomError(km, "TooEarly");
    await warp(close + 10 * DAY + 2);
    await km.connect(c).voidExpired(0);
    const before = await bal(usdc, a.address); await km.connect(a).claim(0);
    expect((await bal(usdc, a.address)) - before).to.equal(U(40));
  });

  it("guards: sides, caps, timing, roles", async () => {
    await km.connect(a).open(0, LONG, U(600), 1);
    await expect(km.connect(a).open(0, LONG, U(401), 1)).to.be.revertedWithCustomError(km, "CapExceeded");
    await expect(km.connect(a).open(0, SHORT, U(1), 1)).to.be.revertedWithCustomError(km, "WrongSide");
    await expect(km.resolve(0, ENTRY)).to.be.revertedWithCustomError(km, "TooEarly");
    await expect(km.connect(a).resolve(0, ENTRY)).to.be.revertedWithCustomError(km, "NotResolver");
    await expect(km.connect(a).createMarket("X", close + DAY, 1n, 1000)).to.be.revertedWithCustomError(km, "NotResolver");
    await expect(km.connect(a).claim(0)).to.be.revertedWithCustomError(km, "BadState");
    await warp(close);
    await expect(km.connect(b).open(0, LONG, U(1), 1)).to.be.revertedWithCustomError(km, "TooLate");
    await km.resolve(0, ENTRY + 1n);
    await expect(km.resolve(0, ENTRY)).to.be.revertedWithCustomError(km, "BadState");
  });

  it("RANDOM: never owes more than it holds, nobody loses more than collateral, everyone can claim", async () => {
    const signers = await ethers.getSigners();
    const users = signers.slice(4, 20);
    for (const s of users) { await usdc.mint(s.address, U(1000)); await usdc.connect(s).approve(await km.getAddress(), ethers.MaxUint256); }
    for (let round = 0; round < 25; round++) {
      const t = (await now()) + 5 * DAY;
      const id = Number(await km.marketCount());
      await km.createMarket("R" + round, t, ENTRY, CAP);
      let total = 0n;
      for (const s of users) {
        if (Math.random() < 0.25) continue;
        const col = U(1 + Math.floor(Math.random() * 300)); const lev = 1 + Math.floor(Math.random() * 5);
        await km.connect(s).open(id, Math.random() < 0.5 ? LONG : SHORT, col, lev); total += col;
      }
      await warp(t + 1);
      const actual = BigInt(Math.floor(Number(ENTRY) * (0.5 + Math.random())));
      await km.resolve(id, actual);
      let owed = 0n;
      for (const s of users) {
        const p = await km.positionOf(id, s.address); const out = await km.payoutOf(id, s.address);
        owed += out; expect(out).to.be.gte(0n);
      }
      expect(owed).to.be.lte(total);                         // solvent
      for (const s of users) { const p = await km.positionOf(id, s.address); if (p.collateral > 0n) await km.connect(s).claim(id); } // all can claim
      expect(await usdc.balanceOf(await km.getAddress())).to.be.gte(0n);
    }
  });

  it("cancel before the report date: full refund, totals shrink, can re-enter; not after close", async () => {
    await km.connect(a).open(0, LONG, U(100), 3);
    await km.connect(b).open(0, SHORT, U(100), 2);
    const before = await bal(usdc, a.address);
    await km.connect(a).cancel(0);
    expect((await bal(usdc, a.address)) - before).to.equal(U(100));
    const m = await km.getMarket(0);
    expect(m.longNotional).to.equal(0n); expect(m.longCollateral).to.equal(0n);
    await expect(km.connect(a).cancel(0)).to.be.revertedWithCustomError(km, "NothingToClaim");
    await km.connect(a).open(0, SHORT, U(50), 1);          // free to come back on either side
    await warp(close + 1);
    await expect(km.connect(b).cancel(0)).to.be.revertedWithCustomError(km, "TooLate");
  });
});
