// 관리자 로그인 (Supabase Auth, 이메일·비밀번호).
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setError(error.message);
      return;
    }
    router.push('/');
    router.refresh();
  }

  return (
    <div className="mx-auto mt-12 max-w-[420px]">
      <div className="card">
        <div className="mb-1.5 flex items-center gap-2.5 text-base font-[750] tracking-[-0.02em]">
          <span
            className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-md bg-ink text-[13px] font-extrabold text-white"
            aria-hidden="true"
          >
            이
          </span>
          실시간 이슈 모니터링
        </div>
        <h1 className="m-0 mb-1 border-b-0 pb-0 text-[21px]">관리자 로그인</h1>
        <form onSubmit={signIn}>
          <label>
            이메일
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label>
            비밀번호
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error && (
            <p className="mt-3 rounded-md border border-[#f3c6c0] bg-danger-bg px-3 py-2.5 text-[13.5px] text-danger [overflow-wrap:anywhere]">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="btn btn-primary mt-[18px] w-full px-4 py-2.5"
          >
            로그인
          </button>
        </form>
      </div>
    </div>
  );
}
