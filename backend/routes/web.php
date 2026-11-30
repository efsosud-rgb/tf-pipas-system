<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

// Serve o SPA (frontend compilado, copiado para public/ no deploy) em /.
// Sem o build presente, cai na página welcome padrão do Laravel.
Route::get('/', function () {
    $spa = public_path('index.html');

    return file_exists($spa) ? response()->file($spa) : view('welcome');
});

// Rotas do lado do cliente caem no index.html; rotas de API não encontradas
// continuam retornando 404 JSON (abort(404) nelas).
Route::fallback(function (Request $request) {
    if ($request->is('api/*')) {
        abort(404);
    }

    $spa = public_path('index.html');

    return file_exists($spa) ? response()->file($spa) : abort(404);
});
