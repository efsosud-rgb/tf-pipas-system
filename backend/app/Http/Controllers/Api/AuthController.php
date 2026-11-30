<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    /**
     * Autentica um usuário do PDV/ERP e emite um token Sanctum.
     */
    public function login(Request $request)
    {
        // Aceita 'username' (nome OU e-mail — login do desktop) ou, por
        // compatibilidade, 'email'.
        $validated = $request->validate([
            'username' => 'required_without:email|string|max:255',
            'email' => 'nullable|email|max:255',
            'password' => 'required|string|min:1',
        ]);

        $login = $validated['username'] ?? $validated['email'];

        $user = User::where('email', $login)
            ->orWhere('name', $login)
            ->first();

        if (! $user || ! Hash::check($validated['password'], $user->password)) {
            throw ValidationException::withMessages([
                'username' => ['Credenciais inválidas. Verifique o nome/e-mail e a senha.'],
            ]);
        }

        $token = $user->createToken('tfpipas-pdv')->plainTextToken;

        return response()->json([
            'token' => $token,
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
            ],
        ]);
    }

    /**
     * Retorna o usuário autenticado (validação de sessão do frontend).
     */
    public function user(Request $request)
    {
        return response()->json([
            'id' => $request->user()->id,
            'name' => $request->user()->name,
            'email' => $request->user()->email,
        ]);
    }

    /**
     * Revoga o token atual (logout).
     */
    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()->delete();

        return response()->json(['success' => true]);
    }
}
