# iOS ReMock

[Open iOS ReMock](https://ios-remock-jh5102-773581043508.northamerica-northeast2.run.app/)

iOS ReMock helps independent iOS developers turn App Store feedback into something they can test. Ask about a category, a few competitors, or an idea. The research team retrieves listings and reviews, checks the cited report, and drafts three ideas. A separate judge scores each proposal against a rubric. Generate a polished pair of concept screens for any proposal you choose, then switch between saved mockups to compare them.

iOS ReMock is a separate final-project application with its own repository, service, and storage. It reuses App Atlas's research engine and packaged evidence. The proposal comparison, hybrid retrieval, judging, approval, durable workspaces, and prototype experience were built for this project. The Studio workflow includes a cited report, live tool activity, and exports. App browsing and coverage are available from the app library and data page.

## Three grader tasks

1. **Compare proposals.** From Studio, choose **Where should I surf?** and click **Research & prototype**. Expect a cited report and three proposals exploring surf forecasts, travel time, or skill-based recommendations. Open the highlighted proposal's judge score and click a source ID to inspect the evidence. The other examples explore an offline notebook, a language practice app, and a shared grocery app using packaged reviews.
2. **Override the judge.** In the same run, choose **Prototype this idea** on a different proposal and confirm the choice. Inspect its two concept screens for the main experience and a detail or outcome, with sample content specific to the proposal. Generate a second mockup from another card, then click **View mockup** on either card to switch previews. Each new mockup requires your approval.
3. **Resume a project.** From the proposal page, use **Copy workspace key**. Refresh the page and go to **Saved reports → Prototype workspaces**. Reopen the workspace or paste its key and click **Reopen**. Expect the same proposals, recommendation, and all generated mockups. Try rating each mockup and reopen to see its own rating retained.

## Class concepts

| Concept | Group | Implementation |
| --- | --- | --- |
| Hybrid search | RAG | [hybrid.py](hybrid.py) combines FTS5 BM25 ranks and MiniLM cosine ranks using reciprocal rank fusion. [research.py](research.py) registers the retrieved reviews as citations. |
| Model-as-a-judge with rubric | Evaluation | [studio.py](studio.py) invokes a separate judge with bounded scores for evidence, differentiation, and feasibility. Evidence receives double weight. The judge sees proposal citations and the source records. |
| Human-in-the-loop approval | Tools and Harnesses | [app.py](app.py) validates and persists the user's chosen proposal before calling the mockup generator. [static/studio.js](static/studio.js) presents the confirmation. |
| Memory across sessions | Memory and Context | [memory.py](memory.py) persists proposals, source snapshots, recommendation, approval, prototype, and rating in private Cloud Storage. A bearer workspace key lets the user reopen the saved state after a restart or in another session. |

## Evidence and prototype limits

The bundled snapshot has 69 app listings, 6,650 app-identified Apple reviews, and 155,933 unattributed Mendeley reviews. See the [manifest](data/manifest.json) for source attribution, data collection, counts, and cleaning. The pooled corpus lacks app and category identifiers. Semantic retrieval indexes the packaged identified reviews. Newly fetched or pooled reviews remain searchable by keyword. [MiniLM provenance](data/encoder/NOTICE.md)

Reviews report individual experiences. Listings contain developer claims. The samples can inform prototype hypotheses. Market saturation, demand, and revenue require other evidence. The mockup renderer chooses from maps, editorial photo layouts, players, readers, checklists, charts, and calendars. It renders two static iOS concept screens with different layouts. Each proposal in a workspace gets a distinct lead layout. Illustrative artwork is bundled with the app. Older saved previews can be redesigned using **Upgrade mockup**. Sample labels, metrics, and activity are illustrative.

## Verification

Run `uv run python scripts/eval_retrieval.py` to reproduce three scoped, hand-inspected retrieval comparisons. Both methods found the labeled paid-alert and offline notes reviews in the top eight. Hybrid search moved the offline notes result from rank 2 to rank 6. For the playback interruptions query, keyword search found one of three labeled reviews and hybrid search found all three. This small diagnostic set measures those examples only.

Run `uv run python scripts/smoke_studio.py <deployed-url>` for an end-to-end check of the judge override, on-demand generation of two mockups, and per-mockup ratings. An earlier live-model test with one mockup completed in 70 seconds. That run used about US$0.157 in research, proposal, and judge tokens and US$0.003 in mockup tokens, at standard global rates. Review embeddings run locally without a per-query API charge.

## Run and deploy

Use Python 3.11+ and `uv`. Configure Google Cloud application-default credentials with Vertex AI access.

```sh
uv sync --frozen
uv run app.py
uv run pytest -q
```

The app uses Gemini 3.5 Flash for planning, reports, evidence checks, proposal drafting, judging, and mockup specifications. Researchers use Gemini 3.5 Flash-Lite. The UI shows measured token totals and estimated standard global Vertex AI costs when metadata is available. [Google Cloud pricing](https://cloud.google.com/model-garden/pricing)

Local memory is stored in `data/workspaces/`. The deployed service uses the private bucket configured by `WORKSPACE_BUCKET`. Treat the workspace key like a private link. Build the review embeddings again using `uv run python scripts/build_index.py` if you update the packaged snapshot.

The [Cloud Build pipeline](cloudbuild.yaml) deploys pushes to `main`. The [trigger definition](deploy/trigger.json) points to the separate iOS ReMock repository. The Docker image ships the data and prebuilt semantic index. Cloud Run permits 300 seconds per request. The research and proposal phase has a 270-second limit, and the approved prototype call has a 85-second limit.
