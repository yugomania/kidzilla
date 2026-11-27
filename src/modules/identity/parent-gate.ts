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

/**
 * Server-verifiable validation of a parent gate question string + numeric answer.
 * Rejects trivial 1-digit questions a 5-year-old could solve.
 */
export function verifyParentGateQuestionAnswer(
  question: string,
  userAnswer: string | number
): boolean {
  const match = /^What is (\d+)\s*([+×x*\-−])\s*(\d+)\?$/.exec(question.trim());
  if (!match) return false;

  const a = parseInt(match[1], 10);
  const op = match[2];
  const b = parseInt(match[3], 10);

  let expected: number | null = null;
  if (op === "+" && a >= 12 && b >= 11) {
    expected = a + b;
  } else if ((op === "×" || op === "x" || op === "*") && a >= 6 && b >= 4) {
    expected = a * b;
  } else if ((op === "−" || op === "-") && b >= 10 && a - b >= 15) {
    expected = a - b;
  }

  if (expected === null) return false;
  return verifyParentGateResponse(userAnswer, expected);
}
