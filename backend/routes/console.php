<?php

use App\Models\User;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Validator;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('tf-pipas:admin-exists', function () {
    $this->line(User::query()->exists() ? 'exists' : 'missing');
})->purpose('Verifica se já existe um usuário cadastrado no ERP');

Artisan::command('tf-pipas:create-admin', function () {
    $name = trim((string) $this->ask('Nome do administrador'));
    $email = strtolower(trim((string) $this->ask('E-mail do administrador')));
    $password = (string) $this->secret('Senha (mínimo de 12 caracteres)');
    $confirmation = (string) $this->secret('Confirme a senha');

    if ($password !== $confirmation) {
        $this->error('As senhas não conferem.');
        return 1;
    }

    $validator = Validator::make(
        ['name' => $name, 'email' => $email, 'password' => $password],
        [
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:12'],
        ],
    );

    if ($validator->fails()) {
        foreach ($validator->errors()->all() as $error) {
            $this->error($error);
        }
        return 1;
    }

    User::create(['name' => $name, 'email' => $email, 'password' => $password]);
    $this->info('Administrador criado. Use essas credenciais na tela de login do TF Pipas System.');

    return 0;
})->purpose('Cria o primeiro usuário administrador sem credenciais padrão');
