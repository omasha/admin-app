// The BMP Forms builder: SurveyJS Survey Creator, moved from surveyjs/bmp-forms-app
// (FormBuilder.tsx) onto admin-app's API client and Okta login (surveyjs/BMPFORMS_PLAN.md, step 5).
//
// Every change is saved as it's made (one save at a time, in order). While the form is open for
// answers it opens read-only with the reason; if it opens for answers while someone has it here,
// their next save is refused (409 form_locked) and the page switches to read-only. The Preview tab
// tries the form out; the Salesforce tab says where answers go in Salesforce (SalesforceTab.tsx);
// History and Clone are in the bar.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams } from "react-router";
import { Alert, Anchor, Button, Group, List, Loader, Stack, Text, TextInput } from "@mantine/core";
import { Serializer, setLicenseKey } from "survey-core";
import { lintSurvey, type ILintFinding } from "survey-core/linter";
import { SurveyCreator, SurveyCreatorComponent } from "survey-creator-react";
import { ReactElementFactory } from "survey-react-ui";
import "survey-core/survey-core.css";
import "survey-creator-core/survey-creator-core.css";
import "./builder.css";

import { bmpforms, isLocked } from "../../api/bmpforms";
import type { BmpFormOut } from "../../api/generated/types.gen";
import { env } from "../../config/env";
import { SIDEBAR_NOTES_ID } from "../../components/Layout";
import { exportFileName } from "./exportName";
import { LockBadge } from "./list";
import { SalesforceTab } from "./SalesforceTab";
import { PROPERTY as SALESFORCE_PROPERTY } from "./salesforceMapping";

if (env.surveyjsLicenseKey) setLicenseKey(env.surveyjsLicenseKey);

// No Themes tab: every form takes the portal's look (portal-client-v2 bmpFormTheme.ts).

// The server-made Status ID (portal-api-v2 bmpforms/response_ids.py): kept in the form's JSON,
// removed from the copy respondents load, shown only with the answers. Survey settings > Response ID.
if (!Serializer.findProperty("survey", "statusIdTemplate")) {
  Serializer.addProperty("survey", {
    name: "statusIdTemplate",
    displayName: "Response ID template",
    category: "Response ID",
    visibleIndex: 0,
  });
}

// "Fill from profile": a question can be filled in from the person's profile. The portal shows the
// value, and the server sets it again from the profile on every send (bmpforms/profile_fill.py).
// Its choices come from the API (GET /v1/admin/bmpforms/profile-fields), loaded once.
const profileChoices: { value: string; text: string }[] = [];
if (!Serializer.findProperty("question", "bmpProfileField")) {
  Serializer.addProperty("question", {
    name: "bmpProfileField",
    displayName: "Fill from profile",
    category: "Profile",
    visibleIndex: 0,
    choices: () => [{ value: "", text: "No" }, ...profileChoices],
  });
}
// The Salesforce mapping (portal-api-v2 bmpforms/salesforce_map.py): kept in the form's JSON, edited
// only on the Salesforce tab, never shown to respondents.
if (!Serializer.findProperty("survey", SALESFORCE_PROPERTY)) {
  Serializer.addProperty("survey", { name: SALESFORCE_PROPERTY, visible: false });
}
ReactElementFactory.Instance.registerElement(
  "svc-tab-salesforce",
  (props: { creator: SurveyCreator }) => <SalesforceTab creator={props.creator} />,
);

let profileChoicesLoaded: Promise<void> | null = null;
function loadProfileChoices() {
  profileChoicesLoaded ??= bmpforms.profileFields().then(
    (fields) => { profileChoices.splice(0, profileChoices.length, ...fields.map((f) => ({ value: f.value, text: f.label }))); },
    () => { profileChoicesLoaded = null; },
  );
  return profileChoicesLoaded;
}

type SaveState = "saved" | "saving" | "error";
type Json = Record<string, unknown>;

export function BmpFormBuilder() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const [form, setForm] = useState<BmpFormOut | null>(null);
  const [loadError, setLoadError] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState("");
  const [findings, setFindings] = useState<ILintFinding[]>([]);
  const [name, setName] = useState("");
  const [cloning, setCloning] = useState(false);
  // Made once: a new one would throw away what's being edited.
  const [creator] = useState(
    () => {
      const c = new SurveyCreator({ autoSaveEnabled: true, showThemeTab: false, showTranslationTab: false });
      c.addTab({
        name: "salesforce",
        title: "Salesforce",
        iconName: "icon-config",
        componentName: "svc-tab-salesforce",
        plugin: { model: undefined as never, activate: () => {}, deactivate: () => true },
      });
      return c;
    },
  );
  const saveChain = useRef<Promise<unknown>>(Promise.resolve());
  const locked = !!form?.locked;
  // Without a licence key, Survey Creator shows a SurveyJS notice across the bottom of the builder.
  // It's shown in small print at the foot of the menu instead (builder.css hides the original).
  const [notes, setNotes] = useState<HTMLElement | null>(null);
  useEffect(() => setNotes(document.getElementById(SIDEBAR_NOTES_ID)), []);

  useEffect(() => {
    // JSON Editor tab, Download: name the file after the form and the time, not "survey.json".
    const json = creator.getPlugin("json", true) as unknown as { exportToFile(fileName: string): void } | undefined;
    const download = creator.toolbarItems.find((item) => item.id === "svc-json-export");
    if (json && download) download.action = () => json.exportToFile(exportFileName(creator.survey.title));
  }, [creator]);

  useEffect(() => {
    loadProfileChoices();
    bmpforms.get(id).then((f) => {
      creator.JSON = f.definition;
      creator.readOnly = !!f.locked;
      setForm(f);
      setName(f.title);
      setFindings(lintSurvey(f.definition).findings);
    }, (e: Error) => setLoadError(e.message));
  }, [id, creator]);

  useEffect(() => {
    // Saves run one at a time, in order, so an older save never lands after a newer one.
    const enqueue = (save: () => Promise<BmpFormOut>, done: (ok: boolean) => void) => {
      setSaveState("saving");
      saveChain.current = saveChain.current.then(() => save().then(
        (f) => { setForm(f); setSaveState("saved"); done(true); },
        async (e: Error) => {
          done(false);
          if (isLocked(e)) { // it opened for answers meanwhile: show why, stop editing
            creator.readOnly = true;
            setForm(await bmpforms.get(id).catch(() => null));
            setSaveState("saved");
            setSaveError("");
            return;
          }
          setSaveError(e.message);
          setSaveState("error");
        },
      ));
    };
    creator.saveSurveyFunc = (saveNo: number, callback: (no: number, ok: boolean) => void) => {
      const definition = creator.JSON as Json;
      setFindings(lintSurvey(definition).findings);
      enqueue(() => bmpforms.saveDefinition(id, definition), (ok) => callback(saveNo, ok));
    };
    // Images added in the designer are kept by the API.
    const onUpload = (_: unknown, options: { files: File[]; callback: (status: string, url?: string) => void }) => {
      bmpforms.uploadImage(id, options.files[0]).then(
        (f) => options.callback("success", f.url),
        (e: Error) => { setSaveError(e.message); setSaveState("error"); options.callback("error"); },
      );
    };
    creator.onUploadFile.add(onUpload);
    return () => creator.onUploadFile.remove(onUpload);
  }, [creator, id]);

  function rename() {
    const title = name.trim();
    if (!form || !title || title === form.title) return setName(form?.title ?? "");
    setSaveState("saving");
    saveChain.current = saveChain.current.then(() => bmpforms.rename(id, title).then(
      (f) => { setForm(f); setName(f.title); setSaveState("saved"); },
      (e: Error) => { setName(form?.title ?? ""); setSaveError(e.message); setSaveState("error"); },
    ));
  }

  async function clone() {
    setCloning(true);
    try {
      navigate(`/bmpforms/edit/${(await bmpforms.clone(id)).id}`);
    } catch (e) {
      setSaveError((e as Error).message);
      setSaveState("error");
    } finally {
      setCloning(false);
    }
  }

  if (loadError) return <Alert color="bmpRed" title="Couldn't load this form">{loadError}</Alert>;

  const errors = findings.filter((f) => f.severity === "error").length;
  const warnings = findings.filter((f) => f.severity === "warning").length;
  return (
    <Stack gap="xs" h="calc(100dvh - 56px - 2 * var(--mantine-spacing-lg))">
      <Group justify="space-between" wrap="nowrap">
        <Group gap="sm" wrap="nowrap">
          <Anchor component={Link} to="/bmpforms" size="sm">← BMP Forms</Anchor>
          {form ? (
            <TextInput aria-label="Form name" value={name} disabled={locked} w={320} fw={700}
                       onChange={(e) => setName(e.currentTarget.value)} onBlur={rename}
                       onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
          ) : <Loader size="sm" />}
          {form && <LockBadge form={form} />}
          <Text size="sm" c={saveState === "error" ? "bmpRed" : "dimmed"} aria-live="polite">
            {locked ? "Read-only" : saveState === "saving" ? "Saving…"
              : saveState === "error" ? `Not saved: ${saveError || "check your connection"}` : "All changes saved"}
          </Text>
        </Group>
        {form && (
          <Group gap="xs" wrap="nowrap">
            <Button size="xs" variant="default" component={Link} to={`/bmpforms/history/${id}`}>History</Button>
            <Button size="xs" variant={locked ? "filled" : "default"} loading={cloning} onClick={clone}>Clone</Button>
          </Group>
        )}
      </Group>

      {form?.locked && (
        <Alert color="bmpOrange" title="This form is open for answers">
          {form.locked.detail} You can still look through it and try it in the Preview tab.
        </Alert>
      )}
      {form && form.entries.length === 0 && (
        <Text size="sm" c="dimmed">
          Not in the portal yet: add it on the <Anchor component={Link} to="/embedded-forms/create" size="sm">Embedded forms</Anchor> screen
          with the source “BMP Forms”.
        </Text>
      )}
      {findings.length > 0 && (
        <details>
          <summary><Text span size="sm" c={errors ? "bmpRed" : "dimmed"}>Form check: {errors} errors, {warnings} warnings</Text></summary>
          <List size="sm">
            {findings.map((f, i) => (
              <List.Item key={i}><b>{f.severity}</b> {f.elementName ? <code>{f.elementName}</code> : null} {f.message}</List.Item>
            ))}
          </List>
        </details>
      )}

      <div className="bmp-builder" style={{ flex: 1, minHeight: 500 }} data-testid="survey-creator">
        <SurveyCreatorComponent creator={creator} />
      </div>
      {notes && creator.showLicenseBanner && createPortal(
        // The text and its link are SurveyJS's own (creator.licenseText), as the builder would show them.
        <Text size="xs" c="dimmed" p="xs" lh={1.3} className="bmp-licence-note"
              dangerouslySetInnerHTML={{ __html: creator.licenseText }} />,
        notes,
      )}
    </Stack>
  );
}
