<?php

declare(strict_types=1);

$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$publicRoot = realpath(__DIR__);
$requestedFile = realpath(__DIR__ . DIRECTORY_SEPARATOR . ltrim($uri, '/'));

if (
    $uri !== '/'
    && $publicRoot !== false
    && $requestedFile !== false
    && is_file($requestedFile)
    && str_starts_with($requestedFile, $publicRoot . DIRECTORY_SEPARATOR)
) {
    return false;
}

require __DIR__ . DIRECTORY_SEPARATOR . 'index.php';
