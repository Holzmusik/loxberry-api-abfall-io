<?php
/**
 * Waste Collection - AJAX Backend
 * Routes requests to the Node.js CLI (abfall_api.cjs) and returns JSON.
 */

header('Content-Type: application/json; charset=utf-8');

$lbhomedir = getenv('LBHOMEDIR') ?: (is_dir('/opt/loxberry') ? '/opt/loxberry' : '');
$lbpplugindir = getenv('LBPPLUGINDIR') ?: basename(__DIR__);

if ($lbhomedir && is_dir($lbhomedir . '/bin/plugins/' . $lbpplugindir)) {
    $plugin_bin = $lbhomedir . '/bin/plugins/' . $lbpplugindir;
    $plugin_config = $lbhomedir . '/config/plugins/' . $lbpplugindir;
    $plugin_data = $lbhomedir . '/data/plugins/' . $lbpplugindir;
} else {
    $plugin_bin = dirname(dirname(__DIR__)) . '/bin';
    $plugin_config = dirname(dirname(__DIR__)) . '/config';
    $plugin_data = dirname(dirname(__DIR__)) . '/data';
}

function find_node() {
    // Keep order in sync with bin/find_node.sh and src-ts/lib/node-path.ts (LoxBerry 3: /opt/loxberry/bin/node).
    foreach (['/opt/loxberry/bin/node', '/usr/bin/node', '/usr/local/bin/node'] as $candidate) {
        if (is_executable($candidate)) {
            return $candidate;
        }
    }
    $which = trim((string) @shell_exec('command -v node 2>/dev/null'));
    if ($which !== '' && is_executable($which)) {
        return $which;
    }
    return 'node';
}

$node = find_node();

$api_script = $plugin_bin . '/abfall_api.cjs';

/** UTF-8 string length (not byte length) for query limits — avoids edge cases on multibyte characters. */
function abfallio_utf8_len($s) {
    if (function_exists('mb_strlen')) {
        return mb_strlen((string) $s, 'UTF-8');
    }
    return strlen((string) $s);
}

/**
 * Pass a UTF-8 string to Node on the command line. PHP's escapeshellarg() often
 * mangles or strips non-ASCII (Umlauts, etc.); the payload is base64 and decodes
 * in abfall_api.cjs when prefixed with b64: (ASCII-only on the real argv).
 */
function abfallio_arg_b64_utf8($s) {
    return 'b64:' . base64_encode((string) $s);
}

$action = $_POST['action'] ?? $_GET['action'] ?? '';

/*
 * CSRF protection. The admin area is protected by HTTP Basic auth, which browsers also send along with
 * requests triggered by foreign web pages (forms, images). Therefore:
 *  - every action that changes something must be a POST,
 *  - every POST must carry the X-Abfallio-Request header. Foreign pages cannot set custom headers
 *    without a CORS preflight, which this endpoint never grants.
 * Read-only GET actions (status, log, provider_info, provider_current, download_json) stay as they were.
 */
const ABFALLIO_MUTATING_ACTIONS = [
    'refresh_service_map', 'provider_step', 'provider_save', 'provider_reset', 'set_provider',
    'register', 'fetch_now', 'cron_probe', 'clear_log', 'save_settings', 'save_credentials',
    'mqtt_ca_upload', 'mqtt_ca_remove', 'mqtt_test',
];
$abfallio_is_post = ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST';
if (in_array($action, ABFALLIO_MUTATING_ACTIONS, true) && !$abfallio_is_post) {
    http_response_code(405);
    header('Allow: POST');
    echo json_encode(['success' => false, 'error' => 'POST required']);
    exit;
}
if ($abfallio_is_post && ($_SERVER['HTTP_X_ABFALLIO_REQUEST'] ?? '') !== '1') {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'Forbidden (missing request header)']);
    exit;
}

function run_api($node, $script, $args, $expect_json = true) {
    global $lbhomedir, $lbpplugindir;
    if (!file_exists($script)) {
        return json_encode(['error' => 'Script not found: ' . $script]);
    }
    $env_prefix = '';
    if ($lbhomedir) {
        $env_prefix .= 'LBHOMEDIR=' . escapeshellarg($lbhomedir) . ' ';
    }
    if ($lbpplugindir) {
        $env_prefix .= 'LBPPLUGINDIR=' . escapeshellarg($lbpplugindir) . ' ';
    }
    $cmd = $env_prefix . escapeshellcmd($node) . ' ' . escapeshellarg($script);
    foreach ($args as $arg) {
        $cmd .= ' ' . escapeshellarg($arg);
    }
    $stderr_file = tempnam(sys_get_temp_dir(), 'abfallio_err_');
    $cmd_full = $cmd . ' 2>' . escapeshellarg($stderr_file);
    $output = shell_exec($cmd_full);
    $stderr = is_file($stderr_file) ? @file_get_contents($stderr_file) : '';
    if (is_file($stderr_file)) {
        @unlink($stderr_file);
    }
    if ($output === null) {
        $detail = trim((string) $stderr);
        $msg = 'Command execution failed';
        if ($detail !== '') {
            $msg .= ': ' . substr($detail, 0, 500);
        } else {
            $msg .= ' (node="' . $node . '", script="' . $script . '")';
        }
        return $expect_json ? json_encode(['error' => $msg]) : $detail;
    }
    if ($expect_json) {
        $trimmed = trim($output);
        if ($trimmed === '') {
            $detail = trim((string) $stderr);
            $msg = $detail !== ''
                ? 'Empty stdout, stderr: ' . substr($detail, 0, 500)
                : 'Empty response from script';
            return json_encode(['error' => $msg]);
        }
        $json_test = json_decode($trimmed);
        if ($json_test === null && json_last_error() !== JSON_ERROR_NONE) {
            return json_encode(['error' => $trimmed]);
        }
        return $trimmed;
    }
    return $output;
}

function json_response($data) {
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

/** Ensure central LoxBerry config dir exists ($LBHOMEDIR/config/plugins/<plugin>/). */
function abfallio_ensure_plugin_config_dir($plugin_config_dir) {
    if ($plugin_config_dir && !is_dir($plugin_config_dir)) {
        @mkdir($plugin_config_dir, 0770, true);
    }
}

/** Write abfall.json readable for the owner only (it may hold MQTT credentials). */
function abfallio_write_config($config_file, $config) {
    $ok = file_put_contents($config_file, json_encode($config, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    @chmod($config_file, 0600);
    return $ok !== false;
}

/** Host name or IPv4/IPv6 address (no scheme, no port, no path). */
function abfallio_valid_host($h) {
    return $h === '' || (strlen($h) <= 253 && preg_match('/^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$|^\[?[0-9A-Fa-f:.]+\]?$/', $h));
}

/**
 * TLS CA file: absolute path of a readable file below the LoxBerry config/data folders or the usual
 * system certificate folders. Returns the real path, '' for empty input, or false when not allowed.
 */
function abfallio_valid_ca_file($path, $lbhomedir) {
    $path = trim((string) $path);
    if ($path === '') {
        return '';
    }
    $real = realpath($path);
    if ($real === false || !is_file($real) || !is_readable($real)) {
        return false;
    }
    $allowed = ['/etc/ssl/', '/etc/mosquitto/', '/usr/local/share/ca-certificates/'];
    if ($lbhomedir) {
        $allowed[] = rtrim($lbhomedir, '/') . '/config/';
        $allowed[] = rtrim($lbhomedir, '/') . '/data/';
    }
    foreach ($allowed as $dir) {
        if (strpos($real, $dir) === 0) {
            return $real;
        }
    }
    return false;
}

switch ($action) {

    case 'refresh_service_map':
        $u = (string) ($_POST['url'] ?? '');
        $args = ['refresh_service_map'];
        if (trim($u) !== '') {
            $args[] = $u;
        }
        $output = run_api($node, $api_script, $args);
        echo $output ?: json_encode(['error' => 'No response from refresh_service_map']);
        break;

    /* ---- api.abfall.io click-through address (legacy form API with Gemeinde/Ortsteil, or v3 GraphQL) ---- */

    /* ---- hausmuell.info (ATURIS) upstream ---- */

    /* ---- portal.muellabfuhr-deutschland.de upstream ---- */

    /* ---- Provider contract (generic; see docs/provider-contract.md) ---- */

    case 'provider_info':
        $output = run_api($node, $api_script, ['provider_info']);
        echo $output ?: json_encode([]);
        break;

    case 'provider_step':
        // req = { provider, state?, pick?, hint? } (JSON); validated again in the CLI.
        $req = (string) ($_POST['req'] ?? '');
        if ($req === '' || json_decode($req) === null) {
            json_response(['kind' => 'error', 'code' => 'INVALID_STATE', 'message' => 'Missing or invalid request', 'retryable' => false, 'state' => new stdClass()]);
        }
        $output = run_api($node, $api_script, ['provider_step', abfallio_arg_b64_utf8($req)]);
        echo $output ?: json_encode(['kind' => 'error', 'code' => 'NETWORK', 'message' => 'No response from provider_step', 'retryable' => true, 'state' => new stdClass()]);
        break;

    case 'provider_save':
        $req = (string) ($_POST['req'] ?? '');
        if ($req === '' || json_decode($req) === null) {
            json_response(['success' => false, 'error' => 'Missing or invalid request']);
        }
        abfallio_ensure_plugin_config_dir($plugin_config);
        $output = run_api($node, $api_script, ['provider_save', abfallio_arg_b64_utf8($req)]);
        echo $output ?: json_encode(['success' => false, 'error' => 'No response from provider_save']);
        break;

    case 'provider_current':
        $pid = (string) ($_GET['provider'] ?? '');
        $args = preg_match('/^[a-z][a-z0-9_-]{1,31}$/', $pid) ? ['provider_current', $pid] : ['provider_current'];
        $output = run_api($node, $api_script, $args);
        echo $output ?: json_encode(null);
        break;

    case 'provider_reset':
        // Forget the saved address of a source (legacy fields or providers.<id>; done by the CLI).
        $id = (string) ($_POST['provider'] ?? '');
        if (!preg_match('/^[a-z][a-z0-9_-]{1,31}$/', $id)) {
            json_response(['success' => false, 'error' => 'Invalid provider']);
        }
        abfallio_ensure_plugin_config_dir($plugin_config);
        $output = run_api($node, $api_script, ['provider_reset', $id]);
        echo $output ?: json_encode(['success' => false, 'error' => 'No response from provider_reset']);
        break;

    /* ---- AWIDO (cubefour) upstream ---- */

    /* ---- offizium "Abfuhr-Wecker" upstream ---- */

    case 'set_provider':
        $provider = (string) ($_POST['provider'] ?? '');
        if (!in_array($provider, ['abfallio', 'hausmuell', 'muellabfuhr', 'awido', 'offizium'], true)) {
            json_response(['success' => false, 'error' => 'Unknown provider']);
        }
        abfallio_ensure_plugin_config_dir($plugin_config);
        $output = run_api($node, $api_script, ['set_provider', $provider]);
        echo $output ?: json_encode(['success' => false, 'error' => 'No response from set_provider']);
        break;

    case 'register':
        $output = run_api($node, $api_script, ['register']);
        echo $output ?: json_encode(['error' => 'Registration failed']);
        break;

    case 'fetch_now':
        $output = run_api($node, $api_script, ['fetch']);
        echo $output ?: json_encode(['error' => 'Fetch failed']);
        break;

    case 'status':
        $output = run_api($node, $api_script, ['status']);
        echo $output ?: json_encode(['error' => 'Status unavailable']);
        break;

    case 'cron_probe':
        // Same Node resolution path as cron (run_fetch.sh → find_node.sh); read-only smoke test.
        $find_script = $plugin_bin . '/find_node.sh';
        $wrapper = $plugin_bin . '/run_fetch.sh';
        $resolved_node = null;
        if (is_file($find_script)) {
            $probe_cmd = 'bash -c ' . escapeshellarg('. ' . $find_script . '; find_loxberry_node');
            $candidate = trim((string) @shell_exec($probe_cmd));
            if ($candidate !== '') {
                $resolved_node = $candidate;
            }
        }
        $wrapper_ok = false;
        $wrapper_detail = '';
        if (is_file($wrapper) && is_executable($wrapper) && $lbhomedir && $lbpplugindir) {
            $stderr_file = tempnam(sys_get_temp_dir(), 'abfallio_cron_probe_');
            $env_prefix = 'LBHOMEDIR=' . escapeshellarg($lbhomedir) . ' LBPPLUGINDIR=' . escapeshellarg($lbpplugindir) . ' ';
            $cmd = $env_prefix . escapeshellarg($wrapper) . ' 2>' . escapeshellarg($stderr_file);
            shell_exec($cmd);
            $wrapper_detail = trim((string) @file_get_contents($stderr_file));
            if (is_file($stderr_file)) {
                @unlink($stderr_file);
            }
            $wrapper_ok = $wrapper_detail === '' || stripos($wrapper_detail, 'Node.js not found') === false;
        }
        $status_json = json_decode(run_api($node, $api_script, ['status']), true) ?: [];
        json_response([
            'resolved_node' => $resolved_node,
            'admin_ui_node' => $node,
            'wrapper_ok' => $wrapper_ok,
            'wrapper_detail' => $wrapper_detail !== '' ? substr($wrapper_detail, 0, 500) : '',
            'install_cron' => $status_json['install_cron'] ?? null,
        ]);
        break;

    case 'log':
        $output = run_api($node, $api_script, ['log', '200'], false);
        json_response(['log' => $output ?: '']);
        break;

    case 'clear_log':
        run_api($node, $api_script, ['clear_log'], false);
        json_response(['success' => true]);
        break;

    case 'save_settings':
        $config_file = $plugin_config . '/abfall.json';
        abfallio_ensure_plugin_config_dir($plugin_config);
        $config = file_exists($config_file) ? (json_decode(file_get_contents($config_file), true) ?: []) : [];
        $old_sk = strtolower((string) ($config['service_key'] ?? ''));
        // The abfall.io region is chosen on the Location tab (provider steps). Only touch it when it is posted
        // explicitly - the Settings tab no longer sends it, and a missing field must not delete the region.
        if (array_key_exists('service_key', $_POST)) {
            $sk = trim((string) $_POST['service_key']);
            if ($sk !== '' && !preg_match('/^[a-fA-F0-9]{32}$/', $sk)) {
                json_response(['success' => false, 'error' => 'Invalid service key', 'code' => 'service_key']);
            }
            $config['service_key'] = $sk === '' ? '' : strtolower($sk);
            if ($sk === '') {
                $config['location'] = [];
            }
        }
        // Location tab ("save region"): store only the region. Posting every settings field from a page that may
        // have been loaded earlier silently reverted other settings (e.g. MQTT switched off again).
        if (!empty($_POST['only_region'])) {
            if ($old_sk !== '' && $config['service_key'] !== $old_sk) {
                $config['categories_filter'] = [];
            }
            abfallio_write_config($config_file, $config);
            json_response(['success' => true]);
        }
        $config['fetch_interval_hours'] = max(6, min(168, intval($_POST['fetch_interval_hours'] ?? 6)));
        $config['fetch_fuzz_minutes'] = max(0, min(360, intval($_POST['fetch_fuzz_minutes'] ?? 30)));
        // Category filter: list of names (strings), bounded in count and length.
        $filter_in = json_decode((string) ($_POST['categories_filter'] ?? '[]'), true);
        $filter = [];
        if (is_array($filter_in)) {
            foreach ($filter_in as $f) {
                if (is_string($f) && trim($f) !== '' && abfallio_utf8_len($f) <= 100) {
                    $filter[] = trim($f);
                }
                if (count($filter) >= 100) {
                    break;
                }
            }
        }
        $config['categories_filter'] = $filter;
        // Another abfall.io region (key) has different category names: drop the old filter.
        if ($old_sk !== '' && $config['service_key'] !== $old_sk) {
            $config['categories_filter'] = [];
        }

        $config['mqtt'] = $config['mqtt'] ?? [];
        $config['mqtt']['enabled'] = !empty($_POST['mqtt_enabled']) && $_POST['mqtt_enabled'] !== '0';
        $config['mqtt']['use_loxberry_broker'] = !empty($_POST['mqtt_use_loxberry_broker']) && $_POST['mqtt_use_loxberry_broker'] !== '0';
        $host = trim((string) ($_POST['mqtt_host'] ?? ''));
        if (!abfallio_valid_host($host)) {
            json_response(['success' => false, 'error' => 'Invalid MQTT host (name or IP address only)', 'code' => 'mqtt_host']);
        }
        $config['mqtt']['host'] = $host;
        $config['mqtt']['tls'] = !empty($_POST['mqtt_tls']) && $_POST['mqtt_tls'] !== '0';
        $port = intval($_POST['mqtt_port'] ?? 0);
        $config['mqtt']['port'] = ($port >= 1 && $port <= 65535) ? $port : ($config['mqtt']['tls'] ? 8883 : 1883);
        $ca = abfallio_valid_ca_file($_POST['mqtt_tls_ca_file'] ?? '', $lbhomedir);
        if ($ca === false && !$config['mqtt']['tls']) {
            $ca = ''; // TLS off: an outdated path must not block saving the other settings
        }
        if ($ca === false) {
            json_response(['success' => false, 'error' => 'TLS CA file not found or not allowed (must be readable and below ' .
                ($lbhomedir ? $lbhomedir . '/config, ' . $lbhomedir . '/data, ' : '') . '/etc/ssl or /etc/mosquitto)', 'code' => 'mqtt_tls_ca_file']);
        }
        $config['mqtt']['tls_ca_file'] = $ca;
        $servername = trim((string) ($_POST['mqtt_tls_servername'] ?? ''));
        if (!abfallio_valid_host($servername)) {
            json_response(['success' => false, 'error' => 'Invalid TLS certificate name', 'code' => 'mqtt_tls_servername']);
        }
        $config['mqtt']['tls_servername'] = $servername;
        $config['mqtt']['user'] = substr((string) ($_POST['mqtt_user'] ?? ''), 0, 200);
        // The stored password is never sent to the browser: an empty field keeps it, the checkbox clears it.
        if (!empty($_POST['mqtt_password_clear']) && $_POST['mqtt_password_clear'] !== '0') {
            $config['mqtt']['password'] = '';
        } elseif ((string) ($_POST['mqtt_password'] ?? '') !== '') {
            $config['mqtt']['password'] = substr((string) $_POST['mqtt_password'], 0, 500);
        } elseif (!isset($config['mqtt']['password'])) {
            $config['mqtt']['password'] = '';
        }
        $topic = trim((string) ($_POST['mqtt_topic_prefix'] ?? ''), " \t/");
        if ($topic !== '' && !preg_match('#^[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)*$#', $topic)) {
            json_response(['success' => false, 'error' => 'Invalid topic prefix (letters, digits, _ . - and /; no # or +)', 'code' => 'mqtt_topic_prefix']);
        }
        if (strlen($topic) > 100) {
            json_response(['success' => false, 'error' => 'Topic prefix too long (max. 100)', 'code' => 'mqtt_topic_prefix']);
        }
        $config['mqtt']['topic_prefix'] = $topic !== '' ? $topic : 'abfallio';
        $config['mqtt']['retain'] = !empty($_POST['mqtt_retain']) && $_POST['mqtt_retain'] !== '0';

        abfallio_write_config($config_file, $config);
        json_response(['success' => true]);
        break;

    /* ---- MQTT over TLS: certificate upload (no terminal needed), info, removal, connection test ---- */

    case 'mqtt_ca_upload':
        $f = $_FILES['ca'] ?? null;
        if (!$f || !isset($f['error']) || $f['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) {
            json_response(['success' => false, 'code' => 'upload_failed']);
        }
        if ((int) $f['size'] > 65536) {
            json_response(['success' => false, 'code' => 'too_large']);
        }
        abfallio_ensure_plugin_config_dir($plugin_config);
        $host = trim((string) ($_POST['host'] ?? ''));
        $output = run_api($node, $api_script, ['mqtt_ca_import', $f['tmp_name'], abfallio_arg_b64_utf8(abfallio_valid_host($host) ? $host : '')]);
        echo $output ?: json_encode(['success' => false, 'code' => 'upload_failed']);
        break;

    case 'mqtt_ca_info':
        $output = run_api($node, $api_script, ['mqtt_ca_info']);
        echo $output ?: json_encode(['path' => '', 'info' => null]);
        break;

    case 'mqtt_ca_remove':
        $output = run_api($node, $api_script, ['mqtt_ca_remove']);
        echo $output ?: json_encode(['success' => false]);
        break;

    case 'mqtt_test':
        $output = run_api($node, $api_script, ['mqtt_test']);
        echo $output ?: json_encode(['ok' => false, 'kind' => 'other', 'message' => 'No response from mqtt_test']);
        break;

    case 'save_credentials':
        json_response(['success' => true, 'info' => 'Credentials not needed with api.abfall.io']);
        break;

    case 'download_json':
        $cache_file = $plugin_data . '/abfall_data.json';
        if (file_exists($cache_file)) {
            header('Content-Disposition: attachment; filename=abfall_data.json');
            readfile($cache_file);
        } else {
            json_response(['error' => 'No data file found']);
        }
        break;

    default:
        json_response(['error' => 'Unknown action: ' . $action]);
}
