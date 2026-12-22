# Quiz Your Heart Out – bank

`bank-pack.json` er påfyllet appen henter med «Påfyll»-knappen.
En GitHub-jobb (`.github/workflows/refill.yml`) fyller den på automatisk den 1. i hver måned
med nye spørsmål, låter, bingolåter og mic-låter, og faktasjekker spørsmålene før de legges inn.

## Oppsett (én gang)
1. Legg disse filene i repoet (behold mappene).
2. Repo → Settings → Secrets and variables → Actions → New repository secret:
   navn `ANTHROPIC_API_KEY`, verdi = din nøkkel fra console.anthropic.com.
3. Repo → Settings → Actions → General → Workflow permissions → «Read and write».
4. Actions → «Fyll på bank» → Run workflow for å teste.

## Egne kategorier (themes.json)
Legg temaer i `themes.json`. Hver månedlige kjøring lager nye, faktasjekkede spørsmål til hvert tema
og oversetter navnet til 13 språk. Appen viser kategoriene under Runder etter at brukeren har trykket
«Hent nytt påfyll». Du trenger ikke publisere appen på nytt.
- `id` må starte med `x-` og kun bruke små bokstaver, tall og bindestrek.
- `from` og `to` (valgfritt, «MM-DD») gjør kategorien sesongbasert, for eksempel jul.
- Legg til et nytt tema: skriv det inn i themes.json og kjør «Fyll på bank» manuelt under Actions.
- Fjerne et tema: slett det fra themes.json og fjern kategorien fra bank-pack.json.

## Byer og lokale spørsmål (cities/)
Appen finner byen brukeren er i første gang Lokalt velges, og henter `cities/<by>.json` herfra.
- Finnes ikke pakken, viser appen knappen «Be om spørsmål for <by>» (e-post til eieren).
- Workflowen **Byspakker** (`.github/workflows/cities.yml`) lager pakken med Claude, faktasjekker med nettsøk,
  legger filen i `cities/` og lukker bestillingen. Maks 3 nye byer per kjøring.
- Den 2. hver måned legges 12 nye spørsmål til i hver byspakke. Appen henter dem igjen etter høyst 14 dager,
  eller med «Hent nytt påfyll».
- Brukere uten GitHub trykker «Be om spørsmål for <by>», som åpner e-post til adressen i `cities/_config.json`
  (bytt `requestEmail` der, uten ny app). E-posten inneholder en lenke: trykk den og deretter «Submit new issue» på GitHub, så lager jobben byen og lukker saken.
  Bestillinger fra andre enn deg ignoreres med mindre du setter etiketten `godkjent`. Du kan også kjøre Actions → Byspakker → Run workflow med byen som input.
- Du kan også lage en by selv: legg en fil `cities/<by>.json` med `{"version":1,"facts":[{"id","topic":"lokalt","place":"By","prompt","answer","wrong":[3],"note"}]}`.
- Bestillinger kommer fra åpne brukere. Vil du begrense API-bruken, senk `MAX_NEW` i `cities.yml`.
