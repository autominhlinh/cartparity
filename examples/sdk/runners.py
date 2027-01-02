"""Local framework entry points. Replace the policy with a callable you control."""
import json
from contextlib import asynccontextmanager
from typing import TypedDict


@asynccontextmanager
async def runner(engine, policy):
    if engine == "openai":
        from agents import Agent, Model, ModelResponse, Runner, RunConfig, Usage
        from openai.types.responses import ResponseOutputMessage, ResponseOutputText

        class LocalModel(Model):
            async def get_response(self, *, input, **kwargs):
                text = input if isinstance(input, str) else input[-1]["content"]
                answer = await policy(**json.loads(text))
                item = ResponseOutputText(type="output_text", text=answer, annotations=[])
                message = ResponseOutputMessage(id="msg_local", role="assistant",
                                                type="message", status="completed", content=[item])
                return ModelResponse(output=[message], usage=Usage(), response_id=None)

            def stream_response(self, **kwargs):
                raise NotImplementedError("No streaming in this example")

        agent = Agent(name="Shopper", model=LocalModel())

        async def choose(prompt, allowed):
            result = await Runner.run(agent, json.dumps(dict(prompt=prompt, allowed=allowed)),
                                      max_turns=1, run_config=RunConfig(tracing_disabled=True))
            return result.final_output

        yield choose
    elif engine == "adk":
        from google.adk.agents import BaseAgent
        from google.adk.events import Event
        from google.adk.runners import InMemoryRunner
        from google.genai.types import Content, Part

        class Shopper(BaseAgent):
            async def _run_async_impl(self, ctx):
                request = json.loads(ctx.user_content.parts[0].text)
                answer = await policy(**request)
                yield Event(author=self.name, content=Content(role="model", parts=[Part(text=answer)]))

        app = InMemoryRunner(agent=Shopper(name="shopper"), app_name="cartparity")

        async def choose(prompt, allowed):
            session = await app.session_service.create_session(app_name="cartparity", user_id="sample")
            text = json.dumps(dict(prompt=prompt, allowed=allowed))
            msg = Content(role="user", parts=[Part(text=text)])
            try:
                answers = [event.content.parts[0].text async for event in app.run_async(
                    user_id="sample", session_id=session.id, new_message=msg
                ) if event.is_final_response() and event.content]
                answer, = answers
                return answer
            finally:
                await app.session_service.delete_session(
                    app_name="cartparity", user_id="sample", session_id=session.id)

        try:
            yield choose
        finally:
            await app.close()
    elif engine == "langgraph":
        from langgraph.graph import END, START, StateGraph

        class State(TypedDict, total=False):
            prompt: str
            allowed: list[str]
            answer: str

        async def decide(state):
            return {"answer": await policy(state["prompt"], state["allowed"])}

        graph = StateGraph(State)
        graph.add_node("decide", decide)
        graph.add_edge(START, "decide")
        graph.add_edge("decide", END)
        app = graph.compile()

        async def choose(prompt, allowed):
            result = await app.ainvoke({"prompt": prompt, "allowed": allowed})
            return result["answer"]

        yield choose
    else:
        raise ValueError("Choose openai, adk or langgraph")
