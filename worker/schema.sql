-- scripts/configure.mjs 가 만든 파일. D1 comhwal-cbt 을 다른 앱과 함께 쓰므로 demo_ 접두어.
-- 학습 진도 한 덩어리(JSON). 혼자 쓰므로 행은 하나(id = 'me').
CREATE TABLE IF NOT EXISTS demo_progress (
  id TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 꼬리 질문 기록. ref = 문제("q:<id>") 또는 강의 슬라이드("lesson:<unit>:<n>")
CREATE TABLE IF NOT EXISTS demo_qa (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL,
  title TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  ms INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS demo_qa_ref ON demo_qa(ref, created_at);

-- 서술형 GPT 채점 기록
CREATE TABLE IF NOT EXISTS demo_grades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  qid TEXT NOT NULL,
  answer TEXT NOT NULL,
  score INTEGER NOT NULL,
  feedback TEXT NOT NULL,
  ms INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS demo_grades_qid ON demo_grades(qid, created_at);
