<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;

class CreateAdminCommand extends Command
{
    /**
     * Cria (ou atualiza a senha de) o usuário administrador do PDV/ERP.
     *
     * Uso interativo:  php artisan tf-pipas:create-admin
     * Uso direto:      php artisan tf-pipas:create-admin "Dono" dono@tfpipas.com.br --password='SenhaForte123'
     */
    protected $signature = 'tf-pipas:create-admin
                            {name? : Nome do administrador}
                            {email? : E-mail de acesso}
                            {--password= : Senha (mínimo 8 caracteres). Se omitida, será solicitada de forma oculta}';

    protected $description = 'Cria ou atualiza o usuário administrador do TF Pipas System';

    public function handle(): int
    {
        $name = $this->argument('name') ?: $this->ask('Nome do administrador');
        $email = $this->argument('email') ?: $this->ask('E-mail de acesso');
        $password = $this->option('password') ?: $this->secret('Senha (mín. 8 caracteres)');

        $validator = Validator::make(
            ['name' => $name, 'email' => $email, 'password' => $password],
            [
                'name' => 'required|string|max:255',
                'email' => 'required|email|max:255',
                'password' => 'required|string|min:8',
            ]
        );

        if ($validator->fails()) {
            foreach ($validator->errors()->all() as $error) {
                $this->error($error);
            }

            return self::FAILURE;
        }

        // O cast 'hashed' do model User aplica o Hash automaticamente.
        $user = User::updateOrCreate(
            ['email' => $email],
            ['name' => $name, 'password' => $password]
        );

        $this->info("Administrador '{$user->email}' salvo com sucesso (ID {$user->id}).");

        return self::SUCCESS;
    }
}
