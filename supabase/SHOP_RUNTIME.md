# Supabase Shop Runtime

Der Shop benötigt keinen lokalen SQLite-Schreibspeicher mehr. Bestellungen, Warenkörbe, Zahlungsvorgänge und E-Mail-Protokolle liegen in `shop_runtime`. Produkte und Preise kommen weiterhin aus den Supabase-Katalogtabellen und werden jetzt dort vom Shop gelesen. Medien und geschützte Downloads liegen im privaten Bucket `slickcheats-shop`. Der eigenständige Discord-Bot benötigt weder den Shop noch Supabase und kann auf dem eigenen PC laufen, solange der PC eingeschaltet und verbunden ist.

## Umstieg

1. In einer bestehenden Datenbank die bereits angewendeten Checkout-Migrationen beibehalten und `shop_runtime.sql` hinzufügen. Für eine leere Testdatenbank zuerst die bisherigen Basis- und Checkout-Migrationen ausführen.
2. Auf dem Host `SUPABASE_DATABASE_URL` aus **Supabase → Connect → Session pooler** hinterlegen. Die bestehenden `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` und `SUPABASE_SECRET_KEY` bleiben für Auth und Storage erforderlich. Datenbank- und API-Konfiguration müssen auf dasselbe Supabase-Projekt zeigen.
3. Vor dem Umstieg die alte Website stoppen und eine konsistente SQLite-Sicherung erstellen. Warenkörbe, Rechnungen, Transaktionsreferenzen und Auditdaten aus dieser Sicherung mit `node --env-file=.env scripts/import-shop-snapshot.js <SQLite-Sicherung>` importieren. Der Import aktualisiert vorhandene gespiegelte Datensätze anhand der Sicherung. Er gehört in ein Wartungsfenster vor der Freigabe und darf später keine neueren Bestellungen überschreiben.
4. Vorhandene Admin-Medien und private Downloads mit `node --env-file=.env scripts/import-shop-uploads.js <uploads-Ordner> <Supabase-URL>` übertragen. Pfade und Dateinamen bleiben erhalten. Geänderte Dateien werden dabei nicht überschrieben.
5. Die Render-Website mit `npm ci` bauen und `npm start` starten. Render setzt `PORT` und `RENDER`, damit der Webserver auf `0.0.0.0` lauscht. `SITE_URL` auf die öffentliche Shop-Domain setzen. Checkout nach einem Test mit frischem Warenkorb, Zahlung, Rechnung und Download freigeben. Ein kostenloser Dienst kann weiterhin einschlafen und sorgt dadurch für verzögerte Antworten.

Die Migration wurde lokal geprüft und noch nicht live angewendet. Der laufende Shop muss vor einem Produktivstart auf die neue Konfiguration und den neuen Code umgestellt werden.
