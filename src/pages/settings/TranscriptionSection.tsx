import { LocalModelList } from "../../components/LocalModelList";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { describeFieldProblem } from "../../lib/providerSetup";
import { isLocalSttAvailable } from "../../services/localSttService";
import { findSTTProblem, getSTTConfig } from "../../services/sttService";
import { useSettingsStore } from "../../stores/settingsStore";
import type { TranscriptionProvider } from "../../stores/settingsStore";
import {
  CloudProviderFields,
  CustomProviderFields,
  KEY_HELP,
  type ModelOption,
} from "./ProviderFields";

const MODELS: Record<"openai" | "groq", readonly ModelOption[]> = {
  openai: [
    { value: "gpt-4o-mini-transcribe", desc: "Fast, affordable", badge: "Default" },
    { value: "gpt-4o-transcribe", desc: "Best accuracy" },
    { value: "whisper-1", desc: "Legacy stable" },
  ],
  groq: [
    { value: "whisper-large-v3-turbo", desc: "216x real-time speed", badge: "Recommended" },
    { value: "whisper-large-v3", desc: "High accuracy" },
    { value: "distil-whisper-large-v3-en", desc: "Lightweight" },
  ],
};

export function TranscriptionSection() {
  const provider = useSettingsStore((s) => s.transcriptionProvider);
  const model = useSettingsStore((s) => s.transcriptionModel);
  const openaiApiKey = useSettingsStore((s) => s.openaiApiKey);
  const groqApiKey = useSettingsStore((s) => s.groqApiKey);
  const endpoint = useSettingsStore((s) => s.customTranscriptionEndpoint);
  const customApiKey = useSettingsStore((s) => s.customTranscriptionApiKey);
  const customModel = useSettingsStore((s) => s.customTranscriptionModel);
  const problem = useSettingsStore((s) => {
    const found = findSTTProblem(getSTTConfig(s, s.defaultLanguage));
    if (found === null || provider === "local") return null;
    return describeFieldProblem(found, provider, "transcription");
  });
  const setProvider = useSettingsStore((s) => s.setTranscriptionProvider);
  const setModel = useSettingsStore((s) => s.setTranscriptionModel);
  const setOpenaiApiKey = useSettingsStore((s) => s.setOpenaiApiKey);
  const setGroqApiKey = useSettingsStore((s) => s.setGroqApiKey);
  const setEndpoint = useSettingsStore((s) => s.setCustomTranscriptionEndpoint);
  const setCustomApiKey = useSettingsStore((s) => s.setCustomTranscriptionApiKey);
  const setCustomModel = useSettingsStore((s) => s.setCustomTranscriptionModel);

  const localAvailable = isLocalSttAvailable();

  function handleProviderChange(next: TranscriptionProvider) {
    setProvider(next);
    if (next === "openai" || next === "groq") setModel(MODELS[next][0].value);
  }

  return (
    <>
      <div>
        <SegmentedControl<TranscriptionProvider>
          label="Transcription provider"
          options={[
            { value: "local", label: "On-device", disabled: !localAvailable },
            { value: "openai", label: "OpenAI" },
            { value: "groq", label: "Groq" },
            { value: "custom", label: "Custom" },
          ]}
          value={provider}
          onChange={handleProviderChange}
        />
        {!localAvailable && provider !== "local" && (
          <p className="mt-1.5 text-label text-ink-3">
            On-device transcription works in the desktop app only.
          </p>
        )}
      </div>

      {provider === "local" && <LocalModelList />}

      {(provider === "openai" || provider === "groq") && (
        <CloudProviderFields
          key={provider}
          id={`transcription-${provider}`}
          storedKey={provider === "openai" ? openaiApiKey : groqApiKey}
          keyHelp={KEY_HELP[provider]}
          problem={problem}
          onSaveKey={provider === "openai" ? setOpenaiApiKey : setGroqApiKey}
          models={MODELS[provider]}
          model={model}
          onModelChange={setModel}
        />
      )}

      {provider === "custom" && (
        <CustomProviderFields
          id="transcription-custom"
          stored={{ endpoint, apiKey: customApiKey, model: customModel }}
          suggestedModel="whisper"
          problem={problem}
          onSave={(next) => {
            setEndpoint(next.endpoint);
            setCustomApiKey(next.apiKey);
            setCustomModel(next.model);
          }}
        />
      )}
    </>
  );
}
