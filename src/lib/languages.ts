export interface Language {
  code: string; // BCP-47 for Web Speech API e.g. "bn-BD"
  iso: string; // ISO 639-1 e.g. "bn"
  label: string; // English name e.g. "Bengali"
  nativeLabel: string; // Native name e.g. "বাংলা"
  flag: string; // Emoji flag e.g. "🇧🇩"
  webSpeechSupported: boolean; // Does Web Speech API support this?
  whisperSupported: boolean; // Does Whisper support this?
  rtl: boolean; // Right-to-left script?
}

export const LANGUAGES: Language[] = [
  {
    code: "en-US",
    iso: "en",
    label: "English",
    nativeLabel: "English",
    flag: "🇺🇸",
    webSpeechSupported: true,
    whisperSupported: true,
    rtl: false,
  },
  {
    code: "bn-BD",
    iso: "bn",
    label: "Bengali",
    nativeLabel: "বাংলা",
    flag: "🇧🇩",
    webSpeechSupported: false, // Web Speech API unreliable for Bangla
    whisperSupported: true,
    rtl: false,
  },
  // ADD MORE LANGUAGES HERE — just add an object to this array
  // Example entries (commented out, ready to enable):
  //
  // {
  //   code: "ar-SA",
  //   iso: "ar",
  //   label: "Arabic",
  //   nativeLabel: "العربية",
  //   flag: "🇸🇦",
  //   webSpeechSupported: true,
  //   whisperSupported: true,
  //   rtl: true,
  // },
  // {
  //   code: "hi-IN",
  //   iso: "hi",
  //   label: "Hindi",
  //   nativeLabel: "हिन्दी",
  //   flag: "🇮🇳",
  //   webSpeechSupported: true,
  //   whisperSupported: true,
  //   rtl: false,
  // },
  // {
  //   code: "zh-CN",
  //   iso: "zh",
  //   label: "Chinese",
  //   nativeLabel: "中文",
  //   flag: "🇨🇳",
  //   webSpeechSupported: true,
  //   whisperSupported: true,
  //   rtl: false,
  // },
  // {
  //   code: "fr-FR",
  //   iso: "fr",
  //   label: "French",
  //   nativeLabel: "Français",
  //   flag: "🇫🇷",
  //   webSpeechSupported: true,
  //   whisperSupported: true,
  //   rtl: false,
  // },
  // {
  //   code: "es-ES",
  //   iso: "es",
  //   label: "Spanish",
  //   nativeLabel: "Español",
  //   flag: "🇪🇸",
  //   webSpeechSupported: true,
  //   whisperSupported: true,
  //   rtl: false,
  // },
];

export const AUTO_LANGUAGE = {
  code: "auto",
  iso: "auto",
  label: "Auto Detect",
  nativeLabel: "Auto",
  flag: "🌐",
  webSpeechSupported: false,
  whisperSupported: true,
  rtl: false,
};

/** Get Language object from iso code (does not include auto). */
export function getLanguage(iso: string): Language | undefined {
  return LANGUAGES.find((l) => l.iso === iso);
}

/** Get Web Speech API lang code (BCP-47). Falls back to "en-US". */
export function getWebSpeechCode(iso: string): string {
  return LANGUAGES.find((l) => l.iso === iso)?.code ?? "en-US";
}

/** Get Whisper language code (ISO 639-1). Returns undefined for auto-detect. */
export function getWhisperCode(iso: string): string | undefined {
  if (iso === "auto" || iso === "") return undefined;
  return LANGUAGES.find((l) => l.iso === iso)?.iso ?? iso;
}
