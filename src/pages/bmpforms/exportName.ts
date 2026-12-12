// From surveyjs/bmp-forms-app (exportName.ts).
/** A download file name made of the form's title and the local time, e.g. "Equipment request_2026-12-11_14-05-33.json". */
export function exportFileName(title: string | undefined, extension = "json"): string {
  const name =
    (title ?? "")
      // eslint-disable-next-line no-control-regex -- control characters are exactly what must go
      .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, " ") // characters files may not contain
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^\.+/, "") // no hidden files
      .slice(0, 100)
      .trim() || "survey"
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, "0")
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`
  return `${name}_${stamp}.${extension}`
}
