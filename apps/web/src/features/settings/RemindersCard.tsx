import { useState } from "react";
import { describeError } from "../../api/hooks";
import { applicationServerKey, deviceLabel, usePushStatus, useSetReminder, useSubscribePush, useTestPush, useUnsubscribePush } from "../../api/push";
import { Banner, Button, Card, Field, Row, FlexRow } from "../../design/components";
import { formatMinute, timeToMinute } from "../plan/format";

/**
 * Daily reminder over Web Push. The notification says how many check-ins, blocks and due tasks are open –
 * never a name, a note or a title – and stays away when nothing is open.
 */
export function RemindersCard() {
  const status = usePushStatus();
  const setReminder = useSetReminder();
  const subscribe = useSubscribePush();
  const unsubscribe = useUnsubscribePush();
  const test = useTestPush();
  const [time, setTime] = useState<string | null>(null);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [thisEndpoint, setThisEndpoint] = useState<string | null>(null);

  const s = status.data;
  const currentMinute = s?.reminder?.minute ?? null;
  const timeValue = time ?? (currentMinute !== null ? formatMinute(currentMinute) : "20:30");
  const pushSupported = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const saveReason = timeToMinute(timeValue) === null ? "Pick a time." : time === null && currentMinute !== null ? "Change the time to save it." : null;

  const enableHere = async () => {
    if (!s?.publicKey) return;
    setDeviceBusy(true);
    setDeviceError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setDeviceError("Notifications were not allowed for this site. You can change that in the browser's site settings.");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const sub = existing ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationServerKey(s.publicKey) as BufferSource }));
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error("The browser returned an incomplete subscription");
      await subscribe.mutateAsync({ endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth }, label: deviceLabel() });
      setThisEndpoint(json.endpoint);
    } catch (err) {
      setDeviceError(err instanceof Error ? err.message : "Could not enable reminders on this device");
    } finally {
      setDeviceBusy(false);
    }
  };

  const disableHere = async (id: string) => {
    setDeviceBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const sub = await registration.pushManager.getSubscription();
      await sub?.unsubscribe();
      await unsubscribe.mutateAsync(id);
      setThisEndpoint(null);
    } catch (err) {
      setDeviceError(err instanceof Error ? err.message : "Could not disable reminders on this device");
    } finally {
      setDeviceBusy(false);
    }
  };

  return (
    <>
      <div className="section">
        <span>Daily reminder</span>
        <span>counts only, never names</span>
      </div>
      <Card data-testid="reminders-card">
        {status.isPending ? (
          <div className="muted" role="status">
            Loading…
          </div>
        ) : status.isError ? (
          <Banner tone="warn">{describeError(status.error)}</Banner>
        ) : !s?.configured ? (
          <p className="muted body" style={{ margin: 0 }}>
            Reminders are not set up on this server: the operator has not added Web Push keys (see <code>docs/setup.md</code>, “Erinnerungen”). Everything else works without them.
          </p>
        ) : (
          <>
            <p className="muted body" style={{ marginTop: 0 }}>
              One notification a day, at the time you choose, with what is still open: “2 check-ins open · 1 block left”. No habit names, no notes, no task titles. Nothing is sent when nothing is open.
            </p>
            <form
              className="row wrap"
              style={{ alignItems: "flex-end" }}
              onSubmit={(e) => {
                e.preventDefault();
                const m = timeToMinute(timeValue);
                if (m !== null) setReminder.mutate(m, { onSuccess: () => setTime(null) });
              }}
            >
              <Field label="Time (planning time zone)" htmlFor="reminder-time">
                <input id="reminder-time" type="time" className="input input-date" value={timeValue} onChange={(e) => setTime(e.target.value)} />
              </Field>
              <Button type="submit" variant="primary" disabled={setReminder.isPending} disabledReason={saveReason}>
                {currentMinute === null ? "Turn on" : "Save time"}
              </Button>
              {currentMinute !== null ? (
                <Button variant="ghost" disabled={setReminder.isPending} onClick={() => setReminder.mutate(null)}>
                  Turn off
                </Button>
              ) : null}
            </form>
            {currentMinute !== null ? <p className="muted body">Reminder at {formatMinute(currentMinute)}. It is sent only to devices listed below.</p> : <p className="muted body">Off. Choose a time and turn it on, then enable it on each device that should receive it.</p>}
            {setReminder.isError ? <Banner tone="warn">{describeError(setReminder.error)}</Banner> : null}

            <div className="lbl">Devices</div>
            {s.subscriptions.length === 0 ? (
              <p className="muted body" style={{ margin: "0 0 var(--sp-8)" }}>
                No device yet.
              </p>
            ) : (
              <ul className="rows">
                {s.subscriptions.map((d) => (
                  <Row
                    as="li"
                    key={d.id}
                    kind="history"
                    trailing={
                      <Button size="dense" variant="ghost" disabled={deviceBusy || unsubscribe.isPending} onClick={() => void disableHere(d.id)}>
                        Remove
                      </Button>
                    }
                  >
                    {d.label ?? "Device"} <span className="muted body">· {d.endpointHost}</span>
                    {d.lastSentAt ? <span className="muted body"> · last sent {new Date(d.lastSentAt).toLocaleDateString("en")}</span> : null}
                    {d.failures > 0 ? <span className="tag">{d.failures} failed</span> : null}
                  </Row>
                ))}
              </ul>
            )}
            <FlexRow className="row wrap" style={{ marginTop: "var(--sp-12)" }}>
              {pushSupported ? (
                <Button size="dense" disabled={deviceBusy} disabledReason={thisEndpoint ? "Already enabled on this device." : null} onClick={() => void enableHere()}>
                  {thisEndpoint ? "Enabled on this device" : "Enable on this device"}
                </Button>
              ) : (
                <span className="muted body">This browser cannot receive push notifications. On iPhone, install Thread to the Home Screen first.</span>
              )}
              <Button size="dense" variant="ghost" disabled={test.isPending} disabledReason={s.subscriptions.length === 0 ? "Enable a device first." : null} onClick={() => test.mutate()}>
                Send a test now
              </Button>
              {test.isSuccess ? <span className="muted body">Sent to {test.data.sent} device{test.data.sent === 1 ? "" : "s"}{test.data.removed > 0 ? `, removed ${test.data.removed} dead` : ""}.</span> : null}
            </FlexRow>
            {deviceError ? <Banner tone="warn">{deviceError}</Banner> : null}
            {test.isError ? <Banner tone="warn">{describeError(test.error)}</Banner> : null}
          </>
        )}
      </Card>
    </>
  );
}
