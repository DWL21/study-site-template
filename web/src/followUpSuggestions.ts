export function objectiveSuggestions({
  pick, correct, wrong, multiple, code, calculation = false,
}: { pick: string; correct: boolean; wrong: string[]; multiple: boolean; code: boolean; calculation?: boolean }) {
  return [
    !pick
      ? "이 문제를 처음 풀 때 지문에서 어떤 단서부터 봐야 하나요?"
      : wrong.length
        ? `제가 고른 ${wrong.join(", ")} 보기가 그럴듯한 이유와 결정적으로 틀린 이유는 뭔가요?`
        : !correct
          ? "놓친 정답은 지문의 어떤 조건을 보면 찾을 수 있나요?"
          : "시험장에서 정답을 빠르게 가르는 결정적 단서는 뭔가요?",
    calculation
      ? "이 문제의 계산식을 어디서 세우고, 숫자가 바뀌어도 어떻게 적용하나요?"
      : code
        ? "제시된 코드를 한 줄씩 따라가며 출력이나 오류가 나오는 이유를 설명해 주세요."
        : multiple
          ? "각 정답이 성립하는 조건을 비교해 주세요."
          : "가장 헷갈리는 오답이 정답이 되려면 어떤 조건이 달라져야 하나요?",
    "같은 개념을 시험에서 다르게 물으면 어떤 함정을 조심해야 하나요?",
  ];
}
