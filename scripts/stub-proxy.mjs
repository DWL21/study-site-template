// 로컬 테스트용 가짜 Codex 프록시(:8086). 채점은 항상 8점, 꼬리 질문은 고정 답.  node scripts/stub-proxy.mjs
import { createServer } from "node:http";
createServer((req, res) => {
  let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => {
    const isGrade = b.includes("채점관");
    const answer = isGrade ? '{"score": 8, "feedback": "핵심을 잘 짚었어요. `COW` 설명이 조금 부족해요.", "missing": ["Copy-On-Write"]}' : "로컬 테스트용 답변입니다. **fork** 는 두 번 반환합니다.";
    setTimeout(() => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ answer, ms: 500 })); }, 800);
  });
}).listen(8086, "127.0.0.1");
