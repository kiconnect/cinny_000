# Rezeptanforderung: Formularbeschreibung

Der Dialog der Rezeptanforderung (`MedicationDialog.tsx`) ist fest eingebaut. Der Bot kann im
Zustandsereignis `io.kiconnect.medication_dialog` zusätzlich das Feld `form` mitschicken und damit
Schritte, Felder, Texte und Auswahlmöglichkeiten bestimmen. Ohne `form` sieht der Dialog aus wie bisher.

`form` enthält nur Daten. Die App kennt eine feste Menge von Bausteinen; Unbekanntes lässt sie aus.
Damit bleibt die App in sich abgeschlossen (Apple-Regel 2.5.2), und Änderungen am Formular brauchen
keine neue App-Fassung. Ein neuer Baustein braucht weiterhin eine neue Fassung.

Fassungen von Cinny ohne diese Erweiterung ignorieren `form`. Eigene Schritte (unten) zeigen sie nicht,
sondern den Schritt „Medikamente angeben“. Der Bot darf eigene Schritte also erst schicken, wenn alle
Clients die Erweiterung haben.

## Aufbau

```json
{
  "version": 1,
  "texts": { "selection.submit": "Bestellung abschicken" },
  "screens": {
    "pharmacy": {
      "title": "Abholung",
      "text": "Wo möchten Sie das Rezept einlösen?",
      "elements": [
        {
          "type": "select",
          "id": "pickup",
          "label": "Abholung",
          "required": true,
          "options": [
            { "value": "pharmacy", "label": "In der Apotheke" },
            { "value": "practice", "label": "In der Ordination" }
          ]
        },
        { "type": "text", "id": "note", "label": "Anmerkung", "multiline": true, "max_length": 300 }
      ],
      "submit_label": "Weiter"
    }
  },
  "selection": {
    "max_packages": 3,
    "unreimbursed": "block",
    "lists": ["previous", "search"],
    "extra": [{ "type": "checkbox", "id": "urgent", "label": "Dringend" }]
  }
}
```

- `version`: Ist sie höher als die der App (derzeit 1), gilt der eingebaute Stand.
- `texts`: ersetzt eingebaute Texte. Schlüssel siehe `DEFAULT_MEDICATION_TEXTS` in `medicationForm.tsx`.
  Platzhalter wie `{count}`, `{name}`, `{date}` bleiben nutzbar.
- `screens`: Schritte nach Namen. Gezeigt wird der Schritt, dessen Name in `stage` steht. Die Namen
  `beneficiary`, `relative_details` und `method` ersetzen die eingebauten Schritte; jeder andere Name ist
  ein eigener Schritt. `selection` (Medikamentenauswahl) lässt sich nicht ersetzen, nur einstellen.
- `selection`: Höchstzahl Packungen (1–9), `unreimbursed` (`block` oder `allow`), sichtbare Listen und
  Zusatzfelder `extra` oberhalb des Abschließen-Knopfs.

## Bausteine

| `type`     | Felder                                                                                                                                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `info`     | `text`, `tone` (`normal`, `small`, `warning`)                                                                                                                                                                 |
| `choice`   | `id`, `label`, `value`, `icon` (`upload`), `action`, `param`, `close`                                                                                                                                         |
| `text`     | `id`, `label`, `placeholder`, `required`, `input` (`text`, `numeric`, `tel`, `email`), `check` (`svnr`, `digits`, `date`, `email`, `phone`), `min_length`, `max_length`, `autocomplete`, `multiline`, `value` |
| `select`   | `id`, `label`, `options` (`value`, `label`), `required`, `value`                                                                                                                                              |
| `checkbox` | `id`, `label`, `required`, `value`                                                                                                                                                                            |
| `date`     | `id`, `label`, `required`, `value` (`JJJJ-MM-TT`)                                                                                                                                                             |

Schritt: `title`, `text`, `elements`, `submit_label`, `submit_action`, `submit_flat`, `cancel`
(Voreinstellung `true`), `cancel_label`.

## Was die App zurückschickt

Alles geht wie bisher als `io.kiconnect.medication_action` mit `protocol` und `session_id`.

| Auslöser                          | `action`      | Inhalt                                       |
| --------------------------------- | ------------- | -------------------------------------------- |
| Auswahlknopf ohne `action`        | `form_choice` | `screen_id`, `choice`, `values`              |
| Auswahlknopf mit `action`         | wie angegeben | `{ <param oder "choice">: value }`           |
| Weiter-Knopf ohne `submit_action` | `form_submit` | `screen_id`, `values`                        |
| Weiter-Knopf mit `submit_action`  | wie angegeben | `values`, mit `submit_flat` die Werte direkt |
| Abschließen in der Auswahl        | `submit`      | mit Zusatzfeldern zusätzlich `values`        |
| Abbrechen                         | `cancel`      | –                                            |

`close: true` an einem Auswahlknopf schließt den Dialog sofort, weil es im Chat weitergeht (so bei Foto
und Befund). Die eingebauten Schritte schicken unverändert `set_beneficiary`, `set_relative_details` und
`choose_method`.
