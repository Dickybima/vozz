// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Test stand-in for the Montra-launched $VOZZ: a plain 18-decimal ERC-20 with a
///         fixed supply minted once to the deployer. Used by tests and local runs only.
contract MockVozz is ERC20 {
    constructor(uint256 supply) ERC20("VOZZ", "VOZZ") {
        _mint(msg.sender, supply);
    }
}
