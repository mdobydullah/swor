import { LocalModelList } from "../../components/LocalModelList";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { isLocalSttAvailable } from "../../services/localSttService";
import { findSTTProblem, getSTTConfig } from "../../services/sttService";
import { useSettingsStore } from "../../stores/settingsStore";
import type { TranscriptionProvider } from "../../stores/settingsStore";
import { CloudProviderFields, CustomProviderFields } from "./ProviderFields";

export function TranscriptionSection() {
  const provider = useSettingsStore((s) => s.transcriptionProvider);
  const models = useSettingsStore((s) => s.transcriptionModels);
  const openaiApiKey = useSettingsStore((s) => s.openaiApiKey);
  const groqApiKey = useSettingsStore((s) => s.groqApiKey);
  const endpoint = useSettingsStore((s) => s.customTranscriptionEndpoint);
  const customApiKey = useSettingsStore((s) => s.customTranscriptionApiKey);
  const customModel = useSettingsStore((s) => s.customTranscriptionModel);
  const problem = useSettingsStore((s) => findSTTProblem(getSTTConfig(s, s.defaultLanguage)));
  const setProvider = useSettingsStore((s) => s.setTranscriptionProvider);
  const setModel = useSettingsStore((s) => s.setTranscriptionModel);
  const setOpenaiApiKey = useSettingsStore((s) => s.setOpenaiApiKey);
  const setGroqApiKey = useSettingsStore((s) => s.setGroqApiKey);
  const setEndpoint = useSettingsStore((s) => s.setCustomTranscriptionEndpoint);
  const setCustomApiKey = useSettingsStore((s) => s.setCustomTranscriptionApiKey);
  const setCustomModel = useSettingsStore((s) => s.setCustomTranscriptionModel);

  const localAvailable = isLocalSttAvailable();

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
          onChange={setProvider}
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
          provider={provider}
          feature="transcription"
          storedKey={provider === "openai" ? openaiApiKey : groqApiKey}
          problem={problem}
          onSaveKey={provider === "openai" ? setOpenaiApiKey : setGroqApiKey}
          model={models[provider]}
          onModelChange={(model) => setModel(provider, model)}
        />
      )}

      {provider === "custom" && (
        <CustomProviderFields
          id="transcription-custom"
          stored={{ endpoint, apiKey: customApiKey, model: customModel }}
          feature="transcription"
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
