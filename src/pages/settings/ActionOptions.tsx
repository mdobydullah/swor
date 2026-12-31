import { ChevronRight } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "../../components/ui/Button";
import { Field, Select, TextInput, problemProps } from "../../components/ui/Field";
import { MAX_MIN_WORDS, belongsTo, toActionModel } from "../../lib/aiActions";
import { MIN_WORDS_FOR_CLEANUP } from "../../lib/constants";
import { ENGINE_NAMES } from "../../lib/engines";
import { FALLBACK_MODELS } from "../../lib/fallbackModels";
import { formatWordCount } from "../../lib/formatters";
import { cn } from "../../lib/utils";
import { type IntelligenceSetup, resolveIntelligence } from "../../services/llmService";
import { type Provider, useSettingsStore } from "../../stores/settingsStore";
import type { AIAction, ActionModel, Creativity } from "../../types/aiAction";
import { ModelField } from "./ModelField";

const CREATIVITIES: readonly { value: Creativity | "default"; label: string; help: string }[] = [
  { value: "default", label: "Default", help: "Stays close to what you said." },
  {
    value: "precise",
    label: "Precise",
    help: "Takes the fewest liberties. The same text gives nearly the same result every time.",
  },
  { value: "balanced", label: "Balanced", help: "Some freedom to rephrase." },
  {
    value: "creative",
    label: "Creative",
    help: "The most freedom, for actions that write something new. Results differ each time.",
  },
];

interface OptionProps {
  action: AIAction;
  onUpdate: (updates: Partial<AIAction>) => void;
}

/** Whether Intelligence now uses another provider or endpoint than when the model was chosen. */
function isModelUnused(
  model: ActionModel,
  provider: Provider,
  intelligence: IntelligenceSetup
): boolean {
  if (intelligence.ready) return !belongsTo(model, intelligence.config);
  return model.provider !== provider;
}

/** Settings of an action that most people never need, closed until asked for. */
export function ActionOptions({ action, onUpdate }: Readonly<OptionProps>) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const settings = useSettingsStore();
  const intelligence = resolveIntelligence(settings);
  const provider = settings.intelligenceProvider;
  const isUnused = action.model ? isModelUnused(action.model, provider, intelligence) : false;

  const { minWords, model, creativity } = action;
  const changed = [
    minWords !== undefined &&
      (minWords === 0 ? "Runs on any length" : `From ${formatWordCount(minWords)}`),
    model && (isUnused ? "Model not in use" : model.name),
    CREATIVITIES.find(({ value }) => value === creativity)?.label,
  ].filter(Boolean);

  return (
    <div>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="ghost"
          className="-ml-2 shrink-0 px-2"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          <ChevronRight
            size={14}
            aria-hidden="true"
            className={cn("transition-transform", open && "rotate-90")}
          />
          Options
        </Button>
        {!open && changed.length > 0 && (
          <span className="min-w-0 truncate text-label text-ink-3">{changed.join(" · ")}</span>
        )}
      </div>
      {open && (
        <div id={id} className="mt-2.5 animate-enter space-y-3.5">
          <MinWordsField id={`${id}-words`} action={action} onUpdate={onUpdate} />
          <ActionModelField
            id={`${id}-model`}
            action={action}
            onUpdate={onUpdate}
            provider={provider}
            intelligence={intelligence}
            isUnused={isUnused}
          />
          <CreativityField id={`${id}-creativity`} action={action} onUpdate={onUpdate} />
        </div>
      )}
    </div>
  );
}

function MinWordsField({ id, action, onUpdate }: Readonly<OptionProps & { id: string }>) {
  const saved = String(action.minWords ?? MIN_WORDS_FOR_CLEANUP);
  const [value, setValue] = useState(saved);
  useEffect(() => setValue(saved), [saved]);

  return (
    <Field
      label="Skip short text"
      htmlFor={id}
      help="Shorter text stays as it is. With 0 the action always runs."
    >
      <div className="flex items-center gap-2 text-body text-ink-2">
        Don&apos;t run on fewer than
        <TextInput
          id={id}
          className="w-16"
          inputMode="numeric"
          maxLength={String(MAX_MIN_WORDS).length}
          value={value}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "");
            setValue(digits);
            if (digits === "") return;
            const minWords = Number(digits);
            onUpdate({ minWords: minWords === MIN_WORDS_FOR_CLEANUP ? undefined : minWords });
          }}
          onBlur={() => setValue(saved)}
        />
        words
      </div>
    </Field>
  );
}

function ActionModelField({
  id,
  action: { model },
  onUpdate,
  provider,
  intelligence,
  isUnused,
}: Readonly<
  OptionProps & {
    id: string;
    provider: Provider;
    intelligence: IntelligenceSetup;
    isUnused: boolean;
  }
>) {
  const config = intelligence.ready ? intelligence.config : null;
  const own = model && !isUnused ? model : null;

  let problem: string | null = null;
  if (model && isUnused) {
    const [where, back] =
      model.provider === "custom"
        ? ["another custom endpoint", "that endpoint"]
        : [ENGINE_NAMES[model.provider], ENGINE_NAMES[model.provider]];
    problem = `“${model.name}” was chosen for ${where}. The action uses the same model as Intelligence until you switch back to ${back}.`;
  }
  let help: string | null = null;
  if (!intelligence.ready) help = intelligence.reason;
  else if (!own) help = `Intelligence uses ${intelligence.config.model}.`;

  return (
    <>
      <Field label="Model" htmlFor={id} problem={problem} help={help}>
        <Select
          id={id}
          value={own ? "own" : "same"}
          {...problemProps(id, problem)}
          onChange={(e) => {
            const isOwn = e.target.value === "own" && config !== null;
            onUpdate({ model: isOwn ? toActionModel(config.model, config) : undefined });
          }}
        >
          <option value="same">Same as Intelligence</option>
          <option value="own" disabled={config === null}>
            Another model for this action
          </option>
        </Select>
      </Field>
      {own && (
        <ModelField
          id={`${id}-own`}
          label="Model for this action"
          provider={provider}
          feature="cleanup"
          server={config}
          fallback={provider === "custom" ? [] : FALLBACK_MODELS.cleanup[provider]}
          model={own.name}
          onChange={(name) => onUpdate({ model: { ...own, name } })}
        />
      )}
    </>
  );
}

function CreativityField({ id, action, onUpdate }: Readonly<OptionProps & { id: string }>) {
  const selected = CREATIVITIES.find(({ value }) => value === action.creativity) ?? CREATIVITIES[0];

  return (
    <Field label="Creativity" htmlFor={id} help={`${selected.help} Some models ignore this.`}>
      <Select
        id={id}
        value={selected.value}
        onChange={(e) => {
          const next = CREATIVITIES.find(({ value }) => value === e.target.value)?.value;
          if (next) onUpdate({ creativity: next === "default" ? undefined : next });
        }}
      >
        {CREATIVITIES.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Select>
    </Field>
  );
}
