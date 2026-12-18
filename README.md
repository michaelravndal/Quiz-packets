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
