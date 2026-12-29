# AGENTS.md

This file provides guidance to AI coding agents when working with code in this repository.

## Project Overview

This is a LuCI web application for OpenWrt that provides a user-friendly interface to manage Mullvad WireGuard VPN server selection and monitor connection status. The package is architecture-independent and designed to run on any OpenWrt router.

## Architecture

### Component Structure

The application follows the standard OpenWrt/LuCI package structure:

1. **Frontend (JavaScript)**: `htdocs/luci-static/resources/view/mullvad/manager.js`
   - Single-page LuCI view using the LuCI JavaScript framework
   - Manages UI state, server selection, and status polling
   - Communicates with backend via shell script execution through `fs.exec_direct()`
   - Uses UCI for configuration management via LuCI's `uci` module

2. **Backend (Shell Scripts)**: `root/usr/bin/mullvad-*.sh`
   - `mullvad-fetch-servers.sh`: Fetches server list from Mullvad API and manages caching
   - `mullvad-apply-server.sh`: Updates UCI network configuration with new server details
   - `mullvad-get-status.sh`: Retrieves WireGuard connection status from `wg show`

3. **Configuration**:
   - UCI config: `/etc/config/mullvad` - App settings (cache, interface name)
   - Network config: `/etc/config/network` - WireGuard peer configuration (modified by apply script)

4. **LuCI Integration**:
   - Menu definition: `root/usr/share/luci/menu.d/luci-app-mullvad.json`
   - ACL permissions: `root/usr/share/rpcd/acl.d/luci-app-mullvad.json`

### Key Design Patterns

**Auto-detection Pattern**: The app automatically detects the WireGuard interface name if none is configured, by:
1. Searching for interfaces with `proto=wireguard` in `/etc/config/network`
2. Validating the interface has an associated peer section (`wireguard_<InterfaceName>`)
3. Using it only if there is exactly one match; otherwise the scripts report an error, because guessing could overwrite the wrong peer. The status contains all candidates in `interfaces`, and the view offers a selection
4. Saving the detected name to `/etc/config/mullvad` when a server is applied

The old shipped default `MullvadWG` counts as not configured if no such interface exists. This logic is implemented in `root/usr/lib/mullvad/common.sh` (`resolve_interface()`), which the scripts source.

**Caching**: `mullvad-fetch-servers.sh` keeps the server list in `/tmp/mullvad_servers.json` and reuses it while it is younger than `cache_ttl`. `--force` (button "Refresh Server List") and `cache_enabled=0` always download. The frontend has no cache logic of its own.

**Safe Configuration Changes**: The app stages UCI changes without immediately reloading the network. LuCI's save/apply mechanism handles the actual network reload, preventing partial configuration states.

**Saving Settings**: `saveSettings()` in the view validates the form with `m.parse()`, reads the values from `m.data` (never from the DOM) and commits only the `mullvad` config via the ubus call `uci commit`. The ACL grants this in the write section.

**Translations**: `htdocs/luci-static/resources/mullvad/i18n.js` contains all translations and picks the language of LuCI (`<html lang>`). The view shadows `_()` with its `translate()`. Script messages stay English; the view translates them with `translateMessage()`. When adding or changing a string in the view or a script message, update the German table as well.

**Status Polling**: Frontend polls status every 30 seconds using `getStatus()` → `mullvad-get-status.sh` → `wg show`.

**Script Execution Method**: The frontend uses `fs.exec_direct()` instead of `fs.exec()` to execute backend shell scripts:
- `fs.exec()` uses ubus RPC (`file.exec` method) which may not be available or may return "UnsupportedError" on some OpenWrt configurations
- `fs.exec_direct()` uses the CGI endpoint (`/cgi-bin/cgi-exec`) which has broader compatibility
- Return format: `fs.exec_direct()` returns a raw string (stdout), while `fs.exec()` returns `{code, stdout, stderr}`
- Error handling: `fs.exec_direct()` does **not** detect script failures (`cgi-exec` discards the exit code). Scripts therefore report their result as JSON on stdout (`error` on failure) and log to stderr; the frontend evaluates it via `execJSON()`
- Do not use `fs.read()` for the server list: rpcd rejects files of 256 KB or more with "Not supported". The fetch script prints the list to stdout instead
- **ACL Requirement**: To use `fs.exec_direct()`, the ACL must grant `"cgi-io": [ "exec" ]` permission in both read and write sections, plus individual script execution permissions under the `file` section. The read section may only execute scripts that change nothing on the router (status, server list); everything else belongs in the write section. Never grant `uci` access to `network`, it contains the WireGuard private key; scripts run as root and return what the UI needs

## Building and Testing

### Building Packages

**IMPORTANT**: The OpenWrt SDK can only be built on Linux. The SDK contains Linux-specific binaries and requires GNU tools. Building on macOS or Windows will fail with "cannot execute binary file" errors.

The GitHub Actions workflow (`.github/workflows/build-ipk.yml`) builds an `.ipk` (OpenWrt 24.10, opkg) and an `.apk` (OpenWrt 25.12, apk) on Ubuntu and publishes releases automatically on tag push.

**Package Structure**:
- The workflow places the package in `package/luci-app-mullvad/` directory
- The Makefile's `include` path is modified to use `$(TOPDIR)/feeds/luci/luci.mk`
- Build command: `make -j1 V=s package/luci-app-mullvad/compile`

**Triggering a Build**:
- Push a tag matching `v*` pattern (e.g., `v1.0.1`)
- Or manually trigger via GitHub Actions UI using workflow_dispatch

The SDK versions are defined in the build matrix of the workflow. To update one, change `openwrt`, `sdk` and `sha256` (both from the `sha256sums` file next to the SDK download).

### Manual Installation (Development)

```bash
# Copy files to router
scp -r luci-app-mullvad root@<router-ip>:/root/

# SSH into router and install
cd /root/luci-app-mullvad
cp -r root/* /
cp -r htdocs/* /www/
chmod +x /usr/bin/mullvad-*.sh
chmod 644 /usr/share/rpcd/acl.d/luci-app-mullvad.json
chmod 644 /usr/share/luci/menu.d/luci-app-mullvad.json
chmod 644 /etc/config/mullvad
chmod 644 /www/luci-static/resources/view/mullvad/manager.js
chmod 755 /www/luci-static/resources/view/mullvad

# Initialize and restart services
uci commit mullvad
/etc/init.d/rpcd restart
/etc/init.d/uhttpd restart
```

### Testing Backend Scripts

```bash
# Test server fetch
/usr/bin/mullvad-fetch-servers.sh --force | head -c 300

# Test status retrieval
/usr/bin/mullvad-get-status.sh

# Test server application (requires valid server data)
/usr/bin/mullvad-apply-server.sh <hostname> <pubkey> <ip> <port>

# Verify UCI changes
uci show network | grep wireguard
uci show mullvad
```

## Dependencies

**Required packages** (specified in `Makefile`):
- `luci-base` - LuCI core framework
- `luci-proto-wireguard` - WireGuard protocol support in LuCI
- `wireguard-tools` - WireGuard CLI tools (`wg` command)
- `curl` - HTTP client for API calls
- `jsonfilter` - JSON parsing in shell scripts

## Key Files and Their Purposes

- `Makefile`: OpenWrt package build definition (follows OpenWrt buildroot conventions)
- `root/etc/config/mullvad`: UCI configuration template with default values
- `htdocs/luci-static/resources/view/mullvad/manager.js`: Main UI view (LuCI JS framework)
- `htdocs/luci-static/resources/mullvad/i18n.js`: German translations of view and script messages
- `root/usr/bin/mullvad-fetch-servers.sh`: API client for Mullvad relay list
- `root/usr/bin/mullvad-apply-server.sh`: UCI network configuration updater
- `root/usr/bin/mullvad-get-status.sh`: WireGuard status parser
- `root/usr/lib/mullvad/common.sh`: Shared shell helpers (interface and peer lookup, JSON escaping)
- `.github/workflows/build-ipk.yml`: CI/CD for building the `.ipk` and `.apk` packages

## API Integration

**Mullvad Relay API**: `https://api.mullvad.net/app/v1/relays`
- Returns JSON with all Mullvad relay servers
- Structure: `{ wireguard: { relays: [...] }, locations: {...} }`
- Filters: Only servers with `active: true` and `include_in_country: true` are shown
- Server properties used: `hostname`, `public_key`, `ipv4_addr_in`, `location`, `owned`, `provider`

## UCI Configuration Schema

```
config settings 'config'
    option cache_enabled '1'                   # Enable/disable local caching
    option cache_ttl '86400'                   # Cache TTL in seconds (default: 24h)
    option wireguard_interface ''              # WireGuard interface name (empty: auto-detect)
```

## Network Configuration Updates

When switching servers, the app looks for a peer of the interface with the server's public key (or its description, if the key has changed) and updates it. If there is none, it adds a new peer and copies `allowed_ips`, `route_allowed_ips` and `persistent_keepalive` from the active peer. All other peers are set to `disabled '1'`:

```
config wireguard_<InterfaceName>
    option description 'Mullvad VPN Server: <hostname>'
    option public_key '<server_public_key>'
    option endpoint_host '<server_ip>'
    option endpoint_port '51820'
    option disabled '0'
```

The peer section name pattern is `wireguard_<InterfaceName>` where `<InterfaceName>` is the UCI network interface name.

## Common Pitfalls

1. **Cannot Build on macOS/Windows**: The OpenWrt SDK only works on Linux. Attempting to build on macOS will fail with "cannot execute binary file" and "ld-linux-x86-64.so.2" errors. Always use Linux (or GitHub Actions with ubuntu-latest) for builds.

2. **Package Location in Build**: The GitHub Actions workflow places the package in `package/luci-app-mullvad/` and modifies the Makefile's include path to use `$(TOPDIR)/feeds/luci/luci.mk`. This is different from the traditional feeds directory structure but works for SDK builds.

3. **Missing .config File**: The SDK requires a `.config` file before building. Always run `make defconfig` before compiling packages. Without this, the build will try to run `menuconfig` and fail with "Error opening terminal: unknown." in CI environments.

4. **GitHub Actions SDK**: The SDK filename contains the GCC version, so it changes between OpenWrt releases. Always copy it together with its checksum from `sha256sums`.

5. **Interface Name Assumptions**: Never hardcode `MullvadWG` - always use the configured/detected interface name from `mullvad.config.wireguard_interface`.

6. **No Large Data in UCI**: Do not store the server list in UCI. A single command line argument is limited to 128 KB, and writes to `/etc/config` wear out the flash.

7. **Shell Script Permissions**: All shell scripts must be executable in git (`git update-index --chmod=+x`), because the package keeps the file modes. The workflow checks this. ACL and menu JSON files must NOT be executable (644).

8. **Service Restart Order**: Always restart `rpcd` before `uhttpd` when updating ACL or menu files.

## Branches

- `release`: default branch of this fork; releases are tagged here
- `stage`: collects finished work before it goes to `release`. Create `fix/*` and feature branches from `stage`
- `main`: mirror of `linakis/luci-app-mullvad`. Never commit to it, only fast-forward it to `upstream/main` and merge it into `stage`

## Release Process

1. **Update version**: Update `PKG_VERSION` in `Makefile`
2. **Update version references**: `VERSION` in `install.sh`, file names and version history in `README.md`
3. **Commit changes**: Create a clean commit with the changes
4. **Tag release**: Merge `stage` into `release`, then create an annotated tag (e.g., `git tag -a v1.0.1 -m "Release v1.0.1"`)
5. **Push tag**: Push the tag to GitHub (`git push origin v1.0.1`)
6. **Automatic build**: GitHub Actions will automatically build and create a release with both packages attached

## Commit Message Guidelines

- Use conventional commit format when appropriate
- Keep commit messages clear and descriptive
- Do not include AI authorship trailers unless specifically requested by the user

## Agent skills

### Issue tracker

Issues and specs are tracked as GitHub issues in the fork `KnightCraftDev/luci-app-mullvad`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels are used unchanged. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
