<?php

declare(strict_types=1);

$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';

if ($uri === '/' && is_file(__DIR__ . DIRECTORY_SEPARATOR . 'app' . DIRECTORY_SEPARATOR . 'index.html')) {
    header('Location: /app/', true, 302);
    exit;
}

$publicRoot = realpath(__DIR__);
$requestedFile = realpath(__DIR__ . DIRECTORY_SEPARATOR . ltrim($uri, '/'));

$isStaticFile = $requestedFile !== false && is_file($requestedFile);
$isDirectoryIndex = $requestedFile !== false
    && is_dir($requestedFile)
    && is_file($requestedFile . DIRECTORY_SEPARATOR . 'index.html');

if (
    $uri !== '/'
    && $publicRoot !== false
    && $requestedFile !== false
    && ($isStaticFile || $isDirectoryIndex)
    && str_starts_with($requestedFile, $publicRoot . DIRECTORY_SEPARATOR)
) {
    return false;
}

require __DIR__ . DIRECTORY_SEPARATOR . 'index.php';
