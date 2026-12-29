'use strict';
'require view';
'require form';
'require fs';
'require ui';
'require uci';
'require rpc';
'require mullvad.i18n as i18n';

// Use the bundled translations, falls back to those of LuCI
var _ = i18n.translate;

var callUciCommit = rpc.declare({
	object: 'uci',
	method: 'commit',
	params: [ 'config' ],
	reject: true
});

// Users with read-only access can view the status but not change anything
var isReadonlyView = !L.hasViewPermission() || null;

// Lower case without diacritics, so "dusseldorf" also finds "Düsseldorf"
var normalize = function(text) {
	return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
};

return view.extend({
	statusPollTimer: null,
	currentServerData: null,
	wgInterface: null,

	load: function() {
		var self = this;
		return Promise.all([
			uci.load('mullvad'),
			this.getStatus()
		]).then(function(results) {
			return self.getServerList().then(function(servers) {
				return [results[1], servers];
			});
		});
	},

	getStatus: function() {
		return fs.exec_direct('/usr/bin/mullvad-get-status.sh', [])
			.then(function(res) {
				try {
					return JSON.parse(res || '{}');
				} catch(e) {
					return {
						connected: false,
						error: 'Failed to parse status'
					};
				}
			})
			.catch(function(err) {
				return {
					connected: false,
					error: 'Failed to get status: ' + err.message
				};
			});
	},

	// Get the (possibly cached) server list, falls back to an empty list on failure
	getServerList: function() {
		return this.fetchServers(false).catch(function(err) {
			ui.addNotification(null, E('p', _('Failed to fetch server list: ') + err.message), 'error');
			return { wireguard: {}, locations: {} };
		});
	},

	// Run a backend script that reports its result as JSON on stdout.
	// exec_direct() does not expose exit codes, so rejects on empty or invalid
	// output and on a reported "error".
	execJSON: function(command, args) {
		return fs.exec_direct(command, args).then(function(res) {
			var data;
			try {
				data = JSON.parse(res);
			} catch(e) {
				throw new Error(_('Unexpected output from %s').format(command));
			}
			if (data.error)
				throw new Error(i18n.translateMessage(data.error));
			return data;
		});
	},

	// ifup/ifdown always exit with 0 and only print an error message
	execInterfaceCommand: function(command, iface) {
		return fs.exec_direct(command, [iface]).then(function(res) {
			if (/not found/.test(res || ''))
				throw new Error(i18n.translateMessage(res.trim()));
		});
	},

	// Get the server list from the backend, rejects on failure.
	// The backend handles caching, "force" always downloads a new list.
	fetchServers: function(force) {
		ui.showModal(_('Fetching Server List'), [
			E('p', { 'class': 'spinning' }, _('Loading Mullvad server list...'))
		]);

		return this.execJSON('/usr/bin/mullvad-fetch-servers.sh', force ? ['--force'] : []).finally(function() {
			ui.hideModal();
		});
	},

	parseWireGuardServers: function(apiData) {
		var servers = [];
		var wgServers = apiData.wireguard || {};
		var wgRelays = wgServers.relays || [];
		var locations = apiData.locations || {};

		// Parse the relay list
		wgRelays.forEach(function(relay) {
			if (relay.active && relay.include_in_country) {
				var location = locations[relay.location] || {};
				// Extract country code from location (e.g., "gr-ath" → "GR")
				var countryCode = relay.location ? relay.location.split('-')[0].toUpperCase() : 'XX';

				servers.push({
					hostname: relay.hostname,
					country: location.country ? i18n.countryName(countryCode, location.country) : _('Unknown'),
					country_code: countryCode,
					city: _(location.city || 'Unknown'),
					// Filter text, includes the English names
					location: normalize([
						location.country, i18n.countryName(countryCode, location.country || ''),
						location.city, _(location.city || '')
					].join(' ')),
					city_code: relay.location || '',
					public_key: relay.public_key,
					ipv4: relay.ipv4_addr_in,
					ipv6: relay.ipv6_addr_in || '',
					port: '51820',  // Default WireGuard port
					owned: relay.owned || false,
					provider: relay.provider || _('Unknown'),
					weight: relay.weight || 100
				});
			}
		});

		// Sort by country, then city, then hostname
		servers.sort(function(a, b) {
			if (a.country !== b.country) return a.country.localeCompare(b.country);
			if (a.city !== b.city) return a.city.localeCompare(b.city);
			return a.hostname.localeCompare(b.hostname);
		});

		return servers;
	},

	render: function(loadData) {
		var m, s, o;
		var status = loadData[0];
		var serverData = loadData[1];
		var servers = this.parseWireGuardServers(serverData);
		var self = this;

		// Preselect the configured or auto-detected interface, if it can be used
		var interfaces = status.interfaces || [];
		var selectedInterface = interfaces.some(function(iface) { return iface.name === status.interface; }) ? status.interface : '';

		// Store server data for later use
		this.currentServerData = servers;
		this.wgInterface = status.interface;

		m = new form.JSONMap({
			'__server__': {
				'country': '',
				'city': '',
				'server': ''
			},
			'__settings__': {
				'wireguard_interface': selectedInterface,
				'cache_enabled': uci.get('mullvad', 'config', 'cache_enabled') || '1',
				'cache_ttl': uci.get('mullvad', 'config', 'cache_ttl') || '86400'
			}
		}, _('Mullvad WireGuard Manager'),
			_('Manage your Mullvad WireGuard VPN server connection. Select a server, configure caching, and monitor connection status.'));

		m.readonly = isReadonlyView;

		// Connection Status Section
		s = m.section(form.NamedSection, '__status__', 'status');
		s.tab('status', _('Connection Status'));
		s.render = L.bind(function(section_id) {
			return E('div', { 'class': 'cbi-section' }, [
				E('div', { 'class': 'cbi-section-node' }, [
					this.renderStatus(status)
				])
			]);
		}, this);

		// Server Selection Section
		s = m.section(form.NamedSection, '__server__', '__server__', _('Server Selection'));
		s.anonymous = true;
		s.addremove = false;

		var filterOption = s.option(form.Value, 'filter', _('Filter by Location'),
			_('Only servers in matching countries or cities are offered below.'));
		filterOption.placeholder = _('Country or city, e.g. Sweden');

		// Single flat server selection dropdown, sorted by country/city/hostname
		var serverOption = o = s.option(form.ListValue, 'server', _('Select New Server'),
			_('Choose a Mullvad WireGuard server. Format: Country - City - Hostname (Provider)'));
		o.value('', _('-- Select Server --'));

		servers.forEach(function(server) {
			o.value(self.serverValue(server), self.serverLabel(server));
		});
		// Optional: settings can be saved without selecting a server
		o.rmempty = true;

		// Settings Section
		s = m.section(form.NamedSection, '__settings__', '__settings__', _('Settings'));
		s.anonymous = true;
		s.addremove = false;

		o = s.option(form.ListValue, 'wireguard_interface', _('WireGuard Interface'),
			_('The interface used for Mullvad. The selected server is added as peer or its existing peer is updated. All other peers of this interface are disabled.'));
		if (!interfaces.length) {
			o.value('', _('No WireGuard interface found'));
			o.readonly = true;
		}
		else if (interfaces.length > 1 || !selectedInterface) {
			o.value('', _('-- Select Interface --'));
		}
		interfaces.forEach(function(iface) {
			o.value(iface.name, iface.server ? iface.name + ' (' + iface.server + ')' : iface.name);
		});
		o.write = function(section_id, value) {
			m.data.set('json', section_id, 'wireguard_interface', value);
			uci.set('mullvad', 'config', 'wireguard_interface', value);
		};
		// Nothing selected: clear a previous selection, but keep the name of a missing interface
		o.remove = function(section_id) {
			m.data.unset('json', section_id, 'wireguard_interface');
			var current = uci.get('mullvad', 'config', 'wireguard_interface');
			if (interfaces.some(function(iface) { return iface.name === current; }))
				uci.set('mullvad', 'config', 'wireguard_interface', '');
		};

		o = s.option(form.Flag, 'cache_enabled', _('Enable Server List Caching'),
			_('Cache the server list locally to reduce API calls and improve loading speed'));
		o.rmempty = false;

		o = s.option(form.Value, 'cache_ttl', _('Cache Time-to-Live'),
			_('How long (in seconds) to keep cached server data before refreshing. Default: 86400 (24 hours)'));
		o.datatype = 'uinteger';
		o.placeholder = '86400';
		o.depends('cache_enabled', '1');

		return m.render().then(function(rendered) {
			// Add custom buttons
			var buttonBar = E('div', { 'class': 'cbi-page-actions' }, [
				E('button', {
					'class': 'btn cbi-button cbi-button-action',
					'click': L.bind(self.handleRefreshServers, self),
					'disabled': isReadonlyView
				}, _('Refresh Server List')),
				' ',
				E('button', {
					'class': 'btn cbi-button cbi-button-apply',
					'click': L.bind(self.handleSaveAndApply, self, m),
					'disabled': isReadonlyView
				}, _('Save & Apply'))
			]);

			rendered.appendChild(buttonBar);

			var filterInput = filterOption.getUIElement('__server__').node.querySelector('input');
			var serverSelect = serverOption.getUIElement('__server__').node.querySelector('select');
			filterInput.addEventListener('input', function() {
				self.filterServers(servers, filterInput.value, serverSelect);
			});

			// Start status polling
			self.startStatusPolling();

			return rendered;
		});
	},

	serverValue: function(server) {
		return JSON.stringify({
			hostname: server.hostname,
			public_key: server.public_key,
			ipv4: server.ipv4,
			port: server.port
		});
	},

	serverLabel: function(server) {
		return '%s - %s - %s (%s)'.format(server.country, server.city, server.hostname,
			server.owned ? _('Mullvad Owned') : server.provider);
	},

	// Offer only servers where each word of the filter is the start of a word in
	// the country or city, so "uk" does not find "Bukarest"
	filterServers: function(servers, filter, select) {
		var self = this;
		var words = normalize(filter).split(/\s+/).filter(Boolean);
		var matches = servers.filter(function(server) {
			return words.every(function(word) { return (' ' + server.location).indexOf(' ' + word) !== -1; });
		});
		var selected = select.value;

		var placeholder = _('-- Select Server --');
		if (!matches.length)
			placeholder = _('-- No matching server --');
		else if (words.length)
			placeholder = _('-- Select Server (%d matching) --').format(matches.length);

		// Browsers do not reliably hide options, so replace them
		select.replaceChildren(new Option(placeholder, ''));
		matches.forEach(function(server) {
			select.add(new Option(self.serverLabel(server), self.serverValue(server)));
		});

		// Keep the selection if it is still offered
		select.value = selected;
		if (select.selectedIndex < 0)
			select.value = '';
	},

	renderStatus: function(status) {
		var connectedClass = status.connected ? 'success' : 'danger';
		var connectedText = status.connected ? _('Connected') : _('Disconnected');

		return E('div', { 'class': 'table-wrapper' }, [
			E('h3', {}, _('Current Status')),
			status.error ? E('p', { 'class': 'alert-message warning' }, i18n.translateMessage(status.error)) : '',
			E('table', { 'class': 'table' }, [
				E('tr', { 'class': 'tr' }, [
					E('td', { 'class': 'td left', 'style': 'width: 30%; font-weight: bold' }, _('Connection')),
					E('td', { 'class': 'td left' }, [
						E('span', {
							'class': 'badge label-' + connectedClass,
							'style': 'padding: 3px 8px; border-radius: 3px'
						}, connectedText)
					])
				]),
				E('tr', { 'class': 'tr' }, [
					E('td', { 'class': 'td left', 'style': 'font-weight: bold' }, _('Interface')),
					E('td', { 'class': 'td left' }, status.interface || _('N/A'))
				]),
				E('tr', { 'class': 'tr' }, [
					E('td', { 'class': 'td left', 'style': 'font-weight: bold' }, _('Current Server')),
					E('td', { 'class': 'td left' }, _(status.current_server || 'Not configured'))
				]),
				E('tr', { 'class': 'tr' }, [
					E('td', { 'class': 'td left', 'style': 'font-weight: bold' }, _('Endpoint')),
					E('td', { 'class': 'td left' }, _(status.endpoint || 'N/A'))
				]),
				E('tr', { 'class': 'tr' }, [
					E('td', { 'class': 'td left', 'style': 'font-weight: bold' }, _('Latest Handshake')),
					E('td', { 'class': 'td left' }, i18n.formatHandshake(status.latest_handshake || 'Never'))
				]),
				E('tr', { 'class': 'tr' }, [
					E('td', { 'class': 'td left', 'style': 'font-weight: bold' }, _('Transfer (RX / TX)')),
					E('td', { 'class': 'td left' }, (status.transfer_rx || '0 B') + ' / ' + (status.transfer_tx || '0 B'))
				])
			])
		]);
	},

	handleRefreshServers: function(ev) {
		var self = this;
		ev.target.classList.add('spinning');
		ev.target.disabled = true;

		return this.fetchServers(true).then(function() {
			ui.addNotification(null, E('p', _('Server list refreshed successfully. Reloading page...')), 'info');
			setTimeout(function() {
				window.location.reload();
			}, 1500);
		}).catch(function(err) {
			ev.target.classList.remove('spinning');
			ev.target.disabled = false;
			ui.addNotification(null, E('p', _('Failed to refresh: ') + err.message), 'error');
		});
	},

	// Validate the form and commit the settings to /etc/config/mullvad
	saveSettings: function(m) {
		return m.parse().then(function() {
			var enabled = m.data.get('json', '__settings__', 'cache_enabled');

			uci.set('mullvad', 'config', 'cache_enabled', enabled);
			// The TTL field is hidden while caching is disabled, keep the old value
			if (enabled === '1')
				uci.set('mullvad', 'config', 'cache_ttl', m.data.get('json', '__settings__', 'cache_ttl') || '86400');

			// Update the initial values, parse() ignores fields that are equal to them
			return m.load();
		}).then(function() {
			return uci.save();
		}).then(function() {
			return callUciCommit('mullvad');
		});
	},

	handleSaveAndApply: function(m, ev) {
		var self = this;
		var button = ev.target;
		button.classList.add('spinning');
		button.disabled = true;

		return this.saveSettings(m).then(function() {
			// The selected interface may have changed
			return self.refreshStatus();
		}).then(function(status) {
			var server = m.data.get('json', '__server__', 'server');

			if (server) {
				if (!(status.interfaces || []).some(function(iface) { return iface.name === status.interface; }))
					throw new Error(status.error ? i18n.translateMessage(status.error) : _('No WireGuard interface selected'));
				return self.confirmAndApplyServer(JSON.parse(server), button);
			}

			// No server selected, just save settings
			button.classList.remove('spinning');
			button.disabled = false;
			ui.addNotification(null, E('p', _('Settings saved successfully')), 'info');
		}).catch(function(err) {
			button.classList.remove('spinning');
			button.disabled = false;
			ui.addNotification(null, E('p', _('Failed to save: ') + err.message), 'error');
		});
	},

	confirmAndApplyServer: function(serverInfo, button) {
		var self = this;

		// Confirm with user
		return ui.showModal(_('Confirm Server Change'), [
			E('p', {}, _('Are you sure you want to switch to the following server?')),
			E('ul', {}, [
				E('li', {}, [E('strong', {}, _('Interface: ')), self.wgInterface || _('N/A')]),
				E('li', {}, [E('strong', {}, _('Hostname: ')), serverInfo.hostname]),
				E('li', {}, [E('strong', {}, _('IP Address: ')), serverInfo.ipv4]),
				E('li', {}, [E('strong', {}, _('Port: ')), serverInfo.port])
			]),
			E('p', {}, _('All other peers of this interface will be disabled.')),
			E('p', {}, E('em', {}, _('Note: Your VPN connection will be interrupted briefly during the switch.'))),
			E('div', { 'class': 'right' }, [
				E('button', {
					'class': 'btn',
					'click': function() {
						ui.hideModal();
						button.classList.remove('spinning');
						button.disabled = false;
					}
				}, _('Cancel')),
				' ',
				E('button', {
					'class': 'btn cbi-button-action',
					'click': L.bind(function() {
						ui.hideModal();
						this.applyServerChange(serverInfo, button);
					}, self)
				}, _('Apply'))
			])
		]);
	},

	applyServerChange: function(serverInfo, button) {
		var self = this;

		ui.showModal(_('Applying Configuration'), [
			E('p', { 'class': 'spinning' }, _('Updating WireGuard configuration...'))
		]);

		return this.execJSON('/usr/bin/mullvad-apply-server.sh', [
			serverInfo.hostname,
			serverInfo.public_key,
			serverInfo.ipv4,
			serverInfo.port
		]).then(function(res) {
			ui.hideModal();
			ui.addNotification(null, E('p', _('Configuration updated. Reloading interface...')), 'info');

			// Reload WireGuard interface using ifdown/ifup
			return self.execInterfaceCommand('/sbin/ifdown', res.interface).then(function() {
				return self.execInterfaceCommand('/sbin/ifup', res.interface);
			});
		}).then(function() {
			button.classList.remove('spinning');
			button.disabled = false;
			ui.addNotification(null, E('p', _('Server changed successfully. Verifying connection...')), 'info');

			// Wait a bit for the connection to establish
			setTimeout(function() {
				self.refreshStatus();
			}, 5000);
		}).catch(function(err) {
			ui.hideModal();
			button.classList.remove('spinning');
			button.disabled = false;
			ui.addNotification(null, E('p', _('Failed to apply server change: ') + err.message), 'error');
		});
	},

	refreshStatus: function() {
		var self = this;
		return this.getStatus().then(function(status) {
			self.wgInterface = status.interface;
			var statusDiv = document.querySelector('.cbi-section-node');
			if (statusDiv) {
				statusDiv.innerHTML = '';
				statusDiv.appendChild(self.renderStatus(status));
			}
			return status;
		});
	},

	startStatusPolling: function() {
		var self = this;
		// Update status every 30 seconds
		this.statusPollTimer = setInterval(function() {
			self.refreshStatus();
		}, 30000);
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});
