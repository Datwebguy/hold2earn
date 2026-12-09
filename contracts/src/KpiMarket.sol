// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @title KpiMarket
/// @notice Scalar markets on one company number (e.g. quarterly revenue). Like a dated future on the number itself:
///         go LONG if you think it prints above the entry level, SHORT if below, with leverage. You are paid in
///         proportion to how far the reported number lands from entry, not for being "right or wrong".
///
///         Entry level = the analyst consensus at market creation. The reported number is clamped to +-capBps around
///         entry. Because leverage <= 10000/capBps, a position can never lose more than its own collateral, so there is
///         nothing to liquidate and the pool can never be insolvent: longs are paid by shorts and vice versa.
///         Only the matched amount counts: if there is more long than short notional, the extra long exposure is simply
///         not matched (those longs earn and lose proportionally less).
///
///         The resolver can create markets and post the reported number. It cannot move user funds. If it never posts,
///         anyone can void after GRACE and everybody gets their collateral back.
contract KpiMarket {
    enum Side { None, Long, Short }
    enum State { Open, Resolved, Void }

    struct Market {
        string symbol;
        uint64 closeTime;     // positions opened before this (the report date, 00:00 UTC)
        uint64 voidAfter;
        State state;
        uint256 entry;        // consensus, same units as `actual`
        uint256 actual;
        uint16 capBps;        // clamp, e.g. 2000 = +-20%
        uint256 longNotional; uint256 shortNotional;
        uint256 longCollateral; uint256 shortCollateral;
        uint256 transfer;     // USDC moving from the losing side to the winning side (set on resolve)
        Side winner;          // Side.None if flat
        int256 moveBps;       // clamped move vs entry, signed
    }

    struct Position { Side side; uint256 collateral; uint256 notional; bool claimed; }

    uint64 public constant GRACE = 10 days;
    uint256 public constant BPS = 10_000;

    IERC20 public immutable usdc;
    uint256 public immutable maxCollateral; // per wallet per market
    address public resolver;

    Market[] private _markets;
    mapping(uint256 => mapping(address => Position)) public positionOf;

    uint256 private _lock = 1;

    event MarketCreated(uint256 indexed id, string symbol, uint64 closeTime, uint256 entry, uint16 capBps);
    event Opened(uint256 indexed id, address indexed user, Side side, uint256 collateral, uint256 notional);
    event Resolved(uint256 indexed id, uint256 actual, int256 moveBps, Side winner, uint256 transferAmount);
    event Voided(uint256 indexed id);
    event Cancelled(uint256 indexed id, address indexed user, uint256 amount);
    event Claimed(uint256 indexed id, address indexed user, uint256 amount);
    event ResolverChanged(address indexed resolver);

    error NotResolver(); error BadState(); error TooLate(); error TooEarly(); error BadAmount();
    error CapExceeded(); error WrongSide(); error BadLeverage(); error NothingToClaim(); error TransferFailed(); error Reentrancy();

    modifier onlyResolver() { if (msg.sender != resolver) revert NotResolver(); _; }
    modifier nonReentrant() { if (_lock != 1) revert Reentrancy(); _lock = 2; _; _lock = 1; }

    constructor(IERC20 usdc_, address resolver_, uint256 maxCollateral_) {
        usdc = usdc_; resolver = resolver_; maxCollateral = maxCollateral_;
        emit ResolverChanged(resolver_);
    }

    // ---------------------------------------------------------------- resolver

    function createMarket(string calldata symbol, uint64 closeTime, uint256 entry, uint16 capBps) external onlyResolver returns (uint256 id) {
        if (closeTime <= block.timestamp || entry == 0 || capBps == 0 || capBps > BPS) revert BadAmount();
        id = _markets.length;
        Market storage m = _markets.push();
        m.symbol = symbol; m.closeTime = closeTime; m.voidAfter = closeTime + GRACE; m.entry = entry; m.capBps = capBps;
        emit MarketCreated(id, symbol, closeTime, entry, capBps);
    }

    /// @notice Post the reported number (from the company's SEC filing). Only after close.
    function resolve(uint256 id, uint256 actual) external onlyResolver {
        Market storage m = _markets[id];
        if (m.state != State.Open) revert BadState();
        if (block.timestamp < m.closeTime) revert TooEarly();
        if (actual == 0) revert BadAmount();
        m.actual = actual;

        int256 move = ((int256(actual) - int256(m.entry)) * int256(BPS)) / int256(m.entry);
        int256 cap = int256(uint256(m.capBps));
        if (move > cap) move = cap; else if (move < -cap) move = -cap;
        m.moveBps = move;

        uint256 matched = m.longNotional < m.shortNotional ? m.longNotional : m.shortNotional;
        uint256 absMove = uint256(move < 0 ? -move : move);
        m.transfer = (matched * absMove) / BPS;          // rounds down
        m.winner = move > 0 ? Side.Long : move < 0 ? Side.Short : Side.None;
        m.state = State.Resolved;
        emit Resolved(id, actual, move, m.winner, m.transfer);
    }

    function setResolver(address next) external onlyResolver {
        if (next == address(0)) revert BadAmount();
        resolver = next; emit ResolverChanged(next);
    }

    // ------------------------------------------------------------------- users

    /// @param leverage whole number >= 1, at most 10000 / capBps (so a position can never lose more than its collateral)
    function open(uint256 id, Side side, uint256 collateral, uint256 leverage) external nonReentrant {
        Market storage m = _markets[id];
        if (side == Side.None || collateral == 0) revert BadAmount();
        if (m.state != State.Open || block.timestamp >= m.closeTime) revert TooLate();
        if (leverage == 0 || leverage * m.capBps > BPS) revert BadLeverage();

        Position storage p = positionOf[id][msg.sender];
        if (p.side != Side.None && p.side != side) revert WrongSide();
        if (p.collateral + collateral > maxCollateral) revert CapExceeded();

        uint256 notional = collateral * leverage;
        p.side = side; p.collateral += collateral; p.notional += notional;
        if (side == Side.Long) { m.longNotional += notional; m.longCollateral += collateral; }
        else { m.shortNotional += notional; m.shortCollateral += collateral; }

        _pull(msg.sender, collateral);
        emit Opened(id, msg.sender, side, collateral, notional);
    }

    /// @notice Leave before the report date: full collateral back, nothing lost (no live price exists to settle against yet).
    function cancel(uint256 id) external nonReentrant {
        Market storage m = _markets[id];
        Position storage p = positionOf[id][msg.sender];
        if (m.state != State.Open || block.timestamp >= m.closeTime) revert TooLate();
        if (p.collateral == 0) revert NothingToClaim();
        uint256 back = p.collateral;
        if (p.side == Side.Long) { m.longNotional -= p.notional; m.longCollateral -= back; }
        else { m.shortNotional -= p.notional; m.shortCollateral -= back; }
        delete positionOf[id][msg.sender];
        _push(msg.sender, back);
        emit Cancelled(id, msg.sender, back);
    }

    function voidExpired(uint256 id) external {
        Market storage m = _markets[id];
        if (m.state != State.Open) revert BadState();
        if (block.timestamp <= m.voidAfter) revert TooEarly();
        m.state = State.Void;
        emit Voided(id);
    }

    function claim(uint256 id) external nonReentrant {
        Market storage m = _markets[id];
        Position storage p = positionOf[id][msg.sender];
        if (p.claimed || p.collateral == 0) revert NothingToClaim();
        uint256 payout = _payout(m, p);
        if (m.state == State.Open) revert BadState();
        p.claimed = true;
        _push(msg.sender, payout);
        emit Claimed(id, msg.sender, payout);
    }

    // -------------------------------------------------------------------- views

    /// @notice What `user` receives (collateral +/- PnL). Before resolution this is only the collateral.
    function payoutOf(uint256 id, address user) external view returns (uint256) {
        return _payout(_markets[id], positionOf[id][user]);
    }

    function marketCount() external view returns (uint256) { return _markets.length; }
    function getMarket(uint256 id) external view returns (Market memory) { return _markets[id]; }

    // ----------------------------------------------------------------- internals

    function _payout(Market storage m, Position storage p) private view returns (uint256) {
        if (p.collateral == 0) return 0;
        if (m.state != State.Resolved || m.winner == Side.None || m.transfer == 0) return p.collateral;
        if (p.side == m.winner) {
            uint256 winTotal = m.winner == Side.Long ? m.longNotional : m.shortNotional;
            return p.collateral + (m.transfer * p.notional) / winTotal;            // gain rounds down
        }
        uint256 loseTotal = m.winner == Side.Long ? m.shortNotional : m.longNotional;
        uint256 loss = (m.transfer * p.notional + loseTotal - 1) / loseTotal;      // loss rounds up
        return p.collateral > loss ? p.collateral - loss : 0;
    }

    function _pull(address from, uint256 amount) private {
        (bool ok, bytes memory ret) = address(usdc).call(abi.encodeCall(IERC20.transferFrom, (from, address(this), amount)));
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
    }

    function _push(address to, uint256 amount) private {
        (bool ok, bytes memory ret) = address(usdc).call(abi.encodeCall(IERC20.transfer, (to, amount)));
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
    }
}
