// The admin app: Refine (data, login, permissions) + Mantine 8 screens + react-router.

import { lazy, Suspense } from "react";
import { BrowserRouter, Outlet, Route, Routes } from "react-router";
import { Authenticated, CanAccess, Refine, type NotificationProvider } from "@refinedev/core";
import routerProvider, { UnsavedChangesNotifier } from "@refinedev/react-router";
import { Loader } from "@mantine/core";
import { notifications } from "@mantine/notifications";

import { dataProvider } from "./api/dataProvider";
import { accessControlProvider, authProvider } from "./auth/providers";
import { Layout } from "./components/Layout";
import { NotFound } from "./components/NotFound";
import { LoginCallback, LoginPage, NoAccess, StartPage } from "./pages/auth";
import { ArrangeBlocks } from "./pages/arrangeBlocks";
import { BmpFormList } from "./pages/bmpforms/list";
import { SubmissionList } from "./pages/bmpforms/submissions";
import { CycleForm, CycleList } from "./pages/cycles";
import { ContentBlockForm, ContentBlockList } from "./pages/contentBlocks";
import { EmbeddedFormForm, EmbeddedFormList } from "./pages/embeddedForms";
import { FlaggedAccountList } from "./pages/flaggedAccounts";
import { GrantCreate, GrantList } from "./pages/grants";
import { ServiceClientForm, ServiceClientList } from "./pages/serviceClients";
import { OutboxList } from "./pages/outbox";
import { StatsPage } from "./pages/stats";
import { UserEdit, UserList, UserPassword, UserShow } from "./pages/users";
import { WidgetForm, WidgetList } from "./pages/widgets";

// The pages with SurveyJS in them load only when opened: the builder is several megabytes.
const BmpFormBuilder = lazy(() => import("./pages/bmpforms/builder").then((m) => ({ default: m.BmpFormBuilder })));
const BmpFormHistory = lazy(() => import("./pages/bmpforms/history").then((m) => ({ default: m.BmpFormHistory })));
const SubmissionShow = lazy(() => import("./pages/bmpforms/submissions-show").then((m) => ({ default: m.SubmissionShow })));

// Refine's success/error messages, shown as Mantine notifications.
const notificationProvider: NotificationProvider = {
  open: ({ key, message, description, type }) => {
    notifications.show({
      id: key, title: message, message: description ?? "",
      color: type === "error" ? "bmpRed" : "bmpGreen",
    });
  },
  close: (key) => notifications.hide(key),
};

// The content resources: list, create and edit pages each.
const resourceDefs = [
  { name: "content-blocks", List: ContentBlockList, Form: ContentBlockForm },
  { name: "widgets", List: WidgetList, Form: WidgetForm },
  { name: "embedded-forms", List: EmbeddedFormList, Form: EmbeddedFormForm },
  { name: "service-clients", List: ServiceClientList, Form: ServiceClientForm },
];

function Guarded({ resource, action }: { resource: string; action: string }) {
  return (
    <CanAccess resource={resource} action={action} fallback={<NoAccess />}>
      <Outlet />
    </CanAccess>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Refine
        dataProvider={dataProvider}
        authProvider={authProvider}
        accessControlProvider={accessControlProvider}
        notificationProvider={notificationProvider}
        routerProvider={routerProvider}
        resources={[
          ...resourceDefs.map(({ name }) => ({
            name, list: `/${name}`, create: `/${name}/create`, edit: `/${name}/edit/:id`,
          })),
          { name: "users", list: "/users", show: "/users/show/:id", edit: "/users/edit/:id" },
          { name: "user-profiles" },
          { name: "grants", list: "/grants", create: "/grants/create" },
          { name: "flagged-accounts", list: "/flagged-accounts" },
          { name: "stats", list: "/stats" },
          { name: "outbox", list: "/outbox" },
          { name: "bmpforms", list: "/bmpforms", edit: "/bmpforms/edit/:id" },
          { name: "bmpforms-responses", list: "/bmpforms-responses", show: "/bmpforms-responses/show/:id" },
          { name: "cycles", list: "/cycles", create: "/cycles/create", edit: "/cycles/edit/:id" },
        ]}
        options={{ syncWithLocation: true, warnWhenUnsavedChanges: true, disableTelemetry: true }}
      >
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/login/callback" element={<LoginCallback />} />
          <Route element={<Authenticated key="app" redirectOnFail="/login"><Layout /></Authenticated>}>
            <Route index element={<StartPage />} />
            {resourceDefs.map(({ name, List, Form }) => (
              <Route key={name} path={`/${name}`}>
                <Route element={<Guarded resource={name} action="list" />}>
                  <Route index element={<List />} />
                </Route>
                <Route element={<Guarded resource={name} action="create" />}>
                  <Route path="create" element={<Form action="create" />} />
                </Route>
                <Route element={<Guarded resource={name} action="edit" />}>
                  <Route path="edit/:id" element={<Form action="edit" />} />
                </Route>
              </Route>
            ))}
            <Route path="/content-blocks/arrange" element={<Guarded resource="content-blocks" action="edit" />}>
              <Route index element={<ArrangeBlocks />} />
            </Route>
            <Route path="/users">
              <Route element={<Guarded resource="users" action="list" />}>
                <Route index element={<UserList />} />
              </Route>
              <Route element={<Guarded resource="users" action="show" />}>
                <Route path="show/:id" element={<UserShow />} />
              </Route>
              <Route element={<Guarded resource="users" action="edit" />}>
                <Route path="edit/:id" element={<UserEdit />} />
              </Route>
              <Route element={<Guarded resource="users" action="edit" />}>
                <Route path="password/:id" element={<UserPassword />} />
              </Route>
            </Route>
            <Route path="/grants">
              <Route element={<Guarded resource="grants" action="list" />}>
                <Route index element={<GrantList />} />
              </Route>
              <Route element={<Guarded resource="grants" action="create" />}>
                <Route path="create" element={<GrantCreate />} />
              </Route>
            </Route>
            <Route path="/flagged-accounts" element={<Guarded resource="flagged-accounts" action="list" />}>
              <Route index element={<FlaggedAccountList />} />
            </Route>
            <Route path="/outbox" element={<Guarded resource="outbox" action="list" />}>
              <Route index element={<OutboxList />} />
            </Route>
            <Route path="/bmpforms" element={<Guarded resource="bmpforms" action="list" />}>
              <Route index element={<BmpFormList />} />
              <Route path="edit/:id" element={<Suspense fallback={<Loader />}><BmpFormBuilder /></Suspense>} />
              <Route path="history/:id" element={<Suspense fallback={<Loader />}><BmpFormHistory /></Suspense>} />
            </Route>
            <Route path="/bmpforms-responses" element={<Guarded resource="bmpforms-responses" action="list" />}>
              <Route index element={<SubmissionList />} />
              <Route path="show/:id" element={<Suspense fallback={<Loader />}><SubmissionShow /></Suspense>} />
            </Route>
            <Route path="/cycles">
              <Route element={<Guarded resource="cycles" action="list" />}>
                <Route index element={<CycleList />} />
              </Route>
              <Route element={<Guarded resource="cycles" action="create" />}>
                <Route path="create" element={<CycleForm action="create" />} />
              </Route>
              <Route element={<Guarded resource="cycles" action="edit" />}>
                <Route path="edit/:id" element={<CycleForm action="edit" />} />
              </Route>
            </Route>
            <Route path="/stats" element={<Guarded resource="stats" action="list" />}>
              <Route index element={<StatsPage />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
        <UnsavedChangesNotifier />
      </Refine>
    </BrowserRouter>
  );
}
