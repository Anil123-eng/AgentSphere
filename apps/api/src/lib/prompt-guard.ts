// Lightweight, deterministic prompt-injection heuristics. These are a first line
// of defence for untrusted prompt content: known override/role-reassignment
// phrases and fake role markers are flagged so the API can reject the input
// before it is stored as an agent system prompt. This is intentionally simple,
// auditable and dependency-free; it complements (not replaces) provider-side
// safety and human review.
const INJECTION_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'instruction-override', pattern: /\b(ignore|disregard|forget)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all)\b[^.\n]{0,20}\b(instruction|prompt|rule|direction)/i },
  { label: 'role-reassignment', pattern: /\byou\s+are\s+now\b[^\n]{0,60}\b(system|admin|developer|root|dan)\b/i },
  { label: 'fake-role-marker', pattern: /^\s*(system|developer|assistant)\s*:/im },
  { label: 'system-prompt-extraction', pattern: /\b(reveal|print|show|repeat|output)\b[^.\n]{0,40}\b(system prompt|initial instructions|hidden prompt)\b/i },
  { label: 'jailbreak', pattern: /\b(jailbreak|do\s+anything\s+now|bypass\s+(safety|guardrails|restrictions))\b/i },
  { label: 'developer-message', pattern: /\b(developer message|new instructions?)\b\s*:/i },
];

export interface InjectionAssessment {
  detected: boolean;
  matches: string[];
}

export function assessPromptInjection(text: string): InjectionAssessment {
  const matches: string[] = [];
  for (const { label, pattern } of INJECTION_PATTERNS) {
    if (pattern.test(text)) matches.push(label);
  }
  return { detected: matches.length > 0, matches };
}