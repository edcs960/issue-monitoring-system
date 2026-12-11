// 로그인 게이트: 대시보드 페이지는 로그인한 관리자만 연다.
// /login과 /api/*는 제외한다 — API는 각자 인증을 확인한다
// (관리자 API는 로그인 필수, 어사이드 콜백은 토큰으로 확인).
// Supabase 환경변수가 없으면 게이트를 건너뛴다 (로컬 개발 등).
import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';

export async function middleware(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return NextResponse.next();

  const res = NextResponse.next();
  try {
    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll(
          cookiesToSet: { name: string; value: string; options: CookieOptions }[],
        ) {
          cookiesToSet.forEach(({ name, value, options }) =>
            res.cookies.set(name, value, options),
          );
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      const loginUrl = req.nextUrl.clone();
      loginUrl.pathname = '/login';
      loginUrl.search = '';
      return NextResponse.redirect(loginUrl);
    }
  } catch {
    // 세션 확인이 실패하면 요청을 그대로 통과시킨다.
    // 데이터 자체는 RLS와 API 인증으로 보호된다.
    return NextResponse.next();
  }
  return res;
}

export const config = {
  matcher: [
    '/((?!api|login|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
