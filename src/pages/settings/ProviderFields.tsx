import { Check, Globe, Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../../components/ui/Button";
import { Field, SecretInput, TextInput, problemProps } from "../../components/ui/Field";
import { SavedBadge } from "../../components/ui/SettingsGroup";
import type { ApiTarget } from "../../lib/apiError";
import { FALLBACK_MODELS } from "../../lib/fallbackModels";
import { type SetupProblem, describeFieldProblem, resolveServer } from "../../lib/providerSetup";
import type { HostedProvider } from "../../stores/settingsStore";
import { ExternalLink } from "./ExternalLink";
import { ModelField } from "./ModelField";
import { useFlash } from "./useFlash";

/** Where to get a key for each cloud provider. */
const KEY_HELP = {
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

interface CloudProviderFieldsProps {
  id: string;
  provider: HostedProvider;
  feature: ApiTarget["feature"];
  storedKey: string;
  /** What is still missing. */
  problem: SetupProblem | null;
  onSaveKey: (key: string) => void;
  model: string;
  onModelChange: (model: string) => void;
}

/** Key and model for a hosted provider. Give it a `key` per provider: it keeps drafts. */
export function CloudProviderFields({
  id,
  provider,
  feature,
  storedKey,
  problem,
  onSaveKey,
  model,
  onModelChange,
}: Readonly<CloudProviderFieldsProps>) {
  const setup = resolveServer(provider, storedKey, "");
  const message = problem && describeFieldProblem(problem, provider, feature);
  const isModelProblem = problem === "missing-model";

  return (
    <>
      <ApiKeyField
        id={`${id}-key`}
        storedKey={storedKey}
        help={KEY_HELP[provider]}
        problem={isModelProblem ? null : message}
        onSave={onSaveKey}
      />
      <ModelField
        id={`${id}-model`}
        provider={provider}
        feature={feature}
        server={setup.ready ? setup.server : null}
        fallback={FALLBACK_MODELS[feature][provider]}
        model={model}
        problem={isModelProblem ? message : null}
        onChange={onModelChange}
      />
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
  /** Offer to fill in a local Ollama. */
  offersOllama?: boolean;
  feature: ApiTarget["feature"];
  /** What is still missing, shown at the field that fixes it. */
  problem: SetupProblem | null;
  onSave: (provider: CustomProvider) => void;
}

/** The server a URL belongs to or "" when it isn't a URL. */
function getOrigin(url: string): string {
  try {
    return new URL(url.trim()).origin;
  } catch {
    return "";
  }
}

const OLLAMA = { endpoint: "http://localhost:11434/v1", apiKey: "", model: "llama3.2" };

/** Any OpenAI-compatible server. */
export function CustomProviderFields({
  id,
  stored,
  offersOllama = false,
  feature,
  problem,
  onSave,
}: Readonly<CustomProviderFieldsProps>) {
  const { endpoint, apiKey, model } = stored;
  const [draft, setDraft] = useState(stored);
  /** The server the saved key was entered for, as far as this visit to Settings can tell. */
  const [keyOrigin, setKeyOrigin] = useState(() => getOrigin(endpoint));

  useEffect(() => setDraft({ endpoint, apiKey, model }), [endpoint, apiKey, model]);

  const message = problem && describeFieldProblem(problem, "custom", feature);
  const modelProblem = problem === "missing-model" ? message : null;
  const endpointProblem = modelProblem ? null : message;

  // Listing models sends the key. After a change of server, that waits until the user asks for it.
  const origin = getOrigin(endpoint);
  const isHeld = apiKey !== "" && keyOrigin !== "" && origin !== keyOrigin;

  const setup = resolveServer("custom", apiKey, endpoint);
  const isUnusable = problem === "ollama-endpoint" || problem === "remote-http-endpoint";
  const server = setup.ready && !isUnusable ? setup.server : null;

  function save(changes: Partial<CustomProvider> = {}) {
    const next = {
      endpoint: draft.endpoint.trim(),
      apiKey: draft.apiKey.trim(),
      model,
      ...changes,
    };
    if (next.apiKey !== apiKey || keyOrigin === "") setKeyOrigin(getOrigin(next.endpoint));
    onSave(next);
  }

  return (
    <>
      <Field
        label="Endpoint URL"
        htmlFor={`${id}-endpoint`}
        help={
          feature === "transcription"
            ? "The base URL of any OpenAI-compatible server. It usually ends in /v1. Servers on other computers need https://."
            : "The base URL of any OpenAI-compatible server. It usually ends in /v1."
        }
        problem={endpointProblem}
      >
        <TextInput
          id={`${id}-endpoint`}
          icon={<Globe size={13} />}
          spellCheck={false}
          value={draft.endpoint}
          placeholder="https://api.openai.com/v1"
          {...problemProps(`${id}-endpoint`, endpointProblem)}
          onChange={(e) => setDraft({ ...draft, endpoint: e.target.value })}
          onBlur={() => save()}
        />
      </Field>
      <Field label="API key (optional)" htmlFor={`${id}-api-key`}>
        <SecretInput
          id={`${id}-api-key`}
          icon={<Lock size={13} />}
          value={draft.apiKey}
          placeholder="sk-... (leave empty for local)"
          onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
          onBlur={() => save()}
        />
      </Field>
      <ModelField
        id={`${id}-model`}
        provider="custom"
        feature={feature}
        server={server}
        held={
          isHeld
            ? "The server changed. Open the list to load its models with your saved key."
            : null
        }
        onRelease={() => setKeyOrigin(origin)}
        model={model}
        problem={modelProblem}
        onChange={(next) => save({ model: next })}
      />
      {offersOllama && <OllamaHelper onAutoFill={() => save(OLLAMA)} />}
    </>
  );
}

const codeCls = "select-text rounded-[4px] bg-pressed px-1 py-0.5 font-mono text-caption text-ink";

function OllamaHelper({ onAutoFill }: Readonly<{ onAutoFill: () => void }>) {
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
          Pull a model, for example <code className={codeCls}>ollama pull {OLLAMA.model}</code>
        </li>
        <li>
          Use endpoint <code className={codeCls}>{OLLAMA.endpoint}</code> without an API key and
          choose the model above
        </li>
      </ol>
    </section>
  );
}
