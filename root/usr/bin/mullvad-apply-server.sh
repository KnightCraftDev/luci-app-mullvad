#!/bin/sh
# Mullvad Server Configuration Applier
# Adds the server as WireGuard peer or updates the existing peer, and disables
# all other peers of the interface
# Usage: mullvad-apply-server.sh <hostname> <public_key> <endpoint_ip> <endpoint_port>
#
# cgi-exec discards exit codes, so the result is printed to stdout as JSON:
#   {"success": true, "interface": "..."} or {"success": false, "error": "..."}
# Log messages go to stderr.

# Keep the original stdout for the JSON result, send everything else to stderr
exec 3>&1 1>&2

. /usr/lib/mullvad/common.sh

MODIFIED=""

fail() {
    echo "ERROR: $1"
    # Do not leave half of the changes staged
    [ -z "$MODIFIED" ] || uci -q revert network
    printf '{"success": false, "error": "%s"}\n' "$(escape_json "$1")" >&3
    exit 1
}

# Validate arguments
if [ $# -ne 4 ]; then
    echo "Usage: $0 <hostname> <public_key> <endpoint_ip> <endpoint_port>"
    echo "Example: $0 us-nyc-wg-301 abc123... 192.0.2.1 51820"
    fail "Invalid number of arguments"
fi

HOSTNAME="$1"
PUBLIC_KEY="$2"
ENDPOINT_IP="$3"
ENDPOINT_PORT="$4"

# Input validation
if [ -z "$HOSTNAME" ] || [ -z "$PUBLIC_KEY" ] || [ -z "$ENDPOINT_IP" ] || [ -z "$ENDPOINT_PORT" ]; then
    fail "All parameters must be non-empty"
fi

# Validate endpoint port is numeric
if ! echo "$ENDPOINT_PORT" | grep -qE '^[0-9]+$'; then
    fail "Endpoint port must be numeric"
fi

# Validate endpoint port range
if [ "$ENDPOINT_PORT" -lt 1 ] || [ "$ENDPOINT_PORT" -gt 65535 ]; then
    fail "Endpoint port must be between 1 and 65535"
fi

# Validate IP address format (basic check)
if ! echo "$ENDPOINT_IP" | grep -qE '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$'; then
    fail "Invalid IP address format"
fi

# Validate public key format (base64, typically 44 characters for WireGuard)
if ! echo "$PUBLIC_KEY" | grep -qE '^[A-Za-z0-9+/]+=*$'; then
    fail "Invalid public key format (must be base64)"
fi

# Get the configured or auto-detected WireGuard interface
resolve_interface || fail "$WG_ERROR"
echo "Using interface: $WG_INTERFACE"

ACTIVE_PEER=$(find_peer_section "$WG_INTERFACE")
[ -n "$ACTIVE_PEER" ] || fail "Could not find WireGuard peer section for interface $WG_INTERFACE"

DESCRIPTION="Mullvad VPN Server: $HOSTNAME"

set_option() {
    uci set "network.${PEER}.$1=$2" || fail "Failed to set $1"
}

# Reuse the peer of this server. Its public key may have changed, so also look
# for the description.
PEER=$(find_peer_by_option "$WG_INTERFACE" public_key "$PUBLIC_KEY")
[ -n "$PEER" ] || PEER=$(find_peer_by_option "$WG_INTERFACE" description "$DESCRIPTION")

MODIFIED=1
if [ -n "$PEER" ]; then
    echo "Updating peer: network.$PEER"
else
    # Take over the routing options of the active peer. Its preshared key is
    # only valid for its own server.
    PEER=$(uci add network "wireguard_${WG_INTERFACE}") || fail "Failed to add peer"
    echo "Adding peer: network.$PEER"
    for option in route_allowed_ips persistent_keepalive; do
        value=$(uci -q get "network.${ACTIVE_PEER}.${option}")
        [ -z "$value" ] || set_option "$option" "$value"
    done
    for ip in $(uci -q get "network.${ACTIVE_PEER}.allowed_ips"); do
        uci add_list "network.${PEER}.allowed_ips=$ip" || fail "Failed to set allowed_ips"
    done
fi

if [ -z "$(uci -q get "network.${PEER}.allowed_ips")" ]; then
    for ip in 0.0.0.0/0 ::/0; do
        uci add_list "network.${PEER}.allowed_ips=$ip" || fail "Failed to set allowed_ips"
    done
fi

set_option description "$DESCRIPTION"
set_option public_key "$PUBLIC_KEY"
set_option endpoint_host "$ENDPOINT_IP"
set_option endpoint_port "$ENDPOINT_PORT"

# Enable only this peer
for other in $(list_peers "$WG_INTERFACE"); do
    uci set "network.${other}.disabled=1" || fail "Failed to disable peer $other"
done
set_option disabled 0

echo "Committing changes to UCI..."
uci commit network || fail "Failed to commit UCI changes"

# Remember an auto-detected interface
if [ "$(uci -q get mullvad.config.wireguard_interface)" != "$WG_INTERFACE" ]; then
    uci -q set mullvad.config.wireguard_interface="$WG_INTERFACE" && uci -q commit mullvad
fi

echo "OK: Configuration updated successfully"
echo "NOTE: Changes committed to UCI but not yet applied"
echo "      Use LuCI 'Apply' button or run '/etc/init.d/network reload' to apply changes"
printf '{"success": true, "interface": "%s"}\n' "$(escape_json "$WG_INTERFACE")" >&3
exit 0
