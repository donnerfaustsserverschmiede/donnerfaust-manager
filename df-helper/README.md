# DF Helper im Donnerfaust Manager

Separater Cloudflare Worker für Discord-App 1583050359201595474. Die bisherige Python-Anwendung und ihre Datenbank bleiben getrennt. Es gibt keinen Löschbefehl.

Die Tabellen werden beim ersten autorisierten Verwaltungsauftrag oder einer gültigen Ticketaktion automatisch angelegt. [Status](https://donnerfaust-helper.donnergardfollowers.workers.dev/health) · [MCP](https://donnerfaust-helper.donnergardfollowers.workers.dev/mcp)

## Bereitstellung

Im Unterordner df-helper mit Node 24 ausführen. Für Cloudflare Workers Builds diesen Unterordner als Root festlegen.

```sh
npm ci
npm test
npx wrangler login
npx wrangler deploy

npx wrangler secret put DISCORD_PUBLIC_KEY
npx wrangler secret put DISCORD_TOKEN
npx wrangler secret put ADMIN_KEY
npx wrangler secret put CHATGPT_CALLBACK
```

D1 und KV beim Erstdeploy bereitstellen und die erzeugten Bindungs-IDs in wrangler.jsonc übernehmen. Bei bestehender gleichnamiger Datenbank erst die Zuordnung prüfen. Für jeden weiteren eigenen Server die ID durch Komma getrennt in GUILDS ergänzen und neu deployen. Ein einziger Betreiber verwaltet alle freigegebenen Server. Niemals den Verwaltungsschlüssel an Teammitglieder geben. Bei Kompromittierung auch bestehende OAuth-Grants widerrufen.

1. Im [Discord-Portal](https://discord.com/developers/applications/1583050359201595474/information) den öffentlichen Ed25519-Schlüssel und unter Bot den zugehörigen Token direkt als Worker-Secrets hinterlegen. Keine Schlüssel in Git oder Chat eingeben. Einen anderweitig verwendeten Token nicht zurücksetzen. Nur bei freiem Interactions Endpoint die Worker-URL mit /discord eintragen. Bestehende Interaktionsdienste vorher integrieren.
2. DF Helper auf dem Zielserver hinzufügen. Er braucht Kanäle verwalten, Rollen verwalten, Kanäle ansehen, Nachrichten senden, Verlauf lesen sowie Verbinden und Sprechen für Sprachrechte. Seine Rolle über die verwalteten Rollen setzen. Keine Administratorrechte nötig.
3. Einen separaten zufälligen Verwaltungsschlüssel mit mindestens 40 Zeichen im Passwortmanager erzeugen und als ADMIN_KEY setzen. In [ChatGPT](https://chatgpt.com/plugins) einen eigenen MCP-Server mit der Worker-URL plus /mcp, OAuth und dynamischer Clientregistrierung anlegen. Exakte HTTPS-Rückrufadresse aus der Plugin-Verwaltung als CHATGPT_CALLBACK setzen. Die Verbindung im eigenen Browser mit dem Verwaltungsschlüssel bestätigen.
4. Zuerst inventory auf Server 1584351660543574120 prüfen. Danach mailbox einrichten und mit assign vertrauenswürdige Teammitglieder zuweisen. Die Briefkastenteamrolle kann alle Tickets lesen. Discord-Administratoren haben ebenfalls Zugriff. Testweise mit einem normalen Mitglied öffnen und mit einem zweiten prüfen, dass es nichts sieht.

## Betrieb

create legt Rollen, Kategorien, Text- und Sprachkanäle an. Für private Kanäle die Rollen-ID explizit mitgeben. rename und access bearbeiten ausschließlich reguläre, vom Helper angelegte Kanäle. access ergänzt eine Rollenfreigabe. assign vergibt vom Helper erstellte Rollen ohne globale Rechte. announce versendet eine freigegebene Nachricht pro eindeutiger Auftrags-ID ohne Pings. audit liefert die letzten 50 Aktionen.

Ticketabschluss sperrt das normale Schreiben und erhält den Kanal samt Verlauf. Archivierte Kanäle belegen weiter Platz. Pro Mitglied und Server bleibt nur ein Ticket gleichzeitig offen. Einträge mit leerer Objekt-ID markieren unvollständige Aufträge. Vor einem erneuten Versuch Discord und D1 manuell abgleichen, damit keine Duplikate entstehen.

## Prüfung nach dem Cloudflare-Build

Für den Worker `donnerfaust-helper` den Branch `main` und das Stammverzeichnis `df-helper` auswählen. Der Bereitstellungsbefehl lautet `npx wrangler deploy`.

An der von Cloudflare angezeigten Worker-Adresse prüfen:

- GET `/.well-known/oauth-authorization-server` liefert HTTP 200 und JSON mit dem passenden issuer.
- GET `/mcp` ohne Anmeldung liefert HTTP 401 mit WWW-Authenticate.
- Beide Prüfungen bestätigen nur den HTTP-Dienst. Discord und die Datenbank anschließend separat testen.
