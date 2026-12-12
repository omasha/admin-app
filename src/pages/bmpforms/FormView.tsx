// A form shown read-only with the SurveyJS form library: a saved version in History, or an
// answer exactly as the person saw the form (Submissions).
//
// Respondents' uploads need a login to open (portal-api-v2 GET /v1/bmpforms/files/{id}), which an
// <img> or a plain link can't send. So files are fetched here with the login and handed to the form.
//
// A file's address is part of the answer, so the person who sent it chose it. The login is sent only
// to exactly our API's file addresses, never followed through a redirect, and any other address is
// not loaded at all (it could be someone else's server, or a tracking image).

import { useMemo } from "react";
import { Model, type ITheme } from "survey-core";
import { Survey } from "survey-react-ui";
import "survey-core/survey-core.css";
import { getAccessToken } from "../../auth/okta";
import { env } from "../../config/env";

type Json = Record<string, unknown>;

const FILE_PATH = /^\/v1\/bmpforms\/files\/\d+$/;

/** The address, if it is exactly one of our API's file addresses; otherwise null. */
export function ourFileUrl(raw: unknown, apiUrl = env.apiUrl ?? window.location.origin): string | null {
  try {
    const api = new URL(apiUrl).origin;
    const url = new URL(String(raw));
    return url.origin === api && FILE_PATH.test(url.pathname) && !url.search && !url.hash ? url.href : null;
  } catch {
    return null;
  }
}

async function fetchAsDataUrl(url: string): Promise<string> {
  const token = getAccessToken();
  const response = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    redirect: "error", // never carry the login on to wherever a redirect points
  });
  if (!response.ok) throw new Error(`File not available (${response.status})`);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function FormView({ definition, theme, data }: { definition: Json; theme: Json; data?: Json }) {
  const model = useMemo(() => {
    const m = new Model(definition);
    if (Object.keys(theme).length) m.applyTheme(theme as ITheme);
    m.onDownloadFile.add((_, options) => {
      const url = ourFileUrl(options.content);
      if (!url) return options.callback("error");
      fetchAsDataUrl(url).then(
        (dataUrl) => options.callback("success", dataUrl),
        () => options.callback("error"),
      );
    });
    // Files are kept as addresses, not inside the answer: the form must fetch them (above).
    m.getAllQuestions().forEach((q) => { if (q.getType() === "file") q.setPropertyValue("storeDataAsText", false); });
    if (data) m.data = data;
    m.mode = "display";
    m.showCompletePage = false;
    return m;
  }, [definition, theme, data]);
  return <Survey model={model} />;
}
