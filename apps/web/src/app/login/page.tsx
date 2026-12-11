// 관리자 로그인 (Supabase Auth, 이메일·비밀번호). 목업 로그인 화면 기준.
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
    <div className="flex min-h-screen flex-col bg-paper">
      <header className="flex items-center gap-2.5 px-6 pt-6">
        <span
          className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg bg-ink text-[13px] font-extrabold tracking-[-0.02em] text-white"
          aria-hidden="true"
        >
          IMS
        </span>
        <span className="text-[15px] font-extrabold tracking-[-0.02em]">
          실시간 이슈 모니터링
        </span>
      </header>

      <main className="flex max-w-none flex-1 items-center justify-center px-5 py-10">
        <div className="w-full max-w-[480px] rounded-lg border border-line bg-surface px-8 py-9">
          <p className="mb-1.5 text-[13px] font-semibold text-muted">관리자 전용</p>
          <h1 className="m-0 mb-2 border-b-0 p-0 text-[30px] font-extrabold leading-[1.2] tracking-[-0.03em]">
            로그인
          </h1>
          <p className="mb-6 text-[14px] text-muted">
            대시보드·API·관리자 메뉴는 인증 후에만 열립니다.
          </p>
          <form onSubmit={signIn}>
            <label className="m-0 mb-4 block">
              <span className="mb-1.5 block text-[13.5px] font-semibold text-ink-soft">
                이메일
              </span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="m-0"
              />
            </label>
            <label className="m-0 mb-4 block">
              <span className="mb-1.5 block text-[13.5px] font-semibold text-ink-soft">
                비밀번호
              </span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="m-0"
              />
            </label>
            {error && (
              <p className="mb-4 rounded-md border border-[#e8c9a8] bg-warning-bg px-3.5 py-3 text-[13.5px] leading-relaxed text-warning">
                이메일 또는 비밀번호가 맞지 않습니다. (오류 상태 예시)
                {!/invalid login credentials/i.test(error) && (
                  <span className="mt-1 block text-[12px] opacity-80">{error}</span>
                )}
              </p>
            )}
            <button type="submit" className="btn btn-primary w-full px-4 py-3 text-[15px]">
              로그인
            </button>
          </form>
          <p className="mt-6 text-center text-[13.5px] text-muted">
            Supabase Auth · 운영자 1인
          </p>
        </div>
      </main>

      <footer className="px-6 pb-6 text-[13px] text-muted">IMS v1.8</footer>
    </div>
  );
}
