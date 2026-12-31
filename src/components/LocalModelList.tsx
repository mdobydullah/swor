import { Download, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { useLocalSttModels } from "../hooks/useLocalSttModels";
import { formatMegabytes } from "../lib/formatters";
import { AUTO, getLanguageLabel, hasLanguage, suggestPacks } from "../lib/languages";
import {
  type LocalModel,
  type LocalModelDownloadProgress,
  isLocalSttAvailable,
} from "../services/localSttService";
import { useSettingsStore } from "../stores/settingsStore";
import { AllModelsDialog } from "./AllModelsDialog";
import { Button, IconButton } from "./ui/Button";
import { Callout } from "./ui/Callout";
import { ConfirmDialog } from "./ui/Dialog";
import { SettingsGroup, SettingsRow } from "./ui/SettingsGroup";

/** The size, after the languages if the label doesn't already say exactly those. */
function describeModel({ label, languages, sizeBytes }: LocalModel): string {
  const names = languages.map((code) => getLanguageLabel(code)).join(", ");
  const size = formatMegabytes(sizeBytes);
  return names === label ? size : `${names} · ${size}`;
}

/** After a download: put the languages it brought within reach, if the user wants them. */
function LanguageOffer({ model }: Readonly<{ model: LocalModel }>) {
  const languages = useSettingsStore((s) => s.languages);
  const setLanguages = useSettingsStore((s) => s.setLanguages);
  const [added, setAdded] = useState(false);

  const missing = model.languages.filter((code) => !hasLanguage(languages, code));
  if (added) {
    return (
      <output className="block animate-enter text-label text-ink-3">
        Added to your languages.
      </output>
    );
  }
  if (missing.length === 0) return null;

  const names = new Intl.ListFormat("en-GB").format(missing.map((code) => getLanguageLabel(code)));
  return (
    <div className="flex animate-enter items-center justify-between gap-3">
      <p className="text-label text-ink-2">Dictate in {names} too?</p>
      <Button
        size="sm"
        aria-label={`Add ${names} to your languages`}
        onClick={() => {
          setLanguages([...languages, ...missing.map((code) => ({ code }))]);
          setAdded(true);
        }}
      >
        <Plus size={13} />
        Add to languages
      </Button>
    </div>
  );
}

function DownloadProgress({
  label,
  progress,
}: Readonly<{ label: string; progress: LocalModelDownloadProgress | null }>) {
  const percent =
    progress && progress.totalBytes > 0
      ? Math.min(100, Math.round((progress.downloadedBytes / progress.totalBytes) * 100))
      : 0;

  return (
    <div className="flex items-center gap-3">
      <progress className="sr-only" value={percent} max={100} aria-label={`Downloading ${label}`} />
      <div aria-hidden="true" className="h-1 flex-1 overflow-hidden rounded-full bg-pressed">
        <div
          className="h-full origin-left rounded-full bg-accent transition-transform"
          style={{ transform: `scaleX(${percent / 100})` }}
        />
      </div>
      <span aria-hidden="true" className="w-9 text-right text-label tabular-nums text-ink-2">
        {percent}%
      </span>
    </div>
  );
}

function LocalModelRow({
  model,
  isDownloading,
  isNew,
  isBusy,
  progress,
  onDownload,
  onDelete,
}: Readonly<{
  model: LocalModel;
  isDownloading: boolean;
  /** Downloaded just now. */
  isNew: boolean;
  isBusy: boolean;
  progress: LocalModelDownloadProgress | null;
  onDownload: () => void;
  onDelete: () => void;
}>) {
  return (
    <SettingsRow
      label={model.label}
      help={describeModel(model)}
      below={
        isDownloading ? (
          <DownloadProgress label={model.label} progress={progress} />
        ) : (
          isNew && model.installed && <LanguageOffer model={model} />
        )
      }
    >
      {model.installed ? (
        <>
          <span className="text-label font-medium text-success-ink">Installed</span>
          <IconButton
            tone="danger"
            label={`Delete ${model.label}`}
            icon={<Trash2 size={14} />}
            onClick={onDelete}
            disabled={isBusy}
          />
        </>
      ) : (
        <Button
          size="sm"
          onClick={onDownload}
          disabled={isBusy}
          aria-label={`Download ${model.label}`}
        >
          <Download size={13} />
          {isDownloading ? "Downloading" : "Download"}
        </Button>
      )}
    </SettingsRow>
  );
}

function ModelListBody({
  state,
  onDelete,
}: Readonly<{
  state: ReturnType<typeof useLocalSttModels>;
  onDelete: (model: LocalModel) => void;
}>) {
  const { models, progress, downloadingId, requestedIds, downloadedIds, isBusy, downloadModel } =
    state;
  const [showsAll, setShowsAll] = useState(false);
  const languages = useSettingsStore((s) => s.languages);

  if (models.isPending) {
    return (
      <output aria-label="Loading models" className="block divide-y divide-line">
        {["w-28", "w-32"].map((width) => (
          <div key={width} className="px-3.5 py-2.5">
            <div className="flex min-h-[37px] animate-skeleton flex-col justify-center gap-2.5">
              <div className={`h-2.5 rounded-full bg-pressed ${width}`} />
              <div className="h-2 w-20 rounded-full bg-pressed" />
            </div>
          </div>
        ))}
      </output>
    );
  }

  if (models.isError) {
    return (
      <Callout
        tone="danger"
        className="rounded-[9px] border-0"
        action={
          <Button size="sm" onClick={() => void models.refetch()} disabled={models.isFetching}>
            <RotateCcw size={13} />
            Retry
          </Button>
        }
      >
        {models.error.message}
      </Callout>
    );
  }

  if (models.data.length === 0) {
    return <p className="px-3.5 py-3 text-body text-ink-3">No models available.</p>;
  }

  // Installed first, then what the user's languages still need. The rest is behind "Show all".
  const suggested = suggestPacks(models.data, AUTO, languages);
  const listed = [
    ...models.data.filter((model) => model.installed),
    ...models.data.filter(
      (model) => !model.installed && (suggested.includes(model) || requestedIds.includes(model.id))
    ),
  ];
  const languageCount = new Set(models.data.flatMap((model) => model.languages)).size;

  return (
    <>
      {listed.map((model) => (
        <LocalModelRow
          key={model.id}
          model={model}
          isDownloading={downloadingId === model.id}
          isNew={downloadedIds.includes(model.id)}
          isBusy={isBusy}
          progress={progress?.id === model.id ? progress : null}
          onDownload={() => downloadModel(model.id)}
          onDelete={() => onDelete(model)}
        />
      ))}
      <SettingsRow
        label="More languages"
        help={`${models.data.length} models for ${languageCount} languages`}
      >
        <Button size="sm" onClick={() => setShowsAll(true)}>
          Show all languages
        </Button>
      </SettingsRow>
      <AllModelsDialog
        open={showsAll}
        models={models.data}
        downloadingId={downloadingId}
        isBusy={isBusy}
        onDownload={(id) => {
          setShowsAll(false);
          downloadModel(id);
        }}
        onClose={() => setShowsAll(false)}
      />
    </>
  );
}

/** Download/delete list for the on-device transcription models. */
export function LocalModelList() {
  const state = useLocalSttModels();
  const [deleteTarget, setDeleteTarget] = useState<LocalModel | null>(null);

  if (!isLocalSttAvailable()) {
    return <Callout tone="info">On-device transcription works in the desktop app only.</Callout>;
  }

  return (
    <div className="space-y-2.5">
      <SettingsGroup
        title="Models"
        description="Audio never leaves this device. The first download also fetches about 6 MB of shared files."
      >
        <ModelListBody state={state} onDelete={setDeleteTarget} />
      </SettingsGroup>
      {state.actionError && <Callout tone="danger">{state.actionError.message}</Callout>}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete model?"
        confirmLabel="Delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) state.deleteModel(deleteTarget.id);
          setDeleteTarget(null);
        }}
      >
        {deleteTarget?.label} will be removed from this device. You can download it again later.
      </ConfirmDialog>
    </div>
  );
}
