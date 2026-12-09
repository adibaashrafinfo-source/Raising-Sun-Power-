<?php
/**
 * Pathao Courier for the admin panel.
 *
 *   POST pathao.php   JSON { "action": "...", ... }
 *
 *   status        any staff   -> { configured, active, sandbox, store_id, store_name }
 *   save          admin       -> store credentials (blank fields keep what is saved)
 *   test          admin       -> checks the saved (or just-typed) credentials, returns the stores
 *   set_store     admin       -> { store_id, store_name }
 *   send          staff       -> books an order, writes the consignment back onto it
 *   refresh       staff       -> reads one consignment's status
 *   sync_all      staff       -> refreshes every open Pathao consignment
 *
 * The Client ID / Secret and the merchant login are kept in api/_data (never served), read here only,
 * and never sent back to the browser. Every Pathao call is made from this file.
 */
declare(strict_types=1);
require __DIR__ . '/_common.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail(405, 'POST only.');
$in = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($in)) fail(400, 'Bad request.');
$action = (string)($in['action'] ?? '');

$config = load_config();
$STAFF = ['admin', 'sales', 'manager', 'staff', 'delivery'];
$FINAL = ['delivered', 'cancelled', 'returned'];

$settingsFile = data_dir() . '/pathao.json.php';
$tokenFile = data_dir() . '/pathao-token.json.php';
$testFile = data_dir() . '/pathao-test.json.php';

function pathao_base(array $config, array $s): string {
    if (!empty($config['pathao_base'])) return rtrim((string)$config['pathao_base'], '/');
    return !empty($s['sandbox']) ? 'https://courier-api-sandbox.pathao.com' : 'https://api-hermes.pathao.com';
}

/** One call to Pathao. Returns [httpStatus, decodedBody]. */
function pathao_http(string $method, string $url, ?array $body, ?string $bearer): array {
    $ch = curl_init($url);
    $headers = ['Accept: application/json', 'Content-Type: application/json'];
    if ($bearer) $headers[] = 'Authorization: Bearer ' . $bearer;
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $headers,
    ]);
    if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body));
    $raw = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    if ($raw === false) fail(502, 'Could not reach Pathao: ' . $err);
    return [$status, json_decode((string)$raw, true)];
}

function pathao_error_text($body, string $fallback): string {
    if (!is_array($body)) return $fallback;
    $parts = [];
    if (!empty($body['message']) && is_string($body['message'])) $parts[] = $body['message'];
    if (!empty($body['errors']) && is_array($body['errors'])) {
        foreach ($body['errors'] as $field => $msgs) {
            $parts[] = $field . ': ' . (is_array($msgs) ? implode(' ', $msgs) : (string)$msgs);
        }
    }
    return $parts ? implode(' — ', $parts) : $fallback;
}

/** A valid access token for these credentials, reusing the cached one until it nears expiry. */
function pathao_token(array $config, array $s, string $tokenFile, bool $force = false): string {
    foreach (['client_id', 'client_secret', 'username', 'password'] as $k) {
        if (empty($s[$k])) fail(422, 'Pathao is not set up yet: save the Client ID, Client Secret, username and password first.');
    }
    $fingerprint = hash('sha256', json_encode([$s['client_id'], $s['client_secret'], $s['username'], $s['password'], !empty($s['sandbox'])]));
    $cached = read_json_file($tokenFile);
    if (!$force && ($cached['fp'] ?? '') === $fingerprint && ($cached['exp'] ?? 0) > time() + 300 && !empty($cached['token'])) {
        return (string)$cached['token'];
    }
    [$status, $body] = pathao_http('POST', pathao_base($config, $s) . '/aladdin/api/v1/issue-token', [
        'client_id' => $s['client_id'],
        'client_secret' => $s['client_secret'],
        'username' => $s['username'],
        'password' => $s['password'],
        'grant_type' => 'password',
    ], null);
    $token = is_array($body) ? ($body['access_token'] ?? '') : '';
    if ($status >= 400 || !$token) {
        fail(422, 'Pathao refused these credentials. ' . pathao_error_text($body, 'Check the Client ID, Client Secret, username and password (and the sandbox switch).'));
    }
    $ttl = (int)($body['expires_in'] ?? 3600);
    write_json_file($tokenFile, ['fp' => $fingerprint, 'token' => $token, 'exp' => time() + $ttl]);
    return (string)$token;
}

/** An authenticated Pathao call; retries once with a fresh token if the cached one was rejected. */
function pathao_call(array $config, array $s, string $tokenFile, string $method, string $path, ?array $body = null): array {
    $url = pathao_base($config, $s) . $path;
    [$status, $res] = pathao_http($method, $url, $body, pathao_token($config, $s, $tokenFile));
    if ($status === 401) [$status, $res] = pathao_http($method, $url, $body, pathao_token($config, $s, $tokenFile, true));
    return [$status, $res];
}

function public_status(array $s): array {
    return [
        'configured' => !empty($s['client_id']) && !empty($s['client_secret']) && !empty($s['username']) && !empty($s['password']),
        'active' => $s['active'] ?? true,
        'sandbox' => !empty($s['sandbox']),
        'store_id' => $s['store_id'] ?? null,
        'store_name' => $s['store_name'] ?? null,
        'username' => $s['username'] ?? null,
    ];
}

function normalise_phone(string $raw): string {
    $d = preg_replace('/\D/', '', $raw) ?? '';
    if (strpos($d, '880') === 0) $d = '0' . substr($d, 3);
    if (strlen($d) === 10 && $d[0] === '1') $d = '0' . $d;
    if (!preg_match('/^01[3-9]\d{8}$/', $d)) fail(422, 'The phone number is not a valid Bangladeshi mobile number (01XXXXXXXXX).');
    return $d;
}

/** Pathao's status words -> the statuses the admin panel colours and filters on. */
function map_status(string $raw): string {
    $r = strtolower(str_replace([' ', '-'], '_', $raw));
    if (strpos($r, 'partial') !== false) return 'partial_delivered';
    if (strpos($r, 'return') !== false || strpos($r, 'exchange') !== false) return 'returned';
    if (strpos($r, 'cancel') !== false) return 'cancelled';
    if (strpos($r, 'delivered') !== false) return 'delivered';
    if (strpos($r, 'hold') !== false) return 'hold';
    if ($r === 'pending') return 'pending';
    return 'in_review';
}

function load_order(array $config, string $token, string $id): array {
    if (!preg_match('/^[0-9a-f\-]{36}$/i', $id)) fail(400, 'No order was given.');
    $cols = 'id,order_number,guest_name,guest_phone,address_line,landmark,upazila,district,division,total,due_amount,delivery_method,consignment_id,courier_provider,courier_status';
    $r = supabase_call($config, $token, 'GET', "/rest/v1/orders?id=eq.$id&select=$cols");
    $order = is_array($r['data']) ? ($r['data'][0] ?? null) : null;
    if ($r['status'] !== 200 || !$order) fail(404, 'That order was not found.');
    return $order;
}

function save_order(array $config, string $token, string $id, array $patch): bool {
    $r = supabase_call($config, $token, 'PATCH', "/rest/v1/orders?id=eq.$id", $patch, ['Prefer: return=representation']);
    return $r['status'] < 300 && is_array($r['data']) && count($r['data']) > 0;
}

$settings = read_json_file($settingsFile);

switch ($action) {
    case 'status': {
        require_role($config, $STAFF);
        reply_json(200, public_status($settings));
    }

    case 'save': {
        require_role($config, ['admin']);
        foreach (['client_id', 'client_secret', 'username', 'password'] as $k) {
            $v = trim((string)($in[$k] ?? ''));
            if ($v !== '') $settings[$k] = $v; // blank keeps what is already saved
        }
        if (array_key_exists('sandbox', $in)) {
            $sandbox = (bool)$in['sandbox'];
            if (!empty($settings['sandbox']) !== $sandbox) { unset($settings['store_id'], $settings['store_name']); }
            $settings['sandbox'] = $sandbox;
        }
        if (array_key_exists('active', $in)) $settings['active'] = (bool)$in['active'];
        write_json_file($settingsFile, $settings);
        @unlink($tokenFile);
        reply_json(200, public_status($settings));
    }

    case 'test': {
        require_role($config, ['admin']);
        $trial = $settings;
        foreach (['client_id', 'client_secret', 'username', 'password'] as $k) {
            $v = trim((string)($in[$k] ?? ''));
            if ($v !== '') $trial[$k] = $v;
        }
        if (array_key_exists('sandbox', $in)) $trial['sandbox'] = (bool)$in['sandbox'];
        pathao_token($config, $trial, $testFile, true);
        [$status, $res] = pathao_call($config, $trial, $testFile, 'GET', '/aladdin/api/v1/stores');
        @unlink($testFile);
        if ($status >= 400) fail(422, 'Connected, but the store list failed. ' . pathao_error_text($res, ''));
        $rows = $res['data']['data'] ?? [];
        $stores = [];
        foreach ($rows as $row) {
            $stores[] = ['store_id' => $row['store_id'] ?? null, 'store_name' => $row['store_name'] ?? '', 'store_address' => $row['store_address'] ?? ''];
        }
        reply_json(200, ['ok' => true, 'stores' => $stores]);
    }

    case 'set_store': {
        require_role($config, ['admin']);
        $id = (int)($in['store_id'] ?? 0);
        if ($id <= 0) fail(400, 'Choose a store.');
        $settings['store_id'] = $id;
        $settings['store_name'] = (string)($in['store_name'] ?? '');
        write_json_file($settingsFile, $settings);
        reply_json(200, public_status($settings));
    }

    case 'send': {
        [$token] = require_role($config, $STAFF);
        if (isset($settings['active']) && !$settings['active']) fail(422, 'Pathao is switched off in Settings.');
        if (empty($settings['store_id'])) fail(422, 'Choose your Pathao store in Settings → Courier Integration first.');
        $order = load_order($config, $token, (string)($in['order_id'] ?? ''));
        if (!empty($order['consignment_id'])) {
            fail(409, 'This order is already with ' . ($order['courier_provider'] ?? 'a courier') . ' (consignment ' . $order['consignment_id'] . ').');
        }
        if (($order['delivery_method'] ?? '') === 'pickup') fail(422, 'This is a pick-up order — the customer collects it from the office.');

        $name = trim((string)($in['recipient_name'] ?? $order['guest_name'] ?? ''));
        if ($name === '') fail(422, 'This order has no customer name.');
        $phone = normalise_phone((string)($in['recipient_phone'] ?? $order['guest_phone'] ?? ''));
        $parts = array_filter(array_map(fn($p) => trim((string)$p), [$order['address_line'] ?? '', $order['upazila'] ?? '', $order['district'] ?? '', $order['division'] ?? '']), fn($p) => $p !== '' && $p !== '—');
        $address = trim((string)($in['recipient_address'] ?? implode(', ', $parts)));
        if (strlen($address) < 10) fail(422, 'This order has no usable delivery address (Pathao needs at least 10 characters).');
        $cod = (float)($in['cod_amount'] ?? $order['due_amount'] ?? $order['total'] ?? 0);
        if ($cod < 0) fail(422, 'The amount to collect is not a valid number.');
        $weight = (float)($in['weight'] ?? 0.5);
        if ($weight < 0.5 || $weight > 10) fail(422, 'Weight must be between 0.5 and 10 kg.');

        $items = supabase_call($config, $token, 'GET', '/rest/v1/order_items?order_id=eq.' . $order['id'] . '&select=product_name,qty');
        $lines = is_array($items['data']) ? $items['data'] : [];
        $qty = 0;
        $desc = [];
        foreach ($lines as $l) { $qty += (int)($l['qty'] ?? 0); $desc[] = ($l['product_name'] ?? '') . ' x' . ($l['qty'] ?? ''); }

        $payload = [
            'store_id' => (int)$settings['store_id'],
            'merchant_order_id' => (string)$order['order_number'],
            'recipient_name' => $name,
            'recipient_phone' => $phone,
            'recipient_address' => $address,
            'delivery_type' => 48,
            'item_type' => 2,
            'special_instruction' => trim((string)($in['note'] ?? $order['landmark'] ?? '')),
            'item_quantity' => max($qty, 1),
            'item_weight' => $weight,
            'item_description' => mb_substr(implode(', ', $desc), 0, 250),
            'amount_to_collect' => (int)round($cod),
        ];
        [$status, $res] = pathao_call($config, $settings, $tokenFile, 'POST', '/aladdin/api/v1/orders', $payload);
        $d = is_array($res) ? ($res['data'] ?? null) : null;
        if ($status >= 400 || !is_array($d) || empty($d['consignment_id'])) {
            fail(422, 'Pathao did not accept the order. ' . pathao_error_text($res, 'Try again.'));
        }
        $consignment = (string)$d['consignment_id'];
        $now = gmdate('c');
        $courierStatus = map_status((string)($d['order_status'] ?? 'Pending'));
        $saved = save_order($config, $token, (string)$order['id'], [
            'courier_provider' => 'pathao',
            'consignment_id' => $consignment,
            'courier_tracking_code' => $consignment,
            'courier_status' => $courierStatus,
            'courier_status_updated_at' => $now,
            'sent_to_courier_at' => $now,
        ]);
        if (!$saved) {
            fail(500, "Pathao booked the order (consignment $consignment) but it could not be saved on the order. Note the consignment ID.");
        }
        reply_json(200, [
            'consignment_id' => $consignment,
            'tracking_code' => $consignment,
            'courier_status' => $courierStatus,
            'sent_to_courier_at' => $now,
            'delivery_fee' => $d['delivery_fee'] ?? null,
        ]);
    }

    case 'refresh': {
        [$token] = require_role($config, $STAFF);
        $order = load_order($config, $token, (string)($in['order_id'] ?? ''));
        if (($order['courier_provider'] ?? '') !== 'pathao' || empty($order['consignment_id'])) fail(422, 'This order is not booked with Pathao.');
        [$status, $res] = pathao_call($config, $settings, $tokenFile, 'GET', '/aladdin/api/v1/orders/' . rawurlencode((string)$order['consignment_id']) . '/info');
        $d = is_array($res) ? ($res['data'] ?? null) : null;
        if ($status >= 400 || !is_array($d)) fail(422, 'Could not read the status from Pathao. ' . pathao_error_text($res, ''));
        $mapped = map_status((string)($d['order_status_slug'] ?? $d['order_status'] ?? ''));
        $now = gmdate('c');
        save_order($config, $token, (string)$order['id'], ['courier_status' => $mapped, 'courier_status_updated_at' => $now]);
        reply_json(200, ['courier_status' => $mapped, 'courier_status_updated_at' => $now]);
    }

    case 'sync_all': {
        [$token] = require_role($config, $STAFF);
        $list = supabase_call($config, $token, 'GET', '/rest/v1/orders?courier_provider=eq.pathao&select=id,consignment_id,courier_status&limit=200');
        $rows = is_array($list['data']) ? $list['data'] : [];
        $checked = 0; $updated = 0; $failed = 0;
        foreach ($rows as $row) {
            if (in_array($row['courier_status'] ?? '', $FINAL, true) || empty($row['consignment_id'])) continue;
            $checked++;
            [$status, $res] = pathao_call($config, $settings, $tokenFile, 'GET', '/aladdin/api/v1/orders/' . rawurlencode((string)$row['consignment_id']) . '/info');
            $d = is_array($res) ? ($res['data'] ?? null) : null;
            if ($status >= 400 || !is_array($d)) { $failed++; continue; }
            $mapped = map_status((string)($d['order_status_slug'] ?? $d['order_status'] ?? ''));
            if ($mapped !== ($row['courier_status'] ?? '')) {
                if (save_order($config, $token, (string)$row['id'], ['courier_status' => $mapped, 'courier_status_updated_at' => gmdate('c')])) $updated++; else $failed++;
            }
        }
        reply_json(200, ['checked' => $checked, 'updated' => $updated, 'failed' => $failed]);
    }

    default:
        fail(400, 'Unknown action.');
}
