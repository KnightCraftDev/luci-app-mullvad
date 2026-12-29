# Shared helpers for the mullvad-*.sh scripts (sourced, not executed)

# Interface name that versions up to 1.0.1 shipped in /etc/config/mullvad
LEGACY_DEFAULT_INTERFACE="MullvadWG"

escape_json() {
    printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'
}

is_wireguard_interface() {
    [ "$(uci -q get "network.$1.proto")" = "wireguard" ]
}

# Print the first peer section of an interface, e.g. "@wireguard_wg0[0]".
# The section type has to match exactly, wg0 must not match wireguard_wg0x.
find_peer_section() {
    uci -q show network | awk -F= -v type="wireguard_$1" \
        '$2 == type { sub(/^network\./, "", $1); print $1; exit }'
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

    local iface found=""
    for iface in $(uci -q show network | sed -n "s/^network\.\([^.]*\)\.proto='wireguard'$/\1/p"); do
        [ -n "$(find_peer_section "$iface")" ] && found="$found $iface"
    done
    found="${found# }"

    case "$found" in
        "")
            WG_INTERFACE=""
            WG_ERROR="No WireGuard interface with a peer found"
            return 1
            ;;
        *" "*)
            # Do not guess, switching servers overwrites the peer
            WG_INTERFACE=""
            WG_ERROR="Several WireGuard interfaces found ($found), set mullvad.config.wireguard_interface"
            return 1
            ;;
    esac

    WG_INTERFACE="$found"
}
