import { NavLink as RouterNavLink, Outlet, useLocation } from "react-router";
import { CanAccess, useGetIdentity, useLogout } from "@refinedev/core";
import { AppShell, Badge, Box, Button, Group, NavLink, Stack, Text, Title } from "@mantine/core";

import { useOutboxSummary } from "../api/outbox";
import { ErrorBoundary } from "./ErrorBoundary";

type Identity ={ name: string; email: string };

/** A place at the foot of the menu where a page can put a small note (createPortal into it), e.g.
 *  the BMP Forms builder's SurveyJS licence notice. */
export const SIDEBAR_NOTES_ID = "sidebar-notes";

// The menu, in order. Each shows only to people allowed to list it; "/" opens the first one
// the person may use (pages/auth.tsx, StartPage).
export const sections = [
  { resource: "content-blocks", label: "Content blocks" },
  { resource: "widgets", label: "Widgets" },
  { resource: "embedded-forms", label: "Embedded forms" },
  { resource: "bmpforms", label: "BMP Forms" },
  { resource: "bmpforms-responses", label: "Submissions" },
  { resource: "cycles", label: "Cycles" },
  { resource: "users", label: "People" },
  { resource: "grants", label: "Permissions" },
  { resource: "service-clients", label: "Systems with access" },
  { resource: "outbox", label: "Failed syncs" },
  { resource: "stats", label: "Statistics" },
];

/** The "Failed syncs" menu item, with a red count when something needs attention. Only mounted for
 *  people allowed to see the screen, so only they ask the API for the count. */
function FailedSyncsLink({ label }: { label: string }) {
  const { data } = useOutboxSummary();
  const failed = data?.failed ?? 0;
  return (
    <NavLink component={RouterNavLink} to="/outbox" label={label}
             rightSection={failed > 0 ? <Badge color="bmpRed" size="sm" aria-label={`${failed} failed`}>{failed}</Badge> : null} />
  );
}

export function Layout() {
  const { data: identity } = useGetIdentity<Identity>();
  const { mutate: logout } = useLogout();
  const { pathname } = useLocation();
  return (
    <AppShell header={{ height: 56 }} navbar={{ width: 220, breakpoint: "sm" }} padding="lg">
      <AppShell.Header px="md">
        <Group h="100%" justify="space-between">
          <Group gap="xs">
            <Title order={4}>Burner Profiles Admin</Title>
            <Badge variant="light" color="bmpOrange">prototype</Badge>
          </Group>
          <Group gap="sm">
            <Text size="sm">{identity?.name}</Text>
            <Button size="xs" variant="default" onClick={() => logout()}>Log out</Button>
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="xs">
        <Stack gap={2}>
          {sections.map((s) => (
            <CanAccess key={s.resource} resource={s.resource} action="list">
              {s.resource === "outbox" ? <FailedSyncsLink label={s.label} />
                : <NavLink component={RouterNavLink} to={`/${s.resource}`} label={s.label} />}
            </CanAccess>
          ))}
        </Stack>
        <Box id={SIDEBAR_NOTES_ID} mt="auto" />
      </AppShell.Navbar>
      <AppShell.Main>
        {/* Keyed by path: a crash on one page clears when the person navigates elsewhere. */}
        <ErrorBoundary resetKey={pathname}>
          <Outlet />
        </ErrorBoundary>
      </AppShell.Main>
    </AppShell>
  );
}
