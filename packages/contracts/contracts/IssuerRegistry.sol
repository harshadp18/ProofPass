// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControlDefaultAdminRules} from "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";

contract IssuerRegistry is AccessControlDefaultAdminRules {
    enum KeyState { NONE, ACTIVE, RETIRED, COMPROMISED }

    struct Issuer {
        address controller;
        string metadataUri;
        bool active;
        bool exists;
        uint64 registeredAt;
    }

    struct KeyRecord {
        KeyState state;
        uint64 addedAt;
        uint64 retiredAt;
    }

    struct StatusAnchor {
        bytes32 digest;
        uint64 version;
        uint64 updatedAt;
    }

    mapping(bytes32 => Issuer) private _issuers;
    mapping(bytes32 => mapping(bytes32 => KeyRecord)) private _keys;
    mapping(bytes32 => mapping(bytes32 => StatusAnchor)) private _anchors;

    event IssuerRegistered(bytes32 indexed issuerIdHash, address indexed controller, string metadataUri, bytes32 initialKey);
    event IssuerActiveChanged(bytes32 indexed issuerIdHash, bool active);
    event IssuerControllerChanged(bytes32 indexed issuerIdHash, address indexed controller);
    event KeyAdded(bytes32 indexed issuerIdHash, bytes32 indexed thumbprint);
    event KeyRetired(bytes32 indexed issuerIdHash, bytes32 indexed thumbprint, uint64 retiredAt);
    event KeyCompromised(bytes32 indexed issuerIdHash, bytes32 indexed thumbprint);
    event StatusAnchorUpdated(bytes32 indexed issuerIdHash, bytes32 indexed listIdHash, bytes32 digest, uint64 version);

    error IssuerAlreadyExists();
    error IssuerNotFound();
    error NotIssuerControllerOrAdmin();
    error NotIssuerController();
    error InvalidAddress();
    error EmptyMetadataUri();
    error KeyAlreadyExists();
    error KeyNotActive();
    error KeyNotFound();
    error VersionNotIncreasing();
    error IssuerInactive();
    error ZeroValue();
    error KeyAlreadyCompromised();

    constructor(uint48 initialDelay, address initialAdmin)
        AccessControlDefaultAdminRules(initialDelay, initialAdmin) {}

    modifier issuerExists(bytes32 id) {
        if (!_issuers[id].exists) revert IssuerNotFound();
        _;
    }

    modifier onlyControllerOrAdmin(bytes32 id) {
        if (msg.sender != _issuers[id].controller && !hasRole(DEFAULT_ADMIN_ROLE, msg.sender)) {
            revert NotIssuerControllerOrAdmin();
        }
        _;
    }

    function registerIssuer(bytes32 id, address controller, string calldata metadataUri, bytes32 initialKey)
        external onlyRole(DEFAULT_ADMIN_ROLE)
    {
        if (id == bytes32(0) || initialKey == bytes32(0)) revert ZeroValue();
        if (_issuers[id].exists) revert IssuerAlreadyExists();
        if (controller == address(0)) revert InvalidAddress();
        if (bytes(metadataUri).length == 0) revert EmptyMetadataUri();
        _issuers[id] = Issuer(controller, metadataUri, true, true, uint64(block.timestamp));
        _keys[id][initialKey] = KeyRecord(KeyState.ACTIVE, uint64(block.timestamp), 0);
        emit IssuerRegistered(id, controller, metadataUri, initialKey);
        emit KeyAdded(id, initialKey);
    }

    function setIssuerActive(bytes32 id, bool active) external onlyRole(DEFAULT_ADMIN_ROLE) issuerExists(id) {
        _issuers[id].active = active;
        emit IssuerActiveChanged(id, active);
    }

    function setIssuerController(bytes32 id, address controller) external onlyRole(DEFAULT_ADMIN_ROLE) issuerExists(id) {
        if (controller == address(0)) revert InvalidAddress();
        _issuers[id].controller = controller;
        emit IssuerControllerChanged(id, controller);
    }

    function addKey(bytes32 id, bytes32 thumbprint) external issuerExists(id) onlyControllerOrAdmin(id) {
        if (thumbprint == bytes32(0)) revert ZeroValue();
        if (!_issuers[id].active) revert IssuerInactive();
        if (_keys[id][thumbprint].state != KeyState.NONE) revert KeyAlreadyExists();
        _keys[id][thumbprint] = KeyRecord(KeyState.ACTIVE, uint64(block.timestamp), 0);
        emit KeyAdded(id, thumbprint);
    }

    function retireKey(bytes32 id, bytes32 thumbprint) external issuerExists(id) onlyControllerOrAdmin(id) {
        KeyRecord storage k = _keys[id][thumbprint];
        if (k.state != KeyState.ACTIVE) revert KeyNotActive();
        k.state = KeyState.RETIRED;
        k.retiredAt = uint64(block.timestamp);
        emit KeyRetired(id, thumbprint, k.retiredAt);
    }

    function markKeyCompromised(bytes32 id, bytes32 thumbprint) external issuerExists(id) onlyControllerOrAdmin(id) {
        KeyRecord storage k = _keys[id][thumbprint];
        if (k.state == KeyState.NONE) revert KeyNotFound();
        if (k.state == KeyState.COMPROMISED) revert KeyAlreadyCompromised();
        k.state = KeyState.COMPROMISED;
        emit KeyCompromised(id, thumbprint);
    }

    function setStatusAnchor(bytes32 id, bytes32 listIdHash, bytes32 digest, uint64 version) external issuerExists(id) {
        if (msg.sender != _issuers[id].controller) revert NotIssuerController();
        if (listIdHash == bytes32(0) || digest == bytes32(0)) revert ZeroValue();
        if (!_issuers[id].active) revert IssuerInactive();
        StatusAnchor storage a = _anchors[id][listIdHash];
        if (version <= a.version) revert VersionNotIncreasing();
        a.digest = digest;
        a.version = version;
        a.updatedAt = uint64(block.timestamp);
        emit StatusAnchorUpdated(id, listIdHash, digest, version);
    }

    function getIssuer(bytes32 id) external view returns (Issuer memory) { return _issuers[id]; }
    function getKey(bytes32 id, bytes32 thumbprint) external view returns (KeyRecord memory) { return _keys[id][thumbprint]; }
    function getStatusAnchor(bytes32 id, bytes32 listIdHash) external view returns (StatusAnchor memory) { return _anchors[id][listIdHash]; }
}
