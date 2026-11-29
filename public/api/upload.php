<?php
/**
 * File storage on this hosting (so large files do not use Supabase storage).
 *
 *   POST upload.php   multipart: file, kind=datasheet|image      -> {"url": "..."}
 *   POST upload.php   form: action=delete, url=<file url>         -> {"ok": true}
 *
 * Only a signed-in admin or content editor may use it: the caller sends its
 * Supabase access token, which is checked against Supabase here (the user, then
 * the role in `profiles`). Files get random names, are type-checked by their
 * contents, and the uploads folder cannot run scripts.
 *
 * Needs api/config.php (written by the deploy workflow, or copied from
 * config.sample.php): the Supabase URL and the public anon key.
 */

declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

function fail(int $code, string $message): void {
    http_response_code($code);
    echo json_encode(['error' => $message]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail(405, 'POST only.');

$configFile = __DIR__ . '/config.php';
if (!is_file($configFile)) fail(500, 'api/config.php is missing on the server.');
$config = require $configFile;
$supabaseUrl = rtrim((string)($config['supabase_url'] ?? ''), '/');
$anonKey = (string)($config['supabase_anon_key'] ?? '');
if ($supabaseUrl === '' || $anonKey === '') fail(500, 'api/config.php is incomplete.');

// ---- who is calling? -------------------------------------------------------
$auth = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
if ($auth === '' && function_exists('getallheaders')) {
    foreach (getallheaders() as $k => $v) {
        if (strtolower($k) === 'authorization') $auth = $v;
    }
}
if (!preg_match('/^Bearer\s+([A-Za-z0-9\-_\.]+)$/', $auth, $m)) fail(401, 'Sign in first.');
$token = $m[1];

function supabase_get(string $url, string $anonKey, string $token): ?array {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 15,
        CURLOPT_HTTPHEADER => ["apikey: $anonKey", "Authorization: Bearer $token", 'Accept: application/json'],
    ]);
    $body = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($body === false || $status !== 200) return null;
    $data = json_decode($body, true);
    return is_array($data) ? $data : null;
}

$user = supabase_get("$supabaseUrl/auth/v1/user", $anonKey, $token);
$userId = is_array($user) ? ($user['id'] ?? null) : null;
if (!$userId || !preg_match('/^[0-9a-f\-]{36}$/i', (string)$userId)) fail(401, 'Your session is not valid. Sign in again.');

$profile = supabase_get("$supabaseUrl/rest/v1/profiles?id=eq.$userId&select=role", $anonKey, $token);
$role = $profile[0]['role'] ?? '';
if (!in_array($role, ['admin', 'content_editor'], true)) fail(403, 'Only an admin or content editor can upload files.');

// ---- where files live ------------------------------------------------------
$root = dirname(__DIR__) . '/uploads';
$origin = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off' ? 'https' : 'http') . '://' . $_SERVER['HTTP_HOST'];

function ensure_dir(string $dir): void {
    if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) fail(500, 'Could not create the uploads folder.');
}

// Never run scripts from the uploads folder, whatever a file is called. The deploy ships this
// file too; it is rewritten here only if someone deleted it.
function guard_uploads(string $root): void {
    $ht = "$root/.htaccess";
    if (is_file($ht)) return;
    @file_put_contents($ht, "Options -Indexes -ExecCGI\nRemoveHandler .php .phtml .php3 .php4 .php5 .php7 .phar .pl .py .cgi\nRemoveType .php .phtml\n<IfModule mod_php.c>\n  php_flag engine off\n</IfModule>\n<FilesMatch \"\\.(php|phtml|php[0-9]|phar|pl|py|cgi|sh)$\">\n  Require all denied\n</FilesMatch>\n");
}

// ---- delete ----------------------------------------------------------------
if (($_POST['action'] ?? '') === 'delete') {
    $url = (string)($_POST['url'] ?? '');
    $path = parse_url($url, PHP_URL_PATH) ?: '';
    if (!preg_match('#^/uploads/(datasheets|images)/([a-f0-9]{32}\.[a-z0-9]{2,5})$#', $path, $mm)) fail(400, 'Not a file this server manages.');
    $file = "$root/{$mm[1]}/{$mm[2]}";
    if (is_file($file)) @unlink($file);
    echo json_encode(['ok' => true]);
    exit;
}

// ---- upload ----------------------------------------------------------------
$kind = ($_POST['kind'] ?? '') === 'image' ? 'image' : 'datasheet';
if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
    fail(400, 'No file arrived. The file may be bigger than this server allows (upload_max_filesize).');
}
$f = $_FILES['file'];
if ($f['error'] !== UPLOAD_ERR_OK) {
    $reasons = [
        UPLOAD_ERR_INI_SIZE => 'The file is bigger than the server limit (upload_max_filesize). Raise it in cPanel > MultiPHP INI Editor.',
        UPLOAD_ERR_FORM_SIZE => 'The file is too big.',
        UPLOAD_ERR_PARTIAL => 'The upload was cut off. Try again.',
        UPLOAD_ERR_NO_FILE => 'No file arrived.',
    ];
    fail(400, $reasons[$f['error']] ?? 'Upload failed (code ' . $f['error'] . ').');
}

$maxBytes = $kind === 'image' ? 5 * 1024 * 1024 : 60 * 1024 * 1024;
if ($f['size'] > $maxBytes) fail(413, 'That file is bigger than ' . ($maxBytes / 1048576) . ' MB.');

$head = (string)file_get_contents($f['tmp_name'], false, null, 0, 16);
$ext = strtolower(pathinfo((string)$f['name'], PATHINFO_EXTENSION));

// What each extension must start with (the browser checks this too, but never trust it).
$sig = [
    'pdf'  => ["%PDF-"],
    'doc'  => ["\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1"], 'xls' => ["\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1"], 'ppt' => ["\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1"],
    'docx' => ["PK\x03\x04"], 'xlsx' => ["PK\x03\x04"], 'pptx' => ["PK\x03\x04"], 'zip' => ["PK\x03\x04"],
    'png'  => ["\x89PNG"], 'jpg' => ["\xFF\xD8\xFF"], 'jpeg' => ["\xFF\xD8\xFF"],
    'webp' => ["RIFF"], 'gif' => ["GIF87a", "GIF89a"],
];
$imageExts = ['png', 'jpg', 'jpeg', 'webp', 'gif'];
$allowed = $kind === 'image' ? $imageExts : array_keys($sig);
if (!in_array($ext, $allowed, true)) fail(415, ".$ext files are not allowed here.");
$ok = false;
foreach ($sig[$ext] as $s) if (strncmp($head, $s, strlen($s)) === 0) $ok = true;
if (!$ok) fail(415, "That file is not really a .$ext (its contents do not match).");
if ($kind === 'image' && @getimagesize($f['tmp_name']) === false) fail(415, 'That is not a valid image.');

$sub = $kind === 'image' ? 'images' : 'datasheets';
$dir = "$root/$sub";
ensure_dir($root);
guard_uploads($root);
ensure_dir($dir);
$name = bin2hex(random_bytes(16)) . '.' . ($ext === 'jpeg' ? 'jpg' : $ext);
if (!move_uploaded_file($f['tmp_name'], "$dir/$name")) fail(500, 'Could not save the file on the server (check folder permissions).');
@chmod("$dir/$name", 0644);

echo json_encode(['url' => "$origin/uploads/$sub/$name"]);
