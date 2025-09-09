
# 사천성 (Shisen-sho) - 피라미드 난이도 + 리더보드

React + Vite + Tailwind. Supabase로 공개 리더보드 지원.

## 개발
```bash
npm i
cp .env.example .env    # Supabase 설정 시 채워넣기
npm run dev
```

## 배포 (Vercel)
```bash
npm i -g vercel
vercel
```
- Framework: Vite
- Build Command: `npm run build`
- Output: `dist`
- 환경변수에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` 추가

## Supabase 설정
1. https://supabase.com 에서 새 프로젝트 생성
2. SQL Editor에서 아래 스키마 실행:
```sql
create table if not exists public.scores (
  id bigserial primary key,
  name text not null,
  difficulty int not null check (difficulty between 1 and 3),
  moves int not null,
  seconds int not null,
  score int not null,
  created_at timestamp with time zone default now()
);
create index if not exists idx_scores_score on public.scores(score desc);
create index if not exists idx_scores_created_at on public.scores(created_at desc);
```
3. RLS(행 수준 보안) 활성화:
```sql
alter table public.scores enable row level security;
create policy "insert public" on public.scores for insert with check (true);
create policy "read public" on public.scores for select using (true);
```
4. Project Settings → API에서 `Project URL`, `anon public` 키를 .env 에 넣습니다.

## 점수 규칙
- 기본 점수 = 100000 - (seconds * 50) - (moves * 10) + (difficulty - 1) * 5000
- 최소 0점 보장

## 오픈 페이지
- 누구나 접속 가능 (리더보드는 공개 읽기/쓰기). 원하면 CAPTCHA / rate limit 추가 권장.
