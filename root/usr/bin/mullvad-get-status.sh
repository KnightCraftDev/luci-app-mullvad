#!/bin/sh
# Mullvad WireGuard Status Checker
# Returns JSON with current connection status, endpoint, handshake, and transfer stats

. /usr/lib/mullvad/common.sh

CURRENT_HOST="N/A"
CURRENT_DESC="Not configured"

# Print all selectable interfaces with their current server as JSON array
interfaces_json() {
    local iface peer server sep=""
    printf '['
    for iface in $(list_interfaces); do
        peer=$(find_peer_section "$iface")
        server=$(uci -q get "network.${peer}.description")
        [ -n "$server" ] || server=$(uci -q get "network.${peer}.endpoint_host")
        printf '%s{"name": "%s", "server": "%s"}' "$sep" "$iface" "$(escape_json "$server")"
        sep=", "
    done
    printf ']'
}

# Print a "not connected" status with an error message and exit
fail() {
    cat <<EOF
{
    "connected": false,
    "interface": "$(escape_json "$WG_INTERFACE")",
    "interfaces": $(interfaces_json),
    "error": "$(escape_json "$1")",
    "endpoint": "N/A",
    "current_host": "$(escape_json "$CURRENT_HOST")",
    "current_server": "$(escape_json "$CURRENT_DESC")",
    "latest_handshake": "Never",
    "transfer_rx": "0 B",
    "transfer_tx": "0 B"
}
EOF
    exit 0
}

# Get the configured or auto-detected WireGuard interface
resolve_interface || fail "$WG_ERROR"

# Find the active peer of this interface
PEER_SECTION=$(find_peer_section "$WG_INTERFACE")

# Get current server info from UCI
if [ -n "$PEER_SECTION" ] && ! is_peer_disabled "$PEER_SECTION"; then
    CURRENT_HOST=$(uci -q get "network.${PEER_SECTION}.endpoint_host" 2>/dev/null)
    CURRENT_DESC=$(uci -q get "network.${PEER_SECTION}.description" 2>/dev/null)
    [ -z "$CURRENT_HOST" ] && CURRENT_HOST="N/A"
    [ -z "$CURRENT_DESC" ] && CURRENT_DESC="Mullvad VPN Server"
fi

# Get WireGuard status
WG_STATUS=$(wg show "$WG_INTERFACE" 2>/dev/null)

[ -n "$WG_STATUS" ] || fail "WireGuard interface $WG_INTERFACE is not running"

# Parse WireGuard output
ENDPOINT=$(echo "$WG_STATUS" | grep "endpoint:" | awk '{print $2}' | head -1)
LATEST_HANDSHAKE=$(echo "$WG_STATUS" | grep "latest handshake:" | sed 's/.*latest handshake: //' | head -1)
TRANSFER_RX=$(echo "$WG_STATUS" | grep "transfer:" | awk '{print $2, $3}' | head -1)
TRANSFER_TX=$(echo "$WG_STATUS" | grep "transfer:" | awk '{print $5, $6}' | head -1)

# Set defaults if empty
[ -z "$ENDPOINT" ] && ENDPOINT="N/A"
[ -z "$LATEST_HANDSHAKE" ] && LATEST_HANDSHAKE="Never"
[ -z "$TRANSFER_RX" ] && TRANSFER_RX="0 B"
[ -z "$TRANSFER_TX" ] && TRANSFER_TX="0 B"

# WireGuard renews the handshake every 2 minutes while there is traffic and
# drops the session after 3 minutes. An idle tunnel without persistent keepalive
# therefore counts as disconnected, too.
# The timestamp is 0 if there was no handshake yet.
CONNECTED="false"
HANDSHAKE_TIME=$(wg show "$WG_INTERFACE" latest-handshakes 2>/dev/null | awk 'NR == 1 { print $2 }')
HANDSHAKE_AGE=$(($(date +%s) - ${HANDSHAKE_TIME:-0}))
if [ "$HANDSHAKE_AGE" -ge 0 ] && [ "$HANDSHAKE_AGE" -le 180 ]; then
    CONNECTED="true"
fi

# Escape special characters for JSON
ENDPOINT=$(escape_json "$ENDPOINT")
CURRENT_HOST=$(escape_json "$CURRENT_HOST")
CURRENT_DESC=$(escape_json "$CURRENT_DESC")
LATEST_HANDSHAKE=$(escape_json "$LATEST_HANDSHAKE")
TRANSFER_RX=$(escape_json "$TRANSFER_RX")
TRANSFER_TX=$(escape_json "$TRANSFER_TX")

# Output JSON
cat <<EOF
{
    "connected": $CONNECTED,
    "interface": "$(escape_json "$WG_INTERFACE")",
    "interfaces": $(interfaces_json),
    "endpoint": "$ENDPOINT",
    "current_host": "$CURRENT_HOST",
    "current_server": "$CURRENT_DESC",
    "latest_handshake": "$LATEST_HANDSHAKE",
    "transfer_rx": "$TRANSFER_RX",
    "transfer_tx": "$TRANSFER_TX"
}
EOF

exit 0
