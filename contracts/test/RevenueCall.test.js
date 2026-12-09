const { expect } = require("chai");
const { ethers, network } = require("hardhat");

const U = (n) => BigInt(Math.round(n * 1e6));
const LONG = 1, SHORT = 2;
const DAY = 86400;

async function now() { return (await ethers.provider.getBlock("latest")).timestamp; }
async function warp(t) { await network.provider.send("evm_setNextBlockTimestamp", [t]); await network.provider.send("evm_mine"); }

describe("RevenueCall", () => {
  let usdc, rc, owner, ada, ben, cy, close;
  const CONSENSUS = 130_000_000_000n;

  beforeEach(async () => {
    [owner, ada, ben, cy] = await ethers.getSigners();
    usdc = await (await ethers.getContractFactory("MockUSDC")).deploy();
    rc = await (await ethers.getContractFactory("RevenueCall")).deploy(await usdc.getAddress(), owner.address, U(100));
    for (const s of [ada, ben, cy]) {
      await usdc.mint(s.address, U(1000));
      await usdc.connect(s).approve(await rc.getAddress(), ethers.MaxUint256);
    }
    close = (await now()) + 10 * DAY;
    await rc.createMarket("NVDAc", close, CONSENSUS);
  });

  it("winners split the whole pool pro rata, losers get nothing", async () => {
    await rc.connect(ada).bet(0, LONG, U(30));
    await rc.connect(cy).bet(0, LONG, U(10));
    await rc.connect(ben).bet(0, SHORT, U(60));
    await warp(close + 1);
    await rc.resolve(0, CONSENSUS + 1n); // beats -> LONG wins
    const before = await usdc.balanceOf(ada.address);
    await rc.connect(ada).claim(0);
    expect((await usdc.balanceOf(ada.address)) - before).to.equal(U(75)); // 30/40 of 100
    await rc.connect(cy).claim(0);
    expect(await usdc.balanceOf(cy.address)).to.equal(U(1000) - U(10) + U(25));
    await expect(rc.connect(ben).claim(0)).to.be.revertedWithCustomError(rc, "NothingToClaim");
    expect(await usdc.balanceOf(await rc.getAddress())).to.be.lte(1n); // only rounding dust left
  });

  it("short wins when revenue misses", async () => {
    await rc.connect(ada).bet(0, LONG, U(20));
    await rc.connect(ben).bet(0, SHORT, U(20));
    await warp(close + 1);
    await rc.resolve(0, CONSENSUS - 1n);
    await rc.connect(ben).claim(0);
    expect(await usdc.balanceOf(ben.address)).to.equal(U(1000) + U(20));
    await expect(rc.connect(ada).claim(0)).to.be.revertedWithCustomError(rc, "NothingToClaim");
  });

  it("exact tie refunds everyone", async () => {
    await rc.connect(ada).bet(0, LONG, U(20));
    await rc.connect(ben).bet(0, SHORT, U(20));
    await warp(close + 1);
    await rc.resolve(0, CONSENSUS);
    await rc.connect(ada).claim(0); await rc.connect(ben).claim(0);
    expect(await usdc.balanceOf(ada.address)).to.equal(U(1000));
    expect(await usdc.balanceOf(ben.address)).to.equal(U(1000));
  });

  it("refunds everyone if nobody backed the winning side", async () => {
    await rc.connect(ada).bet(0, LONG, U(20));
    await warp(close + 1);
    await rc.resolve(0, CONSENSUS - 5n); // short wins but empty
    await rc.connect(ada).claim(0);
    expect(await usdc.balanceOf(ada.address)).to.equal(U(1000));
  });

  it("anyone can void after the grace period; funds are never stuck", async () => {
    await rc.connect(ada).bet(0, LONG, U(20));
    await warp(close + 5 * DAY);
    await expect(rc.voidExpired(0)).to.be.revertedWithCustomError(rc, "TooEarly");
    await warp(close + 10 * DAY + 2);
    await rc.connect(cy).voidExpired(0);
    await rc.connect(ada).claim(0);
    expect(await usdc.balanceOf(ada.address)).to.equal(U(1000));
  });

  it("cannot double claim", async () => {
    await rc.connect(ada).bet(0, LONG, U(20));
    await rc.connect(ben).bet(0, SHORT, U(20));
    await warp(close + 1);
    await rc.resolve(0, CONSENSUS + 1n);
    await rc.connect(ada).claim(0);
    await expect(rc.connect(ada).claim(0)).to.be.revertedWithCustomError(rc, "NothingToClaim");
  });

  it("enforces the per-wallet cap and one side per wallet", async () => {
    await rc.connect(ada).bet(0, LONG, U(60));
    await expect(rc.connect(ada).bet(0, LONG, U(41))).to.be.revertedWithCustomError(rc, "CapExceeded");
    await rc.connect(ada).bet(0, LONG, U(40)); // exactly the cap
    await expect(rc.connect(ada).bet(0, SHORT, U(1))).to.be.revertedWithCustomError(rc, "WrongSide");
  });

  it("blocks betting after close and resolving before close", async () => {
    await expect(rc.resolve(0, CONSENSUS + 1n)).to.be.revertedWithCustomError(rc, "TooEarly");
    await warp(close);
    await expect(rc.connect(ada).bet(0, LONG, U(1))).to.be.revertedWithCustomError(rc, "TooLate");
  });

  it("only the resolver can create, resolve or change resolver; claim before result fails", async () => {
    await expect(rc.connect(ada).createMarket("X", close + DAY, 1n)).to.be.revertedWithCustomError(rc, "NotResolver");
    await expect(rc.connect(ada).resolve(0, 1n)).to.be.revertedWithCustomError(rc, "NotResolver");
    await expect(rc.connect(ada).setResolver(ada.address)).to.be.revertedWithCustomError(rc, "NotResolver");
    await rc.connect(ada).bet(0, LONG, U(5));
    await expect(rc.connect(ada).claim(0)).to.be.revertedWithCustomError(rc, "BadState");
  });

  it("cannot resolve twice and the resolver cannot take pooled funds", async () => {
    await rc.connect(ada).bet(0, LONG, U(20));
    await warp(close + 1);
    await rc.resolve(0, CONSENSUS + 1n);
    await expect(rc.resolve(0, CONSENSUS - 1n)).to.be.revertedWithCustomError(rc, "BadState");
    // there is no function that sends pool funds to the resolver: contract keeps the stake until claimed
    expect(await usdc.balanceOf(await rc.getAddress())).to.equal(U(20));
  });

  it("rejects zero amounts, bad side and past close times", async () => {
    await expect(rc.connect(ada).bet(0, LONG, 0)).to.be.revertedWithCustomError(rc, "BadAmount");
    await expect(rc.connect(ada).bet(0, 0, U(1))).to.be.revertedWithCustomError(rc, "BadAmount");
    await expect(rc.createMarket("Y", (await now()) - 1, 5n)).to.be.revertedWithCustomError(rc, "BadAmount");
  });
});
