## User story

For the User Story, the target user would be an independent ios developer or a small ios developer team trying to discover or carve a niche for themselves. This agent can help reduce the many man hours in market research like reading reviews and finding criticisms they can leverage. The useful outcome they should get is multiple proposal ideas backed with market data and those aforementioned critical reviews of an app idea. A different agent will then recommend one of the proposals, the user will then select the one they like the most, after user selection, another agent will build out a sample mockup of the selected proposal.

## Design

For the design of how the agent would work, the workflow would go like this:
First the user would enter a prompt of what they want the agent to research, it could be just broad exploration of a genre or certain selected apps, but it could also be more focused like “look into if X idea is viable and how much competition or saturated the market it is and if its viable”. After receiving the prompt, we go into our multi agent workflow, first one agent determines the key phrasing and specific keywords by reading from the prompt, then after hands it off to our research retrieval agent which will use those keywords and use RAG with hybrid search to retrieve relevant reviews and app metadata. Finally, an evaluation agent will then read through the relevant data, look at both supportive and unsupportive research to write up multiple proposals backed by data, throughout all of this, we will have persistent memory to survive cloud restarts. After generating multiple proposals, we will have a model-as-a-judge with a rubric step in and recommend the one it deems the best. Final say is still the user (human-in-the-loop). After user selection, a different agent will then spin up a mockup of the selected proposal to help visualize it for the user.

## Evaluation

For evaluation, I would source example tests by hand labeling relevant reviews and compare them to what the hybrid and keyword search returns. I would also make sure to go through the proposal recommendations from the model-as-a-judge and see if it favors a stronger proposal or stronger data/review backed evidence. I would also compare and look at the percentages of user selection of proposal vs model recommendation.

## Token cost

For token cost, we will use Gemini-3.5-flash for our lead, writer, evidence checker, proposal writing, judging, and mockup generation agents. For our research agents we will use Gemini-3.5-flash-lite. Based on that split, for the research, proposal, and recommendation portion, I’m estimating a cost of $0.15 and an additional $0.01 for the mockup generation; for a total of $0.16.

## Metrics

For metrics, I would track how many users who actually enter a query reach the proposal stage and actually select and generate a mockup and what % select the model recommendation proposal. I would also track how long each stage/agent takes with tracing along with the total cost for each run. I would also survey users on whether they like the selected mockup on a scale of 1-10.

## Risks

For risks, my main concern was that sometimes the proposal ideas would be too similar and as a result, come up with very basic mockups that were very visually similar as well. This ended up happening in the first version, but now we have implemented a variety of distinct layouts, and check outcomes against each other so they look different.
