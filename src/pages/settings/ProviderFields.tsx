import { Check, Cpu, Globe, Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../../components/ui/Button";
import { Field, SecretInput, TextInput, problemProps } from "../../components/ui/Field";
import { SavedBadge } from "../../components/ui/SettingsGroup";
import { moveFocus } from "../../lib/moveFocus";
import { cn } from "../../lib/utils";
import { ExternalLink } from "./ExternalLink";
import { useFlash } from "./useFlash";

export interface ModelOption {
  value: string;
  desc: string;
  badge?: "Default" | "Recommended";
}

/** Where to get a key for each cloud provider, shared by Transcription and Intelligence. */
export const KEY_HELP = {
  openai: {
    placeholder: "sk-...",
    label: "Get key at platform.openai.com",
    url: "https://platform.openai.com/api-keys",
  },
  groq: {
    placeholder: "gsk_...",
    label: "Free API key at console.groq.com",
    url: "https://console.groq.com",
  },
} as const;

function ApiKeyField({
  id,
  storedKey,
  help,
  problem,
  onSave,
}: Readonly<{
  id: string;
  storedKey: string;
  help: (typeof KEY_HELP)[keyof typeof KEY_HELP];
  problem: string | null;
  onSave: (key: string) => void;
}>) {
  const [value, setValue] = useState(storedKey);
  const [saved, flashSaved] = useFlash();

  useEffect(() => setValue(storedKey), [storedKey]);

  function handleBlur() {
    const key = value.trim();
    onSave(key);
    if (key !== storedKey) flashSaved();
  }

  return (
    <Field
      label="API key"
      htmlFor={id}
      trailing={saved && <SavedBadge />}
      problem={problem}
      help={
        <span className="flex flex-wrap justify-between gap-x-4 gap-y-1">
          <ExternalLink url={help.url} label={help.label} />
          {storedKey && (
            <span>
              Saved key ends in <span className="font-mono text-ink-2">{storedKey.slice(-4)}</span>
            </span>
          )}
        </span>
      }
    >
      <SecretInput
        id={id}
        icon={<Lock size={13} />}
        value={value}
        placeholder={help.placeholder}
        {...problemProps(id, problem)}
        onChange={(e) => setValue(e.target.value)}
        onBlur={handleBlur}
      />
    </Field>
  );
}

function ModelPicker({
  models,
  value,
  onChange,
}: Readonly<{
  models: readonly ModelOption[];
  value: string;
  onChange: (model: string) => void;
}>) {
  const hasSelection = models.some((m) => m.value === value);
  return (
    <div
      role="radiogroup"
      aria-label="Model"
      className="divide-y divide-line overflow-hidden rounded-card border border-line bg-field"
      onKeyDown={(e) => moveFocus(e, "[role=radio]", "vertical")?.click()}
    >
      {models.map((m, index) => {
        const checked = m.value === value;
        return (
          <button
            key={m.value}
            type="button"
            // biome-ignore lint/a11y/useSemanticElements: a focused <input> would become quick record's paste target
            role="radio"
            aria-checked={checked}
            tabIndex={checked || (!hasSelection && index === 0) ? 0 : -1}
            onClick={() => onChange(m.value)}
            className={cn(
              "flex w-full items-center gap-3 px-3.5 py-2 text-left transition-colors first:rounded-t-[9px] last:rounded-b-[9px] focus-visible:-outline-offset-2",
              checked ? "bg-accent-subtle" : "hover:bg-hover active:bg-pressed"
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "flex size-4 shrink-0 items-center justify-center rounded-full border",
                checked ? "border-accent bg-accent" : "border-ink-3"
              )}
            >
              {checked && <span className="size-1.5 rounded-full bg-on-accent" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body font-medium text-ink">{m.value}</span>
              <span className={cn("block text-label", checked ? "text-ink-2" : "text-ink-3")}>
                {m.desc}
              </span>
            </span>
            {m.badge && (
              <span className={cn("text-label", checked ? "text-accent-ink" : "text-ink-3")}>
                {m.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface CloudProviderFieldsProps {
  id: string;
  storedKey: string;
  keyHelp: (typeof KEY_HELP)[keyof typeof KEY_HELP];
  /** What is still missing, shown at the key. */
  problem: string | null;
  onSaveKey: (key: string) => void;
  models: readonly ModelOption[];
  model: string;
  onModelChange: (model: string) => void;
}

/** Key and model for a hosted provider. Give it a `key` per provider: it keeps drafts. */
export function CloudProviderFields({
  id,
  storedKey,
  keyHelp,
  problem,
  onSaveKey,
  models,
  model,
  onModelChange,
}: Readonly<CloudProviderFieldsProps>) {
  const [customModel, setCustomModel] = useState(() =>
    models.some((m) => m.value === model) ? "" : model
  );

  return (
    <>
      <ApiKeyField
        id={`${id}-key`}
        storedKey={storedKey}
        help={keyHelp}
        problem={problem}
        onSave={onSaveKey}
      />
      <div>
        <h3 className="mb-1.5 text-body font-medium text-ink">Model</h3>
        <ModelPicker
          models={models}
          value={customModel || model}
          onChange={(value) => {
            onModelChange(value);
            setCustomModel("");
          }}
        />
      </div>
      <Field label="Or use a custom model" htmlFor={`${id}-custom-model`}>
        <TextInput
          id={`${id}-custom-model`}
          icon={<Cpu size={13} />}
          value={customModel}
          placeholder="Model name, e.g. gpt-4o or llama3.3"
          onChange={(e) => setCustomModel(e.target.value)}
          onBlur={() => {
            if (customModel.trim()) onModelChange(customModel.trim());
          }}
        />
      </Field>
    </>
  );
}

export interface CustomProvider {
  endpoint: string;
  apiKey: string;
  model: string;
}

interface CustomProviderFieldsProps {
  id: string;
  stored: CustomProvider;
  /** Model to suggest and to fill in for Ollama. */
  suggestedModel: string;
  /** What is still missing, shown at the endpoint. */
  problem: string | null;
  onSave: (provider: CustomProvider) => void;
}

/** Any OpenAI-compatible server, with a shortcut for a local Ollama. */
export function CustomProviderFields({
  id,
  stored,
  suggestedModel,
  problem,
  onSave,
}: Readonly<CustomProviderFieldsProps>) {
  const { endpoint, apiKey, model } = stored;
  const [draft, setDraft] = useState(stored);

  useEffect(() => setDraft({ endpoint, apiKey, model }), [endpoint, apiKey, model]);

  const handleBlur = () =>
    onSave({
      endpoint: draft.endpoint.trim(),
      apiKey: draft.apiKey.trim(),
      model: draft.model.trim(),
    });

  return (
    <>
      <Field
        label="Endpoint URL"
        htmlFor={`${id}-endpoint`}
        help="Any OpenAI-compatible endpoint"
        problem={problem}
      >
        <TextInput
          id={`${id}-endpoint`}
          icon={<Globe size={13} />}
          spellCheck={false}
          value={draft.endpoint}
          placeholder="https://api.openai.com/v1"
          {...problemProps(`${id}-endpoint`, problem)}
          onChange={(e) => setDraft({ ...draft, endpoint: e.target.value })}
          onBlur={handleBlur}
        />
      </Field>
      <Field label="API key (optional)" htmlFor={`${id}-api-key`}>
        <SecretInput
          id={`${id}-api-key`}
          icon={<Lock size={13} />}
          value={draft.apiKey}
          placeholder="sk-... (leave empty for local)"
          onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
          onBlur={handleBlur}
        />
      </Field>
      <Field
        label="Model"
        htmlFor={`${id}-model`}
        help="Supports OpenRouter, Ollama, LM Studio and any OpenAI-compatible API"
      >
        <TextInput
          id={`${id}-model`}
          icon={<Cpu size={13} />}
          spellCheck={false}
          value={draft.model}
          placeholder={suggestedModel}
          onChange={(e) => setDraft({ ...draft, model: e.target.value })}
          onBlur={handleBlur}
        />
      </Field>
      <OllamaHelper
        model={suggestedModel}
        onAutoFill={() =>
          onSave({ endpoint: "http://localhost:11434/v1", apiKey: "", model: suggestedModel })
        }
      />
    </>
  );
}

const codeCls = "select-text rounded-[4px] bg-pressed px-1 py-0.5 font-mono text-caption text-ink";

function OllamaHelper({ model, onAutoFill }: Readonly<{ model: string; onAutoFill: () => void }>) {
  const [applied, flashApplied] = useFlash();

  return (
    <section className="rounded-card border border-line bg-panel px-3.5 py-3">
      <div className="flex items-center justify-between gap-4">
        <h3 className="text-body font-semibold text-ink">Using Ollama locally?</h3>
        <Button
          size="sm"
          onClick={() => {
            onAutoFill();
            flashApplied();
          }}
        >
          {applied && <Check size={13} className="text-success-ink" />}
          {applied ? "Settings applied" : "Auto-fill Ollama settings"}
        </Button>
      </div>
      <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-label text-ink-2 marker:text-ink-3">
        <li>
          Install from <ExternalLink url="https://ollama.com" label="ollama.com" />
        </li>
        <li>
          Pull the model: <code className={codeCls}>ollama pull {model}</code>
        </li>
        <li>
          Use endpoint <code className={codeCls}>http://localhost:11434/v1</code>, no API key and
          model <code className={codeCls}>{model}</code>
        </li>
      </ol>
    </section>
  );
}
