// Output handling safeguards. Before any model/tool output is persisted or
// returned, we redact common sensitive shapes (credentials, contact details,
// secret assignments) so the platform does not echo secrets or PII back to
// clients. This is deterministic and conservative: it only masks clearly
// sensitive tokens and leaves ordinary prose untouched.
const REDACTIONS: Array<{ label: string; pattern: RegExp; replace: string }> = [
  {
    label: 'email',
    pattern: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
    replace: '[redacted-email]',
  },
  {
    label: 'api-key',
    pattern: /\b(ask|sk|pk|rk)_[A-Za-z0-9]{8,}\b/g,
    replace: '[redacted-key]',
  },
  {
    label: 'bearer-token',
    pattern: /\bBearer\s+[A-Za-z0-9._-]{8,}/gi,
    replace: 'Bearer [redacted-token]',
  },
  {
    label: 'secret-assignment',
    pattern: /\b(password|passwd|secret|api[_-]?key|token)\b\s*[:=]\s*\S+/gi,
    replace: '$1=[redacted]',
  },
  {
    label: 'phone',
    pattern: /\b(?:\+?\d[\d ()-]{7,}\d)\b/g,
    replace: '[redacted-phone]',
  },
];

export interface RedactionResult {
  text: string;
  redacted: boolean;
  labels: string[];
}

export function redactOutput(text: string): RedactionResult {
  let output = text;
  const labels: string[] = [];
  for (const { label, pattern, replace } of REDACTIONS) {
    if (pattern.test(output)) {
      labels.push(label);
      output = output.replace(pattern, replace);
    }
  }
  return { text: output, redacted: labels.length > 0, labels };
}