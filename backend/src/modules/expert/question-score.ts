export interface QuestionResponseForScore {
  designAnswer: string | null;
  complianceScore: number | null;
}

export function computeQuestionScore(response: QuestionResponseForScore | null | undefined): number | null {
  if (!response) return null;
  const ans = response.designAnswer;
  if (ans === 'NA' || ans === null || ans === undefined) return null;
  if (ans === 'NO') return 0;
  if (ans === 'SI') return (response.complianceScore ?? 0) / 5;
  return null;
}
