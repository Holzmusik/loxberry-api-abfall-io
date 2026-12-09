<?php
/**
 * Waste Collection - LoxBerry Plugin Admin UI
 * Provides configuration, status monitoring, and manual controls.
 */

require_once __DIR__ . "/i18n.php";

$lbhomedir = getenv('LBHOMEDIR') ?: (is_dir('/opt/loxberry') ? '/opt/loxberry' : '');
$lbplugindir = getenv('LBPPLUGINDIR') ?: basename(__DIR__);

if ($lbhomedir && is_dir($lbhomedir . '/bin/plugins/' . $lbplugindir)) {
    $sdk_system = $lbhomedir . '/libs/phplib/loxberry_system.php';
    $sdk_web = $lbhomedir . '/libs/phplib/loxberry_web.php';
    if (file_exists($sdk_system)) {
        require_once $sdk_system;
        require_once $sdk_web;
    }
    $plugin_config_dir = $lbhomedir . '/config/plugins/' . $lbplugindir;
    $plugin_data_dir = $lbhomedir . '/data/plugins/' . $lbplugindir;
    $plugin_bin_dir = $lbhomedir . '/bin/plugins/' . $lbplugindir;
    $plugin_lang_dir = $lbhomedir . '/templates/plugins/' . $lbplugindir . '/lang';
    if (!is_dir($plugin_lang_dir)) {
        $plugin_lang_dir = dirname(dirname(__DIR__)) . '/templates/lang';
    }
} else {
    $plugin_config_dir = dirname(dirname(__DIR__)) . '/config';
    $plugin_data_dir = dirname(dirname(__DIR__)) . '/data';
    $plugin_bin_dir = dirname(dirname(__DIR__)) . '/bin';
    $plugin_lang_dir = dirname(dirname(__DIR__)) . '/templates/lang';
}

$config_file = $plugin_config_dir . '/abfall.json';
$config = file_exists($config_file) ? (json_decode(file_get_contents($config_file), true) ?: []) : [];
$location = $config['location'] ?? [];
/* Upstream: api.abfall.io (default, also for configs from before the switch existed) or hausmuell.info */
$provider = in_array(($config['provider'] ?? ''), ['hausmuell', 'muellabfuhr', 'awido', 'offizium'], true) ? $config['provider'] : 'abfallio';
/* Contract providers without their own UI part (e.g. "ics"): config.providers.<id>, rendered generically by JS. */
$providerIsGeneric = false;
if (is_string($config['provider'] ?? null) && preg_match('/^[a-z][a-z0-9_-]{1,31}$/', $config['provider'])
    && !in_array($config['provider'], ['abfallio', 'hausmuell', 'muellabfuhr', 'awido', 'offizium'], true)) {
    $provider = $config['provider'];
    $providerIsGeneric = true;
}
$ofConfig = is_array($config['offizium'] ?? null) ? $config['offizium'] : [];
$ofInstance = (string) ($ofConfig['instance'] ?? '');
$ofCity = trim((string) (($ofConfig['city'] ?? [])['name'] ?? ''));
$ofArea = trim((string) (($ofConfig['area'] ?? [])['name'] ?? ''));
$ofLocationLabel = implode(', ', array_filter([$ofCity, $ofArea !== $ofCity ? $ofArea : ''], 'strlen'));
$awConfig = is_array($config['awido'] ?? null) ? $config['awido'] : [];
$awCustomer = (string) ($awConfig['customer'] ?? '');
$awPlace = trim((string) (($awConfig['place'] ?? [])['name'] ?? ''));
$awStreet = trim((string) (($awConfig['street'] ?? [])['name'] ?? ''));
$awHnr = trim((string) (($awConfig['hnr'] ?? [])['name'] ?? ''));
$awStreetHnr = trim(($awStreet !== $awPlace ? $awStreet : '') . ' ' . $awHnr);
$awLocationLabel = implode(', ', array_filter([$awPlace, $awStreetHnr], 'strlen'));
$mfConfig = is_array($config['muellabfuhr'] ?? null) ? $config['muellabfuhr'] : [];
$mfMandatorId = (string) (($mfConfig['mandator'] ?? [])['id'] ?? '');
$mfNames = [];
foreach ((is_array($mfConfig['path'] ?? null) ? $mfConfig['path'] : []) as $mfNode) {
    $n = trim((string) (is_array($mfNode) ? ($mfNode['name'] ?? '') : ''));
    if ($n !== '' && ($mfNames === [] || end($mfNames) !== $n)) {
        $mfNames[] = $n;
    }
}
$mfLocationLabel = implode(', ', $mfNames);
$hmConfig = is_array($config['hausmuell'] ?? null) ? $config['hausmuell'] : [];
$hmLocationParts = [];
$hmPlace = trim((string) (($hmConfig['ort'] ?? [])['name'] ?? ''));
$hmOrtsteil = trim((string) (($hmConfig['ortsteil'] ?? [])['name'] ?? ''));
if ($hmOrtsteil !== '' && !preg_match('/^-.*-$/', $hmOrtsteil)) {
    $hmPlace .= ($hmPlace !== '' ? ' / ' : '') . $hmOrtsteil;
}
if ($hmPlace !== '') {
    $hmLocationParts[] = $hmPlace;
}
$hmStreet = trim(((string) (($hmConfig['strasse'] ?? [])['name'] ?? '')) . ' ' . ((string) (($hmConfig['hnr'] ?? [])['name'] ?? '')));
if ($hmStreet !== '') {
    $hmLocationParts[] = $hmStreet;
}
$hmLocationLabel = implode(', ', $hmLocationParts);

AbfallioI18N::bootstrap($plugin_lang_dir, (string) ($config['language'] ?? ''));
$activeLang = AbfallioI18N::lang();
$availableLangs = AbfallioI18N::availableLanguages();

$tab = $_GET['tab'] ?? 'status';
$allowedTabs = ['status', 'location', 'settings', 'log'];
if (!in_array($tab, $allowedTabs, true)) {
    $tab = 'status';
}

/**
 * Build query string for in-plugin navigation (language + tab).
 * Full page load ensures the active tab matches ?tab= even inside LBWeb.
 */
function abfallio_tab_href(string $t, string $activeLang): string
{
    return 'index.php?' . http_build_query(['lang' => $activeLang, 'tab' => $t], '', '&', PHP_QUERY_RFC3986);
}

$mqtt = $config['mqtt'] ?? [];
$mqttEnabled = (bool) ($mqtt['enabled'] ?? false);
$mqttUseLb = (bool) ($mqtt['use_loxberry_broker'] ?? true);
$mqttHost = (string) ($mqtt['host'] ?? '');
$mqttPort = (int) ($mqtt['port'] ?? 1883);
$mqttUser = (string) ($mqtt['user'] ?? '');
// The stored password is never written into the page; the form only shows whether one is set.
$mqttPasswordSet = ((string) ($mqtt['password'] ?? '')) !== '';
$mqttTls = (bool) ($mqtt['tls'] ?? false);
$mqttTlsCa = (string) ($mqtt['tls_ca_file'] ?? '');
$mqttTlsServername = (string) ($mqtt['tls_servername'] ?? '');
$mqttTopic = (string) ($mqtt['topic_prefix'] ?? 'abfallio');
$mqttRetain = (bool) ($mqtt['retain'] ?? true);

$serviceKey = (string) ($config['service_key'] ?? '');
$abfallioMapBundled = dirname(dirname(__DIR__)) . '/data/abfallio-service-map.json';
$abfallioMapUser = $plugin_data_dir . '/abfallio-service-map.json';
$abfallioServiceMapPath = is_file($abfallioMapUser) ? $abfallioMapUser : $abfallioMapBundled;
$abfallioServiceMap = [];
$abfallioServiceMapListSource = 'none';
if (is_file($abfallioServiceMapPath)) {
    $abfallioServiceMap = json_decode((string) file_get_contents($abfallioServiceMapPath), true) ?: [];
    $abfallioServiceMapListSource = is_file($abfallioMapUser) ? 'user' : 'bundled';
}
// Keys known not to work (rejected / bound to the operator's website) are not offered; see data/abfallio-unavailable.json.
$abfallioUnavailable = [];
$abfallioUnavailableFile = dirname(dirname(__DIR__)) . '/data/abfallio-unavailable.json';
if (is_file($abfallioUnavailableFile)) {
    $u = json_decode((string) file_get_contents($abfallioUnavailableFile), true);
    foreach ((is_array($u) && is_array($u['keys'] ?? null)) ? $u['keys'] : [] as $row) {
        $abfallioUnavailable[strtolower((string) ($row['service_id'] ?? ''))] = true;
    }
}
$abfallioServiceMapDisplay = array_values(array_filter(
    is_array($abfallioServiceMap) ? $abfallioServiceMap : [],
    static function ($row) use ($abfallioUnavailable): bool {
        return is_array($row) && !isset($abfallioUnavailable[strtolower((string) ($row['service_id'] ?? ''))]);
    }
));
usort(
    $abfallioServiceMapDisplay,
    static function ($a, $b): int {
        return strcasecmp(
            (string) (($a && is_array($a)) ? ($a['title'] ?? '') : ''),
            (string) (($b && is_array($b)) ? ($b['title'] ?? '') : ''),
        );
    }
);
$abfallioServiceMapCount = count($abfallioServiceMapDisplay);
$serviceRegionDisplay = '';
if ($serviceKey !== '') {
    $lookup = strtolower($serviceKey);
    foreach ($abfallioServiceMap as $row) {
        if (strtolower((string) ($row['service_id'] ?? '')) === $lookup) {
            $serviceRegionDisplay = (string) ($row['title'] ?? '');
            break;
        }
    }
}
if ($serviceKey !== '' && $serviceRegionDisplay === '') {
    $serviceRegionDisplay = AbfallioI18N::t('SETTINGS', 'MSG_REGION_UNKNOWN');
}
$fetchInterval = max(6, min(168, (int) ($config['fetch_interval_hours'] ?? 6)));
$fetchFuzz = (int) ($config['fetch_fuzz_minutes'] ?? 30);
$categoriesFilter = implode(', ', $config['categories_filter'] ?? []);

$dictJson = json_encode(AbfallioI18N::all(), JSON_UNESCAPED_UNICODE);

// On a real LoxBerry, use the standard admin shell (main menu, panels) like other plugins.
$use_loxberry_frame = class_exists('LBWeb', false);

$waste_plugin_css = <<<'WASTE_CSS'
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f5f5f5; color: #333; line-height: 1.5; }
        .abfallio-lb-embed { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #333; line-height: 1.5; }
        .plugin-container { max-width: 960px; margin: 0 auto; padding: 20px; }
WASTE_CSS;

// --- remainder of component styles (shared standalone + embedded) ---
$waste_plugin_css .= <<<'WASTE_CSS'
        .plugin-header { background: #2e7d32; color: white; padding: 20px; border-radius: 8px 8px 0 0; display: flex; align-items: center; gap: 15px; }
        .plugin-header img { width: 48px; height: 48px; border-radius: 8px; }
        .plugin-header h1 { font-size: 1.5em; font-weight: 600; }
        .plugin-header .subtitle { opacity: 0.85; font-size: 0.9em; }
        .plugin-header .lang-switch { margin-left: auto; display: flex; align-items: center; gap: 6px; font-size: 0.85em; }
        .plugin-header .lang-switch select { background: rgba(255,255,255,0.15); color: white; border: 1px solid rgba(255,255,255,0.4); border-radius: 4px; padding: 4px 8px; }
        .plugin-header .lang-switch select option { color: #333; }

        /* Top sub-navigation: same pattern as other LoxBerry plugins (links + full page), not JS-only buttons */
        .abfallio-subnav { display: flex; flex-wrap: wrap; background: #fff; border-bottom: 2px solid #e0e0e0; }
        a.abfallio-tab { padding: 12px 24px; cursor: pointer; font-size: 0.95em; color: #666; transition: all 0.2s; position: relative; text-decoration: none; display: inline-block; }
        a.abfallio-tab:hover { color: #2e7d32; }
        a.abfallio-tab.active { color: #2e7d32; font-weight: 600; }
        a.abfallio-tab.active::after { content: ''; position: absolute; bottom: -2px; left: 0; right: 0; height: 3px; background: #2e7d32; border-radius: 2px 2px 0 0; }

        .tab-content { display: none; background: #fff; padding: 24px; border-radius: 0 0 8px 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.08); }
        .tab-content.active { display: block; }

        .form-group { margin-bottom: 20px; }
        .form-group label { display: block; font-weight: 600; margin-bottom: 6px; color: #555; font-size: 0.9em; }
        .form-group input, .form-group select { width: 100%; padding: 10px 12px; border: 1px solid #ddd; border-radius: 6px; font-size: 0.95em; transition: border-color 0.2s; }
        .form-group input[type="checkbox"] { width: auto; margin-right: 6px; }
        .form-group .checkbox-row { display: flex; align-items: center; }
        .form-group small { color: #666; display: block; margin-top: 4px; font-weight: normal; font-size: 0.8em; }
        .category-filter-checkboxes { display: flex; flex-direction: column; gap: 6px; max-height: 220px; overflow-y: auto; margin-top: 8px; padding: 10px 12px; border: 1px solid #ddd; border-radius: 6px; background: #fafafa; }
        .category-filter-checkboxes label { display: flex; align-items: center; gap: 8px; font-weight: 500; cursor: pointer; font-size: 0.9em; }
        .category-filter-checkboxes .cat-filter-cb { width: auto; margin: 0; }
        .form-group input:focus, .form-group select:focus { outline: none; border-color: #2e7d32; box-shadow: 0 0 0 3px rgba(46,125,50,0.1); }
        .form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
        @media (max-width: 600px) { .form-row { grid-template-columns: 1fr; } }
        .section-title { font-size: 1.05em; font-weight: 600; color: #2e7d32; margin: 24px 0 12px 0; padding-top: 18px; border-top: 1px solid #eee; }

        .btn { display: inline-flex; align-items: center; gap: 6px; padding: 10px 20px; border: none; border-radius: 6px; font-size: 0.9em; cursor: pointer; transition: all 0.2s; font-weight: 500; }
        .btn-primary { background: #2e7d32; color: white; }
        .btn-primary:hover { background: #1b5e20; }
        .btn-secondary { background: #f5f5f5; color: #333; border: 1px solid #ddd; }
        .btn-secondary:hover { background: #eee; }
        .btn-danger { background: #e53935; color: white; }
        .btn-danger:hover { background: #c62828; }
        .btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .btn-group { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 16px; }

        .search-results { max-height: 300px; overflow-y: auto; border: 1px solid #eee; border-radius: 6px; margin-top: 8px; }
        /* Only real choices use .search-result; status lines use .search-result-msg (avoids e2e clicking "No results"). */
        .search-result-msg { padding: 10px 14px; border-bottom: 1px solid #f0f0f0; cursor: default; }
        .search-result-msg:last-child { border-bottom: none; }
        .search-result { padding: 10px 14px; cursor: pointer; border-bottom: 1px solid #f0f0f0; transition: background 0.15s; }
        .search-result:hover { background: #e8f5e9; }
        .search-result:last-child { border-bottom: none; }
        .search-result.selected { background: #c8e6c9; font-weight: 600; }

        .status-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px; }
        .status-card { background: #f8f9fa; border-radius: 8px; padding: 16px; border-left: 4px solid #2e7d32; }
        .status-card.warning { border-left-color: #ff9800; }
        .status-card.error { border-left-color: #e53935; }
        .status-card .label { font-size: 0.8em; color: #888; text-transform: uppercase; letter-spacing: 0.5px; }
        .status-card .value { font-size: 1.2em; font-weight: 600; margin-top: 4px; word-break: break-word; }
        #status-location { white-space: pre-line; font-size: 1.05em; line-height: 1.45; }

        .termine-table { width: 100%; border-collapse: collapse; margin-top: 16px; }
        .termine-table th { background: #f5f5f5; padding: 10px 14px; text-align: left; font-size: 0.85em; color: #666; text-transform: uppercase; }
        .termine-table td { padding: 12px 14px; border-bottom: 1px solid #eee; }
        .termine-table tr:hover { background: #f8f9fa; }
        .cat-dot { display: inline-block; width: 12px; height: 12px; border-radius: 50%; margin-right: 8px; vertical-align: middle; }
        .days-badge { display: inline-block; padding: 2px 10px; border-radius: 12px; font-size: 0.85em; font-weight: 600; }
        .days-badge.soon { background: #ffebee; color: #c62828; }
        .days-badge.normal { background: #e8f5e9; color: #2e7d32; }
        .days-badge.far { background: #f5f5f5; color: #666; }

        .intro-box { margin-bottom: 20px; font-size: 0.95em; }
        .intro-details { padding: 0; }
        .intro-details > summary { cursor: pointer; list-style: none; padding: 12px 16px; }
        .intro-details > summary::-webkit-details-marker { display: none; }
        .intro-details > summary::before { content: '▶ '; color: #1565c0; display: inline-block; width: 1.1em; }
        .intro-details[open] > summary::before { content: '▼ '; }
        .intro-details > summary .intro-summary-title { display: block; font-weight: 600; }
        .intro-details > summary .intro-summary-hint { display: block; font-size: 0.85em; font-weight: normal; opacity: 0.85; margin-top: 0.2em; }
        .intro-details .intro-body { padding: 0 16px 12px; border-top: 1px solid rgba(21,101,192,0.2); }
        .intro-box .intro-lead { margin: 0.5em 0 0.35em; }
        .intro-box .intro-steps { margin: 0.35em 0 0; padding-left: 1.35rem; }
        .intro-box .intro-steps li { margin: 0.4em 0; }

        .log-output { background: #1a1a2e; color: #e0e0e0; padding: 16px; border-radius: 8px; font-family: 'Fira Code', 'Cascadia Code', monospace; font-size: 0.85em; line-height: 1.6; max-height: 500px; overflow-y: auto; white-space: pre-wrap; word-wrap: break-word; }
        .log-output .log-info { color: #4fc3f7; }
        .log-output .log-warn { color: #ffb74d; }
        .log-output .log-error { color: #ef5350; }

        .alert { padding: 12px 16px; border-radius: 6px; margin-bottom: 16px; font-size: 0.9em; }
        .alert-success { background: #e8f5e9; color: #1b5e20; border: 1px solid #c8e6c9; }
        .alert-error { background: #ffebee; color: #c62828; border: 1px solid #ffcdd2; }
        .alert-info { background: #e3f2fd; color: #1565c0; border: 1px solid #bbdefb; }

        .spinner { display: inline-block; width: 16px; height: 16px; border: 2px solid rgba(255,255,255,0.3); border-top-color: white; border-radius: 50%; animation: spin 0.6s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }

        .selected-location { background: #e8f5e9; border: 1px solid #c8e6c9; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
        .selected-location strong { color: #2e7d32; }

        /* LoxBerry 3 themes (theme-dark, theme-glass) recolour labels and jQuery Mobile inputs for a dark
           page (e.g. `body.theme-glass .ui-input-text input { color: rgba(255,255,255,.8) !important }`).
           The plugin panels are always light, so pin readable colours. Anchored on the container id so the
           rules out-rank any class-based theme selector. */
        #abfallio-root .tab-content,
        #abfallio-root .tab-content label,
        #abfallio-root .tab-content span,
        #abfallio-root .tab-content p,
        #abfallio-root .tab-content li,
        #abfallio-root .tab-content td,
        #abfallio-root .tab-content th { text-shadow: none !important; }
        #abfallio-root .tab-content { color: #333 !important; }
        #abfallio-root .tab-content .form-group > label { color: #555 !important; }
        #abfallio-root .category-filter-checkboxes label,
        #abfallio-root .category-filter-checkboxes span,
        #abfallio-root .abfallio-provider-switch label span { color: #333 !important; }
        #abfallio-root .tab-content .ui-input-text { background: #fff !important; border: 1px solid #ddd !important; box-shadow: none !important; }
        #abfallio-root .tab-content input[type="text"],
        #abfallio-root .tab-content input[type="number"],
        #abfallio-root .tab-content input[type="password"],
        #abfallio-root .tab-content textarea,
        #abfallio-root .tab-content select {
            background: #fff !important; color: #333 !important; -webkit-text-fill-color: #333 !important; text-shadow: none !important;
        }
        #abfallio-root .tab-content input[readonly] { background: #f8f9fa !important; }
        #abfallio-root .tab-content input[data-role="none"] { border: 1px solid #ddd !important; border-radius: 6px; padding: 10px 12px !important; }
        #abfallio-root .tab-content input::placeholder { color: #999 !important; -webkit-text-fill-color: #999 !important; }
        #abfallio-root .tab-content .ui-input-text input { border: none !important; }
        #abfallio-root .category-filter-checkboxes input[type="checkbox"],
        #abfallio-root .abfallio-provider-switch input[type="radio"] { accent-color: #2e7d32; }

        /* Region map (Location tab) */
        #abfallio-root .abfallio-map-box { margin-bottom: 1.25rem; border: 1px solid #c8e6c9; border-radius: 8px; padding: 0.75rem 1rem; background: #fff; }
        #abfallio-root .abfallio-map-box > summary { cursor: pointer; font-weight: 600; color: #2e7d32 !important; font-size: 1.02em; }
        #abfallio-root .abfallio-map-intro { margin: 0.5rem 0 0.75rem; font-size: 0.9em; color: #444 !important; }
        #abfallio-root .abfallio-map-layout { display: flex; flex-wrap: wrap; gap: 1rem; align-items: flex-start; }
        #abfallio-root .abfallio-map-stage { position: relative; flex: 1 1 340px; max-width: min(100%, calc(72vh * 0.752)); aspect-ratio: 1000 / 1330;
            border: 1px solid #e0e0e0; border-radius: 8px; background: #f7fafc; overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none; }
        #abfallio-root .abfallio-map-stage svg { display: block; width: 100%; height: 100%; cursor: grab; }
        #abfallio-root .abfallio-map-stage svg.dragging { cursor: grabbing; }
        #abfallio-root .abfallio-map-stage path.k { stroke: #b0bec5; stroke-width: 0.6; vector-effect: non-scaling-stroke; fill: #eceff1; }
        #abfallio-root .abfallio-map-stage path.k.full { fill: #43a047; stroke: #f1f8e9; cursor: pointer; }
        #abfallio-root .abfallio-map-stage path.k.part { fill: #a5d6a7; stroke: #f1f8e9; cursor: pointer; }
        #abfallio-root .abfallio-map-stage path.k:hover { fill: #fdd835; }
        #abfallio-root .abfallio-map-stage path.k.sel { fill: #1e88e5; }
        #abfallio-root .abfallio-map-stage path.k.cur { stroke: #e65100; stroke-width: 2.4; }
        #abfallio-root .abfallio-map-stage path.laender { fill: none; stroke: #546e7a; stroke-width: 1.3; vector-effect: non-scaling-stroke; pointer-events: none; }
        #abfallio-root .abfallio-map-zoom { position: absolute; top: 8px; right: 8px; display: flex; flex-direction: column; gap: 4px; z-index: 2; }
        #abfallio-root .abfallio-map-zoom button { width: 32px; height: 32px; border: 1px solid #cfd8dc; border-radius: 6px; background: #fff; color: #333; font-size: 18px; line-height: 1; cursor: pointer; padding: 0; }
        #abfallio-root .abfallio-map-zoom button:hover { background: #e8f5e9; }
        #abfallio-root .abfallio-map-tip { position: absolute; z-index: 3; pointer-events: none; background: rgba(33,33,33,0.88); color: #fff !important; font-size: 0.8em;
            padding: 3px 8px; border-radius: 4px; white-space: nowrap; transform: translate(-50%, -130%); }
        #abfallio-root .abfallio-map-msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: #777 !important; font-size: 0.9em; pointer-events: none; }
        #abfallio-root .abfallio-map-side { flex: 1 1 260px; min-width: 0; }
        #abfallio-root #abfallio-map-search { display: block; width: 100% !important; max-width: none !important; font-size: 1em; }
        #abfallio-root .abfallio-map-side .search-results { max-height: 240px; overflow-y: auto; }
        #abfallio-root .abfallio-map-info { margin: 0.75rem 0; padding: 0.75rem; border: 1px solid #e0e0e0; border-radius: 8px; background: #fafafa; font-size: 0.9em; }
        #abfallio-root .abfallio-map-info h4 { margin: 0 0 0.15rem; font-size: 1.05em; color: #1b5e20 !important; }
        #abfallio-root .abfallio-map-info .abfallio-map-type { color: #666 !important; font-size: 0.85em; margin-bottom: 0.5rem; }
        #abfallio-root .abfallio-map-op { display: flex; gap: 0.6rem; align-items: center; justify-content: space-between; padding: 0.5rem 0; border-top: 1px solid #e8e8e8; }
        #abfallio-root .abfallio-map-op .t { font-weight: 600; color: #333 !important; }
        #abfallio-root .abfallio-map-op .s { color: #666 !important; font-size: 0.85em; }
        #abfallio-root .abfallio-map-op .btn { white-space: nowrap; padding: 6px 12px; font-size: 0.9em; }
        #abfallio-root .abfallio-map-muted { color: #777 !important; font-size: 0.85em; margin: 0.25rem 0; }
        #abfallio-root .abfallio-map-legend { list-style: none; display: flex; flex-wrap: wrap; gap: 0.35rem 1rem; font-size: 0.82em; margin: 0.25rem 0 0.4rem; }
        #abfallio-root .abfallio-map-legend li { display: flex; align-items: center; gap: 0.35rem; color: #555 !important; }
        #abfallio-root .abfallio-map-legend .sw { display: inline-block; width: 14px; height: 14px; border-radius: 3px; border: 1px solid #b0bec5; }
        #abfallio-root .abfallio-map-legend .sw-full { background: #43a047; }
        #abfallio-root .abfallio-map-legend .sw-part { background: #a5d6a7; }
        #abfallio-root .abfallio-map-legend .sw-none { background: #eceff1; }
        #abfallio-root .abfallio-map-legend .sw-cur { background: #fff; border: 2px solid #e65100; }
        #abfallio-root .abfallio-provider-box { margin-bottom: 1.25rem; padding: 0.55rem 1rem; border: 1px solid #e0e0e0; border-radius: 8px; background: #fafafa; }
        #abfallio-root .abfallio-provider-box > summary { cursor: pointer; color: #444 !important; font-size: 0.95em; }
        #abfallio-root .abfallio-provider-box > summary strong { color: #1b5e20 !important; }
        #abfallio-root .abfallio-provider-change { margin-left: 0.5rem; color: #1565c0 !important; font-size: 0.88em; text-decoration: underline; }
        #abfallio-root .abfallio-provider-box[open] .abfallio-provider-change { display: none; }
        #abfallio-root .abfallio-calendar-hint { font-size: 0.8rem; line-height: 1.4; font-weight: normal; color: #666 !important; margin-top: 0.5rem; }
        #abfallio-root .abfallio-map-attr { margin-top: 0.5rem; font-size: 0.72em; color: #888 !important; }
WASTE_CSS;

if ($use_loxberry_frame) {
    // Injected into <head> via LB template (global $htmlhead). Stock jQuery (1.12) is already loaded — do not add a second jQuery.
    global $htmlhead;
    global $navbar;
    // Plugin icon for the browser tab, inserted after LoxBerry's default favicons. An .ico wins in
    // Chrome over LoxBerry's PNG favicons with sizes="16x16/32x32"; a PNG without sizes does not.
    $htmlhead = '<link rel="icon" type="image/x-icon" href="favicon.ico">' . "
"
        . '<style>' . $waste_plugin_css . "</style>\n";
    $navbar = [];
    $tabKeys = [
        'status' => 'TAB_STATUS',
        'location' => 'TAB_LOCATION',
        'settings' => 'TAB_SETTINGS',
        'log' => 'TAB_LOG',
    ];
    $ti = 0;
    foreach ($tabKeys as $tk => $i18k) {
        $navbar[$ti++] = [
            'Name' => AbfallioI18N::t('TABS', $i18k),
            'URL' => abfallio_tab_href($tk, $activeLang),
            'active' => ($tab === $tk) ? 1 : 0,
        ];
    }
    LBWeb::lbheader(
        AbfallioI18N::t('COMMON', 'PLUGIN_TITLE'),
        '',
        ''
    );
} else {
    ?>
<!DOCTYPE html>
<html lang="<?= htmlspecialchars($activeLang) ?>">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title><?= htmlspecialchars(AbfallioI18N::t('COMMON', 'PLUGIN_TITLE')) ?> - Plugin</title>
    <style>
<?= $waste_plugin_css ?>
    </style>
</head>
<body>
<?php
}
?>
<div id="abfallio-root" class="plugin-container<?= $use_loxberry_frame ? ' abfallio-lb-embed' : '' ?>" data-active-tab="<?= htmlspecialchars($tab, ENT_QUOTES, 'UTF-8') ?>">
    <div class="plugin-header">
        <img src="icon_64.png" alt="<?= htmlspecialchars(AbfallioI18N::t('COMMON', 'PLUGIN_TITLE')) ?>" onerror="this.style.display='none'">
        <div>
            <h1><?= htmlspecialchars(AbfallioI18N::t('COMMON', 'PLUGIN_TITLE')) ?></h1>
            <div class="subtitle"><?= htmlspecialchars(AbfallioI18N::t('COMMON', 'PLUGIN_SUBTITLE')) ?></div>
        </div>
        <label class="lang-switch">
            <span><?= htmlspecialchars(AbfallioI18N::t('COMMON', 'LANGUAGE_LABEL')) ?>:</span>
            <select id="lang-switch" onchange="onLangChange(this.value)">
                <?php foreach ($availableLangs as $lc): ?>
                    <option value="<?= htmlspecialchars($lc) ?>"<?= $lc === $activeLang ? ' selected' : '' ?>>
                        <?= htmlspecialchars(AbfallioI18N::t('COMMON', 'LANGUAGE_OPTION_' . $lc, strtoupper($lc))) ?>
                    </option>
                <?php endforeach; ?>
            </select>
        </label>
    </div>

<?php
if (!$use_loxberry_frame) {
    $tabKeys = [
        'status' => 'TAB_STATUS',
        'location' => 'TAB_LOCATION',
        'settings' => 'TAB_SETTINGS',
        'log' => 'TAB_LOG',
    ];
    echo '<nav class="abfallio-subnav" role="tablist" aria-label="Sections">';
    foreach ($tabKeys as $tk => $i18k) {
        $u = htmlspecialchars(abfallio_tab_href($tk, $activeLang), ENT_QUOTES, 'UTF-8');
        $cls = 'abfallio-tab' . ($tab === $tk ? ' active' : '');
        echo '<a role="tab" class="' . htmlspecialchars($cls, ENT_QUOTES, 'UTF-8') . '" href="' . $u . '">' .
            htmlspecialchars(AbfallioI18N::t('TABS', $i18k)) . '</a>';
    }
    echo "</nav>\n";
}
?>

    <!-- STATUS TAB -->
    <div class="tab-content<?= $tab === 'status' ? ' active' : '' ?>" id="tab-status">
        <div id="status-alert"></div>
        <details class="alert alert-info intro-box intro-details" id="abfallio-getting-started">
            <summary>
                <span class="intro-summary-title"><?= htmlspecialchars(AbfallioI18N::t('INTRO', 'SUMMARY', AbfallioI18N::t('INTRO', 'TITLE'))) ?></span>
                <?php
                $introHint = trim((string) AbfallioI18N::t('INTRO', 'SUMMARY_HINT', ''));
                if ($introHint !== '') { ?>
                <span class="intro-summary-hint"><?= htmlspecialchars($introHint) ?></span>
                <?php } ?>
            </summary>
            <div class="intro-body">
                <p class="intro-lead"><?= htmlspecialchars(AbfallioI18N::t('INTRO', 'LEAD')) ?></p>
                <ol class="intro-steps">
                    <li><?= htmlspecialchars(AbfallioI18N::t('INTRO', 'STEP1')) ?></li>
                    <li><?= htmlspecialchars(AbfallioI18N::t('INTRO', 'STEP2')) ?></li>
                    <li><?= htmlspecialchars(AbfallioI18N::t('INTRO', 'STEP3')) ?></li>
                    <li><?= htmlspecialchars(AbfallioI18N::t('INTRO', 'STEP4')) ?></li>
                </ol>
                <p class="intro-footnote" style="margin-top:0.75em;font-size:0.9em;opacity:0.95;"><?= htmlspecialchars(AbfallioI18N::t('INTRO', 'FOOTNOTE')) ?></p>
            </div>
        </details>
        <details class="alert intro-box intro-details" id="abfallio-legal-disclaimer" style="margin-top:12px; border:1px solid #cfd8dc; background:#f5f5f5;">
            <summary style="cursor:pointer; font-size:0.9em; color:#444;"><?= htmlspecialchars(AbfallioI18N::t('INTRO', 'LEGAL_SUMMARY')) ?></summary>
            <div class="intro-body" style="padding-top:0.5rem; font-size:0.86em; line-height:1.55; color:#444;">
                <?php th('INTRO', 'LEGAL_BLOCK_HTML'); ?>
            </div>
        </details>
        <div class="status-grid" id="status-grid">
            <div class="status-card" id="sc-cookie">
                <div class="label"><?= htmlspecialchars(AbfallioI18N::t('STATUS', 'LABEL_DATA_SOURCE')) ?></div>
                <div class="value" id="status-cookie"><?= htmlspecialchars(AbfallioI18N::t('STATUS', 'MSG_STATUS_LOADING')) ?></div>
            </div>
            <div class="status-card" id="sc-location">
                <div class="label"><?= htmlspecialchars(AbfallioI18N::t('STATUS', 'LABEL_REGION_AND_ADDRESS')) ?></div>
                <div class="value" id="status-location">-</div>
            </div>
            <div class="status-card" id="sc-fetch">
                <div class="label"><?= htmlspecialchars(AbfallioI18N::t('STATUS', 'LABEL_LAST_FETCH')) ?></div>
                <div class="value" id="status-fetch">-</div>
            </div>
            <div class="status-card" id="sc-next">
                <div class="label"><?= htmlspecialchars(AbfallioI18N::t('STATUS', 'LABEL_NEXT_FETCH')) ?></div>
                <div class="value" id="status-next">-</div>
            </div>
            <div class="status-card" id="sc-calendar">
                <div class="label"><?= htmlspecialchars(AbfallioI18N::t('STATUS', 'LABEL_CALENDAR_END')) ?></div>
                <div class="value" id="status-calendar">-</div>
            </div>
            <div class="status-card" id="sc-count">
                <div class="label"><?= htmlspecialchars(AbfallioI18N::t('STATUS', 'LABEL_CATEGORIES')) ?></div>
                <div class="value" id="status-count">-</div>
            </div>
            <div class="status-card" id="sc-mqtt">
                <div class="label"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_MQTT_STATUS')) ?></div>
                <div class="value" id="status-mqtt">-</div>
            </div>
        </div>

        <h3 style="margin-bottom: 12px;"><?= htmlspecialchars(AbfallioI18N::t('STATUS', 'TITLE_DATA')) ?></h3>
        <div id="termine-container">
            <p style="color: #999;"><?= htmlspecialchars(AbfallioI18N::t('STATUS', 'MSG_LOADING')) ?></p>
        </div>

        <div class="btn-group">
            <button class="btn btn-primary" id="btn-fetch" onclick="doFetch()"><?= htmlspecialchars(AbfallioI18N::t('STATUS', 'BTN_FETCH')) ?></button>
            <button class="btn btn-secondary" id="btn-download" onclick="downloadJSON()"><?= htmlspecialchars(AbfallioI18N::t('STATUS', 'BTN_DOWNLOAD')) ?></button>
        </div>
    </div>

    <!-- LOCATION TAB: Entsorgungsregion zuerst, dann Straße -->
    <div class="tab-content<?= $tab === 'location' ? ' active' : '' ?>" id="tab-location">
        <details class="abfallio-map-box" id="abfallio-map-box" data-testid="abfallio-map-box" open>
            <summary><?= htmlspecialchars(AbfallioI18N::t('MAP', 'SECTION')) ?></summary>
            <p class="abfallio-map-intro"><?= htmlspecialchars(AbfallioI18N::t('MAP', 'INTRO')) ?></p>
            <div class="abfallio-map-layout">
                <div class="abfallio-map-stage" id="abfallio-map-stage">
                    <div class="abfallio-map-zoom">
                        <button type="button" data-zoom="in" title="<?= htmlspecialchars(AbfallioI18N::t('MAP', 'ZOOM_IN')) ?>">+</button>
                        <button type="button" data-zoom="out" title="<?= htmlspecialchars(AbfallioI18N::t('MAP', 'ZOOM_OUT')) ?>">−</button>
                        <button type="button" data-zoom="reset" title="<?= htmlspecialchars(AbfallioI18N::t('MAP', 'ZOOM_RESET')) ?>">⤢</button>
                    </div>
                    <div class="abfallio-map-tip" id="abfallio-map-tip" hidden></div>
                    <div class="abfallio-map-msg" id="abfallio-map-msg"><?= htmlspecialchars(AbfallioI18N::t('HAUSMUELL', 'MSG_LOADING')) ?></div>
                </div>
                <div class="abfallio-map-side">
                    <input type="text" id="abfallio-map-search" data-role="none" autocomplete="off" spellcheck="false"
                           placeholder="<?= htmlspecialchars(AbfallioI18N::t('MAP', 'SEARCH_PLACEHOLDER')) ?>">
                    <div class="search-results" id="abfallio-map-results" style="display:none;"></div>
                    <div class="abfallio-map-info" id="abfallio-map-info" data-testid="abfallio-map-info">
                        <p class="abfallio-map-muted"><?= htmlspecialchars(AbfallioI18N::t('MAP', 'PICK_HINT')) ?></p>
                    </div>
                    <ul class="abfallio-map-legend">
                        <li><span class="sw sw-full"></span><?= htmlspecialchars(AbfallioI18N::t('MAP', 'LEGEND_FULL')) ?></li>
                        <li><span class="sw sw-part"></span><?= htmlspecialchars(AbfallioI18N::t('MAP', 'LEGEND_PART')) ?></li>
                        <li><span class="sw sw-none"></span><?= htmlspecialchars(AbfallioI18N::t('MAP', 'LEGEND_NONE')) ?></li>
                        <li><span class="sw sw-cur"></span><?= htmlspecialchars(AbfallioI18N::t('MAP', 'LEGEND_CURRENT')) ?></li>
                    </ul>
                    <p class="abfallio-map-muted"><?= htmlspecialchars(AbfallioI18N::t('MAP', 'HINT_ZOOM')) ?></p>
                </div>
            </div>
            <p class="abfallio-map-attr"><?= htmlspecialchars(AbfallioI18N::t('MAP', 'ATTRIBUTION')) ?></p>
        </details>

        <!-- Data source: normally set by the map above, so it only shows as one line; expand to change it by hand. -->
        <details class="abfallio-provider-box" id="abfallio-provider-box">
            <summary>
                <?= htmlspecialchars(AbfallioI18N::t('HAUSMUELL', 'LABEL_PROVIDER')) ?>:
                <strong id="abfallio-provider-current"><?= htmlspecialchars(AbfallioI18N::t('MAP', 'SRC_' . strtoupper((string) $provider))) ?></strong>
                <span class="abfallio-provider-change"><?= htmlspecialchars(AbfallioI18N::t('MAP', 'SOURCE_CHANGE')) ?></span>
            </summary>
        <div class="form-group abfallio-provider-switch" data-testid="abfallio-provider-switch" style="margin:0.6rem 0 0; padding:0.75rem 1rem; border:1px solid #e0e0e0; border-radius:8px; background:#fafafa;">
            <p class="abfallio-map-muted" style="margin:0 0 0.5rem;"><?= htmlspecialchars(AbfallioI18N::t('MAP', 'SOURCE_HINT')) ?></p>
            <!-- radios for every data source are built by abfallioGenericInit() from provider_info -->
            <small><?= htmlspecialchars(AbfallioI18N::t('HAUSMUELL', 'HELP_PROVIDER')) ?></small>
        </div>
        </details>

        <!-- Data sources: radios + sections are built by abfallioGenericInit() from provider_info / provider_current -->
        <div id="abfallio-generic-sections"></div>

        <!-- abfall.io extras: own service key + region list refresh; moved into the abfall.io section by JS -->
        <div id="abfallio-extras-abfallio" style="display:none;">
            <details class="abfallio-expert-service" style="margin: 0.75rem 0 0;">
                <summary style="cursor: pointer; font-size: 0.9em; color: #555;"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'EXPERT_SERVICE_TOGGLE')) ?></summary>
                <div class="form-group" style="margin-top:0.75rem; margin-bottom:0;">
                    <label for="service-key-expert"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_SERVICE_KEY')) ?></label>
                    <input type="text" id="service-key-expert" data-role="none" value="" placeholder="<?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'PLACEHOLDER_SERVICE_KEY')) ?>" maxlength="32" autocomplete="off" spellcheck="false" style="font-family: ui-monospace, monospace;">
                    <small><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'HELP_SERVICE_KEY')) ?></small>
                    <div style="margin-top:0.5rem;">
                        <button type="button" class="btn btn-secondary" id="btn-service-key-expert" onclick="abfallioUseExpertKey()"><?= htmlspecialchars(AbfallioI18N::t('GENERIC', 'BTN_USE_KEY')) ?></button>
                    </div>
                </div>
            </details>
            <div style="margin-top:0.75rem;">
                <button type="button" class="btn btn-secondary" id="btn-refresh-service-map" onclick="refreshServiceMapList()"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'BTN_REFRESH_SERVICE_MAP')) ?></button>
                <small style="display:block;margin-top:0.35em;"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'HELP_SERVICE_MAP_REFRESH')) ?></small>
            </div>
        </div>
    </div>

    <!-- SETTINGS TAB -->
    <div class="tab-content<?= $tab === 'settings' ? ' active' : '' ?>" id="tab-settings">
        <div id="settings-alert"></div>

        <h3 class="section-title" style="margin-top:0; padding-top:0; border-top:none;"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'SECTION_FETCHING')) ?></h3>

        <div class="form-row">
            <div class="form-group">
                <label><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_INTERVAL')) ?></label>
                <?php /* data-role="none" + text/numeric: LoxBerry's head.html sets $.mobile.degradeInputs.number,
                         which rebuilt these fields and left them empty and not editable. Range is enforced server-side. */ ?>
                <input type="text" inputmode="numeric" pattern="[0-9]*" data-role="none" id="fetch-interval" value="<?= $fetchInterval ?>" maxlength="3" autocomplete="off">
            </div>
            <div class="form-group">
                <label><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_FUZZ')) ?></label>
                <input type="text" inputmode="numeric" pattern="[0-9]*" data-role="none" id="fetch-fuzz" value="<?= $fetchFuzz ?>" maxlength="3" autocomplete="off">
                <small><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'HELP_FUZZ')) ?></small>
            </div>
        </div>

        <div class="form-group">
            <label for="categories-filter"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_CATEGORIES')) ?></label>
            <input type="text" id="categories-filter" list="categories-datalist" placeholder="<?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'PLACEHOLDER_CATEGORIES')) ?>" value="<?= htmlspecialchars($categoriesFilter) ?>" autocomplete="off">
            <datalist id="categories-datalist"></datalist>
            <small><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'HELP_CATEGORIES')) ?></small>
            <div id="category-filter-checkboxes" class="category-filter-checkboxes" role="group" aria-label="<?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'ARIA_CATEGORIES')) ?>"></div>
            <div style="margin-top:0.5rem;">
                <button type="button" class="btn btn-secondary" id="btn-reset-filter" onclick="abfallioResetFilter(this)"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'BTN_RESET_FILTER')) ?></button>
            </div>
        </div>

        <h3 class="section-title"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'SECTION_INTEGRATION')) ?></h3>
        <p style="font-size: 0.9em; color: #444; line-height: 1.5; margin: 0 0 10px;"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'HELP_INTEGRATION_INTRO')) ?></p>
        <ul style="font-size: 0.9em; color: #444; margin: 0 0 18px; padding-left: 1.25rem; line-height: 1.5;">
            <li style="margin-bottom: 0.4em;"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'HELP_INTEGRATION_BULLET_LOXONE')) ?></li>
            <li style="margin-bottom: 0.4em;"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'HELP_INTEGRATION_BULLET_MQTT')) ?></li>
            <li><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'HELP_INTEGRATION_BULLET_JSON')) ?></li>
        </ul>

        <h3 class="section-title"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'SECTION_MQTT')) ?></h3>

        <div class="form-group">
            <div class="checkbox-row">
                <input type="checkbox" id="mqtt-enabled"<?= $mqttEnabled ? ' checked' : '' ?>>
                <label for="mqtt-enabled" style="margin-bottom:0;"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_MQTT_ENABLE')) ?></label>
            </div>
            <small><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'HELP_MQTT')) ?></small>
        </div>

        <div class="form-group">
            <div class="checkbox-row">
                <input type="checkbox" id="mqtt-use-loxberry"<?= $mqttUseLb ? ' checked' : '' ?>>
                <label for="mqtt-use-loxberry" style="margin-bottom:0;"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_MQTT_USE_LOXBERRY')) ?></label>
            </div>
        </div>

        <div class="form-row">
            <div class="form-group">
                <label><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_MQTT_HOST')) ?></label>
                <input type="text" id="mqtt-host" value="<?= htmlspecialchars($mqttHost) ?>" placeholder="localhost">
            </div>
            <div class="form-group">
                <label><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_MQTT_PORT')) ?></label>
                <input type="text" inputmode="numeric" pattern="[0-9]*" data-role="none" id="mqtt-port" value="<?= $mqttPort ?>" maxlength="5" autocomplete="off">
            </div>
        </div>

        <div class="form-row">
            <div class="form-group">
                <label><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_MQTT_USER')) ?></label>
                <input type="text" id="mqtt-user" value="<?= htmlspecialchars($mqttUser) ?>" autocomplete="off">
            </div>
            <div class="form-group">
                <label><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_MQTT_PASSWORD')) ?></label>
                <input type="password" id="mqtt-password" value="" autocomplete="new-password"<?= $mqttPasswordSet ? ' placeholder="' . htmlspecialchars(AbfallioI18N::t('SETTINGS', 'PLACEHOLDER_MQTT_PASSWORD_SET')) . '"' : '' ?>>
                <?php if ($mqttPasswordSet): ?>
                <div class="checkbox-row" style="margin-top:4px;">
                    <input type="checkbox" id="mqtt-password-clear">
                    <label for="mqtt-password-clear" style="margin-bottom:0;"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_MQTT_PASSWORD_CLEAR')) ?></label>
                </div>
                <?php endif; ?>
            </div>
        </div>

        <div class="form-group">
            <div class="checkbox-row">
                <input type="checkbox" id="mqtt-tls"<?= $mqttTls ? ' checked' : '' ?> onchange="abfallioTlsToggled(this)">
                <label for="mqtt-tls" style="margin-bottom:0;"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_MQTT_TLS')) ?></label>
            </div>
            <small><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'HELP_MQTT_TLS')) ?></small>
        </div>

        <div class="form-row" id="mqtt-tls-fields"<?= $mqttTls ? '' : ' style="display:none;"' ?>>
            <div class="form-group">
                <label><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_MQTT_TLS_CA')) ?></label>
                <!-- Path is set by the upload (stored inside the plugin config folder); no typing, no terminal. -->
                <input type="hidden" id="mqtt-tls-ca" value="<?= htmlspecialchars($mqttTlsCa) ?>">
                <div id="mqtt-ca-info" style="margin-bottom:6px;"></div>
                <input type="file" id="mqtt-ca-file" accept=".crt,.pem,.cer,.der,.ca-bundle" style="display:none;" onchange="abfallioCaUpload(this)">
                <button type="button" class="btn" id="btn-mqtt-ca-upload" onclick="document.getElementById('mqtt-ca-file').click()"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'BTN_MQTT_CA_UPLOAD')) ?></button>
                <button type="button" class="btn" id="btn-mqtt-ca-remove" onclick="abfallioCaRemove(this)"<?= $mqttTlsCa === '' ? ' style="display:none;"' : '' ?>><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'BTN_MQTT_CA_REMOVE')) ?></button>
                <div id="mqtt-ca-msg" class="alert" style="display:none; margin-top:6px;"></div>
                <small style="display:block;"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'HELP_MQTT_TLS_CA')) ?></small>
            </div>
            <div class="form-group">
                <label><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_MQTT_TLS_SERVERNAME')) ?></label>
                <input type="text" id="mqtt-tls-servername" value="<?= htmlspecialchars($mqttTlsServername) ?>" placeholder="loxberry.local" autocomplete="off">
                <small><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'HELP_MQTT_TLS_SERVERNAME')) ?></small>
            </div>
        </div>

        <div class="form-row">
            <div class="form-group">
                <label><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_MQTT_TOPIC')) ?></label>
                <input type="text" id="mqtt-topic" value="<?= htmlspecialchars($mqttTopic) ?>" placeholder="abfallio">
            </div>
            <div class="form-group">
                <label>&nbsp;</label>
                <div class="checkbox-row">
                    <input type="checkbox" id="mqtt-retain"<?= $mqttRetain ? ' checked' : '' ?>>
                    <label for="mqtt-retain" style="margin-bottom:0;"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_MQTT_RETAIN')) ?></label>
                </div>
            </div>
        </div>

        <button class="btn btn-primary" id="btn-save-settings" onclick="saveSettings(null, null, this)"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'BTN_SAVE')) ?></button>
        <button class="btn" id="btn-mqtt-test" onclick="abfallioMqttTest(this)"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'BTN_MQTT_TEST')) ?></button>
        <div id="mqtt-test-result" class="alert" style="display:none; margin-top:8px;"></div>

        <h3 class="section-title"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'SECTION_LOXONE')) ?></h3>

        <div class="form-group">
            <label><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_LOXONE_ENDPOINT')) ?></label>
            <input type="text" readonly value="http://&lt;loxberry-ip&gt;/plugins/<?= htmlspecialchars($lbplugindir) ?>/loxone.php" style="background: #f8f9fa; color: #333; font-family: monospace;">
            <small><?= AbfallioI18N::t('SETTINGS', 'HELP_LOXONE_ENDPOINT') ?></small>
        </div>

        <div style="background: #f8f9fa; border-radius: 8px; padding: 16px; margin-top: 12px;">
            <p style="font-weight: 600; margin-bottom: 8px;"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'TITLE_LOXONE_PATTERNS')) ?></p>
            <p style="font-size: 0.85em; color: #666; margin-bottom: 12px;"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'HELP_LOXONE_PATTERNS')) ?></p>
            <table style="width: 100%; font-size: 0.85em; border-collapse: collapse;">
                <thead>
                    <tr style="border-bottom: 2px solid #ddd;">
                        <th style="text-align: left; padding: 6px 8px;"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'COL_LABEL')) ?></th>
                        <th style="text-align: left; padding: 6px 8px;"><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'COL_PATTERN')) ?></th>
                    </tr>
                </thead>
                <tbody id="loxone-patterns">
                    <tr><td style="padding: 6px 8px; border-bottom: 1px solid #eee;">Restabfall (Days)</td>
                        <td style="padding: 6px 8px; border-bottom: 1px solid #eee; font-family: monospace;">\iRestabfall_Days: \i\v</td></tr>
                    <tr><td style="padding: 6px 8px; border-bottom: 1px solid #eee;">Biotonne (Days)</td>
                        <td style="padding: 6px 8px; border-bottom: 1px solid #eee; font-family: monospace;">\iBiotonne_Days: \i\v</td></tr>
                    <tr><td style="padding: 6px 8px; border-bottom: 1px solid #eee;">Altpapier (Days)</td>
                        <td style="padding: 6px 8px; border-bottom: 1px solid #eee; font-family: monospace;">\iAltpapier_Days: \i\v</td></tr>
                </tbody>
            </table>
        </div>

        <div class="form-group" style="margin-top: 16px;">
            <label><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_LOXONE_SINGLE')) ?></label>
            <input type="text" readonly value="http://&lt;loxberry-ip&gt;/plugins/<?= htmlspecialchars($lbplugindir) ?>/loxone.php?cat=&lt;category&gt;" style="background: #f8f9fa; color: #333; font-family: monospace;">
            <small><?= AbfallioI18N::t('SETTINGS', 'HELP_LOXONE_SINGLE') ?></small>
        </div>

        <div class="form-group" style="margin-top: 8px;">
            <label><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_LOXONE_LIST')) ?></label>
            <input type="text" readonly value="http://&lt;loxberry-ip&gt;/plugins/<?= htmlspecialchars($lbplugindir) ?>/loxone.php?format=list" style="background: #f8f9fa; color: #333; font-family: monospace;">
            <small><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'HELP_LOXONE_LIST')) ?></small>
        </div>

        <div class="form-group" style="margin-top: 8px;">
            <label><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_LOXONE_JSON')) ?></label>
            <input type="text" readonly value="http://&lt;loxberry-ip&gt;/plugins/<?= htmlspecialchars($lbplugindir) ?>/index.php" style="background: #f8f9fa; color: #333; font-family: monospace;">
            <small><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'HELP_LOXONE_JSON')) ?></small>
        </div>

        <div class="form-group" style="margin-top: 8px;">
            <label><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'LABEL_DEBUG')) ?></label>
            <input type="text" readonly value="http://&lt;loxberry-ip&gt;/plugins/<?= htmlspecialchars($lbplugindir) ?>/loxone.php?debug" style="background: #f8f9fa; color: #333; font-family: monospace;">
            <small><?= htmlspecialchars(AbfallioI18N::t('SETTINGS', 'HELP_DEBUG')) ?></small>
        </div>
    </div>

    <!-- LOG TAB -->
    <div class="tab-content<?= $tab === 'log' ? ' active' : '' ?>" id="tab-log">
        <div class="btn-group" style="margin-bottom: 16px; margin-top: 0;">
            <button class="btn btn-secondary" onclick="loadLog()"><?= htmlspecialchars(AbfallioI18N::t('LOG', 'BTN_REFRESH')) ?></button>
            <button class="btn btn-danger" onclick="clearLog()"><?= htmlspecialchars(AbfallioI18N::t('LOG', 'BTN_CLEAR')) ?></button>
        </div>
        <div class="log-output" id="log-content"><?= htmlspecialchars(AbfallioI18N::t('LOG', 'MSG_LOADING')) ?></div>
    </div>
</div>

<script>
var ajaxUrl = 'ajax.php';
/** Last termine object from status (for category UI refresh). */
var abfallioLastTermine = {};
var L = <?= $dictJson ?>;
function tt(section, key, fallback) {
    if (L && L[section] && L[section][key] != null) return L[section][key];
    return fallback != null ? fallback : (section + '.' + key);
}

function onLangChange(lc) {
    var url = new URL(window.location.href);
    url.searchParams.set('lang', lc);
    window.location.href = url.toString();
}

function abfallioFormBody(obj) {
    var p = new URLSearchParams();
    Object.keys(obj).forEach(function(k) {
        var v = obj[k];
        p.set(k, v != null ? String(v) : '');
    });
    return p;
}

function abfallioGetJson(params) {
    var u = new URL(ajaxUrl, window.location.href);
    Object.keys(params).forEach(function(k) {
        u.searchParams.set(k, params[k]);
    });
    return fetch(u.toString(), { credentials: 'same-origin' })
        .then(function(r) {
            if (!r.ok) {
                return r.text().then(function(t) {
                    throw new Error('HTTP ' + r.status + ': ' + t.slice(0, 200));
                });
            }
            return r.json();
        });
}

/* Every POST carries this header; ajax.php refuses POSTs without it (CSRF protection). */
var ABFALLIO_POST_HEADERS = { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Abfallio-Request': '1' };

function abfallioEsc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function abfallioPostForm(obj) {
    return fetch(ajaxUrl, {
        method: 'POST',
        body: abfallioFormBody(obj),
        credentials: 'same-origin',
        headers: ABFALLIO_POST_HEADERS
    }).then(function(r) {
        if (!r.ok) {
            return r.text().then(function(t) {
                throw new Error('HTTP ' + r.status);
            });
        }
        return r.json();
    });
}

/** POST with timeout (used for actions with side effects such as fetch_now). */
function abfallioFetchWithTimeout(params, timeoutMs) {
    var c = new AbortController();
    var t = setTimeout(function() { c.abort(); }, timeoutMs);
    return fetch(ajaxUrl, {
        method: 'POST',
        body: abfallioFormBody(params),
        credentials: 'same-origin',
        headers: ABFALLIO_POST_HEADERS,
        signal: c.signal
    })
        .finally(function() { clearTimeout(t); })
        .then(function(r) {
            if (!r.ok) return r.text().then(function(tx) { throw new Error(tx.slice(0, 200)); });
            return r.json();
        });
}

/* Tabs: server-rendered (?tab=) + LoxBerry $navbar; no client-only .tab buttons. */
(function initAbfallioFromUrl() {
    var pc = document.querySelector('.plugin-container');
    var at = (pc && pc.getAttribute('data-active-tab')) || 'status';
    var u = new URL(window.location.href);
    if (at === 'status') {
        if (u.searchParams.get('dofetch') === '1') {
            u.searchParams.delete('dofetch');
            if (window.history && window.history.replaceState) {
                window.history.replaceState({}, '', u.toString());
            }
            doFetch();
        } else {
            loadStatus();
        }
    } else if (at === 'log') {
        loadLog();
    } else if (at === 'settings') {
        abfallioGetJson({ action: 'status' })
            .then(function(data) {
                if (data && !data.error) {
                    abfallioLastTermine = (data.cached_data && data.cached_data.termine) || {};
                    abfallioRefreshCategoryUI(abfallioLastTermine);
                }
            })
            .catch(function() { /* optional */ });
    }
})();

function abfallioSelectedFilterNames() {
    var inp = document.getElementById('categories-filter');
    if (!inp) return [];
    var raw = inp.value.trim();
    if (!raw) return [];
    return raw.split(',').map(function(s) { return s.trim(); }).filter(Boolean);
}

function abfallioSyncCheckboxesToInput() {
    var box = document.getElementById('category-filter-checkboxes');
    if (!box) return;
    var names = [];
    box.querySelectorAll('input.cat-filter-cb:checked').forEach(function(cb) {
        names.push(cb.value);
    });
    var inp = document.getElementById('categories-filter');
    if (!inp) return;
    if (names.length === 0) {
        inp.value = '';
    } else {
        inp.value = names.join(', ');
    }
}

function abfallioRefreshCategoryUI(termine) {
    termine = termine || {};
    var keys = Object.keys(termine).sort(function(a, b) { return a.localeCompare(b); });
    var dl = document.getElementById('categories-datalist');
    if (dl) {
        dl.innerHTML = '';
        keys.forEach(function(k) {
            var o = document.createElement('option');
            o.value = k;
            dl.appendChild(o);
        });
    }
    var box = document.getElementById('category-filter-checkboxes');
    if (!box) return;
    var selected = {};
    abfallioSelectedFilterNames().forEach(function(n) { selected[n] = true; });
    var hasFilter = Object.keys(selected).length > 0;
    box.innerHTML = '';
    if (keys.length === 0) {
        var p = document.createElement('p');
        p.style.cssText = 'color:#999;font-size:0.85em;margin:0;';
        p.textContent = tt('SETTINGS', 'MSG_CATEGORIES_NEED_FETCH');
        box.appendChild(p);
        return;
    }
    keys.forEach(function(k, idx) {
        var id = 'abfallio-cat-' + idx;
        var row = document.createElement('label');
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = 'cat-filter-cb';
        cb.id = id;
        cb.value = k;
        cb.checked = hasFilter ? !!selected[k] : false;
        cb.addEventListener('change', function() { abfallioSyncCheckboxesToInput(); });
        row.appendChild(cb);
        var span = document.createElement('span');
        span.textContent = k;
        row.appendChild(span);
        box.appendChild(row);
    });
}

var categoriesFilterInputBound = false;
function abfallioBindCategoriesFilterInput() {
    if (categoriesFilterInputBound) return;
    var inp = document.getElementById('categories-filter');
    if (!inp) return;
    categoriesFilterInputBound = true;
    inp.addEventListener('change', function() {
        abfallioRefreshCategoryUI(abfallioLastTermine);
    });
}
abfallioBindCategoriesFilterInput();

/** LoxBerry (jQuery Mobile) draws radios itself: redraw all after a change made by script (map, generic radios). */
function abfallioRefreshProviderRadios() {
    if (window.jQuery && window.jQuery.fn && window.jQuery.fn.checkboxradio) {
        try { window.jQuery('input[name="abfallio-provider"]').checkboxradio('refresh'); } catch (e) { /* not enhanced */ }
    }
}

function abfallioSetProvider(value, opts) {
    var radio = document.querySelector('input[name="abfallio-provider"][value="' + value + '"]');
    if (radio && !radio.checked) radio.checked = true;
    abfallioRefreshProviderRadios();
    abfallioGeneric.ids.forEach(function(p) {
        var el = document.getElementById('abfallio-provider-' + p);
        if (el) el.style.display = p === value ? '' : 'none';
    });
    var saved = abfallioPostForm({ action: 'set_provider', provider: value })
        .then(function(resp) {
            if (resp && resp.success) {
                showAlert('tab-location', tt('HAUSMUELL', 'MSG_PROVIDER_SAVED'), 'success');
            } else {
                showAlert('tab-location', 'Error: ' + ((resp && resp.error) || 'Unknown'), 'error');
            }
            return !!(resp && resp.success);
        })
        .catch(function() { showAlert('tab-location', tt('STATUS', 'MSG_CONNECTION_ERROR'), 'error'); return false; });
    // the map opens the steps itself (with its hint); a radio click shows the saved address of that source
    if (!opts || opts.open !== false) abfallioGenericOpen(value);
    var cur = document.getElementById('abfallio-provider-current');
    if (cur) cur.textContent = tt('MAP', 'SRC_' + String(value).toUpperCase(), value);
    return saved;
}

/* ---- Region map: supported districts, click → data source + region preset ---- */
var abfallioMap = { loaded: false, W: 1000, H: 1330, vb: null, svg: null, paths: {}, kreise: {}, cover: {}, ops: [], sel: null };

function abfallioMapInit() {
    var box = document.getElementById('abfallio-map-box');
    if (!box) return;
    var load = function() { if (box.open && !abfallioMap.loaded) { abfallioMap.loaded = true; abfallioMapLoad(); } };
    box.addEventListener('toggle', load);
    load();
}

function abfallioMapLoad() {
    var msg = document.getElementById('abfallio-map-msg');
    var get = function(u) { return fetch(u, { credentials: 'same-origin' }).then(function(r) { if (!r.ok) throw new Error(r.status); return r.json(); }); };
    Promise.all([get('region-map.json'), get('region-coverage.json')])
        .then(function(res) { abfallioMapBuild(res[0], res[1]); msg.style.display = 'none'; })
        .catch(function() { abfallioMap.loaded = false; msg.textContent = tt('MAP', 'LOAD_FAILED'); });
}

function abfallioMapSourceLabel(p) {
    return tt('MAP', 'SRC_' + String(p).toUpperCase(), p);
}

function abfallioMapBuild(geo, cov) {
    var M = abfallioMap, NS = 'http://www.w3.org/2000/svg';
    var stage = document.getElementById('abfallio-map-stage');
    M.W = geo.width; M.H = geo.height;
    M.ops = Array.isArray(cov.operators) ? cov.operators : [];
    M.ops.forEach(function(op) {
        (op.areas || []).forEach(function(a) {
            (M.cover[a.ags] = M.cover[a.ags] || []).push({ op: op, part: Array.isArray(a.part) ? a.part : null });
        });
    });
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', tt('MAP', 'SECTION'));
    geo.kreise.forEach(function(k) {
        var p = document.createElementNS(NS, 'path');
        var c = M.cover[k.ags];
        var full = c && c.some(function(e) { return !e.part; });
        p.setAttribute('d', k.d);
        p.setAttribute('class', 'k' + (c ? (full ? ' full' : ' part') : ''));
        p.setAttribute('data-ags', k.ags);
        svg.appendChild(p);
        M.paths[k.ags] = p;
        M.kreise[k.ags] = k;
    });
    var l = document.createElementNS(NS, 'path');
    l.setAttribute('d', geo.laender || '');
    l.setAttribute('class', 'laender');
    svg.appendChild(l);
    stage.appendChild(svg);
    M.svg = svg;
    abfallioMapSetView({ x: 0, y: 0, w: M.W, h: M.H });
    abfallioMapMarkCurrent();
    abfallioMapWire(stage, svg);
}

function abfallioMapMarkCurrent() {
    var M = abfallioMap, cur = abfallioGeneric.current;
    if (!M.svg) return; // map not built yet: called again when it is
    Object.keys(M.paths).forEach(function(a) { M.paths[a].classList.remove('cur'); });
    if (!cur || !cur.complete) return;
    if (cur.ags && M.paths[cur.ags]) M.paths[cur.ags].classList.add('cur');
    if (!cur.operator || (cur.ags && M.paths[cur.ags])) return;
    var key = String(cur.operator).toLowerCase(), areas = {};
    M.ops.forEach(function(op) {
        if (op.provider !== cur.provider || String(op.key).toLowerCase() !== key) return;
        op.areas.forEach(function(a) { if (M.paths[a.ags]) areas[a.ags] = 1; });
    });
    var list = Object.keys(areas);
    var mark = function(l) { l.forEach(function(a) { M.paths[a].classList.add('cur'); }); };
    if (list.length <= 1) { mark(list); return; }
    // One service for many districts (e.g. the MyMüll app): outline only the district(s) whose place names
    // occur in the saved address ("Borchen-Etteln" → Kreis Paderborn), else nothing rather than all of them.
    abfallioMapLoadPlaces(function() {
        if (abfallioGeneric.current !== cur) return;
        // whole words only: "Detmolder Straße" must not hit the village "Straß"
        var words = function(t) { return ' ' + hmFold(t).split(/[^a-z0-9]+/).filter(Boolean).join(' ') + ' '; };
        var full = words(cur.label || ''), best = 0, hit = [];
        list.forEach(function(a) {
            var sc = 0;
            M.places.forEach(function(p) {
                if (p.a !== a) return;
                if (full.indexOf(words(p.n)) !== -1) sc++;
                if (p.g && full.indexOf(words(p.g)) !== -1) sc++;
            });
            if (sc > best) { best = sc; hit = [a]; } else if (sc && sc === best) hit.push(a);
        });
        mark(hit.length <= 3 ? hit : []);
    });
}

function abfallioMapSetView(v) {
    var M = abfallioMap;
    var w = Math.min(M.W * 1.05, Math.max(M.W / 40, v.w));
    var h = w * M.H / M.W;
    var x = Math.min(M.W - w * 0.3, Math.max(-w * 0.7, v.x));
    var y = Math.min(M.H - h * 0.3, Math.max(-h * 0.7, v.y));
    M.vb = { x: x, y: y, w: w, h: h };
    M.svg.setAttribute('viewBox', x + ' ' + y + ' ' + w + ' ' + h);
}

function abfallioMapZoomAt(px, py, f) {
    var v = abfallioMap.vb;
    abfallioMapSetView({ x: px - (px - v.x) * f, y: py - (py - v.y) * f, w: v.w * f });
}

/** Client (screen) coordinates → map coordinates. */
function abfallioMapPoint(cx, cy) {
    var r = abfallioMap.svg.getBoundingClientRect(), v = abfallioMap.vb;
    return { x: v.x + (cx - r.left) / r.width * v.w, y: v.y + (cy - r.top) / r.height * v.h };
}

function abfallioMapWire(stage, svg) {
    var M = abfallioMap, tip = document.getElementById('abfallio-map-tip');
    var pointers = {}, start = null, moved = 0, pinch = null, downPath = null;
    svg.addEventListener('wheel', function(e) {
        e.preventDefault();
        var p = abfallioMapPoint(e.clientX, e.clientY);
        abfallioMapZoomAt(p.x, p.y, e.deltaY < 0 ? 0.8 : 1.25);
    }, { passive: false });
    svg.addEventListener('pointerdown', function(e) {
        pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
        var ids = Object.keys(pointers);
        if (ids.length === 1) {
            start = { x: e.clientX, y: e.clientY, vb: M.vb };
            moved = 0;
            downPath = e.target && e.target.classList && e.target.classList.contains('k') ? e.target : null;
        } else if (ids.length === 2) {
            var a = pointers[ids[0]], b = pointers[ids[1]];
            pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) };
            moved = 99;
        }
        try { svg.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
    });
    svg.addEventListener('pointermove', function(e) {
        if (!pointers[e.pointerId]) {
            var t = e.target;
            if (t && t.classList && t.classList.contains('k')) {
                var r = stage.getBoundingClientRect();
                var k = M.kreise[t.getAttribute('data-ags')];
                tip.textContent = k ? k.name : '';
                tip.style.left = (e.clientX - r.left) + 'px';
                tip.style.top = (e.clientY - r.top) + 'px';
                tip.hidden = false;
            } else {
                tip.hidden = true;
            }
            return;
        }
        pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
        tip.hidden = true;
        var ids = Object.keys(pointers);
        if (ids.length === 2 && pinch) {
            var a = pointers[ids[0]], b = pointers[ids[1]];
            var d = Math.hypot(a.x - b.x, a.y - b.y);
            if (d > 0) {
                var mid = abfallioMapPoint((a.x + b.x) / 2, (a.y + b.y) / 2);
                abfallioMapZoomAt(mid.x, mid.y, pinch.d / d);
                pinch.d = d;
            }
        } else if (ids.length === 1 && start) {
            var dx = e.clientX - start.x, dy = e.clientY - start.y;
            moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
            if (moved > 4) {
                svg.classList.add('dragging');
                var r2 = svg.getBoundingClientRect();
                abfallioMapSetView({ x: start.vb.x - dx / r2.width * start.vb.w, y: start.vb.y - dy / r2.height * start.vb.h, w: start.vb.w });
            }
        }
    });
    var up = function(e) {
        if (!pointers[e.pointerId]) return;
        delete pointers[e.pointerId];
        var left = Object.keys(pointers).length;
        if (left === 0) {
            svg.classList.remove('dragging');
            if (e.type === 'pointerup' && moved <= 4 && downPath) abfallioMapSelect(downPath.getAttribute('data-ags'), false);
            start = null; pinch = null; downPath = null;
        } else if (left === 1) {
            var id = Object.keys(pointers)[0];
            start = { x: pointers[id].x, y: pointers[id].y, vb: M.vb };
            pinch = null;
        }
    };
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('pointerleave', function() { tip.hidden = true; });
    stage.querySelectorAll('.abfallio-map-zoom button').forEach(function(b) {
        b.addEventListener('click', function() {
            var z = b.getAttribute('data-zoom'), v = M.vb;
            if (z === 'reset') { abfallioMapSetView({ x: 0, y: 0, w: M.W }); return; }
            abfallioMapZoomAt(v.x + v.w / 2, v.y + v.h / 2, z === 'in' ? 0.67 : 1.5);
        });
    });
    var q = document.getElementById('abfallio-map-search');
    q.addEventListener('input', function() { abfallioMapSearch(q.value); });
}

function abfallioMapSelect(ags, zoom, place) {
    var M = abfallioMap, p = M.paths[ags], k = M.kreise[ags];
    if (!p || !k) return;
    M.place = place ? { ags: ags, n: place.n, g: place.g } : null;
    if (M.sel && M.paths[M.sel]) M.paths[M.sel].classList.remove('sel');
    p.classList.add('sel');
    M.sel = ags;
    if (zoom) {
        var b = p.getBBox();
        var w = Math.max(b.width, b.height * M.W / M.H) * 2.2;
        w = Math.max(w, M.W / 8);
        var h = w * M.H / M.W;
        abfallioMapSetView({ x: b.x + b.width / 2 - w / 2, y: b.y + b.height / 2 - h / 2, w: w });
    }
    var info = document.getElementById('abfallio-map-info');
    info.innerHTML = '';
    var h4 = document.createElement('h4');
    h4.textContent = k.name;
    info.appendChild(h4);
    var ty = document.createElement('div');
    ty.className = 'abfallio-map-type';
    ty.textContent = k.type;
    info.appendChild(ty);
    var entries = (M.cover[ags] || []).slice().sort(function(a, b) { return (a.part ? 1 : 0) - (b.part ? 1 : 0); });
    if (entries.length === 0) {
        var none = document.createElement('p');
        none.className = 'abfallio-map-muted';
        none.textContent = tt('MAP', 'NO_SOURCE');
        info.appendChild(none);
        // Many operators offer a calendar subscription: offer the generic calendar-link source.
        var icsRow = document.createElement('div');
        icsRow.className = 'abfallio-map-op';
        var icsTxt = document.createElement('div');
        icsTxt.className = 's';
        icsTxt.textContent = tt('MAP', 'ICS_HINT');
        var icsBtn = document.createElement('button');
        icsBtn.type = 'button';
        icsBtn.className = 'btn btn-secondary';
        icsBtn.textContent = tt('MAP', 'BTN_ICS');
        icsBtn.addEventListener('click', function() { abfallioMapChoose({ provider: 'ics', key: '', title: k.name, ags: ags }); });
        icsRow.appendChild(icsTxt);
        icsRow.appendChild(icsBtn);
        info.appendChild(icsRow);
        return;
    }
    entries.forEach(function(e) {
        var row = document.createElement('div');
        row.className = 'abfallio-map-op';
        var txt = document.createElement('div');
        var t = document.createElement('div');
        t.className = 't';
        t.textContent = e.op.title;
        var s = document.createElement('div');
        s.className = 's';
        s.textContent = abfallioMapSourceLabel(e.op.provider) + (e.part ? ' · ' + tt('MAP', 'ONLY') + ' ' + e.part.join(', ') : '');
        txt.appendChild(t);
        txt.appendChild(s);
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-primary';
        btn.textContent = tt('MAP', 'BTN_TAKE');
        btn.addEventListener('click', function() { abfallioMapChoose(e.op); });
        row.appendChild(txt);
        row.appendChild(btn);
        info.appendChild(row);
    });
}

/** Municipality / village index (~1 MB, ~48,000 names): fetched once, on first use; `done` runs when it is there. */
function abfallioMapLoadPlaces(done) {
    var M = abfallioMap;
    if (M.places) return;
    (M.placesWaiting = M.placesWaiting || []).push(done);
    if (M.placesLoading) return;
    M.placesLoading = true;
    var finish = function(list) {
        M.places = list;
        var w = M.placesWaiting; M.placesWaiting = [];
        w.forEach(function(f) { try { f(); } catch (e) { /* ignore */ } });
    };
    fetch('region-places.json', { credentials: 'same-origin' })
        .then(function(r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function(d) {
            // Flatten once: [{n: name, g: municipality, f: folded name, a: district}]
            var list = [];
            Object.keys(d).forEach(function(a) {
                (d[a] || []).forEach(function(e) {
                    var i = e.indexOf('|');
                    var n = i < 0 ? e : e.slice(0, i);
                    list.push({ n: n, g: i < 0 ? '' : e.slice(i + 1), f: hmFold(n), a: a });
                });
            });
            finish(list);
        })
        .catch(function() { finish([]); });
}

function abfallioMapSearch(q) {
    var M = abfallioMap, el = document.getElementById('abfallio-map-results');
    var f = hmFold(String(q || '').trim());
    if (f.length < 2) { el.innerHTML = ''; el.style.display = 'none'; return; }
    // Municipality / village index (~1 MB, ~48,000 names): fetched on the first search only.
    abfallioMapLoadPlaces(function() { abfallioMapSearch(document.getElementById('abfallio-map-search').value); });
    var hits = [], seen = {};
    // score: 0 = exact name, 1 = name starts with the query, 2 = contained anywhere
    var score = function(name) { var n = hmFold(name); return n === f ? 0 : n.indexOf(f) === 0 ? 1 : n.indexOf(f) !== -1 ? 2 : -1; };
    var push = function(sc, kind, label, ags, place) {
        if (sc < 0 || seen[label + '|' + ags]) return;
        seen[label + '|' + ags] = 1;
        hits.push({ sc: sc, kind: kind, label: label, ags: ags, place: place || null });
    };
    Object.keys(M.kreise).forEach(function(a) {
        var k = M.kreise[a];
        push(score(k.name), 0, k.name + ' (' + k.type + ')', a);
    });
    M.ops.forEach(function(op) {
        if (op.areas.length) push(score(op.title), 1, op.title + ' · ' + abfallioMapSourceLabel(op.provider), op.areas[0].ags);
    });
    (M.places || []).forEach(function(p) {
        var pos = p.f.indexOf(f);
        if (pos < 0 || !M.kreise[p.a]) return;
        push(p.f === f ? 0 : pos === 0 ? 1 : 2, 2, p.n + (p.g ? ' (' + p.g + ')' : '') + ' – ' + M.kreise[p.a].name, p.a, p);
    });
    hits.sort(function(x, y) { return x.sc - y.sc || x.kind - y.kind || x.label.localeCompare(y.label, 'de'); });
    hits = hits.slice(0, 15);
    el.innerHTML = '';
    if (hits.length === 0) {
        el.innerHTML = '<div class="search-result-msg" style="color:#999;">' + tt(M.places ? 'LOCATION' : 'HAUSMUELL', M.places ? 'MSG_NO_RESULTS' : 'MSG_LOADING') + '</div>';
    }
    hits.forEach(function(h) {
        var d = document.createElement('div');
        d.className = 'search-result';
        d.textContent = h.label;
        if (M.cover[h.ags]) d.style.fontWeight = '600';
        d.onclick = function() { el.style.display = 'none'; abfallioMapSelect(h.ags, true, h.place); };
        el.appendChild(d);
    });
    el.style.display = 'block';
}

/** Take over an operator from the map: switch the data source, preselect its region, start the address cascade. */
function abfallioMapChoose(op) {
    var M = abfallioMap;
    var radio = document.querySelector('input[name="abfallio-provider"][value="' + op.provider + '"]');
    if (!radio) return;
    var saved = radio.checked ? Promise.resolve(true) : abfallioSetProvider(op.provider, { open: false });
    var hint = { ags: op.ags || M.sel || '', ort: op.title, operator: op.key || undefined };
    // place searched on the map → the provider may preselect it (contract: LocationHint.place)
    if (M.place && M.sel === M.place.ags) hint.place = M.place.g ? { name: M.place.n, municipality: M.place.g } : { name: M.place.n };
    saved.then(function() {
        abfallioGenericOpen(op.provider, hint);
        var info = abfallioGeneric.infos[op.provider];
        showAlert('tab-location', tt('MAP', info && info.input === 'form' ? 'MSG_TAKEN_GENERIC' : 'MSG_TAKEN').replace('%s', op.title), 'success');
        var section = document.getElementById('abfallio-provider-' + op.provider);
        if (section && section.scrollIntoView) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
}

function hmFold(s) {
    return String(s || '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/* ---- Data sources: one generic renderer for every provider (see docs/provider-contract.md) ----
 * Radios and sections are built from provider_info, the saved address comes from provider_current,
 * every step from provider_step (kinds: choose, form, done, error). A new provider needs no UI code. */
var abfallioGeneric = { infos: {}, ids: [], cur: null, seq: 0, current: null };

function abfallioGenericTitle(info) {
    return tt('GENERIC', 'PROVIDER_' + String(info.id).toUpperCase(), info.title);
}

/** Provider-specific text first (KEY_<PROVIDER>), then the shared one (KEY), then the fallback. */
function abfallioGenericText(id, key, fallback) {
    return tt('GENERIC', key + '_' + String(id).toUpperCase(), tt('GENERIC', key, fallback));
}

function abfallioGenericInit() {
    var box = document.getElementById('abfallio-generic-sections');
    if (!box) return;
    Promise.all([abfallioGetJson({ action: 'provider_info' }), abfallioGetJson({ action: 'provider_current' })])
        .then(function(res) {
            var list = res[0], current = res[1];
            if (!Array.isArray(list)) return;
            abfallioGeneric.current = current && current.provider ? current : null;
            var active = abfallioGeneric.current ? abfallioGeneric.current.provider : '';
            var radios = document.querySelector('.abfallio-provider-switch');
            var help = radios ? radios.querySelector('small') : null;
            list.filter(function(i) { return i && /^[a-z][a-z0-9_-]{1,31}$/.test(i.id); }).forEach(function(info) {
                abfallioGeneric.infos[info.id] = info;
                abfallioGeneric.ids.push(info.id);
                if (radios) {
                    var lab = document.createElement('label');
                    lab.style.cssText = 'display:flex; gap:0.5rem; align-items:flex-start; font-weight:normal; margin:0.2rem 0;';
                    var inp = document.createElement('input');
                    inp.type = 'radio';
                    inp.name = 'abfallio-provider';
                    inp.value = info.id;
                    inp.checked = info.id === active;
                    inp.style.cssText = 'width:auto; margin-top:0.3em;';
                    // jQuery Mobile switches its radios with jQuery's trigger('change'), which never reaches a
                    // native addEventListener handler: bind through jQuery when it is there (it also sees native events).
                    var onPick = function() { if (inp.checked) abfallioSetProvider(info.id); };
                    if (window.jQuery) window.jQuery(inp).on('change', onPick);
                    else inp.addEventListener('change', onPick);
                    var sp = document.createElement('span');
                    sp.textContent = abfallioGenericTitle(info);
                    lab.appendChild(inp);
                    lab.appendChild(sp);
                    radios.insertBefore(lab, help);
                    // Same look as LoxBerry's other radios (jQuery Mobile enhances only at page load).
                    if (window.jQuery && window.jQuery.fn && window.jQuery.fn.checkboxradio) {
                        try { window.jQuery(inp).checkboxradio(); } catch (e) { /* standalone page without jQM */ }
                    }
                }
                var sec = document.createElement('div');
                sec.id = 'abfallio-provider-' + info.id;
                sec.className = 'abfallio-generic';
                sec.setAttribute('data-testid', 'abfallio-provider-' + info.id);
                sec.style.display = info.id === active ? '' : 'none';
                var h = document.createElement('h3');
                h.className = 'section-title';
                h.style.cssText = 'margin-top:0; padding-top:0; border-top:none;';
                h.textContent = abfallioGenericTitle(info);
                var notes = document.createElement('p');
                notes.className = 'abfallio-map-muted';
                notes.style.marginBottom = '0.75rem';
                notes.textContent = tt('GENERIC', 'NOTES_' + String(info.id).toUpperCase(), info.notes || '');
                var step = document.createElement('div');
                step.className = 'abfallio-generic-step';
                var msg = document.createElement('div');
                msg.className = 'abfallio-generic-msg';
                msg.style.cssText = 'display:none; margin:0.5rem 0 0.75rem;';
                sec.appendChild(h);
                sec.appendChild(notes);
                sec.appendChild(step);
                sec.appendChild(msg);
                // provider extras rendered by the page (e.g. abfall.io: own key, region list refresh)
                var extras = document.getElementById('abfallio-extras-' + info.id);
                if (extras) { extras.style.display = ''; sec.appendChild(extras); }
                box.appendChild(sec);
            });
            var cur = document.getElementById('abfallio-provider-current');
            if (cur && active) cur.textContent = tt('MAP', 'SRC_' + active.toUpperCase(), active);
            abfallioMapMarkCurrent();
            if (active) abfallioGenericShowCurrent(active, abfallioGeneric.current);
        })
        .catch(function() { abfallioGenericMsgAny(tt('HAUSMUELL', 'MSG_LOAD_FAILED'), '#c62828'); });
}

function abfallioGenericSection(id) {
    return document.getElementById('abfallio-provider-' + id);
}

function abfallioGenericMsg(id, text, color) {
    var sec = abfallioGenericSection(id);
    var el = sec ? sec.querySelector('.abfallio-generic-msg') : null;
    if (!el) return;
    if (!text) { el.style.display = 'none'; el.textContent = ''; return; }
    el.style.display = 'block';
    el.style.color = color || '#999';
    el.textContent = text;
}

function abfallioGenericMsgAny(text, color) {
    var box = document.getElementById('abfallio-generic-sections');
    if (box) { box.textContent = text; box.style.color = color || ''; }
}

/** Saved address of a source: show it (with change / delete), or start/continue the steps. */
function abfallioGenericShowCurrent(id, current) {
    if (current && current.provider === id && current.complete) {
        abfallioGenericRenderSaved(id, current);
        return;
    }
    var st = current && current.provider === id && current.state ? current.state : null;
    if (st && Object.keys(st).length) abfallioGenericRequest({ provider: id, state: st });
    else abfallioGenericRequest({ provider: id });
}

/** Open a source: with a hint (map) the steps start fresh; otherwise its saved address is shown. */
function abfallioGenericOpen(id, hint) {
    abfallioGeneric.cur = { id: id, hint: hint || null };
    if (hint) {
        abfallioGenericRequest({ provider: id, hint: hint });
        return;
    }
    var my = ++abfallioGeneric.seq;
    abfallioGetJson({ action: 'provider_current', provider: id })
        .then(function(current) { if (my === abfallioGeneric.seq) abfallioGenericShowCurrent(id, current); })
        .catch(function() { if (my === abfallioGeneric.seq) abfallioGenericRequest({ provider: id }); });
}

function abfallioGenericRequest(req) {
    var my = ++abfallioGeneric.seq;
    abfallioGenericMsg(req.provider, tt('HAUSMUELL', 'MSG_LOADING'));
    abfallioPostForm({ action: 'provider_step', req: JSON.stringify(req) })
        .then(function(step) {
            if (my !== abfallioGeneric.seq) return; // a newer request superseded this one
            abfallioGenericMsg(req.provider, '');
            abfallioGenericRender(req.provider, step || { kind: 'error', code: 'NETWORK', message: '', state: req.state || {} });
        })
        .catch(function() {
            if (my === abfallioGeneric.seq) abfallioGenericMsg(req.provider, tt('STATUS', 'MSG_CONNECTION_ERROR'), '#c62828');
        });
}

function abfallioGenericNext(id, state, pick) {
    var req = { provider: id, state: state || {} };
    if (pick) req.pick = pick;
    if (abfallioGeneric.cur && abfallioGeneric.cur.id === id && abfallioGeneric.cur.hint) req.hint = abfallioGeneric.cur.hint;
    abfallioGenericRequest(req);
}

function abfallioGenericButton(text, cls, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn ' + cls;
    b.textContent = text;
    b.addEventListener('click', function() { onClick(b); });
    return b;
}

function abfallioGenericRenderSaved(id, current) {
    var sec = abfallioGenericSection(id);
    if (!sec) return;
    var box = sec.querySelector('.abfallio-generic-step');
    box.innerHTML = '';
    var saved = document.createElement('div');
    saved.className = 'selected-location abfallio-generic-saved';
    var strong = document.createElement('strong');
    strong.textContent = tt('GENERIC', 'SAVED') + ' ';
    saved.appendChild(strong);
    saved.appendChild(document.createTextNode(current.label || '—'));
    box.appendChild(saved);
    var row = document.createElement('div');
    row.style.cssText = 'display:flex; flex-wrap:wrap; gap:0.5rem;';
    row.appendChild(abfallioGenericButton(tt('GENERIC', 'BTN_CHANGE'), 'btn-secondary', function() {
        // start again at the saved operator (portal, district, region …); a calendar link opens its form
        abfallioGeneric.cur = { id: id, hint: current.operator ? { operator: current.operator } : null };
        if (current.operator) abfallioGenericRequest({ provider: id, hint: { operator: current.operator } });
        else abfallioGenericRequest({ provider: id, state: current.state || {} });
    }));
    row.appendChild(abfallioGenericButton(abfallioGenericText(id, 'BTN_DELETE', ''), 'btn-secondary', function() { abfallioGenericReset(id); }));
    box.appendChild(row);
}

function abfallioGenericRender(id, step) {
    var sec = abfallioGenericSection(id);
    if (!sec) return;
    var box = sec.querySelector('.abfallio-generic-step');
    box.innerHTML = '';
    // provider-specific text first (LEVEL_<LEVEL>_<PROVIDER>), then the shared one (LEVEL_<LEVEL>), then the provider's own
    var label = function(level, fallback) {
        return abfallioGenericText(id, 'LEVEL_' + String(level).toUpperCase(), fallback || level);
    };

    if (step.kind === 'choose') {
        var group = document.createElement('div');
        group.className = 'form-group';
        var lab = document.createElement('label');
        lab.textContent = label(step.level, step.label);
        var filter = document.createElement('input');
        filter.type = 'text';
        filter.setAttribute('data-role', 'none');
        filter.className = 'abfallio-generic-filter';
        filter.placeholder = tt('HAUSMUELL', 'PLACEHOLDER_FILTER');
        var list = document.createElement('div');
        list.className = 'search-results';
        list.style.cssText = 'display:block; max-height:320px; overflow-y:auto;';
        var draw = function() {
            var q = hmFold(filter.value.trim());
            list.innerHTML = '';
            var shown = (step.options || []).filter(function(o) { return q === '' || hmFold(o.name).indexOf(q) !== -1 || hmFold(o.hint || '').indexOf(q) !== -1; });
            if (shown.length === 0) {
                var none = document.createElement('div');
                none.className = 'search-result-msg';
                none.style.color = '#999';
                none.textContent = tt('HAUSMUELL', 'MSG_NO_RESULTS');
                list.appendChild(none);
            }
            shown.forEach(function(o) {
                var d = document.createElement('div');
                d.className = 'search-result';
                d.textContent = o.name + (o.hint ? ' (' + o.hint + ')' : '');
                d.onclick = function() { abfallioGenericNext(id, step.state, { level: step.level, option: o }); };
                list.appendChild(d);
            });
        };
        filter.addEventListener('input', draw);
        // Place searched on the map that the provider could not pick on its own (several entries match, e.g. a town
        // split into "Borchen-Alfen", "Borchen-Etteln" …): pre-filter the place list with it, once.
        var cur = abfallioGeneric.cur;
        var ph = cur && cur.id === id && cur.hint && cur.hint.place;
        if (ph && !cur.placeUsed && /^(city|place|ort|ortsteil|kommune|bezirk|area|loc\d)$/.test(step.level)) {
            [ph.municipality, ph.name].filter(Boolean).some(function(c) {
                var q = hmFold(c);
                if (!(step.options || []).some(function(o) { return hmFold(o.name).indexOf(q) !== -1; })) return false;
                filter.value = c;
                cur.placeUsed = true;
                return true;
            });
        }
        group.appendChild(lab);
        if (step.searchable || filter.value || (step.options || []).length > 12) group.appendChild(filter);
        group.appendChild(list);
        box.appendChild(group);
        draw();
        box.appendChild(abfallioGenericButton(tt('GENERIC', 'BTN_RESTART'), 'btn-secondary', function() { abfallioGenericOpen(id); }));
        return;
    }

    if (step.kind === 'form') {
        var inputs = {};
        (step.fields || []).forEach(function(f) {
            var g = document.createElement('div');
            g.className = 'form-group';
            var l = document.createElement('label');
            l.textContent = label('FIELD_' + f.name, f.label);
            var i = document.createElement('input');
            i.type = 'text';
            i.setAttribute('data-role', 'none');
            i.autocomplete = 'off';
            i.spellcheck = false;
            i.placeholder = f.placeholder || '';
            i.value = f.value || '';
            i.style.fontFamily = f.type === 'url' ? 'ui-monospace, monospace' : '';
            inputs[f.name] = i;
            g.appendChild(l);
            g.appendChild(i);
            box.appendChild(g);
        });
        box.appendChild(abfallioGenericButton(tt('GENERIC', 'BTN_CHECK'), 'btn-primary', function() {
            var values = {};
            Object.keys(inputs).forEach(function(k) { values[k] = inputs[k].value.trim(); });
            abfallioGenericNext(id, step.state, { level: step.level, values: values });
        }));
        return;
    }

    if (step.kind === 'done') {
        var ok = document.createElement('div');
        ok.className = 'selected-location';
        ok.textContent = abfallioGenericText(id, 'DONE', '%s').replace('%s', step.summary || '');
        box.appendChild(ok);
        var row = document.createElement('div');
        row.style.cssText = 'display:flex; flex-wrap:wrap; gap:0.5rem;';
        row.appendChild(abfallioGenericButton(tt('GENERIC', 'BTN_SAVE'), 'btn-primary', function(b) { abfallioGenericSave(id, step.state, b); }));
        row.appendChild(abfallioGenericButton(tt('GENERIC', 'BTN_RESTART'), 'btn-secondary', function() { abfallioGenericOpen(id); }));
        box.appendChild(row);
        return;
    }

    // error
    var err = document.createElement('div');
    err.className = 'alert alert-error';
    var text = tt('GENERIC', 'ERR_' + String(step.code || 'NETWORK'), step.message || '');
    var url = step.state && typeof step.state.url === 'string' ? step.state.url : '';
    if (step.code === 'NO_DATES' && id === 'ics' && url.indexOf('{YEAR}') === -1) text += ' ' + tt('GENERIC', 'HINT_YEAR');
    err.textContent = text;
    box.appendChild(err);
    box.appendChild(abfallioGenericButton(tt('GENERIC', 'BTN_RETRY'), 'btn-secondary', function() { abfallioGenericNext(id, step.state); }));
}

function abfallioGenericSave(id, state, btn) {
    var done = abfallioButtonBusy(btn);
    abfallioPostForm({ action: 'provider_save', req: JSON.stringify({ provider: id, state: state }) })
        .then(function(resp) {
            done(!!(resp && resp.success));
            if (resp && resp.success) {
                showAlert('tab-location', tt('LOCATION', 'MSG_SAVED'), 'success');
                setTimeout(function() {
                    var u = new URL(window.location.href);
                    u.searchParams.set('tab', 'status');
                    u.searchParams.set('dofetch', '1');
                    window.location.href = u.toString();
                }, 800);
            } else {
                showAlert('tab-location', 'Error: ' + ((resp && resp.error) || 'Unknown'), 'error');
            }
        })
        .catch(function() { done(false); showAlert('tab-location', tt('STATUS', 'MSG_CONNECTION_ERROR'), 'error'); });
}

function abfallioGenericReset(id) {
    if (!confirm(abfallioGenericText(id, 'CONFIRM_DELETE', ''))) return;
    abfallioPostForm({ action: 'provider_reset', provider: id })
        .then(function(resp) {
            if (resp && resp.success) window.location.reload();
            else showAlert('tab-location', 'Error: ' + ((resp && resp.error) || 'Unknown'), 'error');
        })
        .catch(function() { showAlert('tab-location', tt('STATUS', 'MSG_CONNECTION_ERROR'), 'error'); });
}

/** abfall.io: use a 32-character service key that is not in the region list. */
function abfallioUseExpertKey() {
    var inp = document.getElementById('service-key-expert');
    var key = inp ? inp.value.trim().toLowerCase() : '';
    if (!/^[0-9a-f]{32}$/.test(key)) {
        showAlert('tab-location', tt('SETTINGS', 'MSG_SERVICE_KEY_INVALID'), 'error');
        return;
    }
    abfallioGenericOpen('abfallio', { operator: key });
}

(function providerAutoInit() {
    var pc = document.querySelector('.plugin-container');
    var at = (pc && pc.getAttribute('data-active-tab')) || 'status';
    if (at !== 'location') return;
    abfallioMapInit();
    abfallioGenericInit();
})();

function refreshServiceMapList() {
    var btn = document.getElementById('btn-refresh-service-map');
    if (btn) {
        btn.disabled = true;
    }
    abfallioPostForm({ action: 'refresh_service_map' })
        .then(function(resp) {
            if (btn) {
                btn.disabled = false;
            }
            if (resp && resp.success) {
                var n = (resp && typeof resp.count === 'number') ? resp.count : 0;
                var msg = tt('SETTINGS', 'MSG_SERVICE_MAP_REFRESHED').split('%n').join(String(n));
                showAlert('tab-location', msg, 'success');
            } else {
                var err = (resp && resp.error) ? String(resp.error) : 'Refresh failed';
                showAlert('tab-location', err, 'error');
            }
        })
        .catch(function() {
            if (btn) {
                btn.disabled = false;
            }
            showAlert('tab-location', tt('STATUS', 'MSG_CONNECTION_ERROR'), 'error');
        });
}

/**
 * Inline feedback on the clicked button (the tab-level alert is at the top of a long page and
 * easy to miss): "Saving…" while busy, then green "✓ Saved" / red "✗ Error" for a few seconds.
 * Returns a function(ok) to call when the request has finished.
 */
function abfallioButtonBusy(btn) {
    if (!btn || !btn.tagName) return function() {};
    if (!btn.getAttribute('data-label')) btn.setAttribute('data-label', btn.textContent);
    var label = btn.getAttribute('data-label');
    clearTimeout(btn._abfallioTimer);
    btn.disabled = true;
    btn.style.background = '';
    btn.style.color = '';
    btn.textContent = tt('COMMON', 'BTN_SAVING', 'Speichern…');
    return function(ok) {
        btn.disabled = false;
        btn.textContent = ok ? tt('COMMON', 'BTN_SAVED', '✓ Gespeichert') : tt('COMMON', 'BTN_SAVE_FAILED', '✗ Fehler');
        btn.style.setProperty('background', ok ? '#2e7d32' : '#c62828', 'important');
        btn.style.setProperty('color', '#fff', 'important');
        btn._abfallioTimer = setTimeout(function() {
            btn.textContent = label;
            btn.style.background = '';
            btn.style.color = '';
        }, 3000);
    };
}

/** Empty the category filter (= all categories), save, and fetch so the table shows everything again. */
function abfallioResetFilter(btn) {
    var inp = document.getElementById('categories-filter');
    if (inp) inp.value = '';
    document.querySelectorAll('#category-filter-checkboxes input.cat-filter-cb').forEach(function(cb) { cb.checked = false; });
    saveSettings('tab-settings', function() {
        abfallioFetchWithTimeout({ action: 'fetch_now' }, 30000)
            .then(function(resp) {
                if (resp && !resp.error) {
                    abfallioLastTermine = resp.termine || {};
                    abfallioRefreshCategoryUI(abfallioLastTermine);
                }
            })
            .catch(function() { /* list refreshes on the next status load */ });
    }, btn);
}

/* ---- MQTT TLS certificate: upload, summary, removal; connection test ---- */

/** Message right below the button that caused it; stays until the next action (alerts at the top scroll out of view). */
function abfallioInlineMsg(id, text, type) {
    var el = document.getElementById(id);
    if (!el) return;
    if (!text) { el.style.display = 'none'; el.textContent = ''; return; }
    el.className = 'alert alert-' + type;
    el.textContent = text;
    el.style.display = '';
    if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function abfallioCaRender(path, info) {
    var box = document.getElementById('mqtt-ca-info');
    var rm = document.getElementById('btn-mqtt-ca-remove');
    document.getElementById('mqtt-tls-ca').value = path || '';
    if (rm) rm.style.display = path ? '' : 'none';
    if (!box) return;
    if (!path) {
        box.innerHTML = '<span style="color:#666;">' + abfallioEsc(tt('SETTINGS', 'MQTT_CA_NONE')) + '</span>';
        return;
    }
    if (!info) {
        box.innerHTML = '<span style="color:#c62828;">' + abfallioEsc(tt('SETTINGS', 'MQTT_CA_UNREADABLE')) + '</span>';
        return;
    }
    var lines = [
        info.is_ca ? tt('SETTINGS', 'MQTT_CA_AUTHORITY').replace('%s', info.subject)
            : tt('SETTINGS', 'MQTT_CA_FOR').replace('%s', info.names && info.names.length ? info.names.join(', ') : info.subject),
        tt('SETTINGS', 'MQTT_CA_VALID').replace('%s', info.valid_to) +
            (info.expired ? ' – ' + tt('SETTINGS', 'MQTT_CA_EXPIRED') : ''),
        info.self_signed ? tt('SETTINGS', 'MQTT_CA_SELF_SIGNED') : tt('SETTINGS', 'MQTT_CA_ISSUED_BY').replace('%s', info.issuer)
    ];
    box.innerHTML = '<div style="color:' + (info.expired ? '#c62828' : '#2e7d32') + ';">&#10003; ' +
        lines.map(abfallioEsc).join('<br>') + '</div>';
}

function abfallioCaLoad() {
    if (!document.getElementById('mqtt-ca-info')) return;
    abfallioGetJson({ action: 'mqtt_ca_info' })
        .then(function(r) { abfallioCaRender(r && r.path, r && r.info); })
        .catch(function() { abfallioCaRender(document.getElementById('mqtt-tls-ca').value, null); });
}

function abfallioCaUpload(input) {
    if (!input.files || !input.files[0]) return;
    var btn = document.getElementById('btn-mqtt-ca-upload');
    var done = abfallioButtonBusy(btn);
    abfallioInlineMsg('mqtt-ca-msg', '');
    var fd = new FormData();
    fd.append('action', 'mqtt_ca_upload');
    fd.append('host', document.getElementById('mqtt-host').value);
    fd.append('ca', input.files[0]);
    fetch(ajaxUrl, { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-Abfallio-Request': '1' } })
        .then(function(r) { return r.json(); })
        .then(function(resp) {
            input.value = '';
            if (!resp || !resp.success) {
                done(false);
                var key = resp && resp.code === 'too_large' ? 'MQTT_CA_ERR_TOO_LARGE'
                    : (resp && resp.code === 'not_a_certificate' ? 'MQTT_CA_ERR_NOT_CERT' : 'MQTT_CA_ERR_UPLOAD');
                abfallioInlineMsg('mqtt-ca-msg', tt('SETTINGS', key), 'error');
                return;
            }
            done(true);
            abfallioCaRender(resp.path, resp.info);
            var msg = tt('SETTINGS', 'MQTT_CA_UPLOADED');
            var sn = document.getElementById('mqtt-tls-servername');
            if (resp.suggested_servername && sn && !sn.value.trim()) {
                sn.value = resp.suggested_servername;
                msg += ' ' + tt('SETTINGS', 'MQTT_CA_SERVERNAME_SET').replace('%s', resp.suggested_servername);
            }
            abfallioInlineMsg('mqtt-ca-msg', msg, 'success');
        })
        .catch(function() {
            input.value = '';
            done(false);
            abfallioInlineMsg('mqtt-ca-msg', tt('SETTINGS', 'MQTT_CA_ERR_UPLOAD'), 'error');
        });
}

function abfallioCaRemove(btn) {
    if (!confirm(tt('SETTINGS', 'MQTT_CA_CONFIRM_REMOVE'))) return;
    abfallioPostForm({ action: 'mqtt_ca_remove' })
        .then(function() { abfallioCaRender('', null); abfallioInlineMsg('mqtt-ca-msg', ''); })
        .catch(function() { abfallioInlineMsg('mqtt-ca-msg', tt('STATUS', 'MSG_CONNECTION_ERROR'), 'error'); });
}

/** Save the form first (the test uses the saved settings), then connect once. */
function abfallioMqttTest(btn, retried) {
    var done = abfallioButtonBusy(btn);
    abfallioInlineMsg('mqtt-test-result', tt('SETTINGS', 'MQTT_TEST_RUNNING'), 'info');
    saveSettings('tab-settings', function() {
        abfallioFetchWithTimeout({ action: 'mqtt_test' }, 30000)
            .then(function(r) {
                if (r && r.ok) {
                    done(true);
                    var okMsg = tt('SETTINGS', 'MQTT_TEST_OK').replace('%s', r.broker);
                    var snOk = document.getElementById('mqtt-tls-servername');
                    if (retried && snOk && snOk.value) {
                        okMsg += ' ' + tt('SETTINGS', 'MQTT_TEST_SERVERNAME_AUTO').replace('%s', snOk.value);
                    }
                    abfallioInlineMsg('mqtt-test-result', okMsg, 'success');
                    return;
                }
                done(false);
                var kind = (r && r.kind) ? String(r.kind).toUpperCase() : 'OTHER';
                var msg = tt('SETTINGS', 'MQTT_TEST_FAIL').replace('%s', (r && r.broker) || '') + ' ' +
                    tt('SETTINGS', 'MQTT_ERR_' + kind, tt('SETTINGS', 'MQTT_ERR_OTHER'));
                var sn = document.getElementById('mqtt-tls-servername');
                if (r && r.suggested_servername && sn) {
                    sn.value = r.suggested_servername;
                    if (!retried) {
                        // Certificate is issued for another name: enter it, save and test once more by itself.
                        abfallioMqttTest(btn, true);
                        return;
                    }
                    msg += ' ' + tt('SETTINGS', 'MQTT_CA_SERVERNAME_SET').replace('%s', r.suggested_servername);
                }
                if (r && r.message) msg += ' (' + r.message + ')';
                abfallioInlineMsg('mqtt-test-result', msg, 'error');
            })
            .catch(function() {
                done(false);
                abfallioInlineMsg('mqtt-test-result', tt('STATUS', 'MSG_CONNECTION_ERROR'), 'error');
            });
    }, null, function(err) {
        done(false);
        abfallioInlineMsg('mqtt-test-result', tt('SETTINGS', 'MQTT_TEST_SAVE_FAILED') + (err ? ' ' + err : ''), 'error');
    });
}

document.addEventListener('DOMContentLoaded', abfallioCaLoad);

/** TLS switch: show the TLS fields and move the port between the usual defaults (1883 <-> 8883). */
function abfallioTlsToggled(cb) {
    var on = !!cb.checked;
    var fields = document.getElementById('mqtt-tls-fields');
    if (fields) fields.style.display = on ? '' : 'none';
    var port = document.getElementById('mqtt-port');
    if (port) {
        var v = String(port.value).trim();
        if (on && (v === '' || v === '1883')) port.value = '8883';
        if (!on && (v === '' || v === '8883')) port.value = '1883';
    }
}

function saveSettings(alertTab, onSuccess, btn, onFail) {
    var tab = alertTab || 'tab-settings';
    var done = abfallioButtonBusy(btn);
    var filter = document.getElementById('categories-filter').value.trim();
    var filterArr = filter ? filter.split(',').map(function(s) { return s.trim(); }).filter(Boolean) : [];
    // The abfall.io region is part of the address (Location tab); it is not sent from here.
    var payload = {
        action: 'save_settings',
        fetch_interval_hours: document.getElementById('fetch-interval').value,
        fetch_fuzz_minutes: document.getElementById('fetch-fuzz').value,
        categories_filter: JSON.stringify(filterArr),
        mqtt_enabled: document.getElementById('mqtt-enabled').checked ? '1' : '0',
        mqtt_use_loxberry_broker: document.getElementById('mqtt-use-loxberry').checked ? '1' : '0',
        mqtt_host: document.getElementById('mqtt-host').value,
        mqtt_port: document.getElementById('mqtt-port').value,
        mqtt_user: document.getElementById('mqtt-user').value,
        mqtt_password: document.getElementById('mqtt-password').value,
        mqtt_password_clear: (document.getElementById('mqtt-password-clear') || {}).checked ? '1' : '0',
        mqtt_tls: document.getElementById('mqtt-tls').checked ? '1' : '0',
        mqtt_tls_ca_file: document.getElementById('mqtt-tls-ca').value,
        mqtt_tls_servername: document.getElementById('mqtt-tls-servername').value,
        mqtt_topic_prefix: document.getElementById('mqtt-topic').value,
        mqtt_retain: document.getElementById('mqtt-retain').checked ? '1' : '0'
    };
    abfallioPostForm(payload)
        .then(function(resp) {
            if (resp.success) {
                done(true);
                showAlert(tab, tt('SETTINGS', 'MSG_SAVED'), 'success');
                if (typeof onSuccess === 'function') {
                    onSuccess();
                }
            } else {
                done(false);
                var err = (resp.error || 'Unknown');
                if (resp.code === 'service_key') {
                    err = tt('SETTINGS', 'MSG_SERVICE_KEY_INVALID');
                }
                showAlert(tab, 'Error: ' + err, 'error');
                if (typeof onFail === 'function') onFail(err);
            }
        })
        .catch(function() {
            done(false);
            showAlert(tab, tt('STATUS', 'MSG_CONNECTION_ERROR'), 'error');
            if (typeof onFail === 'function') onFail();
        });
}

function doFetch() {
    var btn = document.getElementById('btn-fetch');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> ' + tt('STATUS','BTN_FETCHING');
    abfallioFetchWithTimeout({ action: 'fetch_now' }, 30000)
        .then(function(resp) {
            btn.disabled = false;
            btn.textContent = tt('STATUS', 'BTN_FETCH');
            if (resp.error) {
                showAlert('tab-status', 'Error: ' + resp.error, 'error');
            } else {
                showAlert('tab-status', tt('STATUS', 'MSG_FETCH_OK'), 'success');
                loadStatus();
            }
        })
        .catch(function() {
            btn.disabled = false;
            btn.textContent = tt('STATUS', 'BTN_FETCH');
            showAlert('tab-status', tt('STATUS', 'MSG_CONNECTION_ERROR'), 'error');
        });
}

function downloadJSON() {
    window.open(ajaxUrl + '?action=download_json', '_blank');
}

/**
 * Bin colour for the status table dot, guessed from the category name (display only;
 * no upstream delivers a colour). Order matters: "Gelbe Tonne" before "Tonne"-generic rules.
 */
function abfallioCategoryColor(name) {
    var n = String(name || '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '');
    var rules = [
        [/schadstoff|problem|sonderabfall/, '#e53935'],
        [/gelb|leichtverpack|\blvp\b|dsd|wertstoff|verpackung/, '#fbc02d'],
        [/papier|pappe|karton|blaue|blau/, '#1e88e5'],
        [/bio|braun|kompost|organic/, '#8d6e63'],
        [/glas/, '#26a69a'],
        [/weihnacht|tannenbaum|baum|strauch|grun|garten|laub/, '#43a047'],
        [/sperr/, '#8e24aa'],
        [/rest|haus|graue|grau|schwarz/, '#546e7a']
    ];
    for (var i = 0; i < rules.length; i++) {
        if (rules[i][0].test(n)) return rules[i][1];
    }
    return '#999';
}

function loadStatus() {
    abfallioGetJson({ action: 'status' })
        .then(function(data) {
        if (data.error) {
            document.getElementById('status-cookie').textContent = tt('STATUS','MSG_STATUS_ERROR');
            document.getElementById('sc-cookie').className = 'status-card error';
            showAlert('tab-status', tt('STATUS','MSG_STATUS_ERROR') + ': ' + data.error, 'error');
            return;
        }

        // Contract providers (e.g. calendar link) report their internal English title: show the translated source name.
        var legacyIds = ['abfallio', 'hausmuell', 'muellabfuhr', 'awido', 'offizium'];
        var genericSource = data.provider && legacyIds.indexOf(data.provider) === -1
            ? tt('MAP', 'SRC_' + String(data.provider).toUpperCase(), data.api_mode || '')
            : '';
        document.getElementById('status-cookie').textContent = genericSource || data.api_mode || tt('STATUS', 'DATA_SOURCE_VALUE');
        document.getElementById('sc-cookie').className = 'status-card';
        var locEl = document.getElementById('status-location');
        var locCard = document.getElementById('sc-location');
        if (typeof data.has_region === 'boolean' && typeof data.has_street === 'boolean') {
            var regionTitle = genericSource && data.region_title === data.api_mode ? genericSource : data.region_title;
            var lineR = data.has_region
                ? tt('STATUS', 'SETUP_REGION_OK').split('%s').join(regionTitle || '—')
                : tt('STATUS', 'SETUP_REGION_MISSING');
            var lineS = data.has_street
                ? tt('STATUS', 'SETUP_STREET_OK').split('%s').join((data.location || '—').trim() || '—')
                : tt('STATUS', 'SETUP_STREET_MISSING');
            locEl.textContent = lineR + '\n' + lineS;
            if (data.has_region && data.has_street) {
                locCard.className = 'status-card';
            } else {
                locCard.className = 'status-card warning';
            }
        } else {
            locEl.textContent = data.location_api || data.location || '-';
            locCard.className = 'status-card';
        }
        document.getElementById('status-fetch').textContent = data.last_fetch || '-';
        document.getElementById('status-next').textContent = data.next_fetch_due || '-';
        // Early warning: known dates run out soon (next period not published / ICS link to renew).
        var calEl = document.getElementById('status-calendar');
        var calCard = document.getElementById('sc-calendar');
        var cal = data.calendar;
        if (!cal) {
            calEl.textContent = '-';
            calCard.className = 'status-card';
        } else if (!cal.end) {
            calEl.textContent = tt('STATUS', 'CALENDAR_NONE');
            calCard.className = 'status-card warning';
        } else {
            calEl.textContent = tt('STATUS', 'CALENDAR_END_VALUE').replace('%s', cal.end).replace('%d', String(cal.days_left));
            if (cal.expiring) {
                var calHint = document.createElement('div');
                calHint.className = 'abfallio-calendar-hint';
                calHint.textContent = tt('STATUS', 'CALENDAR_EXPIRING_HINT');
                calEl.appendChild(calHint);
            }
            calCard.className = cal.expiring ? 'status-card warning' : 'status-card';
        }
        document.getElementById('status-count').textContent = data.termine_count || '0';

        var mqttEl = document.getElementById('status-mqtt');
        var mqttCard = document.getElementById('sc-mqtt');
        if (!data.mqtt || data.mqtt.last === '') {
            mqttEl.textContent = tt('SETTINGS','MQTT_STATUS_NEVER');
            mqttCard.className = 'status-card';
        } else if (data.mqtt.ok) {
            mqttEl.textContent = tt('SETTINGS','MQTT_STATUS_OK') + ' (' + data.mqtt.last + ')';
            mqttCard.className = 'status-card';
        } else {
            mqttEl.textContent = tt('SETTINGS','MQTT_STATUS_FAIL') + ' (' + data.mqtt.last + ')';
            mqttCard.className = 'status-card error';
        }

        var termine = (data.cached_data || {}).termine || {};
        abfallioLastTermine = termine;
        abfallioRefreshCategoryUI(termine);
        var keys = Object.keys(termine);
        if (keys.length === 0) {
            document.getElementById('termine-container').innerHTML =
                '<p style="color:#999;">' + tt('STATUS','MSG_NO_DATA') + '</p>';
            return;
        }
        var html = '<table class="termine-table"><thead><tr>' +
            '<th>' + tt('STATUS','COL_CATEGORY') + '</th>' +
            '<th>' + tt('STATUS','COL_DATE') + '</th>' +
            '<th>' + tt('STATUS','COL_WEEKDAY') + '</th>' +
            '<th>' + tt('STATUS','COL_WEEKDAY_NUM') + '</th>' +
            '<th>' + tt('STATUS','COL_DAYS') + '</th></tr></thead><tbody>';
        keys.forEach(function(name) {
            var entry = termine[name];
            var badgeClass = entry.tage <= 2 ? 'soon' : (entry.tage <= 7 ? 'normal' : 'far');
            var wd = entry.wochentag != null ? entry.wochentag : '–';
            var wn = (entry.wochentag_num != null && entry.wochentag_num > 0) ? String(entry.wochentag_num) : '–';
            html += '<tr><td><span class="cat-dot" style="background:' + abfallioEsc(entry.color || abfallioCategoryColor(name)) + '"></span>' +
                abfallioEsc(name) + '</td><td>' + abfallioEsc(entry.datum) + '</td><td>' + abfallioEsc(wd) + '</td><td>' + abfallioEsc(wn) +
                '</td><td><span class="days-badge ' + badgeClass + '">' + abfallioEsc(entry.tage) + '</span></td></tr>';
        });
        html += '</tbody></table>';
        document.getElementById('termine-container').innerHTML = html;
    })
        .catch(function(err) {
        document.getElementById('status-cookie').textContent = tt('STATUS', 'MSG_STATUS_ERROR');
        document.getElementById('sc-cookie').className = 'status-card error';
        var msg = err && err.message ? err.message : String(err);
        document.getElementById('termine-container').innerHTML =
            '<p style="color:#c62828;">' + tt('STATUS', 'MSG_LOAD_FAILED') + ': ' + abfallioEsc(msg.substring(0, 200)) + '</p>';
    });
}

function loadLog() {
    abfallioGetJson({ action: 'log' })
        .then(function(data) {
            var el = document.getElementById('log-content');
            if (!data.log || data.log.trim() === '') {
                el.textContent = tt('LOG', 'MSG_EMPTY');
                return;
            }
            el.innerHTML = data.log
                .replace(/&/g, '&amp;').replace(/</g, '&lt;')
                .replace(/\[INFO\]/g, '<span class="log-info">[INFO]</span>')
                .replace(/\[WARNING\]/g, '<span class="log-warn">[WARNING]</span>')
                .replace(/\[ERROR\]/g, '<span class="log-error">[ERROR]</span>');
            el.scrollTop = el.scrollHeight;
        });
}

function clearLog() {
    if (!confirm(tt('LOG','CONFIRM_CLEAR'))) return;
    abfallioPostForm({ action: 'clear_log' }).then(function() { loadLog(); });
}

function showAlert(tabId, message, type) {
    var container = document.getElementById(tabId);
    if (!container) return;
    var alertEl = container.querySelector('.abfallio-dynamic-alert');
    if (!alertEl) {
        alertEl = document.createElement('div');
        alertEl.className = 'abfallio-dynamic-alert';
        container.insertBefore(alertEl, container.firstChild);
    }
    alertEl.className = 'alert alert-' + type + ' abfallio-dynamic-alert';
    alertEl.textContent = message;
    setTimeout(function() { if (alertEl && alertEl.parentNode) alertEl.remove(); }, 5000);
}

</script>
<?php
if ($use_loxberry_frame) {
    LBWeb::lbfooter();
} else {
    echo "</body></html>\n";
}
