export type ToneMode =
  | "casual"
  | "formal"
  | "email"
  | "sms"
  | "bangla_pure"
  | "english"
  | "expand"
  | "simplify";

export const TONE_OPTIONS: { value: ToneMode; label: string }[] = [
  { value: "casual", label: "Casual" },
  { value: "formal", label: "Formal" },
  { value: "email", label: "Email" },
  { value: "sms", label: "SMS" },
  { value: "bangla_pure", label: "Pure Bangla" },
  { value: "english", label: "\u2192 English" },
  { value: "expand", label: "Expand" },
  { value: "simplify", label: "Simplify" },
];
