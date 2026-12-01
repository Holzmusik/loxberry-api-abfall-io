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

$action = $_GET['action'] ?? $_POST['action'] ?? '';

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
        @mkdir($plugin_config_dir, 0775, true);
    }
}

switch ($action) {

    case 'search_street':
        $q = $_GET['q'] ?? '';
        if (abfallio_utf8_len($q) < 3) {
            json_response(['error' => 'Query too short']);
        }
        $output = run_api($node, $api_script, ['search_street', abfallio_arg_b64_utf8($q)]);
        echo $output ?: json_encode([]);
        break;

    case 'search_service':
        $q = $_GET['q'] ?? '';
        if (abfallio_utf8_len($q) < 2) {
            json_response(['error' => 'Query too short']);
        }
        $output = run_api($node, $api_script, ['search_service', abfallio_arg_b64_utf8($q)]);
        echo $output ?: json_encode([]);
        break;

    case 'refresh_service_map':
        $u = $_GET['url'] ?? '';
        $args = ['refresh_service_map'];
        if (trim($u) !== '') {
            $args[] = $u;
        }
        $output = run_api($node, $api_script, $args);
        echo $output ?: json_encode(['error' => 'No response from refresh_service_map']);
        break;

    case 'search_hnr':
        $street_id = $_GET['street_id'] ?? '';
        if (!$street_id) {
            json_response(['error' => 'Missing street_id']);
        }
        $output = run_api($node, $api_script, ['search_hnr', $street_id]);
        echo $output ?: json_encode([]);
        break;

    /* ---- api.abfall.io click-through address (legacy form API with Gemeinde/Ortsteil, or v3 GraphQL) ---- */

    case 'aio_step':
        $state = (string) ($_POST['state'] ?? $_GET['state'] ?? '');
        if ($state === '' || json_decode($state) === null) {
            json_response(['error' => 'Missing or invalid state']);
        }
        $output = run_api($node, $api_script, ['aio_step', abfallio_arg_b64_utf8($state)]);
        echo $output ?: json_encode(['error' => 'No response from aio_step']);
        break;

    case 'aio_save':
        $state = (string) ($_POST['state'] ?? '');
        if ($state === '' || json_decode($state) === null) {
            json_response(['success' => false, 'error' => 'Missing or invalid state']);
        }
        abfallio_ensure_plugin_config_dir($plugin_config);
        $output = run_api($node, $api_script, ['aio_save', abfallio_arg_b64_utf8($state)]);
        echo $output ?: json_encode(['success' => false, 'error' => 'No response from aio_save']);
        break;

    /* ---- hausmuell.info (ATURIS) upstream ---- */

    case 'hm_providers':
        $output = run_api($node, $api_script, ['hm_providers']);
        echo $output ?: json_encode([]);
        break;

    case 'hm_step':
        // state: JSON of the address chosen so far ({subdomain, ort, ortsteil, strasse, hnr, egebiet, ...})
        $state = (string) ($_POST['state'] ?? $_GET['state'] ?? '');
        if ($state === '' || json_decode($state) === null) {
            json_response(['error' => 'Missing or invalid state']);
        }
        $output = run_api($node, $api_script, ['hm_step', abfallio_arg_b64_utf8($state)]);
        echo $output ?: json_encode(['error' => 'No response from hm_step']);
        break;

    case 'hm_save':
        $state = (string) ($_POST['state'] ?? '');
        if ($state === '' || json_decode($state) === null) {
            json_response(['success' => false, 'error' => 'Missing or invalid state']);
        }
        abfallio_ensure_plugin_config_dir($plugin_config);
        $output = run_api($node, $api_script, ['hm_save', abfallio_arg_b64_utf8($state)]);
        echo $output ?: json_encode(['success' => false, 'error' => 'No response from hm_save']);
        break;

    case 'hm_reset':
        // Forget the address but keep the chosen portal.
        $config_file = $plugin_config . '/abfall.json';
        abfallio_ensure_plugin_config_dir($plugin_config);
        $config = file_exists($config_file) ? (json_decode(file_get_contents($config_file), true) ?: []) : [];
        $sub = (string) (($config['hausmuell'] ?? [])['subdomain'] ?? '');
        $config['hausmuell'] = $sub !== '' ? ['subdomain' => $sub] : [];
        file_put_contents($config_file, json_encode($config, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        json_response(['success' => true]);
        break;

    /* ---- portal.muellabfuhr-deutschland.de upstream ---- */

    case 'mf_mandators':
        $output = run_api($node, $api_script, ['mf_mandators']);
        echo $output ?: json_encode([]);
        break;

    case 'mf_step':
        $state = (string) ($_POST['state'] ?? $_GET['state'] ?? '');
        if ($state === '' || json_decode($state) === null) {
            json_response(['error' => 'Missing or invalid state']);
        }
        $output = run_api($node, $api_script, ['mf_step', abfallio_arg_b64_utf8($state)]);
        echo $output ?: json_encode(['error' => 'No response from mf_step']);
        break;

    case 'mf_save':
        $state = (string) ($_POST['state'] ?? '');
        if ($state === '' || json_decode($state) === null) {
            json_response(['success' => false, 'error' => 'Missing or invalid state']);
        }
        abfallio_ensure_plugin_config_dir($plugin_config);
        $output = run_api($node, $api_script, ['mf_save', abfallio_arg_b64_utf8($state)]);
        echo $output ?: json_encode(['success' => false, 'error' => 'No response from mf_save']);
        break;

    case 'mf_reset':
        // Forget the address but keep the chosen district.
        $config_file = $plugin_config . '/abfall.json';
        abfallio_ensure_plugin_config_dir($plugin_config);
        $config = file_exists($config_file) ? (json_decode(file_get_contents($config_file), true) ?: []) : [];
        $mandator = ($config['muellabfuhr'] ?? [])['mandator'] ?? null;
        $config['muellabfuhr'] = is_array($mandator) ? ['mandator' => $mandator] : [];
        file_put_contents($config_file, json_encode($config, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        json_response(['success' => true]);
        break;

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

    case 'aw_customers':
        $output = run_api($node, $api_script, ['aw_customers']);
        echo $output ?: json_encode([]);
        break;

    case 'aw_step':
        $state = (string) ($_POST['state'] ?? $_GET['state'] ?? '');
        if ($state === '' || json_decode($state) === null) {
            json_response(['error' => 'Missing or invalid state']);
        }
        $output = run_api($node, $api_script, ['aw_step', abfallio_arg_b64_utf8($state)]);
        echo $output ?: json_encode(['error' => 'No response from aw_step']);
        break;

    case 'aw_save':
        $state = (string) ($_POST['state'] ?? '');
        if ($state === '' || json_decode($state) === null) {
            json_response(['success' => false, 'error' => 'Missing or invalid state']);
        }
        abfallio_ensure_plugin_config_dir($plugin_config);
        $output = run_api($node, $api_script, ['aw_save', abfallio_arg_b64_utf8($state)]);
        echo $output ?: json_encode(['success' => false, 'error' => 'No response from aw_save']);
        break;

    case 'aw_reset':
        // Forget the address but keep the chosen customer.
        $config_file = $plugin_config . '/abfall.json';
        abfallio_ensure_plugin_config_dir($plugin_config);
        $config = file_exists($config_file) ? (json_decode(file_get_contents($config_file), true) ?: []) : [];
        $customer = (string) (($config['awido'] ?? [])['customer'] ?? '');
        $config['awido'] = $customer !== '' ? ['customer' => $customer] : [];
        file_put_contents($config_file, json_encode($config, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        json_response(['success' => true]);
        break;

    /* ---- offizium "Abfuhr-Wecker" upstream ---- */

    case 'of_instances':
        $output = run_api($node, $api_script, ['of_instances']);
        echo $output ?: json_encode([]);
        break;

    case 'of_step':
        $state = (string) ($_POST['state'] ?? $_GET['state'] ?? '');
        if ($state === '' || json_decode($state) === null) {
            json_response(['error' => 'Missing or invalid state']);
        }
        $output = run_api($node, $api_script, ['of_step', abfallio_arg_b64_utf8($state)]);
        echo $output ?: json_encode(['error' => 'No response from of_step']);
        break;

    case 'of_save':
        $state = (string) ($_POST['state'] ?? '');
        if ($state === '' || json_decode($state) === null) {
            json_response(['success' => false, 'error' => 'Missing or invalid state']);
        }
        abfallio_ensure_plugin_config_dir($plugin_config);
        $output = run_api($node, $api_script, ['of_save', abfallio_arg_b64_utf8($state)]);
        echo $output ?: json_encode(['success' => false, 'error' => 'No response from of_save']);
        break;

    case 'of_reset':
        $config_file = $plugin_config . '/abfall.json';
        abfallio_ensure_plugin_config_dir($plugin_config);
        $config = file_exists($config_file) ? (json_decode(file_get_contents($config_file), true) ?: []) : [];
        $instance = (string) (($config['offizium'] ?? [])['instance'] ?? '');
        $config['offizium'] = $instance !== '' ? ['instance' => $instance] : [];
        file_put_contents($config_file, json_encode($config, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        json_response(['success' => true]);
        break;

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

    case 'save_location':
        $config_file = $plugin_config . '/abfall.json';
        abfallio_ensure_plugin_config_dir($plugin_config);
        $config = file_exists($config_file) ? json_decode(file_get_contents($config_file), true) : [];
        $config['location'] = $config['location'] ?? [];
        $config['location']['f_id_kommune'] = $_POST['kommune_id'] ?? '';
        $config['location']['f_id_strasse'] = $_POST['street_id'] ?? '';
        $config['location']['street_name'] = $_POST['street_name'] ?? '';
        $config['location']['f_id_strasse_hnr'] = $_POST['hnr_id'] ?? '';
        $config['location']['hnr_name'] = $_POST['hnr_name'] ?? '';
        file_put_contents($config_file, json_encode($config, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        json_response(['success' => true]);
        break;

    case 'reset_location':
        $config_file = $plugin_config . '/abfall.json';
        abfallio_ensure_plugin_config_dir($plugin_config);
        $config = file_exists($config_file) ? (json_decode(file_get_contents($config_file), true) ?: []) : [];
        $config['location'] = [];
        file_put_contents($config_file, json_encode($config, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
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
            file_put_contents($config_file, json_encode($config, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
            json_response(['success' => true]);
        }
        $config['fetch_interval_hours'] = max(6, min(168, intval($_POST['fetch_interval_hours'] ?? 6)));
        $config['fetch_fuzz_minutes'] = max(0, min(360, intval($_POST['fetch_fuzz_minutes'] ?? 30)));
        $filter_raw = $_POST['categories_filter'] ?? '[]';
        $config['categories_filter'] = json_decode($filter_raw, true) ?: [];
        // Another abfall.io region (key) has different category names: drop the old filter.
        if ($old_sk !== '' && $config['service_key'] !== $old_sk) {
            $config['categories_filter'] = [];
        }

        $config['mqtt'] = $config['mqtt'] ?? [];
        $config['mqtt']['enabled'] = !empty($_POST['mqtt_enabled']) && $_POST['mqtt_enabled'] !== '0';
        $config['mqtt']['use_loxberry_broker'] = !empty($_POST['mqtt_use_loxberry_broker']) && $_POST['mqtt_use_loxberry_broker'] !== '0';
        $config['mqtt']['host'] = trim((string) ($_POST['mqtt_host'] ?? ''));
        $port = intval($_POST['mqtt_port'] ?? 1883);
        $config['mqtt']['port'] = ($port >= 1 && $port <= 65535) ? $port : 1883;
        $config['mqtt']['user'] = (string) ($_POST['mqtt_user'] ?? '');
        $config['mqtt']['password'] = (string) ($_POST['mqtt_password'] ?? '');
        $topic = trim((string) ($_POST['mqtt_topic_prefix'] ?? ''));
        $config['mqtt']['topic_prefix'] = $topic !== '' ? $topic : 'abfallio';
        $config['mqtt']['retain'] = !empty($_POST['mqtt_retain']) && $_POST['mqtt_retain'] !== '0';

        file_put_contents($config_file, json_encode($config, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        json_response(['success' => true]);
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
