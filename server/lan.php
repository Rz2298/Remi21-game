<?php
/* Remiv7 LAN room API. Runs inside HopWeb's carried PHP environment. */
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Private-Network: true');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); echo json_encode(['ok'=>false,'error'=>'Gunakan POST']); exit; }

$input = json_decode(file_get_contents('php://input'), true);
if (!is_array($input)) { http_response_code(400); echo json_encode(['ok'=>false,'error'=>'Payload tidak valid']); exit; }
$action = (string)($input['action'] ?? '');
$code = strtoupper(preg_replace('/[^A-Z0-9-]/', '', (string)($input['code'] ?? '')));
if ($code === '' || strlen($code) > 24) { http_response_code(400); echo json_encode(['ok'=>false,'error'=>'Kode room tidak valid']); exit; }

/*
 * HopWeb's PHP runtime can expose a temporary path that exists but is not
 * writable by the embedded server. Probe each private temp location by
 * actually creating a file; is_writable() alone is not reliable here.
 */
function remiv7_probe_directory($dir) {
    if (!is_string($dir) || trim($dir) === '' || !is_dir($dir)) return false;
    $probe = rtrim($dir, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . '.remiv7_probe_' . bin2hex(random_bytes(5));
    $handle = @fopen($probe, 'x');
    if (!$handle) return false;
    fwrite($handle, 'ok');
    fclose($handle);
    @unlink($probe);
    return true;
}

function remiv7_storage_directory() {
    $candidates = [
        sys_get_temp_dir(),
        ini_get('upload_tmp_dir'),
        session_save_path(),
        getenv('TMPDIR'),
        getenv('TMP'),
        getenv('TEMP'),
        getenv('HOME')
    ];
    $folder = 'remiv7_lan_' . substr(hash('sha256', __DIR__), 0, 10);
    foreach ($candidates as $parent) {
        if (!remiv7_probe_directory($parent)) continue;
        $base = rtrim($parent, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . $folder;
        if (!is_dir($base) && !@mkdir($base, 0700, true) && !is_dir($base)) continue;
        if (is_dir($base) && remiv7_probe_directory($base)) {
            @chmod($base, 0700);
            return $base;
        }
    }
    return false;
}

$base = remiv7_storage_directory();
if ($base === false) {
    reply(['ok'=>false,'error'=>'PHP HopWeb tidak menemukan folder sementara privat yang bisa ditulisi. Periksa izin penyimpanan PHP atau konfigurasi Carry PHP Environment, lalu coba lagi.','storage_error'=>'NO_WRITABLE_PRIVATE_TEMP'],500);
}
$file = $base . DIRECTORY_SEPARATOR . $code . '.json';
$now = time();
$token = (string)($input['token'] ?? '');

function reply($data, $status = 200) { http_response_code($status); echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE); exit; }
function clean_room(&$room) {
    $now = time();
    foreach ($room['players'] as &$player) {
        $player['connected'] = (($now - (int)($player['last_seen'] ?? 0)) <= 45);
    }
    unset($player);
    if (empty($room['started'])) {
        $room['players'] = array_values(array_filter($room['players'], function($p){ return !empty($p['connected']); }));
        usort($room['players'], function($a,$b){ return ($a['index'] ?? 0) <=> ($b['index'] ?? 0); });
    }
}
function public_players($room) {
    return array_map(function($p){ return ['index'=>$p['index'], 'name'=>$p['name'], 'is_host'=>!empty($p['is_host']), 'pid'=>$p['pid'], 'connected'=>!empty($p['connected'])]; }, $room['players'] ?? []);
}

if ($action === 'create') {
    $hostToken = bin2hex(random_bytes(18));
    $room = [
        'code'=>$code, 'created_at'=>$now, 'started'=>false, 'seq'=>0,
        'players'=>[['token'=>$hostToken,'pid'=>bin2hex(random_bytes(8)),'index'=>0,'name'=>substr(trim((string)($input['name'] ?? 'Host')),0,24) ?: 'Host','is_host'=>true,'last_seen'=>$now,'connected'=>true]],
        'events'=>[]
    ];
    $fp = @fopen($file, 'c+');
    if (!$fp) reply(['ok'=>false,'error'=>'Tidak bisa membuat room. Periksa izin penyimpanan PHP.'],500);
    flock($fp, LOCK_EX); ftruncate($fp,0); rewind($fp); fwrite($fp,json_encode($room)); fflush($fp); flock($fp,LOCK_UN); fclose($fp);
    reply(['ok'=>true,'token'=>$hostToken,'player_index'=>0,'players'=>public_players($room),'seq'=>0]);
}

$fp = @fopen($file, 'c+');
if (!$fp) reply(['ok'=>false,'error'=>'Room tidak ditemukan. Pastikan IP dan kode room benar.'],404);
flock($fp, LOCK_EX);
$raw = stream_get_contents($fp);
$room = json_decode($raw ?: '', true);
if (!is_array($room)) { flock($fp,LOCK_UN); fclose($fp); reply(['ok'=>false,'error'=>'Data room rusak'],500); }
clean_room($room);

$find_player = function() use (&$room, $token) {
    foreach ($room['players'] as $p) if ($token !== '' && hash_equals((string)$p['token'], $token)) return $p;
    return null;
};

if ($action === 'join') {
    if (!empty($room['started'])) { flock($fp,LOCK_UN); fclose($fp); reply(['ok'=>false,'error'=>'Permainan sudah dimulai']); }
    if (count($room['players']) >= 4) { flock($fp,LOCK_UN); fclose($fp); reply(['ok'=>false,'error'=>'Room sudah penuh (4 pemain)']); }
    $newToken = bin2hex(random_bytes(18));
    $used = array_map(function($p){ return (int)$p['index']; }, $room['players']);
    $index = 0; while (in_array($index, $used, true) && $index < 4) $index++;
    if ($index >= 4) { flock($fp,LOCK_UN); fclose($fp); reply(['ok'=>false,'error'=>'Room sudah penuh (4 pemain)']); }
    $room['players'][] = ['token'=>$newToken,'pid'=>bin2hex(random_bytes(8)),'index'=>$index,'name'=>substr(trim((string)($input['name'] ?? 'Pemain')),0,24) ?: 'Pemain '.$index,'is_host'=>false,'last_seen'=>$now,'connected'=>true];
    $room['seq']++;
    $room['events'][] = ['seq'=>$room['seq'],'type'=>'player_list','payload'=>['players'=>public_players($room)],'target_pid'=>null,'from'=>'server'];
    $result = ['ok'=>true,'token'=>$newToken,'player_index'=>$index,'players'=>public_players($room),'seq'=>0];
} else {
    $player = $find_player();
    if (!$player) { flock($fp,LOCK_UN); fclose($fp); reply(['ok'=>false,'error'=>'Token pemain tidak dikenal. Silakan gabung ulang.'],403); }
    foreach ($room['players'] as &$p) if (hash_equals((string)$p['token'], $token)) $p['last_seen'] = $now;
    unset($p);
    $isHost = !empty($player['is_host']);

    if ($action === 'poll') {
        $after = max(0, (int)($input['after'] ?? 0));
        $events = [];
        foreach ($room['events'] as $event) {
            if (($event['seq'] ?? 0) <= $after) continue;
            if (($event['target_pid'] ?? null) === null || ($event['target_pid'] ?? null) === $player['pid']) $events[] = $event;
        }
        $result = ['ok'=>true,'events'=>$events,'seq'=>(int)$room['seq'],'players'=>public_players($room),'started'=>!empty($room['started'])];
    } elseif ($action === 'send') {
        $type = (string)($input['type'] ?? '');
        $payload = $input['payload'] ?? [];
        if (!is_array($payload) || !in_array($type,['intent','restart_request','state_update','start_game','game_over','pemain_kalah','restart_game','error'],true)) {
            flock($fp,LOCK_UN); fclose($fp); reply(['ok'=>false,'error'=>'Jenis pesan tidak diizinkan']);
        }
        if (!$isHost && !in_array($type,['intent','restart_request'],true)) { flock($fp,LOCK_UN); fclose($fp); reply(['ok'=>false,'error'=>'Pemain hanya boleh mengirim aksi ke Host'],403); }
        if ($isHost && $type === 'start_game') $room['started'] = true;
        $target = $isHost ? ($input['target'] ?? null) : $room['players'][0]['pid'];
        if ($target !== null && !is_string($target)) $target = null;
        $room['seq']++;
        $room['events'][] = ['seq'=>$room['seq'],'type'=>$type,'payload'=>$payload,'target_pid'=>$target,'from'=>$player['pid'],'player_index'=>$player['index']];
        if (count($room['events']) > 600) $room['events'] = array_slice($room['events'],-500);
        $result = ['ok'=>true,'seq'=>$room['seq']];
    } elseif ($action === 'leave') {
        $room['players'] = array_values(array_filter($room['players'],function($p) use ($token){ return !hash_equals((string)$p['token'],$token); }));
        if ($isHost || count($room['players']) === 0) {
            flock($fp,LOCK_UN); ftruncate($fp,0); rewind($fp); fwrite($fp,json_encode(['closed'=>true])); fflush($fp); fclose($fp); @unlink($file); reply(['ok'=>true]);
        }
        $room['seq']++;
        $room['events'][] = ['seq'=>$room['seq'],'type'=>'player_list','payload'=>['players'=>public_players($room)],'target_pid'=>null,'from'=>'server'];
        $result = ['ok'=>true];
    } else {
        flock($fp,LOCK_UN); fclose($fp); reply(['ok'=>false,'error'=>'Aksi tidak dikenal']);
    }
}
rewind($fp); ftruncate($fp,0); fwrite($fp,json_encode($room,JSON_UNESCAPED_UNICODE)); fflush($fp); flock($fp,LOCK_UN); fclose($fp);
reply($result);
