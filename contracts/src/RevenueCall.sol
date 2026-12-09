// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @title RevenueCall
/// @notice One market per company quarter. Users stake USDC LONG (revenue beats consensus) or SHORT (misses).
///         After the company reports, the resolver posts the reported revenue; winners split the whole pool
///         pro rata. No fee is taken. Nobody, including the resolver, can withdraw pooled funds.
/// @dev    Safety rails: per-wallet stake cap, one side per wallet, tie / empty-winning-side / unresolved -> full refund.
///         The resolver can only (a) create markets and (b) post the reported revenue. Trust assumption: the resolver
///         posts the number from the company's SEC filing. If it never does, anyone can void after GRACE and everyone is refunded.
contract RevenueCall {
    enum Side { None, Long, Short }
    enum State { Open, Resolved, Void }

    struct Market {
        string symbol;       // e.g. "NVDAc"
        uint64 closeTime;    // stakes accepted before this (the company's report date, 00:00 UTC)
        uint64 voidAfter;    // if still unresolved after this, anyone may void and refund
        State state;
        Side winner;         // Side.None unless Resolved
        uint256 consensus;   // expected revenue, same units as `actual`
        uint256 actual;      // reported revenue, set on resolve
        uint256 longPool;
        uint256 shortPool;
    }

    uint64 public constant GRACE = 10 days;

    IERC20 public immutable usdc;
    uint256 public immutable maxStake; // per wallet per market, in USDC base units
    address public resolver;

    Market[] private _markets;
    mapping(uint256 => mapping(address => mapping(Side => uint256))) public stakeOf;
    mapping(uint256 => mapping(address => bool)) public claimed;

    uint256 private _lock = 1;

    event MarketCreated(uint256 indexed id, string symbol, uint64 closeTime, uint256 consensus);
    event Bet(uint256 indexed id, address indexed user, Side side, uint256 amount);
    event Resolved(uint256 indexed id, uint256 actual, Side winner);
    event Voided(uint256 indexed id, string reason);
    event Claimed(uint256 indexed id, address indexed user, uint256 amount);
    event ResolverChanged(address indexed resolver);

    error NotResolver();
    error BadState();
    error TooLate();
    error TooEarly();
    error BadAmount();
    error CapExceeded();
    error WrongSide();
    error NothingToClaim();
    error TransferFailed();
    error Reentrancy();

    modifier onlyResolver() {
        if (msg.sender != resolver) revert NotResolver();
        _;
    }

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrancy();
        _lock = 2;
        _;
        _lock = 1;
    }

    constructor(IERC20 usdc_, address resolver_, uint256 maxStake_) {
        usdc = usdc_;
        resolver = resolver_;
        maxStake = maxStake_;
        emit ResolverChanged(resolver_);
    }

    // ---------------------------------------------------------------- resolver

    function createMarket(string calldata symbol, uint64 closeTime, uint256 consensus) external onlyResolver returns (uint256 id) {
        if (closeTime <= block.timestamp || consensus == 0) revert BadAmount();
        id = _markets.length;
        _markets.push(Market(symbol, closeTime, closeTime + GRACE, State.Open, Side.None, consensus, 0, 0, 0));
        emit MarketCreated(id, symbol, closeTime, consensus);
    }

    /// @notice Post the company's reported revenue (from its SEC filing). Only after the market closed.
    function resolve(uint256 id, uint256 actual) external onlyResolver {
        Market storage m = _markets[id];
        if (m.state != State.Open) revert BadState();
        if (block.timestamp < m.closeTime) revert TooEarly();
        if (actual == 0) revert BadAmount();
        m.actual = actual;

        Side w = actual > m.consensus ? Side.Long : actual < m.consensus ? Side.Short : Side.None;
        uint256 winPool = w == Side.Long ? m.longPool : w == Side.Short ? m.shortPool : 0;
        if (w == Side.None || winPool == 0) {
            // exactly on consensus, or nobody backed the winning side: everyone gets their stake back
            m.state = State.Void;
            emit Voided(id, w == Side.None ? "tie" : "no winners");
        } else {
            m.state = State.Resolved;
            m.winner = w;
        }
        emit Resolved(id, actual, w);
    }

    function setResolver(address next) external onlyResolver {
        if (next == address(0)) revert BadAmount();
        resolver = next;
        emit ResolverChanged(next);
    }

    // ------------------------------------------------------------------- users

    function bet(uint256 id, Side side, uint256 amount) external nonReentrant {
        Market storage m = _markets[id];
        if (side == Side.None || amount == 0) revert BadAmount();
        if (m.state != State.Open || block.timestamp >= m.closeTime) revert TooLate();

        Side other = side == Side.Long ? Side.Short : Side.Long;
        if (stakeOf[id][msg.sender][other] != 0) revert WrongSide();
        uint256 total = stakeOf[id][msg.sender][side] + amount;
        if (total > maxStake) revert CapExceeded();

        stakeOf[id][msg.sender][side] = total;
        if (side == Side.Long) m.longPool += amount; else m.shortPool += amount;

        _pull(msg.sender, amount);
        emit Bet(id, msg.sender, side, amount);
    }

    /// @notice If the resolver never posts a result, anyone can void the market after the grace period.
    function voidExpired(uint256 id) external {
        Market storage m = _markets[id];
        if (m.state != State.Open) revert BadState();
        if (block.timestamp <= m.voidAfter) revert TooEarly();
        m.state = State.Void;
        emit Voided(id, "expired");
    }

    /// @notice Winners collect their share; in a void market everyone collects their stake back.
    function claim(uint256 id) external nonReentrant {
        Market storage m = _markets[id];
        if (claimed[id][msg.sender]) revert NothingToClaim();
        uint256 payout;
        if (m.state == State.Resolved) {
            uint256 s = stakeOf[id][msg.sender][m.winner];
            if (s == 0) revert NothingToClaim();
            uint256 winPool = m.winner == Side.Long ? m.longPool : m.shortPool;
            payout = (s * (m.longPool + m.shortPool)) / winPool;
        } else if (m.state == State.Void) {
            payout = stakeOf[id][msg.sender][Side.Long] + stakeOf[id][msg.sender][Side.Short];
            if (payout == 0) revert NothingToClaim();
        } else {
            revert BadState();
        }
        claimed[id][msg.sender] = true;
        _push(msg.sender, payout);
        emit Claimed(id, msg.sender, payout);
    }

    // -------------------------------------------------------------------- views

    function marketCount() external view returns (uint256) { return _markets.length; }

    function getMarket(uint256 id) external view returns (Market memory) { return _markets[id]; }

    // ----------------------------------------------------------------- internals

    function _pull(address from, uint256 amount) private {
        (bool ok, bytes memory ret) = address(usdc).call(abi.encodeCall(IERC20.transferFrom, (from, address(this), amount)));
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
    }

    function _push(address to, uint256 amount) private {
        (bool ok, bytes memory ret) = address(usdc).call(abi.encodeCall(IERC20.transfer, (to, amount)));
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
    }
}
