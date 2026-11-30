import React, { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Loader2, Wrench, AlertCircle } from 'lucide-react';
import { apiFetch, setToken } from '../lib/api';

interface LoginProps {
  onSuccess: () => void;
}

type Mode = 'loading' | 'setup' | 'login';

const VERSION = '1.2.0';

function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Bom dia!';
  if (hour >= 12 && hour < 18) return 'Boa tarde!';
  return 'Boa noite!';
}

function formatToday(now: Date): string {
  const raw = now.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const cap = raw.charAt(0).toUpperCase() + raw.slice(1);
  const time = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${cap} · ${time}`;
}

export const Badge: React.FC<{ size?: number }> = ({ size = 96 }) => (
  <img
    src="/assets/logo-tfpipas-white.png"
    alt="TF Pipas — @tfpipas_"
    width={size}
    height={size}
    className="object-contain select-none pointer-events-none"
    style={{ width: size, height: size }}
  />
);

export const Login: React.FC<LoginProps> = ({ onSuccess }) => {
  const [mode, setMode] = useState<Mode>('loading');
  const [serverDown, setServerDown] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch('/api/auth/bootstrap');
        if (!res.ok) throw new Error('bootstrap failed');
        const data = await res.json();
        if (!cancelled) setMode(data?.needs_setup ? 'setup' : 'login');
      } catch {
        if (!cancelled) {
          setServerDown(true);
          setMode('login');
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const submitLogin = async () => {
    const response = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: name.trim(), password }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const validation = data?.errors ? Object.values(data.errors).flat()[0] : null;
      setError((validation as string) || data?.message || 'Credenciais inválidas. Verifique o nome/e-mail e a senha.');
      return;
    }
    setToken(data.token);
    onSuccess();
  };

  const submitSetup = async () => {
    if (password.length < 8) {
      setError('A senha precisa ter no mínimo 8 caracteres.');
      return;
    }
    if (password !== confirm) {
      setError('As senhas não conferem. Digite a mesma senha nas duas caixas.');
      return;
    }
    const response = await apiFetch('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ name: name.trim(), password, password_confirmation: confirm }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const validation = data?.errors ? Object.values(data.errors).flat()[0] : null;
      setError((validation as string) || data?.message || 'Não foi possível criar o administrador.');
      return;
    }
    setToken(data.token);
    onSuccess();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading || mode === 'loading') return;
    setError('');
    setIsLoading(true);
    try {
      if (mode === 'setup') await submitSetup();
      else await submitLogin();
    } catch {
      setError('Não foi possível falar com o servidor. Verifique se o backend está online.');
    } finally {
      setIsLoading(false);
    }
  };

  if (mode === 'loading') {
    return (
      <div className="relative h-screen w-full overflow-hidden bg-[#0B1120] flex flex-col items-center justify-center gap-6">
        <Badge size={84} />
        <Loader2 className="w-6 h-6 text-slate-500 animate-spin" />
      </div>
    );
  }

  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#0B1120]">
      {/* Foto de fundo (substitua por frontend/public/assets/praia-pipa.jpg se tiver a original) */}
      <img
        src="/assets/praia-pipa.jpg"
        alt="Criança empinando uma pipa TF Pipas na praia"
        className="absolute inset-0 h-full w-full object-cover object-[64%_center]"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-[#0B1120] via-[#0B1120]/90 via-30% to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#0B1120]/70 via-transparent to-[#0B1120]/25" />

      {/* Coluna esquerda: identidade + cartão */}
      <div className="relative z-10 h-full flex flex-col justify-center px-6 sm:px-12 lg:pl-24 xl:pl-32 max-w-[600px] overflow-y-auto py-6">
        <div className="flex items-center gap-4 mb-5">
          <Badge size={92} />
          <span className="text-[11px] sm:text-xs font-bold tracking-[0.32em] text-slate-200/90 uppercase">
            TF Pipas · Gestão da Loja
          </span>
        </div>

        <h1 className="text-white font-black italic leading-[0.95] tracking-tight text-6xl xl:text-7xl drop-shadow">
          {greeting(now.getHours())}
        </h1>
        <p className="text-slate-300/95 text-sm sm:text-[15px] mt-3 mb-6">
          {formatToday(now)}
        </p>

        <form
          onSubmit={handleSubmit}
          className="w-full max-w-[420px] rounded-2xl border border-white/10 bg-[#10141F]/85 backdrop-blur-xl shadow-2xl shadow-black/50 p-5 sm:p-6"
        >
          {mode === 'setup' ? (
            <>
              <h2 className="text-white font-extrabold text-[17px] leading-snug">
                Primeiro acesso: crie o administrador
              </h2>
              <p className="text-slate-400 text-[12px] leading-snug mt-1.5 mb-4">
                O administrador é tudo: cadastra os funcionários e escolhe o que cada um pode fazer. Use o nome de quem cuida da loja.
              </p>
            </>
          ) : (
            <>
              <h2 className="text-white font-extrabold text-[17px] leading-snug">Bem-vindo de volta!</h2>
              <p className="text-slate-400 text-[12px] leading-snug mt-1.5 mb-4">
                Entre com o nome do administrador para abrir o caixa.
              </p>
            </>
          )}

          {serverDown && (
            <div className="mb-3 bg-white/5 border border-white/25 text-slate-300 text-[11px] px-3 py-2 rounded-xl flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Não foi possível falar com o servidor agora. Se você está na loja, veja se o caixa está ligado.</span>
            </div>
          )}
          {error && (
            <div className="mb-3 bg-red-950/70 border border-red-500/40 text-red-200 text-[11px] px-3 py-2 rounded-xl flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <label htmlFor="auth-name" className="block text-[12px] text-slate-200 font-medium mb-1.5">
            {mode === 'setup' ? 'Seu nome' : 'Nome ou e-mail'}
          </label>
          <input
            id="auth-name"
            type="text"
            autoComplete="username"
            autoFocus
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder={mode === 'setup' ? 'Como você quer aparecer no sistema' : 'Ex.: Eric'}
            className="w-full px-4 py-2.5 mb-3 rounded-xl bg-[#0B1120] border border-white/10 text-slate-100 text-sm placeholder-slate-600 outline-none focus:border-white/30 transition-colors"
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-baseline justify-between mb-1.5">
                <label htmlFor="auth-password" className="text-[12px] text-slate-200 font-medium">Senha</label>
                <button type="button" onClick={() => setShowPassword(v => !v)} className="text-[11px] text-slate-400 hover:text-slate-200 flex items-center gap-1 transition-colors">
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />} mostrar
                </button>
              </div>
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Mínimo 8"
                className="w-full px-4 py-2.5 rounded-xl bg-[#0B1120] border border-white/10 text-slate-100 text-sm placeholder-slate-600 outline-none focus:border-white/30 transition-colors"
              />
            </div>
            {mode === 'setup' && (
              <div>
                <div className="flex items-baseline justify-between mb-1.5">
                  <label htmlFor="auth-confirm" className="text-[12px] text-slate-200 font-medium">Repita a senha</label>
                  <button type="button" onClick={() => setShowConfirm(v => !v)} className="text-[11px] text-slate-400 hover:text-slate-200 flex items-center gap-1 transition-colors">
                    {showConfirm ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />} mostrar
                  </button>
                </div>
                <input
                  id="auth-confirm"
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirm}
                  onChange={e => setConfirm(e.target.value)}
                  placeholder="Mínimo 8"
                  className="w-full px-4 py-2.5 rounded-xl bg-[#0B1120] border border-white/10 text-slate-100 text-sm placeholder-slate-600 outline-none focus:border-white/30 transition-colors"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="mt-4 w-full bg-white hover:bg-slate-100 text-[#0B1120] rounded-full py-3 font-extrabold tracking-tight text-[15px] flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                {mode === 'setup' ? 'Criando administrador...' : 'Abrindo o caixa...'}
              </>
            ) : (
              <>
                {mode === 'setup' ? 'Criar administrador' : 'Entrar no sistema'}
                <ArrowRight className="w-5 h-5" />
              </>
            )}
          </button>
        </form>
      </div>

      {/* Rodapé, como no app da praia */}
      <div className="absolute z-10 bottom-4 left-6 sm:left-12 lg:left-24 xl:left-32 flex items-center gap-2 text-slate-400 text-[11px]">
        <Wrench className="w-3.5 h-3.5" />
        <span>Dados salvos neste servidor · versão {VERSION}</span>
      </div>
      <div className="absolute z-10 bottom-4 right-5 text-white/70 text-[11px] font-medium">
        @tfpipas_
      </div>
    </div>
  );
};
