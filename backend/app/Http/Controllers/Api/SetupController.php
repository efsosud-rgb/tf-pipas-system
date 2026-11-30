<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class SetupController extends Controller
{
    /**
     * Informa se o sistema ainda não tem nenhum usuário (primeiro acesso).
     */
    public function bootstrap()
    {
        return response()->json([
            'needs_setup' => User::count() === 0,
        ]);
    }

    /**
     * Cria o PRIMEIRO administrador (só enquanto não existe nenhum usuário).
     * Depois de criado, este endpoint fica permanentemente fechado (403).
     */
    public function store(Request $request)
    {
        if (User::count() > 0) {
            return response()->json([
                'message' => 'O administrador já foi criado. Peça acesso a quem cuida da loja.',
            ], 403);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:100',
            'password' => 'required|string|min:8|confirmed',
        ]);

        // O sistema web usa e-mail como identificador interno de login; no
        // primeiro acesso geramos um e-mail institucional fixo do inquilino.
        $user = User::create([
            'name' => trim($validated['name']),
            'email' => 'admin@tfpipas.local',
            'password' => $validated['password'], // o cast 'hashed' aplica o hash
        ]);

        $token = $user->createToken('tfpipas-pdv')->plainTextToken;

        return response()->json([
            'token' => $token,
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
            ],
        ], 201);
    }
}
