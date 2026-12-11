// 정규화·병합 — SI v1.7 4.2·5.3.
// 수집된 신호를 공통 스키마 후보(issue_candidate)로 병합한다.
// 정규화 키워드 일치 → 토큰 자카드 0.7 이상이면 동일 내용으로 병합한다.
// 분류는 classify.ts 규칙 기반, 확신 낮으면 UNCLASSIFIED로 두고
// 순위·발행 대상에서 제외한다. 민감 이슈는 sensitive_flag를 세운다.

import { isDuplicate, normalizeTokens } from './dedup.ts';
import { classifyKeyword, type Classification } from './classify.ts';

export interface SignalRow {
  signal_id: number;
  source_id: string;
  keyword: string;
  source_url: string | null;
  discovered_at: string;
  raw_payload: Record<string, unknown> | null;
}

export interface SignalGroup {
  representative: SignalRow;
  members: SignalRow[];
}

/** 순수 함수: 신호들을 중복 그룹으로 묶는다 (DB 없이 테스트 가능). */
export function groupSignalsByDedup(signals: SignalRow[]): SignalGroup[] {
  const groups: SignalGroup[] = [];
  for (const s of signals) {
    const group = groups.find((g) => isDuplicate(g.representative.keyword, s.keyword));
    if (group) {
      group.members.push(s);
    } else {
      groups.push({ representative: s, members: [s] });
    }
  }
  return groups;
}

/** 중복 판정 키: 정규화 토큰을 정렬해 이어붙인다. */
export function dedupKey(keyword: string): string {
  return [...normalizeTokens(keyword)].sort().join(' ');
}

export interface MergeStats {
  signalsProcessed: number;
  groups: number;
  created: number;
  merged: number;
  unclassified: number;
  sensitive: number;
}

/**
 * 최근 미처리 신호를 후보로 병합한다.
 * supabase-js 클라이언트를 그대로 받는다 (타입은 느슨하게 둔다).
 */
// deno-lint-ignore no-explicit-any
export async function mergeSignals(supabase: any, hoursBack = 3): Promise<MergeStats> {
  const stats: MergeStats = {
    signalsProcessed: 0,
    groups: 0,
    created: 0,
    merged: 0,
    unclassified: 0,
    sensitive: 0,
  };
  const since = new Date(Date.now() - hoursBack * 3_600_000).toISOString();

  const { data: recentSignals, error: sigError } = await supabase
    .from('signal')
    .select('*')
    .gte('discovered_at', since)
    .order('discovered_at', { ascending: true })
    .limit(1000);
  if (sigError) throw new Error(`mergeSignals: signal select failed: ${sigError.message}`);
  if (!recentSignals || recentSignals.length === 0) return stats;

  // 이미 후보에 연결된 신호는 제외한다.
  const signalIds = recentSignals.map((s: SignalRow) => s.signal_id);
  const { data: linked } = await supabase
    .from('candidate_signal')
    .select('signal_id')
    .in('signal_id', signalIds);
  const linkedIds = new Set((linked ?? []).map((r: { signal_id: number }) => r.signal_id));
  const unlinked = (recentSignals as SignalRow[]).filter((s) => !linkedIds.has(s.signal_id));
  if (unlinked.length === 0) return stats;
  stats.signalsProcessed = unlinked.length;

  // 기존 후보 (최근 24시간, 발행 대상 상태) — 중복 매칭용.
  const dayAgo = new Date(Date.now() - 24 * 3_600_000).toISOString();
  const { data: existing } = await supabase
    .from('issue_candidate')
    .select('candidate_id, keyword, category, source_count, status')
    .gte('first_seen_at', dayAgo)
    .in('status', ['NEW', 'RANKED', 'QUEUED', 'WRITING'])
    .order('first_seen_at', { ascending: false })
    .limit(200);
  const candidates = (existing ?? []) as Array<{
    candidate_id: number;
    keyword: string;
    category: string;
    source_count: number;
  }>;

  const groups = groupSignalsByDedup(unlinked);
  stats.groups = groups.length;

  for (const group of groups) {
    const rep = group.representative;
    const sourceIds = [...new Set(group.members.map((m) => m.source_id))];
    const earliest = group.members
      .map((m) => m.discovered_at)
      .sort()[0];

    const match = candidates.find((c) => isDuplicate(c.keyword, rep.keyword));
    if (match) {
      // 기존 후보에 신호 연결 + 소스 수 갱신.
      await supabase.from('candidate_signal').insert(
        group.members.map((m) => ({ candidate_id: match.candidate_id, signal_id: m.signal_id })),
      );
      const { data: linkedSources } = await supabase
        .from('candidate_signal')
        .select('signal!inner(source_id)')
        .eq('candidate_id', match.candidate_id);
      const distinctSources = new Set(
        (linkedSources ?? []).map((r: { signal: { source_id: string } }) => r.signal.source_id),
      );
      await supabase
        .from('issue_candidate')
        .update({ source_count: distinctSources.size })
        .eq('candidate_id', match.candidate_id);
      stats.merged++;
      continue;
    }

    // 신규 후보 생성.
    const cls: Classification = classifyKeyword(rep.keyword);
    const reason =
      sourceIds.length >= 2
        ? `${sourceIds.length}개 소스에서 동시 확인: ${sourceIds.join(', ')}`
        : `${sourceIds[0]}에서 확인`;
    const { data: created, error: createError } = await supabase
      .from('issue_candidate')
      .insert({
        keyword: rep.keyword,
        title: rep.keyword,
        category: cls.category,
        score: 0,
        score_detail: {
          classification: {
            matches: cls.matchedKeywords,
            confidence: cls.confidence,
          },
        },
        source_count: sourceIds.length,
        urgency: 'B',
        status: 'NEW',
        dedup_key: dedupKey(rep.keyword),
        reason,
        sensitive_flag: cls.sensitive,
        first_seen_at: earliest,
      })
      .select()
      .single();
    if (createError || !created) {
      console.warn('mergeSignals: candidate insert failed:', createError?.message);
      continue;
    }
    await supabase.from('candidate_signal').insert(
      group.members.map((m) => ({ candidate_id: created.candidate_id, signal_id: m.signal_id })),
    );
    candidates.push({
      candidate_id: created.candidate_id,
      keyword: rep.keyword,
      category: cls.category,
      source_count: sourceIds.length,
    });
    stats.created++;
    if (cls.category === 'UNCLASSIFIED') stats.unclassified++;
    if (cls.sensitive) stats.sensitive++;
  }

  return stats;
}
