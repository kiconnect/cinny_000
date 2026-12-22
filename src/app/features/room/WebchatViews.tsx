import React, { useEffect, useState } from 'react';
import { RoomEvent } from 'matrix-js-sdk/lib/models/room';
import type { useRoom } from '../../hooks/useRoom';
import { useStateEvent } from '../../hooks/useStateEvent';
import { StateEvent } from '../../../types/matrix/room';
import './WebchatViews.css';

type Room = ReturnType<typeof useRoom>;
// Der Bot der jeweiligen Ordination; nicht auf eine einzelne Ordination festgelegt.
const isBot = (userId: string | null | undefined): boolean =>
  typeof userId === 'string' && userId.startsWith('@bot-');
const prior = 'Wurden diese Medikamente bereits früher von unserer Ordination verordnet?';
const forwarded =
  'Das Team wurde über Ihr Anliegen informiert. Wir melden uns bei Ihnen, sobald Ihr Fall bearbeitet worden ist.';

function recent(room: Room) {
  const events = room.getLiveTimeline().getEvents();
  let since = 0;
  let answer = '';
  let last = '';
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (event.getType() !== 'm.room.message' || event.isRedacted()) continue;
    const body = String(event.getContent().body ?? '').trim();
    if (!last && body) {
      last = event.getId() ?? 'local';
      if (isBot(event.getSender())) answer = body;
    }
    if (
      event.getSender() === room.client.getUserId() &&
      (body === 'storno!' || event.getContent()['io.kiconnect.request_type_response'])
    ) {
      since = event.getTs();
      break;
    }
  }
  return { since, answer, last };
}

export function useWebchatViews(room: Room, enabled: boolean, choosing: boolean) {
  const event = useStateEvent(room, 'io.kiconnect.medication_dialog' as StateEvent);
  const caseEvent = useStateEvent(room, 'io.kiconnect.case' as StateEvent);
  const roles = Object.values(caseEvent?.getContent()?.roles ?? {}) as { state?: string }[];
  const activeCase =
    isBot(caseEvent?.getSender()) &&
    roles.some((role) => ['open', 'pending', 'waiting'].includes(role?.state ?? ''));
  const closedCase = roles.length > 0 && roles.every((role) => role?.state === 'done');
  const state = event?.getContent() ?? {};
  const pending =
    enabled &&
    state.status === 'pending' &&
    [1, 2].includes(state.protocol) &&
    !!state.session_id &&
    isBot(event?.getSender());
  const [rx, showRx] = useState(pending);
  const [history, showHistory] = useState(false);
  const [feed, setFeed] = useState(() =>
    enabled ? recent(room) : { since: 0, answer: '', last: '' }
  );
  const [wait, setWait] = useState(false);
  const [error, setError] = useState('');
  const [lastAction, setLastAction] = useState('');
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => {
    if (!enabled) return undefined;
    const update = () => setFeed(recent(room));
    update();
    room.on(RoomEvent.Timeline, update);
    room.on(RoomEvent.TimelineRefresh, update);
    return () => {
      room.off(RoomEvent.Timeline, update);
      room.off(RoomEvent.TimelineRefresh, update);
    };
  }, [room, enabled]);
  useEffect(() => {
    // Only the patient chooses a tab. A delayed Matrix update must not move focus.
    if (pending || choosing) {
      setWait(false);
      setError('');
      setLastAction('');
    }
  }, [pending, state.session_id, room.roomId, choosing]);
  useEffect(() => {
    if (!wait) return undefined;
    const t = window.setTimeout(() => {
      setWait(false);
      setError('Noch keine Antwort. Bitte prüfen Sie den Chat, bevor Sie erneut anfragen.');
    }, 20000);
    return () => window.clearTimeout(t);
  }, [wait]);
  const ask = async (body?: string) => {
    if (wait || submitting || !enabled || pending || choosing) return;
    setSubmitting(true);
    setError('');
    setWait(true);
    setLastAction(feed.last);
    try {
      if (body === undefined) {
        await room.client.sendEvent(room.roomId, 'io.kiconnect.medication_action', {
          protocol: 1,
          session_id: '',
          action: 'open_web',
        });
      } else {
        await room.client.sendEvent(room.roomId, 'm.room.message', { msgtype: 'm.text', body });
      }
    } catch {
      setWait(false);
      setLastAction('');
      setError('Die Nachricht konnte nicht gesendet werden. Bitte prüfen Sie den Chat.');
    } finally {
      setSubmitting(false);
    }
  };
  useEffect(() => {
    if (
      feed.answer &&
      feed.last !== lastAction &&
      (feed.answer === prior ||
        feed.answer === forwarded ||
        feed.answer.startsWith('Bitte tippen Sie') ||
        feed.answer.startsWith('Die Anfrage wurde'))
    )
      setWait(false);
  }, [feed.last, feed.answer, lastAction]);
  const ordering = enabled && rx && !choosing;
  const question = feed.answer === prior;
  const done =
    !closedCase &&
    (feed.answer === forwarded ||
      feed.answer.startsWith('Die Anfrage wurde an unser Team weitergeleitet.'));
  const blocked = activeCase && !question && !done;
  const startOrder = () => {
    showRx(true);
    setWait(true);
    setLastAction(feed.last);
  };
  const documentNeeded = feed.answer.startsWith(
    'Bitte tippen Sie links unten auf ⊕ und laden Sie einen Befund'
  );
  const prompt = question || documentNeeded;
  const controls = enabled && (
    <nav className="wc-nav" aria-label="Anliegen">
      <button type="button" aria-pressed={!ordering} onClick={() => showRx(false)}>
        Chat
      </button>
      <button type="button" aria-pressed={ordering} onClick={() => showRx(true)}>
        <span className="wc-full">Medikamentenbestellung</span>
        <span className="wc-short">Medikamente</span>
        {pending && <span className="wc-dot" aria-label="Offene Auswahl" />}
      </button>
      {!ordering && (
        <button
          className="wc-history"
          type="button"
          aria-pressed={history}
          onClick={() => showHistory(!history)}
        >
          {history ? 'Aktuell' : 'Verlauf'}
        </button>
      )}
    </nav>
  );
  const body = ordering && !pending && (
    <div className="wc-card" aria-live="polite">
      <small>MEDIKAMENTENBESTELLUNG</small>
      <h2>
        {done
          ? 'Anfrage weitergeleitet'
          : prompt
          ? 'Rückfrage zur Bestellung'
          : blocked
          ? 'Offene Anfrage'
          : 'Rezept anfordern'}
      </h2>
      {wait ? (
        <p role="status">Die Antwort der Ordination wird geladen …</p>
      ) : (
        <>
          {question && (
            <>
              <p>{prior}</p>
              {['Ja', 'Nein'].map((value) => (
                <button
                  type="button"
                  className="wc-action"
                  key={value}
                  disabled={submitting || feed.last === lastAction}
                  onClick={() => ask(value)}
                >
                  {value}
                </button>
              ))}
            </>
          )}
          {documentNeeded && (
            <>
              <p>
                Die Ordination benötigt einen Befund. In diesem Webchat ist der Upload noch nicht
                verfügbar. Bitte kontaktieren Sie die Ordination, wenn Sie einen Befund haben.
              </p>
              <button
                className="wc-action"
                type="button"
                disabled={submitting || feed.last === lastAction}
                onClick={() => ask('kein Befund')}
              >
                Ich habe keinen Befund
              </button>
            </>
          )}
          {done && <p>{forwarded}</p>}
          {!prompt && activeCase && (
            <p>
              Beim Ordinationsteam ist noch eine Anfrage offen. Sie können den bisherigen Verlauf im
              Chat ansehen. „Chat zurücksetzen“ storniert die laufende Anfrage.
            </p>
          )}
          {!prompt && !done && !blocked && (
            <>
              <p>
                Gustav, der KI-Assistent der Ordination, öffnet die Medikamentenauswahl. Sie können
                für sich oder für Angehörige anfragen.
              </p>
              <button
                className="wc-action"
                type="button"
                disabled={submitting}
                onClick={() => ask()}
              >
                Rezept anfordern
              </button>
              <p>
                Ist ein anderes Anliegen offen, prüfen Sie bitte zuerst den Chat. Ein Wechsel zum
                Chat behält Ihre Auswahl. „Abbrechen“ verwirft sie.
              </p>
            </>
          )}
          <button type="button" className="wc-link" onClick={() => showRx(false)}>
            Zum Chat
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
  return {
    ordering,
    controls,
    body,
    pending,
    showRx,
    since: enabled && !history ? feed.since : 0,
    startOrder,
  };
}
