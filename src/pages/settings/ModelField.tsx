import { Check, RotateCw, X } from "lucide-react";
import { useDeferredValue, useId, useMemo, useState } from "react";
import { Button, IconButton } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Field, PickerButton, problemProps } from "../../components/ui/Field";
import { SearchList, type SearchOption } from "../../components/ui/SearchList";
import { useProviderModels } from "../../hooks/useProviderModels";
import type { ApiTarget } from "../../lib/apiError";
import { ENGINE_NAMES } from "../../lib/engines";
import { type ListedModel, findListed } from "../../lib/modelList";
import type { ProviderServer } from "../../lib/providerSetup";
import { cn } from "../../lib/utils";
import { ModelListError } from "../../services/modelService";
import type { Provider } from "../../stores/settingsStore";

type Feature = ApiTarget["feature"];

const NOT_LISTED = "Not in this provider's list";
const MODEL_KIND: Record<Feature, string> = {
  transcription: "transcription models",
  cleanup: "chat models",
};

const countModels = (count: number) => (count === 1 ? "1 model" : `${count} models`);

interface ModelFieldProps {
  id: string;
  label?: string;
  provider: Provider;
  feature: Feature;
  /** Where to ask for the models or null while the setup is incomplete. */
  server: ProviderServer | null;
  /** Wait for the user to open the list or refresh it, with the reason. */
  held?: string | null;
  onRelease?: () => void;
  /** Offered while the provider's own list isn't there. */
  fallback?: readonly string[];
  model: string;
  problem?: string | null;
  onChange: (model: string) => void;
}

/** The model to use, chosen from what the provider lists or typed by hand. */
export function ModelField({
  id,
  label = "Model",
  provider,
  feature,
  server,
  held = null,
  onRelease,
  fallback = [],
  model,
  problem = null,
  onChange,
}: Readonly<ModelFieldProps>) {
  const [open, setOpen] = useState(false);
  const query = useProviderModels(server, { enabled: held === null });
  const models = server ? query.data : undefined;
  const who = provider === "custom" ? "Your custom endpoint" : ENGINE_NAMES[provider];

  const error = server && query.error instanceof ModelListError ? query.error : null;
  const errorText = error && !query.isFetching ? error.describe(feature) : null;
  const isMissing =
    model !== "" &&
    models !== undefined &&
    models.length > 0 &&
    findListed(models, model) === undefined;
  const warning =
    problem ??
    (isMissing
      ? `${NOT_LISTED}. It may be retired or closed to your account. Choose another if it stops working.`
      : null);

  function describeStatus(): string | null {
    if (!server) return null;
    if (held !== null) return held;
    if (errorText) return errorText;
    if (query.isFetching) return "Loading models…";
    if (!models) return null;
    return models.length === 0
      ? `${who} lists no models.`
      : `${who} lists ${countModels(models.length)}.`;
  }

  const refresh = () => {
    onRelease?.();
    void query.refetch();
  };

  return (
    <Field
      label={label}
      htmlFor={id}
      problem={warning}
      help={describeStatus()}
      trailing={
        server && (
          <Button
            variant="ghost"
            size="sm"
            className="-my-1 h-6 px-1.5"
            aria-label="Refresh models"
            disabled={query.isFetching}
            onClick={refresh}
          >
            <RotateCw
              size={12}
              aria-hidden="true"
              className={cn(query.isFetching && "motion-safe:animate-spin")}
            />
            Refresh
          </Button>
        )
      }
    >
      <PickerButton
        id={id}
        aria-haspopup="dialog"
        {...problemProps(id, warning)}
        onClick={() => {
          onRelease?.();
          setOpen(true);
        }}
      >
        {model || <span className="text-ink-3">Choose a model</span>}
      </PickerButton>
      <ModelDialog
        open={open}
        onClose={() => setOpen(false)}
        who={who}
        provider={provider}
        feature={feature}
        isReady={server !== null}
        isLoading={server !== null && query.isFetching}
        error={errorText}
        onRefresh={refresh}
        models={models}
        fallback={fallback}
        model={model}
        isMissing={isMissing}
        onChoose={(next) => {
          onChange(next);
          setOpen(false);
        }}
      />
    </Field>
  );
}

interface ModelDialogProps {
  open: boolean;
  onClose: () => void;
  who: string;
  provider: Provider;
  feature: Feature;
  isReady: boolean;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
  models: readonly ListedModel[] | undefined;
  fallback: readonly string[];
  model: string;
  isMissing: boolean;
  onChoose: (model: string) => void;
}

function ModelDialog({ open, ...props }: Readonly<ModelDialogProps>) {
  const titleId = useId();
  return (
    <Dialog
      open={open}
      onClose={props.onClose}
      labelledBy={titleId}
      className="mx-4 flex h-[min(460px,calc(100vh-32px))] w-[440px] flex-col"
    >
      <div className="flex shrink-0 items-center gap-1 px-4 pt-3.5 pb-2.5">
        <h2 id={titleId} className="mr-auto text-[15px] font-semibold leading-snug text-ink">
          Choose a model
        </h2>
        {props.isReady && (
          <IconButton
            label="Refresh models"
            icon={
              <RotateCw size={14} className={cn(props.isLoading && "motion-safe:animate-spin")} />
            }
            disabled={props.isLoading}
            onClick={props.onRefresh}
          />
        )}
        <IconButton
          label="Close"
          icon={<X size={16} />}
          onClick={props.onClose}
          className="-mr-1.5"
        />
      </div>
      <ModelSearch {...props} />
    </Dialog>
  );
}

const byName = new Intl.Collator("en", { numeric: true });

function ModelSearch({
  who,
  provider,
  feature,
  isReady,
  isLoading,
  error,
  models,
  fallback,
  model,
  isMissing,
  onChoose,
}: Readonly<Omit<ModelDialogProps, "open" | "onClose" | "onRefresh">>) {
  const [query, setQuery] = useState("");
  const [showsAll, setShowsAll] = useState(false);
  // Typing stays quick however long the list is
  const search = useDeferredValue(query).trim();

  const suitable = models?.filter((m) => m.features.includes(feature)).length ?? 0;
  const total = models?.length ?? 0;
  const isFiltered = !showsAll && suitable > 0 && suitable < total;
  const usesFallback = models === undefined && !isLoading;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `onChoose` always does the same
  const { options, matchCount } = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/);
    const matches = (id: string) => words.every((word) => id.toLowerCase().includes(word));

    const current = models ? (findListed(models, model)?.id ?? model) : model;
    const listed = models
      ? [...models].sort((a, b) => byName.compare(a.id, b.id))
      : (usesFallback ? fallback : []).map((id) => ({ id, features: [feature] }));
    const others = listed.filter(({ id }) => id !== current && matches(id));
    const shown = isFiltered ? others.filter((m) => m.features.includes(feature)) : others;
    const showsCurrent = current !== "" && matches(current);

    const result: SearchOption[] = [];
    if (showsCurrent) {
      result.push({
        id: `model ${current}`,
        // Keeps the saved spelling: choosing it again changes nothing
        onChoose: () => onChoose(model),
        content: (
          <>
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {current}
              {isMissing && <span className="block text-label text-warning-ink">{NOT_LISTED}</span>}
            </span>
            <span className="flex shrink-0 items-center gap-1 text-label text-ink-2">
              <Check size={13} aria-hidden="true" />
              In use
            </span>
          </>
        ),
      });
    }
    for (const [index, { id }] of shown.entries()) {
      result.push({
        id: `model ${id}`,
        separated: showsCurrent && index === 0,
        onChoose: () => onChoose(id),
        content: <span className="min-w-0 [overflow-wrap:anywhere]">{id}</span>,
      });
    }

    const isOffered = search === current || shown.some((m) => m.id === search);
    const actions: Omit<SearchOption, "separated">[] = [];
    if (search !== "" && !isOffered) {
      actions.push({
        id: "use typed",
        onChoose: () => onChoose(search),
        content: (
          <span className="min-w-0 font-medium [overflow-wrap:anywhere]">
            Use &ldquo;{search}&rdquo;
          </span>
        ),
      });
    }
    const hidden = others.length - shown.length;
    if (hidden > 0) {
      actions.push({
        id: "show all",
        onChoose: () => setShowsAll(true),
        content: (
          <span className="font-medium">
            {search === ""
              ? `Show all ${countModels(listed.length)}`
              : `Show ${hidden} more ${hidden === 1 ? "match" : "matches"} of other kinds`}
          </span>
        ),
      });
    }
    if (showsAll && suitable > 0 && suitable < total) {
      actions.push({
        id: "show suitable",
        onChoose: () => setShowsAll(false),
        content: <span className="font-medium">Show only {MODEL_KIND[feature]}</span>,
      });
    }
    result.push(...actions.map((action, index) => ({ ...action, separated: index === 0 })));
    return { options: result, matchCount: shown.length + (showsCurrent ? 1 : 0) };
  }, [
    search,
    models,
    usesFallback,
    fallback,
    model,
    isMissing,
    isFiltered,
    showsAll,
    feature,
    suitable,
    total,
  ]);

  function describeList(): string {
    const byHand = "You can also type any model name.";
    if (!isReady) {
      return provider === "custom"
        ? `Set up the endpoint URL to see its models. ${byHand}`
        : `This short built-in list may be out of date. Add an API key to see what ${who} offers. ${byHand}`;
    }
    if (isLoading && !models) return "Loading models…";
    if (error) {
      if (models) return `${error} These are the models from before.`;
      return fallback.length > 0
        ? `${error} This short built-in list may be out of date. ${byHand}`
        : `${error} ${byHand}`;
    }
    if (total === 0) return `${who} lists no models. ${byHand}`;
    if (suitable === 0) {
      return `None of these look like ${MODEL_KIND[feature]}, so all of them are shown.`;
    }
    return isFiltered
      ? `Showing models that look like ${MODEL_KIND[feature]}, going by their names. The others are at the end of the list.`
      : byHand;
  }

  return (
    <SearchList
      label="Search models or type a name"
      listLabel="Models"
      placeholder="Search or type a model name"
      query={query}
      onQueryChange={setQuery}
      options={options}
      note={
        <p aria-live="polite" className="mt-2 text-label text-ink-3">
          {describeList()}
        </p>
      }
      empty={
        search !== "" &&
        matchCount === 0 && (
          <p className="px-2.5 pt-2.5 pb-3 text-body text-ink-3 [overflow-wrap:anywhere]">
            No model here matches &ldquo;{search}&rdquo;.
          </p>
        )
      }
    />
  );
}
