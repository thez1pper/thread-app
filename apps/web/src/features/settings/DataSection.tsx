import { ImportDocumentSchema, documentCounts, type ImportDocument } from "@thread/core";
import { useState } from "react";
import { useNavigate } from "react-router";
import { describeError } from "../../api/hooks";
import { useDeleteAccount, useDeleteAllData, useDownloadExport, useImportBackup } from "../../api/ops";
import { useSignOut } from "../../app/useSignOut";
import { Banner, Button, Card } from "../../design/components";

/** Export, import, deletion and the plain-language data statement. */
export function DataSection() {
  return (
    <>
      <div className="section">
        <span>Your data</span>
      </div>
      <ExportCard />
      <ImportCard />
      <DangerZone />
      <PrivacyStatement />
    </>
  );
}

const LAST_EXPORT_KEY = "thread:lastJsonExportAt";
function readLastExport(): string | null {
  try {
    return localStorage.getItem(LAST_EXPORT_KEY);
  } catch {
    return null;
  }
}

function ExportCard() {
  const dl = useDownloadExport();
  const [lastExport, setLastExport] = useState<string | null>(readLastExport);
  const downloadJson = () =>
    dl.mutate("json", {
      onSuccess: () => {
        const at = new Date().toISOString();
        try {
          localStorage.setItem(LAST_EXPORT_KEY, at);
        } catch {
          /* private mode: the note simply stays empty */
        }
        setLastExport(at);
      },
    });
  return (
    <Card>
      <h2 className="card-title">Export</h2>
      <p className="muted">
        A versioned JSON backup of everything (habits, check-ins, notes, plans, reviews) and a Markdown file of your notes. Both contain private text and may include sensitive habits – store them
        like a diary.
      </p>
      <p className="muted" data-testid="last-export">
        {lastExport ? `Last JSON backup from this device: ${new Date(lastExport).toLocaleString("en")}.` : "No backup downloaded from this device yet."}
      </p>
      <div className="row wrap">
        <Button variant="primary" disabled={dl.isPending} onClick={downloadJson}>
          Download JSON backup
        </Button>
        <Button disabled={dl.isPending} onClick={() => dl.mutate("markdown")}>
          Download notes as Markdown
        </Button>
      </div>
      {dl.isError ? <Banner tone="warn">{describeError(dl.error)}</Banner> : null}
    </Card>
  );
}

function ImportCard() {
  const imp = useImportBackup();
  const navigate = useNavigate();
  const [doc, setDoc] = useState<ImportDocument | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [checked, setChecked] = useState<{ problems: string[] } | null>(null);
  const [fileName, setFileName] = useState("");

  const onFile = async (file: File | undefined) => {
    setDoc(null);
    setChecked(null);
    setParseError(null);
    if (!file) return;
    setFileName(file.name);
    try {
      const parsed = ImportDocumentSchema.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) {
        const i = parsed.error.issues[0];
        setParseError(`Not a Thread backup: ${i?.path.join(".") || "document"} – ${i?.message ?? "invalid"}`);
        return;
      }
      setDoc(parsed.data);
    } catch {
      setParseError("The file is not valid JSON.");
    }
  };

  const counts = doc ? documentCounts(doc) : null;
  return (
    <Card>
      <h2 className="card-title">Import a backup</h2>
      <p className="muted">The file is validated first and applied in one transaction: either everything is imported or nothing changes. Only Thread JSON backups are accepted.</p>
      <input type="file" accept="application/json,.json" aria-label="Backup file" onChange={(e) => void onFile(e.target.files?.[0])} />
      {parseError ? <Banner tone="danger">{parseError}</Banner> : null}
      {doc && counts ? (
        <div className="stack" style={{ marginTop: 10 }}>
          <div className="muted">
            {fileName}: {Object.entries(counts).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`).join(" · ") || "empty document"}
          </div>
          <div className="seg" role="radiogroup" aria-label="Import mode">
            <button type="button" role="radio" aria-checked={mode === "merge"} className={mode === "merge" ? "on" : ""} onClick={() => setMode("merge")}>
              Merge (upsert by id)
            </button>
            <button type="button" role="radio" aria-checked={mode === "replace"} className={mode === "replace" ? "on" : ""} onClick={() => setMode("replace")}>
              Replace everything
            </button>
          </div>
          {mode === "replace" ? <Banner tone="warn">Replace deletes all current records first. Export before you import.</Banner> : null}
          <div className="row wrap">
            <Button disabled={imp.isPending} onClick={() => imp.mutate({ document: doc, mode, dryRun: true }, { onSuccess: (s) => setChecked({ problems: s.problems }) })}>
              Check (dry run)
            </Button>
            <Button
              variant={mode === "replace" ? "danger" : "primary"}
              disabled={imp.isPending || !checked || checked.problems.length > 0}
              onClick={() => imp.mutate({ document: doc, mode, dryRun: false }, { onSuccess: () => void navigate("/today") })}
            >
              {imp.isPending ? "Importing…" : "Import"}
            </Button>
          </div>
          {checked ? (
            checked.problems.length === 0 ? (
              <Banner tone="info">Check passed – the import can be applied.</Banner>
            ) : (
              <Banner tone="danger">
                {checked.problems.length} problem{checked.problems.length === 1 ? "" : "s"}: {checked.problems.slice(0, 3).join("; ")}
              </Banner>
            )
          ) : null}
          {imp.isError ? <Banner tone="danger">{describeError(imp.error)}</Banner> : null}
        </div>
      ) : null}
    </Card>
  );
}

function DangerZone() {
  const delData = useDeleteAllData();
  const delAccount = useDeleteAccount();
  const signOut = useSignOut();
  const [confirmData, setConfirmData] = useState("");
  const [confirmAccount, setConfirmAccount] = useState("");
  const [result, setResult] = useState<string | null>(null);

  return (
    <Card>
      <h2 className="card-title">Delete</h2>
      <p className="muted">
        <b>Delete all data</b> removes every record but keeps your sign-in. <b>Delete account</b> additionally removes you from the owner list and – when the server is configured for it – your
        sign-in identity. Both happen immediately in the live database; provider backups expire on their own schedule (see the statement below).
      </p>
      <div className="grid2">
        <div className="stack">
          <input className="input" value={confirmData} onChange={(e) => setConfirmData(e.target.value)} placeholder='Type DELETE' aria-label="Confirm data deletion" />
          <Button variant="danger" disabled={confirmData !== "DELETE" || delData.isPending} onClick={() => delData.mutate(undefined, { onSuccess: (r) => setResult(`Deleted: ${Object.entries(r.deleted).map(([k, n]) => `${n} ${k}`).join(", ")}`) })}>
            Delete all data
          </Button>
        </div>
        <div className="stack">
          <input className="input" value={confirmAccount} onChange={(e) => setConfirmAccount(e.target.value)} placeholder='Type DELETE' aria-label="Confirm account deletion" />
          <Button
            variant="danger"
            disabled={confirmAccount !== "DELETE" || delAccount.isPending}
            onClick={() =>
              delAccount.mutate(undefined, {
                onSuccess: async (r) => {
                  setResult(r.identityWarning ? `Data deleted. ${r.identityWarning}` : "Data and identity deleted.");
                  setTimeout(() => void signOut(), 1500);
                },
              })
            }
          >
            Delete account
          </Button>
        </div>
      </div>
      {result ? <Banner tone="info">{result}</Banner> : null}
      {delData.isError ? <Banner tone="danger">{describeError(delData.error)}</Banner> : null}
      {delAccount.isError ? <Banner tone="danger">{describeError(delAccount.error)}</Banner> : null}
    </Card>
  );
}

function PrivacyStatement() {
  return (
    <Card>
      <h2 className="card-title">Where your data lives</h2>
      <ul className="plain">
        <li>Everything is stored as structured records in a managed Postgres database; the server is the source of truth. It is <b>not</b> end-to-end encrypted.</li>
        <li>Who can read it: you (through this app and the database admin access), the database and hosting providers' operations staff, and anyone you give your backups to. The sign-in provider sees identity data (e-mail, sessions), never your records.</li>
        <li>A private habit's discreet label hides its name in lists, on Today and in reviews. That is a display rule, not encryption.</li>
        <li>Deleting data or the account removes records from the live database at once; the hosting provider's backups keep earlier states until they expire (typically days to weeks).</li>
        <li>This browser keeps nothing private on disk: the installable shell caches only the app's static files, never your records. Signing out clears what is in memory.</li>
        <li>No notifications, no reading of browsing history, no detection or blocking of anything. The app only knows what you log.</li>
      </ul>
    </Card>
  );
}
