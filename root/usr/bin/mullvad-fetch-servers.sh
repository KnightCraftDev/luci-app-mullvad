#!/bin/sh
# Mullvad Server List Fetcher
# Prints the relay list from the Mullvad API to stdout. The list is cached in
# /tmp and only downloaded again if it is older than cache_ttl.
# Usage: mullvad-fetch-servers.sh [--force]   (--force: ignore the cached list)
#
# cgi-exec discards exit codes, so failures are also reported on stdout as
# {"error": "..."}. Log messages go to stderr.

API_URL="https://api.mullvad.net/app/v1/relays"
CACHE_FILE="/tmp/mullvad_servers.json"
TMP_FILE="${CACHE_FILE}.$$"

trap 'rm -f "$TMP_FILE"' EXIT

fail() {
    echo "ERROR: $1" >&2
    printf '{"error": "%s"}\n' "$1"
    exit 1
}

CACHE_ENABLED=$(uci -q get mullvad.config.cache_enabled)
CACHE_TTL=$(uci -q get mullvad.config.cache_ttl)
case "$CACHE_TTL" in
    ""|*[!0-9]*) CACHE_TTL=86400 ;;
esac

if [ "$CACHE_ENABLED" != "0" ] && [ "$1" != "--force" ] && [ -s "$CACHE_FILE" ]; then
    CACHE_AGE=$(($(date +%s) - $(date -r "$CACHE_FILE" +%s)))
    if [ "$CACHE_AGE" -ge 0 ] && [ "$CACHE_AGE" -lt "$CACHE_TTL" ]; then
        echo "Using cached server list ($CACHE_AGE seconds old)" >&2
        cat "$CACHE_FILE"
        exit 0
    fi
fi

echo "Fetching server list from Mullvad API..." >&2
curl -sf --max-time 30 -o "$TMP_FILE" "$API_URL"
CURL_EXIT=$?
[ $CURL_EXIT -eq 0 ] || fail "Download failed (curl exit code $CURL_EXIT)"

# Make sure we got a complete relay list before replacing the cached one
FIRST_RELAY=$(jsonfilter -i "$TMP_FILE" -e '@.wireguard.relays[0].hostname' 2>/dev/null)
[ -n "$FIRST_RELAY" ] || fail "Invalid response from Mullvad API"

if [ "$CACHE_ENABLED" = "0" ]; then
    rm -f "$CACHE_FILE"
    cat "$TMP_FILE"
else
    mv "$TMP_FILE" "$CACHE_FILE" || fail "Could not write $CACHE_FILE"
    cat "$CACHE_FILE"
fi
