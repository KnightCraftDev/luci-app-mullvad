#!/bin/sh
# Mullvad Server List Fetcher
# Fetches the relay list from the Mullvad API, caches it and prints it to stdout.
#
# cgi-exec discards exit codes, so failures are also reported on stdout as
# {"error": "..."}. Log messages go to stderr.

API_URL="https://api.mullvad.net/app/v1/relays"
CACHE_FILE="/tmp/mullvad_servers.json"
UCI_CONFIG="mullvad"
TMP_FILE="${CACHE_FILE}.$$"

trap 'rm -f "$TMP_FILE"' EXIT

fail() {
    echo "ERROR: $1" >&2
    printf '{"error": "%s"}\n' "$1"
    exit 1
}

echo "Fetching server list from Mullvad API..." >&2
curl -sf --max-time 30 -o "$TMP_FILE" "$API_URL"
CURL_EXIT=$?
[ $CURL_EXIT -eq 0 ] || fail "Download failed (curl exit code $CURL_EXIT)"

# Make sure we got a complete relay list before replacing the cached one
FIRST_RELAY=$(jsonfilter -i "$TMP_FILE" -e '@.wireguard.relays[0].hostname' 2>/dev/null)
[ -n "$FIRST_RELAY" ] || fail "Invalid response from Mullvad API"

mv "$TMP_FILE" "$CACHE_FILE" || fail "Could not write $CACHE_FILE"
echo "Server list saved to $CACHE_FILE" >&2

# Update UCI cache if enabled
if [ "$(uci -q get ${UCI_CONFIG}.config.cache_enabled)" = "1" ]; then
    # Store compressed JSON in UCI (single line, no extra whitespace)
    COMPRESSED=$(tr -d '\n' < "$CACHE_FILE" | tr -s ' ')
    if uci -q set ${UCI_CONFIG}.servers.data="$COMPRESSED" 2>/dev/null; then
        NOW=$(date +%s)
        uci -q set ${UCI_CONFIG}.servers.timestamp="$NOW"
        uci -q set ${UCI_CONFIG}.config.last_fetch="$NOW"
        uci -q commit ${UCI_CONFIG}
    else
        echo "WARNING: Failed to update UCI cache (continuing anyway)" >&2
    fi
fi >/dev/null

cat "$CACHE_FILE"
