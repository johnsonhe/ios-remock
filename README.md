# iOS ReMock

[Open iOS ReMock](https://ios-remock-jh5102-773581043508.northamerica-northeast2.run.app/)

iOS ReMock helps independent iOS developers turn App Store feedback into something they can test. Ask about a category, a few competitors, or an idea. The research team retrieves listings and reviews, checks the cited report, and drafts two or three ideas. A separate judge scores each proposal against a rubric. Choose any proposal to generate an interactive, single-screen prototype.

iOS ReMock is a separate final-project application with its own repository, service, and storage. It reuses App Atlas's research engine and packaged evidence. The proposal comparison, hybrid retrieval, judging, approval, durable workspaces, and prototype experience were built for this project. **Research only** retains the earlier cited reports, live tool activity, app explorer, coverage, saved reports, and exports.

## Three grader tasks

1. **Compare proposals.** From Research, choose **What’s behind the paywall?** and leave **Research & prototype** selected. Click **Start**. Expect a cited research report and two or three proposal cards. Open a card's judge score to see evidence, differentiation, feasibility, and a short explanation. Click a source ID to inspect the review behind a proposal. The recommended idea is highlighted.
2. **Override the judge.** In the same run, choose **Prototype this idea** on a different proposal and confirm the choice. Expect a phone preview for the proposal marked **Your selection**. Fill its controls and press its primary button. The screen should display feedback and the values you entered. Every interaction in the preview is simulated locally.
3. **Resume a project.** From the proposal page, use **Copy workspace key**. Refresh the page and go to **Saved reports → Prototype workspaces**. Reopen the workspace or paste its key and click **Reopen**. Expect the same proposals, recommendation, selection, and generated prototype. Try a rating from 1 to 10 and reopen to see it retained.

## Class concepts

| Concept | Group | Implementation |
| --- | --- | --- |
| Hybrid search | RAG | [hybrid.py](hybrid.py) combines FTS5 BM25 ranks and MiniLM cosine ranks using reciprocal rank fusion. [research.py](research.py) registers the retrieved reviews as citations. |
| Model-as-a-judge with rubric | Evaluation | [studio.py](studio.py) invokes a separate judge with bounded scores for evidence, differentiation, and feasibility. Evidence receives double weight. The judge sees proposal citations and the source records. |
| Human-in-the-loop approval | Tools and Harnesses | [app.py](app.py) validates and persists the user's chosen proposal before calling the mockup generator. [static/studio.js](static/studio.js) presents the confirmation. |
| Memory across sessions | Memory and Context | [memory.py](memory.py) persists proposals, source snapshots, recommendation, approval, prototype, and rating in private Cloud Storage. A bearer workspace key lets the user reopen the saved state after a restart or in another session. |

## Evidence and prototype limits

The bundled snapshot has 69 app listings, 6,650 app-identified Apple reviews, and 155,933 unattributed Mendeley reviews. See the [manifest](data/manifest.json) for source attribution, data collection, counts, and cleaning. The pooled corpus lacks app and category identifiers. Semantic retrieval indexes the packaged identified reviews. Newly fetched or pooled reviews remain searchable by keyword. [MiniLM provenance](data/encoder/NOTICE.md)

Reviews report individual experiences. Listings contain developer claims. The samples can inform prototype hypotheses. Market saturation, demand, and revenue require other evidence. The prototype renderer interprets a structured specification using fixed browser controls. It never executes generated JavaScript or triggers external actions.

## Verification

Run `uv run python scripts/eval_retrieval.py` to reproduce three scoped, hand-inspected retrieval comparisons. Both methods found the labeled paid-alert and offline notes reviews in the top eight. Hybrid search moved the offline notes result from rank 2 to rank 6. For the playback interruptions query, keyword search found one of three labeled reviews and hybrid search found all three. This small diagnostic set measures those examples only.

Run `uv run python scripts/smoke_studio.py <deployed-url>` for the end-to-end model and storage check. A live-model test using Cloud Storage completed in 70 seconds. The judge recommended proposal 2, and approving proposal 1 generated its LocalVault Notes mockup. The API blocked a conflicting selection, reopened the saved workspace, and persisted its rating. That run used about US$0.157 in research, proposal, and judge tokens and US$0.003 in mockup tokens, at standard global rates. Review embeddings run locally without a per-query API charge.

## Run and deploy

Use Python 3.11+ and `uv`. Configure Google Cloud application-default credentials with Vertex AI access.

```sh
uv sync --frozen
uv run app.py
uv run pytest -q
```

The app uses Gemini 3.5 Flash for planning, reports, evidence checks, proposal drafting, judging, and mockup specifications. Researchers use Gemini 3.5 Flash-Lite. The UI shows measured token totals and estimated standard global Vertex AI costs when metadata is available. [Google Cloud pricing](https://cloud.google.com/model-garden/pricing)

Local memory is stored in `data/workspaces/`. The deployed service uses the private bucket configured by `WORKSPACE_BUCKET`. Treat the workspace key like a private link. Build the review embeddings again using `uv run python scripts/build_index.py` if you update the packaged snapshot.

The [Cloud Build pipeline](cloudbuild.yaml) deploys pushes to `main`. The [trigger definition](deploy/trigger.json) points to the separate iOS ReMock repository. The Docker image ships the data and prebuilt semantic index. Cloud Run permits 300 seconds per request. The research and proposal phase has a 270-second limit, and the approved prototype call has a 60-second limit.
