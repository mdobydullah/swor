import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { resolveIntelligence } from "../../services/llmService";
import { useSettingsStore } from "../../stores/settingsStore";
import type { Provider } from "../../stores/settingsStore";
import { CloudProviderFields, CustomProviderFields } from "./ProviderFields";

export function IntelligenceSection() {
  const provider = useSettingsStore((s) => s.intelligenceProvider);
  const models = useSettingsStore((s) => s.intelligenceModels);
  const openaiApiKey = useSettingsStore((s) => s.openaiApiKey);
  const groqApiKey = useSettingsStore((s) => s.groqApiKey);
  const endpoint = useSettingsStore((s) => s.customIntelligenceEndpoint);
  const customApiKey = useSettingsStore((s) => s.customIntelligenceApiKey);
  const customModel = useSettingsStore((s) => s.customIntelligenceModel);
  const problem = useSettingsStore((s) => {
    const setup = resolveIntelligence(s);
    return setup.ready ? null : setup.problem;
  });
  const setProvider = useSettingsStore((s) => s.setIntelligenceProvider);
  const setModel = useSettingsStore((s) => s.setIntelligenceModel);
  const setOpenaiApiKey = useSettingsStore((s) => s.setOpenaiApiKey);
  const setGroqApiKey = useSettingsStore((s) => s.setGroqApiKey);
  const setEndpoint = useSettingsStore((s) => s.setCustomIntelligenceEndpoint);
  const setCustomApiKey = useSettingsStore((s) => s.setCustomIntelligenceApiKey);
  const setCustomModel = useSettingsStore((s) => s.setCustomIntelligenceModel);

  return (
    <>
      <div>
        <SegmentedControl<Provider>
          label="AI provider"
          options={[
            { value: "openai", label: "OpenAI" },
            { value: "groq", label: "Groq" },
            { value: "custom", label: "Custom" },
          ]}
          value={provider}
          onChange={setProvider}
        />
      </div>

      {provider === "custom" ? (
        <CustomProviderFields
          id="intelligence-custom"
          stored={{ endpoint, apiKey: customApiKey, model: customModel }}
          offersOllama
          feature="cleanup"
          problem={problem}
          onSave={(next) => {
            setEndpoint(next.endpoint);
            setCustomApiKey(next.apiKey);
            setCustomModel(next.model);
          }}
        />
      ) : (
        <CloudProviderFields
          key={provider}
          id={`intelligence-${provider}`}
          provider={provider}
          feature="cleanup"
          storedKey={provider === "openai" ? openaiApiKey : groqApiKey}
          problem={problem}
          onSaveKey={provider === "openai" ? setOpenaiApiKey : setGroqApiKey}
          model={models[provider]}
          onModelChange={(model) => setModel(provider, model)}
        />
      )}
    </>
  );
}
