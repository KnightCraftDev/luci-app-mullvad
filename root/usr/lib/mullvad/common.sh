# Shared helpers for the mullvad-*.sh scripts (sourced, not executed)

# Interface name that versions up to 1.0.1 shipped in /etc/config/mullvad
LEGACY_DEFAULT_INTERFACE="MullvadWG"

escape_json() {
    printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'
}

is_wireguard_interface() {
    [ "$(uci -q get "network.$1.proto")" = "wireguard" ]
}

# Print all peer sections of an interface, one per line, e.g. "@wireguard_wg0[0]".
# The section type has to match exactly, wg0 must not match wireguard_wg0x.
list_peers() {
    uci -q show network | awk -F= -v type="wireguard_$1" \
        '$2 == type { sub(/^network\./, "", $1); print $1 }'
}

is_peer_disabled() {
    case "$(uci -q get "network.$1.disabled")" in
        1|on|true|yes|enabled) return 0 ;;
    esac
    return 1
}

# Print the active peer section of an interface: the first one that is not
# disabled, or the first one if all are disabled
find_peer_section() {
    local peer first=""
    for peer in $(list_peers "$1"); do
        [ -n "$first" ] || first="$peer"
        is_peer_disabled "$peer" && continue
        echo "$peer"
        return
    done
    [ -z "$first" ] || echo "$first"
}

# Print the first peer section of interface $1 whose option $2 has the value $3
find_peer_by_option() {
    local peer
    for peer in $(list_peers "$1"); do
        if [ "$(uci -q get "network.${peer}.$2")" = "$3" ]; then
            echo "$peer"
            return
        fi
    done
}

# Print the names of all WireGuard interfaces that have a peer, one per line
list_interfaces() {
    local iface
    for iface in $(uci -q show network | sed -n "s/^network\.\([^.]*\)\.proto='wireguard'$/\1/p"); do
        [ -n "$(find_peer_section "$iface")" ] && echo "$iface"
    done
}

# Set WG_INTERFACE to the configured or auto-detected interface.
# On failure, return 1 and set WG_ERROR.
resolve_interface() {
    WG_ERROR=""
    WG_INTERFACE=$(uci -q get mullvad.config.wireguard_interface)

    if [ -n "$WG_INTERFACE" ]; then
        is_wireguard_interface "$WG_INTERFACE" && return 0

        # Only the old shipped default may be replaced, not a user's choice
        if [ "$WG_INTERFACE" != "$LEGACY_DEFAULT_INTERFACE" ]; then
            WG_ERROR="Configured WireGuard interface $WG_INTERFACE does not exist"
            return 1
        fi
    fi

    local found
    found=$(list_interfaces | tr '\n' ' ')
    found="${found% }"

    case "$found" in
        "")
            WG_INTERFACE=""
            WG_ERROR="No WireGuard interface with a peer found"
            return 1
            ;;
        *" "*)
            # Do not guess, switching servers changes the peers
            WG_INTERFACE=""
            WG_ERROR="Several WireGuard interfaces found ($found), please select one"
            return 1
            ;;
    esac

    WG_INTERFACE="$found"
}
