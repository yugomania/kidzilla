export interface ParentGateChallenge {
  id: string;
  question: string;
  answer: number;
}

/**
 * Generates an adult-level arithmetic challenge suitable for gating parent-only areas
 * away from 5-8 year old children (e.g., two-digit addition or single-digit multiplication).
 */
export function generateParentGateChallenge(): ParentGateChallenge {
  const operations: Array<() => { question: string; answer: number }> = [
    () => {
      const a = Math.floor(Math.random() * 20) + 12; // 12..31
      const b = Math.floor(Math.random() * 20) + 11; // 11..30
      return { question: `What is ${a} + ${b}?`, answer: a + b };
    },
    () => {
      const a = Math.floor(Math.random() * 6) + 6; // 6..11
      const b = Math.floor(Math.random() * 6) + 4; // 4..9
      return { question: `What is ${a} × ${b}?`, answer: a * b };
    },
    () => {
      const b = Math.floor(Math.random() * 15) + 10;
      const a = b + Math.floor(Math.random() * 25) + 15;
      return { question: `What is ${a} − ${b}?`, answer: a - b };
    },
  ];

  const op = operations[Math.floor(Math.random() * operations.length)]();
  return {
    id: Math.random().toString(36).substring(2, 9),
    question: op.question,
    answer: op.answer,
  };
}

/**
 * Validates a parent's response to the gate challenge.
 */
export function verifyParentGateResponse(
  userAnswer: string | number,
  expectedAnswer: number
): boolean {
  const parsed = typeof userAnswer === "number" ? userAnswer : parseInt(userAnswer.trim(), 10);
  if (Number.isNaN(parsed)) return false;
  return parsed === expectedAnswer;
}
