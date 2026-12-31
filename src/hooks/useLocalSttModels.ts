import {
  skipToken,
  useIsMutating,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  type LocalModelDownloadProgress,
  deleteLocalModel,
  downloadLocalModel,
  isLocalSttAvailable,
  listLocalModels,
} from "../services/localSttService";

const ROOT_KEY = ["local-stt"] as const;
const MODELS_KEY = [...ROOT_KEY, "models"] as const;
const PROGRESS_KEY = [...ROOT_KEY, "progress"] as const;
const DOWNLOAD_KEY = [...ROOT_KEY, "download"] as const;
const DELETE_KEY = [...ROOT_KEY, "delete"] as const;

/** The on-device models. `data` stays undefined outside the desktop app. */
export function useLocalModels({ enabled = true } = {}) {
  return useQuery({
    queryKey: MODELS_KEY,
    queryFn: listLocalModels,
    enabled: enabled && isLocalSttAvailable(),
    networkMode: "always",
    // A failure of a local command won't fix itself
    retry: false,
  });
}

/** The model downloading right now, wherever that was started. */
export function useDownloadingModelId(): string | null {
  const downloadingIds = useMutationState({
    filters: { mutationKey: DOWNLOAD_KEY, status: "pending" },
    select: (mutation) => mutation.state.variables,
  });
  return downloadingIds.find((id) => typeof id === "string") ?? null;
}

/**
 * On-device model list plus download/delete actions.
 *
 * Download state lives in the query client rather than in the component, so
 * closing Settings mid-download and reopening it still shows progress and errors.
 * `networkMode: "always"` keeps the local commands working while offline.
 */
export function useLocalSttModels() {
  const queryClient = useQueryClient();
  const refreshModels = () => queryClient.invalidateQueries({ queryKey: MODELS_KEY });

  const models = useLocalModels();

  const { data: progress } = useQuery<LocalModelDownloadProgress | null>({
    queryKey: PROGRESS_KEY,
    queryFn: skipToken,
  });

  const download = useMutation({
    mutationKey: DOWNLOAD_KEY,
    networkMode: "always",
    mutationFn: (id: string) =>
      downloadLocalModel(id, (next) => queryClient.setQueryData(PROGRESS_KEY, next)),
    onMutate: () => {
      queryClient.setQueryData(PROGRESS_KEY, null);
    },
    onSettled: refreshModels,
  });

  const remove = useMutation({
    mutationKey: DELETE_KEY,
    networkMode: "always",
    mutationFn: deleteLocalModel,
    onSettled: refreshModels,
  });

  const downloadingId = useDownloadingModelId();

  // Forgotten a few minutes after Settings closes, like any finished mutation
  const requestedIds = useMutationState({
    filters: { mutationKey: DOWNLOAD_KEY },
    select: (mutation) => mutation.state.variables,
  });
  const downloadedIds = useMutationState({
    filters: { mutationKey: DOWNLOAD_KEY, status: "success" },
    select: (mutation) => mutation.state.variables,
  });

  const lastAction = useMutationState({
    filters: { mutationKey: ROOT_KEY },
    select: (mutation) => mutation.state,
  }).at(-1);

  const isBusy = useIsMutating({ mutationKey: ROOT_KEY }) > 0;

  return {
    models,
    progress: progress ?? null,
    downloadingId,
    /** Models the user just chose to download, whether or not that worked. */
    requestedIds: requestedIds.filter((id) => typeof id === "string"),
    /** Models downloaded just now. */
    downloadedIds: downloadedIds.filter((id) => typeof id === "string"),
    isBusy,
    actionError: lastAction?.error ?? null,
    downloadModel: (id: string) => download.mutate(id),
    deleteModel: (id: string) => remove.mutate(id),
  };
}
