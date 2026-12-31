import type { STTProblem, TranscriptionEngine } from "../lib/languages";
import { type LocalModel, isLocalSttAvailable } from "../services/localSttService";
import { describeSTTProblem, getSTTConfig } from "../services/sttService";
import { useSettingsStore } from "../stores/settingsStore";
import { useLocalModels } from "./useLocalSttModels";

interface STTReadiness {
  engine: TranscriptionEngine;
  /** What keeps the current settings from transcribing this language. */
  problem: STTProblem | null;
  /** The on-device models have not been listed yet, so nothing can be said or recorded. */
  isChecking: boolean;
  /** The on-device models, if that engine is in use. */
  models: LocalModel[] | undefined;
}

/** Whether a recording in this language can be transcribed, kept up to date. */
export function useSTTReadiness(language: string): STTReadiness {
  const config = getSTTConfig(useSettingsStore(), language);
  const engine = config.provider;
  const isLocal = engine === "local";
  const { data: models, error } = useLocalModels({ enabled: isLocal });

  if (!isLocal || models) {
    return {
      engine,
      problem: describeSTTProblem(config, models),
      isChecking: false,
      models: isLocal ? models : undefined,
    };
  }

  const reason = isLocalSttAvailable()
    ? error?.message
    : "On-device transcription works in the desktop app only. Choose another provider in Settings → Transcription.";
  const problem: STTProblem | null = reason
    ? { title: "Transcription isn't set up", message: reason, section: "transcription" }
    : null;
  return { engine, problem, isChecking: problem === null, models };
}
