import { Outlet, createRootRoute, createRoute } from "@tanstack/react-router";
import { AppLayout } from "./components/AppLayout";
import { HistoryPage } from "./pages/HistoryPage";
import { NotesPage } from "./pages/NotesPage";
import { RecordingPage } from "./pages/RecordingPage";
import { TranscriptPage } from "./pages/TranscriptPage";

const rootRoute = createRootRoute({
  component: () => (
    <AppLayout>
      <Outlet />
    </AppLayout>
  ),
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: RecordingPage,
});

const transcriptRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/transcript/$id",
  component: TranscriptPage,
});

const historyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/history",
  component: HistoryPage,
});

const notesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/notes",
  component: NotesPage,
});

export const routeTree = rootRoute.addChildren([
  indexRoute,
  transcriptRoute,
  historyRoute,
  notesRoute,
]);
