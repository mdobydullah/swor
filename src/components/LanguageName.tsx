import type { Language } from "../lib/languages";

/** A language's English name, with its own name (or its custom code) as secondary text. */
export function LanguageName({ language }: Readonly<{ language: Language }>) {
  const { code, label, nativeLabel, speechTag, rtl, custom } = language;
  if (custom) {
    return (
      <>
        <bdi>{label}</bdi>{" "}
        {code !== label && <span className="ml-0.5 font-normal text-ink-3">{code}</span>}
      </>
    );
  }
  return (
    <>
      {label}{" "}
      {nativeLabel !== label && (
        <bdi
          lang={speechTag ?? code}
          dir={rtl ? "rtl" : "ltr"}
          className="ml-0.5 font-normal text-ink-3"
        >
          {nativeLabel}
        </bdi>
      )}
    </>
  );
}
