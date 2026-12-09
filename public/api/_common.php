<?php
/** Shared by the courier endpoints: JSON replies, the Supabase config and who is calling. */
declare(strict_types=1);

function reply_json(int $code, array $body): void {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store');
    echo json_encode($body);
    exit;
}

function fail(int $code, string $message): void {
    reply_json($code, ['error' => $message]);
}

function load_config(): array {
    $file = __DIR__ . '/config.php';
    if (!is_file($file)) fail(500, 'api/config.php is missing on the server.');
    $config = require $file;
    if (empty($config['supabase_url']) || empty($config['supabase_anon_key'])) fail(500, 'api/config.php is incomplete.');
    $config['supabase_url'] = rtrim((string)$config['supabase_url'], '/');
    return $config;
}

/** Calls Supabase as the signed-in caller, so the database's own rules still apply. */
function supabase_call(array $config, string $token, string $method, string $path, ?array $body = null, array $extraHeaders = []): array {
    $ch = curl_init($config['supabase_url'] . $path);
    $headers = array_merge([
        'apikey: ' . $config['supabase_anon_key'],
        'Authorization: Bearer ' . $token,
        'Accept: application/json',
        'Content-Type: application/json',
    ], $extraHeaders);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 20,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $headers,
    ]);
    if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body));
    $raw = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $data = is_string($raw) ? json_decode($raw, true) : null;
    return ['status' => $status, 'data' => $data];
}

/** Returns [token, userId, role]; stops with 401/403 unless the role is allowed. */
function require_role(array $config, array $allowed): array {
    $auth = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if ($auth === '' && function_exists('getallheaders')) {
        foreach (getallheaders() as $k => $v) if (strtolower($k) === 'authorization') $auth = $v;
    }
    if (!preg_match('/^Bearer\s+([A-Za-z0-9\-_\.]+)$/', $auth, $m)) fail(401, 'Sign in first.');
    $token = $m[1];

    $user = supabase_call($config, $token, 'GET', '/auth/v1/user');
    $id = is_array($user['data']) ? ($user['data']['id'] ?? null) : null;
    if ($user['status'] !== 200 || !$id || !preg_match('/^[0-9a-f\-]{36}$/i', (string)$id)) {
        fail(401, 'Your session is not valid. Sign in again.');
    }
    $profile = supabase_call($config, $token, 'GET', "/rest/v1/profiles?id=eq.$id&select=role");
    $role = is_array($profile['data']) ? ($profile['data'][0]['role'] ?? '') : '';
    if (!in_array($role, $allowed, true)) fail(403, 'Your role is not allowed to do this.');
    return [$token, (string)$id, (string)$role];
}

function data_dir(): string {
    $dir = __DIR__ . '/_data';
    if (!is_dir($dir) && !mkdir($dir, 0750, true) && !is_dir($dir)) fail(500, 'Could not create the server data folder.');
    if (!is_file("$dir/.htaccess")) @file_put_contents("$dir/.htaccess", "Require all denied\n");
    return $dir;
}

/** Data files are PHP files that exit at once, so even a server that ignores .htaccess never serves them. */
const DATA_GUARD = "<?php http_response_code(404); exit; ?>\n";

function read_json_file(string $path): array {
    if (!is_file($path)) return [];
    $raw = (string)file_get_contents($path);
    if (strpos($raw, DATA_GUARD) === 0) $raw = substr($raw, strlen(DATA_GUARD));
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function write_json_file(string $path, array $data): void {
    $tmp = $path . '.tmp.php';
    if (file_put_contents($tmp, DATA_GUARD . json_encode($data), LOCK_EX) === false) fail(500, 'Could not save on the server (check folder permissions).');
    @chmod($tmp, 0640);
    rename($tmp, $path);
}
