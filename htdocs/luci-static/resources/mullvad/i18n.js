'use strict';
'require baseclass';

// Translations are bundled here instead of in a separate luci-i18n package, so
// a single package file is enough. The language is the one LuCI is displayed in.
// English is the source language; to add another one, add a table below.
var translations = {
	de: {
		// View
		'Mullvad WireGuard Manager': 'Mullvad-WireGuard-Verwaltung',
		'Manage your Mullvad WireGuard VPN server connection. Select a server, configure caching, and monitor connection status.':
			'Verwalte deine WireGuard-Verbindung zu Mullvad: Server auswählen, Zwischenspeicher einstellen und Verbindungsstatus prüfen.',
		'Connection Status': 'Verbindungsstatus',
		'Current Status': 'Aktueller Status',
		'Connection': 'Verbindung',
		'Connected': 'Verbunden',
		'Disconnected': 'Getrennt',
		'Interface': 'Schnittstelle',
		'Current Server': 'Aktueller Server',
		'Endpoint': 'Endpunkt',
		'Latest Handshake': 'Letzter Handshake',
		'Transfer (RX / TX)': 'Übertragen (RX / TX)',
		'Not configured': 'Nicht konfiguriert',
		'Never': 'Nie',
		'Now': 'Jetzt',
		'N/A': 'k. A.',
		'Server Selection': 'Serverauswahl',
		'Filter by Location': 'Nach Standort filtern',
		'Country or city, e.g. Sweden': 'Land oder Stadt, z. B. Schweden',
		'Only servers in matching countries or cities are offered below.': 'Unten werden nur Server in passenden Ländern oder Städten angeboten.',
		'Select New Server': 'Neuen Server auswählen',
		'Choose a Mullvad WireGuard server. Format: Country - City - Hostname (Provider)':
			'Wähle einen Mullvad-WireGuard-Server. Format: Land - Stadt - Hostname (Anbieter)',
		'-- Select Server --': '-- Server auswählen --',
		'-- Select Server (%d matching) --': '-- Server auswählen (%d passend) --',
		'-- No matching server --': '-- Kein passender Server --',
		'Mullvad Owned': 'Eigentum von Mullvad',
		'Unknown': 'Unbekannt',
		'Settings': 'Einstellungen',
		'WireGuard Interface': 'WireGuard-Schnittstelle',
		'The interface used for Mullvad. The selected server is added as peer or its existing peer is updated. All other peers of this interface are disabled.':
			'Die Schnittstelle für Mullvad. Der gewählte Server wird als Peer hinzugefügt oder sein vorhandener Peer aktualisiert. Alle anderen Peers dieser Schnittstelle werden deaktiviert.',
		'-- Select Interface --': '-- Schnittstelle auswählen --',
		'No WireGuard interface found': 'Keine WireGuard-Schnittstelle gefunden',
		'Enable Server List Caching': 'Serverliste zwischenspeichern',
		'Cache the server list locally to reduce API calls and improve loading speed':
			'Speichert die Serverliste auf dem Router, damit die Seite schneller lädt und die API seltener abgefragt wird',
		'Cache Time-to-Live': 'Gültigkeit des Zwischenspeichers',
		'How long (in seconds) to keep cached server data before refreshing. Default: 86400 (24 hours)':
			'Wie lange (in Sekunden) die gespeicherte Serverliste verwendet wird. Standard: 86400 (24 Stunden)',
		'Refresh Server List': 'Serverliste aktualisieren',
		'Save & Apply': 'Speichern & Anwenden',
		'Apply': 'Anwenden',
		'Cancel': 'Abbrechen',

		// Dialogs and notifications
		'Fetching Server List': 'Serverliste abrufen',
		'Loading Mullvad server list...': 'Mullvad-Serverliste wird geladen...',
		'Server list refreshed successfully. Reloading page...': 'Serverliste aktualisiert. Seite wird neu geladen...',
		'Settings saved successfully': 'Einstellungen gespeichert',
		'Confirm Server Change': 'Serverwechsel bestätigen',
		'Are you sure you want to switch to the following server?': 'Möchtest du wirklich zu diesem Server wechseln?',
		'Interface: ': 'Schnittstelle: ',
		'Hostname: ': 'Hostname: ',
		'IP Address: ': 'IP-Adresse: ',
		'Port: ': 'Port: ',
		'All other peers of this interface will be disabled.': 'Alle anderen Peers dieser Schnittstelle werden deaktiviert.',
		'Note: Your VPN connection will be interrupted briefly during the switch.': 'Hinweis: Die VPN-Verbindung wird beim Wechsel kurz unterbrochen.',
		'Applying Configuration': 'Konfiguration anwenden',
		'Updating WireGuard configuration...': 'WireGuard-Konfiguration wird aktualisiert...',
		'Configuration updated. Reloading interface...': 'Konfiguration aktualisiert. Schnittstelle wird neu gestartet...',
		'Server changed successfully. Verifying connection...': 'Server gewechselt. Verbindung wird geprüft...',
		'Failed to fetch server list: ': 'Serverliste konnte nicht abgerufen werden: ',
		'Failed to refresh: ': 'Aktualisieren fehlgeschlagen: ',
		'Failed to save: ': 'Speichern fehlgeschlagen: ',
		'Failed to apply server change: ': 'Serverwechsel fehlgeschlagen: ',

		// Errors, also those reported by the scripts
		'Failed to parse status': 'Status konnte nicht gelesen werden',
		'Failed to get status: %s': 'Status konnte nicht abgerufen werden: %s',
		'No WireGuard interface selected': 'Keine WireGuard-Schnittstelle ausgewählt',
		'Unexpected output from %s': 'Unerwartete Ausgabe von %s',
		'Interface %s not found': 'Schnittstelle %s nicht gefunden',
		'Configured WireGuard interface %s does not exist': 'Die eingestellte WireGuard-Schnittstelle %s existiert nicht',
		'No WireGuard interface with a peer found': 'Keine WireGuard-Schnittstelle mit einem Peer gefunden',
		'Several WireGuard interfaces found (%s), please select one': 'Mehrere WireGuard-Schnittstellen gefunden (%s), bitte eine auswählen',
		'WireGuard interface %s is not running': 'Die WireGuard-Schnittstelle %s ist nicht aktiv',
		'Could not find WireGuard peer section for interface %s': 'Kein WireGuard-Peer für die Schnittstelle %s gefunden',
		'Download failed (curl exit code %s)': 'Download fehlgeschlagen (curl-Fehlercode %s)',
		'Invalid response from Mullvad API': 'Ungültige Antwort der Mullvad-API',
		'Could not write %s': '%s konnte nicht geschrieben werden',
		'Failed to add peer': 'Peer konnte nicht hinzugefügt werden',
		'Failed to disable peer %s': 'Peer %s konnte nicht deaktiviert werden',
		'Failed to set %s': '%s konnte nicht gesetzt werden',
		'Failed to commit UCI changes': 'UCI-Änderungen konnten nicht gespeichert werden',

		// Cities whose names differ, countries are translated by the browser
		'Athens': 'Athen',
		'Belgrade': 'Belgrad',
		'Brussels': 'Brüssel',
		'Bucharest': 'Bukarest',
		'Copenhagen': 'Kopenhagen',
		'Dusseldorf': 'Düsseldorf',
		'Gothenburg': 'Göteborg',
		'Hong Kong': 'Hongkong',
		'Kyiv': 'Kiew',
		'Lisbon': 'Lissabon',
		'Milan': 'Mailand',
		'Prague': 'Prag',
		'Singapore': 'Singapur',
		'Tokyo': 'Tokio',
		'Vienna': 'Wien',
		'Warsaw': 'Warschau',
		'Zurich': 'Zürich'
	}
};

// Shorter or more common than the names provided by the browser
var countryNames = {
	de: { GB: 'Großbritannien', HK: 'Hongkong', US: 'USA' }
};

// [ singular, plural ] as used after "vor"
var timeUnits = {
	de: {
		year: [ 'Jahr', 'Jahren' ],
		day: [ 'Tag', 'Tagen' ],
		hour: [ 'Stunde', 'Stunden' ],
		minute: [ 'Minute', 'Minuten' ],
		second: [ 'Sekunde', 'Sekunden' ]
	}
};

var lang = (document.documentElement.lang || 'en').toLowerCase().split(/[-_]/)[0];
var table = translations[lang] || {};
var luciTranslate = window._;

var translate = function(text) {
	return table.hasOwnProperty(text) ? table[text] : luciTranslate(text);
};

// Messages with one placeholder, as regular expressions to recognize them
var patterns = Object.keys(table).filter(function(text) {
	return text.indexOf('%s') !== -1;
}).map(function(text) {
	return {
		text: text,
		regexp: new RegExp('^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('%s', '(.+)') + '$')
	};
});

return baseclass.extend({
	translate: translate,

	// Translate a finished message of a script, e.g. "Could not write /tmp/x"
	translateMessage: function(message) {
		for (var i = 0; i < patterns.length; i++) {
			var match = String(message).match(patterns[i].regexp);
			if (match)
				return table[patterns[i].text].replace('%s', function() { return match[1]; });
		}
		return translate(message);
	},

	// Name of a country by its two-letter code, "name" is the English fallback
	countryName: function(code, name) {
		if (!translations.hasOwnProperty(lang))
			return name;
		if (countryNames[lang] && countryNames[lang][code])
			return countryNames[lang][code];
		try {
			return new Intl.DisplayNames([ lang ], { type: 'region', fallback: 'none' }).of(code) || name;
		} catch(e) {
			return name;
		}
	},

	// Translate the output of "wg show", e.g. "1 minute, 5 seconds ago"
	formatHandshake: function(text) {
		var units = timeUnits[lang];
		if (!units || !/ ago$/.test(text))
			return translate(text);
		return 'vor ' + text.replace(/ ago$/, '').replace(/(\d+) (year|day|hour|minute|second)s?/g, function(m, count, unit) {
			return count + ' ' + units[unit][count === '1' ? 0 : 1];
		});
	}
});
