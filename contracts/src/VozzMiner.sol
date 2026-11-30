// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title  VOZZ mining pool — proof-of-work rewards in $VOZZ on Elysium
/// @notice $VOZZ itself is launched on Montra (Uniswap v4, paired with HYPE). This contract
///         holds a pool of $VOZZ and pays it out to proof-of-work miners. It has no owner and
///         no withdraw function: tokens sent here can only leave as mining rewards.
///
///         To mine, find a `nonce` such that
///             uint256(keccak256(abi.encodePacked(challenge, msg.sender, nonce))) <= currentTarget()
///         and call `mine(nonce)`. The miner's address is part of the hash, so a solution
///         seen in the mempool is worthless to anyone else.
///
///         - Each block pays (pool balance) / REWARD_DIVISOR, so emission slows smoothly as the
///           pool drains and anyone can top the pool up by sending $VOZZ to this contract.
///         - Difficulty retargets after every block toward one block per TARGET_TIME.
///         - If nobody solves for a while the target loosens (difficulty halves every
///           4 x TARGET_TIME of silence), so mining can never get stuck.
///         - Each solution replaces the challenge, so everyone starts the next block fresh.
contract VozzMiner {
    using SafeERC20 for IERC20;

    uint256 public constant TARGET_TIME = 60; // seconds per block
    uint256 public constant MAX_TARGET = 2 ** 240; // easiest allowed difficulty

    IERC20 public immutable token; // $VOZZ (Montra launch)
    uint256 public immutable REWARD_DIVISOR; // reward = pool / REWARD_DIVISOR

    bytes32 public challenge;
    uint256 public baseTarget; // difficulty target before idle easing
    uint256 public lastSolveTime;
    uint256 public solutions;
    uint256 public totalPaid;

    event Mined(address indexed miner, uint256 reward, uint256 indexed solution, bytes32 newChallenge, uint256 newTarget);

    error InvalidSolution();
    error PoolEmpty();
    error BadConfig();

    constructor(IERC20 token_, uint256 rewardDivisor, uint256 initialTarget) {
        if (address(token_) == address(0) || rewardDivisor == 0) revert BadConfig();
        if (initialTarget == 0 || initialTarget > MAX_TARGET) revert BadConfig();
        token = token_;
        REWARD_DIVISOR = rewardDivisor;
        baseTarget = initialTarget;
        lastSolveTime = block.timestamp;
        challenge = keccak256(abi.encodePacked(address(this), block.chainid, blockhash(block.number - 1)));
    }

    /// @notice $VOZZ left in the mining pool.
    function poolBalance() public view returns (uint256) {
        return token.balanceOf(address(this));
    }

    /// @notice Reward for the next block.
    function currentReward() public view returns (uint256) {
        return poolBalance() / REWARD_DIVISOR;
    }

    /// @notice Target a solution has to meet right now (loosens while nobody solves).
    function currentTarget() public view returns (uint256) {
        uint256 shifts = (block.timestamp - lastSolveTime) / (4 * TARGET_TIME);
        uint256 t = baseTarget;
        for (uint256 i; i < shifts && t < MAX_TARGET; ++i) t <<= 1;
        return t > MAX_TARGET ? MAX_TARGET : t;
    }

    /// @notice Everything a miner needs in one call.
    function miningState()
        external
        view
        returns (bytes32 challenge_, uint256 target_, uint256 reward, uint256 solutions_, uint256 lastSolveTime_, uint256 pool)
    {
        pool = poolBalance();
        return (challenge, currentTarget(), pool / REWARD_DIVISOR, solutions, lastSolveTime, pool);
    }

    /// @notice Hash a miner's nonce exactly like `mine` does.
    function digestOf(address miner, uint256 nonce) public view returns (bytes32) {
        return keccak256(abi.encodePacked(challenge, miner, nonce));
    }

    /// @notice Submit a proof-of-work solution and receive the block reward in $VOZZ.
    function mine(uint256 nonce) external returns (uint256 reward) {
        reward = currentReward();
        if (reward == 0) revert PoolEmpty();

        bytes32 digest = digestOf(msg.sender, nonce);
        uint256 effective = currentTarget();
        if (uint256(digest) > effective) revert InvalidSolution();

        // Retarget: move ~1/8 of the way toward the observed solve time.
        uint256 elapsed = block.timestamp - lastSolveTime;
        if (elapsed > 8 * TARGET_TIME) elapsed = 8 * TARGET_TIME;
        uint256 next = (effective / (8 * TARGET_TIME)) * (7 * TARGET_TIME + elapsed);
        if (next == 0) next = 1;
        if (next > MAX_TARGET) next = MAX_TARGET;

        baseTarget = next;
        lastSolveTime = block.timestamp;
        unchecked { ++solutions; }
        totalPaid += reward;
        challenge = keccak256(abi.encodePacked(digest, blockhash(block.number - 1)));

        emit Mined(msg.sender, reward, solutions, challenge, next);
        token.safeTransfer(msg.sender, reward);
    }
}
