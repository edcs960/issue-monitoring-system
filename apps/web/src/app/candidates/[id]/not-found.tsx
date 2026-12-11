// 존재하지 않는 후보. 잘못된 주소나 이미 정리된 후보일 때 보여준다.
import Link from 'next/link';

export default function CandidateNotFound() {
  return (
    <div className="card mx-auto mt-10 max-w-[520px] py-10 text-center">
      <p className="text-[15px] font-bold">해당 후보를 찾을 수 없습니다</p>
      <p className="mx-auto mt-2 max-w-[400px] text-[13.5px] leading-relaxed text-muted">
        주소가 잘못되었거나, 후보가 만료·정리되어 없어졌을 수 있습니다.
      </p>
      <div className="mt-5 flex justify-center gap-2">
        <Link href="/candidates" className="btn btn-primary inline-flex no-underline">
          후보 목록 보기
        </Link>
        <Link href="/" className="btn inline-flex no-underline">
          실시간 순위 보기
        </Link>
      </div>
    </div>
  );
}
