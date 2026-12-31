import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { describeFieldProblem } from "../../lib/providerSetup";
import { resolveIntelligence } from "../../services/llmService";
import { useSettingsStore } from "../../stores/settingsStore";
import type { Provider } from "../../stores/settingsStore";
import {
  CloudProviderFields,
  CustomProviderFields,
  KEY_HELP,
  type ModelOption,
} from "./ProviderFields";

const MODELS: Record<"openai" | "groq", readonly ModelOption[]> = {
  openai: [
    { value: "gpt-4o-mini", desc: "Fast, affordable", badge: "Default" },
    { value: "gpt-4o", desc: "Best quality" },
  ],
  groq: [
    { value: "llama-3.3-70b-versatile", desc: "Best quality", badge: "Default" },
    { value: "llama-3.1-8b-instant", desc: "Faster, lighter" },
    { value: "mixtral-8x7b-32768", desc: "Good for long text" },
  ],
};

export function IntelligenceSection() {
  const provider = useSettingsStore((s) => s.intelligenceProvider);
  const model = useSettingsStore((s) => s.intelligenceModel);
  const openaiApiKey = useSettingsStore((s) => s.openaiApiKey);
  const groqApiKey = useSettingsStore((s) => s.groqApiKey);
  const endpoint = useSettingsStore((s) => s.customIntelligenceEndpoint);
  const customApiKey = useSettingsStore((s) => s.customIntelligenceApiKey);
  const customModel = useSettingsStore((s) => s.customIntelligenceModel);
  const problem = useSettingsStore((s) => {
    const setup = resolveIntelligence(s);
    return setup.ready ? null : describeFieldProblem(setup.problem, provider, "cleanup");
  });
  const setProvider = useSettingsStore((s) => s.setIntelligenceProvider);
  const setModel = useSettingsStore((s) => s.setIntelligenceModel);
  const setOpenaiApiKey = useSettingsStore((s) => s.setOpenaiApiKey);
  const setGroqApiKey = useSettingsStore((s) => s.setGroqApiKey);
  const setEndpoint = useSettingsStore((s) => s.setCustomIntelligenceEndpoint);
  const setCustomApiKey = useSettingsStore((s) => s.setCustomIntelligenceApiKey);
  const setCustomModel = useSettingsStore((s) => s.setCustomIntelligenceModel);

  function handleProviderChange(next: Provider) {
    setProvider(next);
    if (next !== "custom") setModel(MODELS[next][0].value);
  }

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
          onChange={handleProviderChange}
        />
      </div>

      {provider === "custom" ? (
        <CustomProviderFields
          id="intelligence-custom"
          stored={{ endpoint, apiKey: customApiKey, model: customModel }}
          suggestedModel="llama3.2"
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
          storedKey={provider === "openai" ? openaiApiKey : groqApiKey}
          keyHelp={KEY_HELP[provider]}
          problem={problem}
          onSaveKey={provider === "openai" ? setOpenaiApiKey : setGroqApiKey}
          models={MODELS[provider]}
          model={model}
          onModelChange={setModel}
        />
      )}
    </>
  );
}
