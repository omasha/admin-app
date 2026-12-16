// Cycles: the portal's one list of cycles, each from just after one event to just before the next,
// named by the year of the event it leads up to (surveyjs/BMPFORMS_PLAN.md). Staff admins create,
// change and delete them; forms admins see the list only (the API refuses them anyway).

import { useParams } from "react-router";
import { useCan } from "@refinedev/core";
import { Badge, SimpleGrid, Text, TextInput } from "@mantine/core";
import type { PortalCycleIn, PortalCycleOut } from "../api/generated/types.gen";
import { FormPage } from "../components/FormPage";
import { ResourceList } from "../components/ResourceList";
import { useResourceForm } from "../components/useResourceForm";
import { CycleWarning } from "./bmpforms/CycleWarning";

const RESOURCE = "cycles";

export function CycleList() {
  const { data: canChange } = useCan({ resource: RESOURCE, action: "edit" });
  const staff = canChange?.can === true;
  return (
    <>
      <CycleWarning />
      <ResourceList<PortalCycleOut>
        resource={RESOURCE}
        title="Cycles"
        description={<>
          One list for the whole portal. Dates are days in Pacific time, both included; cycles can't overlap.
          Between cycles every BMP form is closed. {staff ? "" : "Only staff admins can change cycles."}
        </>}
        searchPlaceholder="Name"
        rowLabel={(c) => `the ${c.name} cycle`}
        addLabel={staff ? "Add cycle" : null}
        deleteLabel={staff ? "Delete" : null}
        rowLink={staff ? undefined : null}
        columns={[
          { key: "name", label: "Name", sortable: true },
          { key: "starts_on", label: "First day", sortable: true },
          { key: "ends_on", label: "Last day", sortable: true },
          { key: "is_current", label: "", render: (c) => c.is_current ? <Badge color="bmpGreen">Current</Badge> : null },
          { key: "answers", label: "BMP Forms answers" },
        ]}
      />
    </>
  );
}

type Values = { name: string; starts_on: string; ends_on: string };

export function CycleForm({ action }: { action: "create" | "edit" }) {
  const { id } = useParams();
  const { form, onSubmit, loading, saving, loadError } = useResourceForm<Values, PortalCycleOut>({
    resource: RESOURCE, action, id,
    initialValues: { name: "", starts_on: "", ends_on: "" },
    fromRecord: (c) => ({ name: c.name, starts_on: c.starts_on, ends_on: c.ends_on }),
    toPayload: (v): PortalCycleIn => v,
  });
  return (
    <FormPage title={action === "create" ? "Add cycle" : "Edit cycle"} backTo={`/${RESOURCE}`} backLabel="Cycles"
              onSubmit={onSubmit} loading={loading} saving={saving} loadError={loadError}>
      <TextInput label="Name" required description='The year of the event it leads up to, e.g. "2027"'
                 {...form.getInputProps("name")} />
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput type="date" label="First day" required description="Usually just after the event"
                   {...form.getInputProps("starts_on")} />
        <TextInput type="date" label="Last day" required description="Usually just before the next event"
                   {...form.getInputProps("ends_on")} />
      </SimpleGrid>
      <Text size="xs" c="dimmed">
        New dates must still include every answer already sent in this cycle, and every BMP form's open and close dates in it.
      </Text>
    </FormPage>
  );
}
