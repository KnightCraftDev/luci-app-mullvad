include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-mullvad
PKG_VERSION:=1.0.2
PKG_RELEASE:=1

PKG_LICENSE:=MIT
PKG_MAINTAINER:=Nikos Linakis <nlinakis@gmail.com>

LUCI_TITLE:=Mullvad WireGuard Server Manager
LUCI_DESCRIPTION:=LuCI web interface for managing Mullvad WireGuard VPN servers
LUCI_DEPENDS:=+luci-base +luci-proto-wireguard +wireguard-tools +curl +jsonfilter
LUCI_PKGARCH:=all
# jsmin is not part of the SDK and would leave an empty manager.js.o behind
LUCI_MINIFY_JS:=0

define Package/$(PKG_NAME)/conffiles
/etc/config/mullvad
endef

include ../../luci.mk

# call BuildPackage - OpenWrt buildroot signature
