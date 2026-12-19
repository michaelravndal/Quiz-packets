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
