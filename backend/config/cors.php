<?php

return [

    /*
    | Paths que recebem headers CORS. Em produção o frontend é servido no MESMO
    | domínio (proxy /api no Nginx), então o CORS não é exercitado; em dev o
    | Vite roda em outra porta (localhost:3000) e precisa liberar o acesso.
    */
    'paths' => ['api/*'],

    'allowed_methods' => ['*'],

    'allowed_origins' => ['*'],

    'allowed_origins_patterns' => [],

    'allowed_headers' => ['*'],

    'exposed_headers' => [],

    'max_age' => 0,

    // Autenticação via Bearer token (Authorization header), sem cookies —
    // supports_credentials pode permanecer false.
    'supports_credentials' => false,

];
