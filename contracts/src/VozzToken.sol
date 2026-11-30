// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title  VOZZ — proof-of-work mineable token on Elysium
/// @notice Every $VOZZ is mined. There is no owner, no premine and no admin key.
///
///         To mine, find a `nonce` such that
///             uint256(keccak256(abi.encodePacked(challenge, msg.sender, nonce))) <= currentTarget()
///         and call `mint(nonce)`. The miner's address is part of the hash, so a solution
///         seen in the mempool is worthless to anyone else.
///
///         - Reward starts at 50 VOZZ and halves every 210,000 solutions (max 21,000,000 VOZZ).
///         - Difficulty retargets after every solution toward one solution per TARGET_TIME.
///         - If nobody solves for a while the target loosens (difficulty halves every
///           4 x TARGET_TIME of silence), so mining can never get stuck.
///         - Each solution replaces the challenge, so everyone starts the next round fresh.
contract VozzToken is ERC20 {
    uint256 public constant MAX_SUPPLY = 21_000_000 ether;
    uint256 public constant INITIAL_REWARD = 50 ether;
    uint256 public constant HALVING_INTERVAL = 210_000; // solutions per era
    uint256 public constant TARGET_TIME = 60; // seconds per solution
    uint256 public constant MAX_TARGET = 2 ** 240; // easiest allowed difficulty

    bytes32 public challenge;
    uint256 public baseTarget; // difficulty target before idle easing
    uint256 public lastSolveTime;
    uint256 public solutions;

    event Mined(address indexed miner, uint256 reward, uint256 indexed solution, bytes32 newChallenge, uint256 newTarget);

    error InvalidSolution();
    error MiningFinished();
    error BadTarget();

    constructor(uint256 initialTarget) ERC20("VOZZ", "VOZZ") {
        if (initialTarget == 0 || initialTarget > MAX_TARGET) revert BadTarget();
        baseTarget = initialTarget;
        lastSolveTime = block.timestamp;
        challenge = keccak256(abi.encodePacked(address(this), block.chainid, blockhash(block.number - 1)));
    }

    /// @notice Target a solution has to meet right now (loosens while nobody solves).
    function currentTarget() public view returns (uint256) {
        uint256 shifts = (block.timestamp - lastSolveTime) / (4 * TARGET_TIME);
        uint256 t = baseTarget;
        for (uint256 i; i < shifts && t < MAX_TARGET; ++i) t <<= 1;
        return t > MAX_TARGET ? MAX_TARGET : t;
    }

    /// @notice Reward for the next solution (0 once the supply cap is reached).
    function currentReward() public view returns (uint256) {
        uint256 era = solutions / HALVING_INTERVAL;
        if (era >= 64) return 0;
        uint256 reward = INITIAL_REWARD >> era;
        uint256 left = MAX_SUPPLY - totalSupply();
        return reward < left ? reward : left;
    }

    /// @notice Everything a miner needs in one call.
    function miningState()
        external
        view
        returns (bytes32 challenge_, uint256 target_, uint256 reward, uint256 solutions_, uint256 lastSolveTime_, uint256 supply)
    {
        return (challenge, currentTarget(), currentReward(), solutions, lastSolveTime, totalSupply());
    }

    /// @notice Hash a miner's nonce exactly like `mint` does.
    function digestOf(address miner, uint256 nonce) public view returns (bytes32) {
        return keccak256(abi.encodePacked(challenge, miner, nonce));
    }

    /// @notice Submit a proof-of-work solution and receive the block reward.
    function mint(uint256 nonce) external returns (uint256 reward) {
        reward = currentReward();
        if (reward == 0) revert MiningFinished();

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
        challenge = keccak256(abi.encodePacked(digest, blockhash(block.number - 1)));

        _mint(msg.sender, reward);
        emit Mined(msg.sender, reward, solutions, challenge, next);
    }
}
