// 존재하지 않는 페이지. 앱 디자인에 맞는 안내 화면을 보여준다.
import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="card mx-auto mt-10 max-w-[520px] py-10 text-center">
      <p className="text-[15px] font-bold">페이지를 찾을 수 없습니다</p>
      <p className="mx-auto mt-2 max-w-[400px] text-[13.5px] leading-relaxed text-muted">
        주소가 잘못되었거나, 해당 페이지가 없어졌습니다.
      </p>
      <Link href="/" className="btn btn-primary mt-5 inline-flex no-underline">
        실시간 순위 보기
      </Link>
    </div>
  );
}
