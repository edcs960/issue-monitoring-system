// POST /api/admin/weekly-analyze — 주간 분석 실행 (목업 UI-04).
// 관리자 인증 필수. 0004의 invoke_edge_function('weekly-analyze')을
// service-role 경로로 호출한다. pg_net 호출은 비동기라서 Edge Function
// 응답 자체는 이 API가 받지 않는다: 성공 응답은 "호출 요청 접수됨"
// (요청 ID 포함)이며 실제 분석 결과는 주간 분석 목록에서 확인한다.
// Edge Functions 미배포·시크릿 미설정 등 동기 실패는 rpc 에러로 드러나
// 500과 함께 그대로 반환한다 (조용히 성공으로 속이지 않는다).
import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';

export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const svc = createServiceClient();
  const { data: requestId, error } = await svc.rpc('invoke_edge_function', {
    function_name: 'weekly-analyze',
    payload: {},
  });
  if (error) {
    return NextResponse.json(
      {
        error: error.message,
        hint: 'Edge Function 미배포 또는 호출 실패일 수 있습니다. Supabase Vault 시크릿과 Edge Functions 배포 상태를 확인하세요.',
      },
      { status: 500 },
    );
  }
  return NextResponse.json({
    ok: true,
    request_id: requestId,
    note: '주간 분석 호출 요청을 접수했습니다. pg_net 호출은 비동기라 실제 분석 결과는 주간 분석 목록에서 확인하세요.',
  });
}
